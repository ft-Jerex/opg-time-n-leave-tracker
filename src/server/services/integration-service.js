import crypto from "node:crypto";
import { pool, withTransaction } from "../config/database.js";
import { HttpError } from "../views/problem-view.js";
import { validateOutput } from "../validation/schema-validator.js";
import * as repository from "../models/resource-model.js";
import { refreshAttendanceSummary } from "./attendance-summary-service.js";
import { monthDates } from "./monthly-timesheet-export.js";
import {
  formatOrganizationReportCsv,
  generateMonthlyTimesheet,
  generateReport,
  queryMonthlyTimesheetRows,
} from "./organization-report-service.js";
import { pageMetadata, safeCsvCell } from "./report-utils.js";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const SESSION_STATUSES = new Set(["open", "closed", "voided"]);
const SUMMARY_STATUSES = new Set([
  "complete",
  "below_standard",
  "missing_punch",
  "absent",
  "leave",
  "holiday",
  "non_working",
  "future",
  "pending_adjustment",
]);
const LEAVE_STATUSES = new Set([
  "draft",
  "pending",
  "approved",
  "rejected",
  "withdrawn",
  "cancelled",
]);

export const parseIsoDate = (value, field) => {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || !DATE_PATTERN.test(value)) {
    throw new HttpError(422, "Invalid Request", `${field} must use YYYY-MM-DD format.`);
  }
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new HttpError(422, "Invalid Request", `${field} is not a valid calendar date.`);
  }
  return value;
};

export const parseDateRange = (query = {}) => {
  const from = parseIsoDate(query.from, "from");
  const to = parseIsoDate(query.to, "to");
  if (from && to && from > to) {
    throw new HttpError(422, "Invalid Request", "from must be on or before to.");
  }
  return { from, to };
};

export const parsePagination = (query = {}) => {
  const rawPage = query.page === undefined ? 1 : Number(query.page);
  const rawPageSize = query.page_size === undefined ? 25 : Number(query.page_size);
  if (!Number.isInteger(rawPage) || rawPage < 1 || rawPage > 1000000) {
    throw new HttpError(422, "Invalid Request", "page must be a positive whole number.");
  }
  if (!Number.isInteger(rawPageSize) || rawPageSize < 1 || rawPageSize > 100) {
    throw new HttpError(422, "Invalid Request", "page_size must be a whole number between 1 and 100.");
  }
  return {
    page: rawPage,
    pageSize: rawPageSize,
    offset: (rawPage - 1) * rawPageSize,
  };
};

const todayInZone = (timezone) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(new Date());

const readIdempotencyKey = (req) => {
  const raw = req.get("idempotency-key");
  if (raw === undefined) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 128 || /[\s\u0000-\u001f\u007f]/.test(trimmed)) {
    throw new HttpError(
      400,
      "Invalid Request",
      "Idempotency-Key must be a non-empty token up to 128 non-whitespace characters.",
    );
  }
  return trimmed;
};

const requestPayloadHash = (req) =>
  crypto
    .createHash("sha256")
    .update(
      JSON.stringify({
        method: req.method,
        path: req.baseUrl + req.path,
        body: req.body || {},
      }),
    )
    .digest("hex");

const readIdentifier = (source = {}) => {
  const employeeId =
    typeof source.employee_id === "string" && source.employee_id.trim()
      ? source.employee_id.trim()
      : null;
  const employeeNumber =
    typeof source.employee_number === "string" && source.employee_number.trim()
      ? source.employee_number.trim()
      : null;
  const email =
    typeof source.email === "string" && source.email.trim()
      ? source.email.trim()
      : null;
  return { employeeId, employeeNumber, email };
};

export const resolveEmployee = async (
  db,
  tenantId,
  source = {},
  { requireActive = false, required = true } = {},
) => {
  const { employeeId, employeeNumber, email } = readIdentifier(source);
  if (!employeeId && !employeeNumber && !email) {
    if (!required) return null;
    throw new HttpError(
      422,
      "Invalid Request",
      "Provide employee_id, employee_number, or email.",
    );
  }

  const baseSelect = `
    SELECT e.employee_id, e.tenant_id, e.employee_number, e.name, e.status,
           e.department_id, d.name AS department_name,
           e.job_id, j.title AS job_title,
           e.location_id, l.name AS location_name,
           e.manager_id,
           u.user_id AS primary_user_id,
           u.email AS email
      FROM employees e
      JOIN departments d ON d.tenant_id = e.tenant_id AND d.department_id = e.department_id
      JOIN job_profiles j ON j.tenant_id = e.tenant_id AND j.job_id = e.job_id
      JOIN locations l ON l.tenant_id = e.tenant_id AND l.location_id = e.location_id
      LEFT JOIN LATERAL (
        SELECT user_id, email
          FROM users
         WHERE tenant_id = e.tenant_id AND employee_id = e.employee_id
         ORDER BY (status = 'active') DESC, user_id ASC
         LIMIT 1
      ) u ON true`;

  const matches = [];
  if (employeeId) {
    const res = await db.query(
      `${baseSelect} WHERE e.tenant_id = $1 AND e.employee_id = $2 LIMIT 1`,
      [tenantId, employeeId],
    );
    if (!res.rowCount) {
      throw new HttpError(404, "Not Found", "Employee was not found in this organization.");
    }
    matches.push(res.rows[0]);
  }
  if (employeeNumber) {
    const res = await db.query(
      `${baseSelect} WHERE e.tenant_id = $1 AND lower(e.employee_number) = lower($2) ORDER BY (e.status = 'active') DESC, e.employee_id ASC LIMIT 1`,
      [tenantId, employeeNumber],
    );
    if (!res.rowCount) {
      throw new HttpError(404, "Not Found", "Employee was not found in this organization.");
    }
    matches.push(res.rows[0]);
  }
  if (email) {
    const res = await db.query(
      `SELECT e.employee_id, e.tenant_id, e.employee_number, e.name, e.status,
              e.department_id, d.name AS department_name,
              e.job_id, j.title AS job_title,
              e.location_id, l.name AS location_name,
              e.manager_id,
              u.user_id AS primary_user_id,
              u.email AS email
         FROM users u
         JOIN employees e ON e.tenant_id = u.tenant_id AND e.employee_id = u.employee_id
         JOIN departments d ON d.tenant_id = e.tenant_id AND d.department_id = e.department_id
         JOIN job_profiles j ON j.tenant_id = e.tenant_id AND j.job_id = e.job_id
         JOIN locations l ON l.tenant_id = e.tenant_id AND l.location_id = e.location_id
        WHERE u.tenant_id = $1 AND lower(u.email) = lower($2)
        ORDER BY (u.status = 'active') DESC, u.user_id ASC
        LIMIT 1`,
      [tenantId, email],
    );
    if (!res.rowCount) {
      throw new HttpError(404, "Not Found", "Employee was not found in this organization.");
    }
    matches.push(res.rows[0]);
  }

  const resolved = matches[0];
  if (matches.some((row) => row.employee_id !== resolved.employee_id)) {
    throw new HttpError(
      422,
      "Conflicting Employee Identifiers",
      "The provided employee identifiers refer to different employees.",
    );
  }
  if (requireActive && resolved.status !== "active") {
    throw new HttpError(
      422,
      "Inactive Employee",
      "Inactive employees cannot clock in or clock out.",
    );
  }
  return resolved;
};

const writeExternalAudit = async (
  client,
  req,
  employee,
  action,
  targetId,
  externalReference,
  defaultReason,
) => {
  const actorUserId = employee.primary_user_id || req.integrationKey.created_by_user_id;
  const reason = externalReference
    ? `${defaultReason} (ref: ${externalReference})`
    : defaultReason;
  await client.query(
    `INSERT INTO audit_events
      (event_id, tenant_id, actor_user_id, actor_role, action, target_type, target_id, occurred_at, reason, metadata)
     VALUES ($1, $2, $3, 'external_integration', $4, 'AttendanceSession', $5, now(), $6, $7::jsonb)`,
    [
      `audit-${crypto.randomUUID()}`,
      req.tenantId,
      actorUserId,
      action,
      targetId,
      reason,
      JSON.stringify({
        api_key_id: req.integrationKey.api_key_id,
        key_prefix: req.integrationKey.key_prefix,
        integration_name: req.integrationKey.name,
        employee_id: employee.employee_id,
        employee_number: employee.employee_number,
        external_reference: externalReference || null,
      }),
    ],
  );
};

const parseExternalReference = (body = {}) => {
  if (body.external_reference === undefined || body.external_reference === null) return null;
  if (typeof body.external_reference !== "string") {
    throw new HttpError(422, "Invalid Request", "external_reference must be a string.");
  }
  const trimmed = body.external_reference.trim();
  if (trimmed.length > 120) {
    throw new HttpError(422, "Invalid Request", "external_reference must not exceed 120 characters.");
  }
  return trimmed || null;
};

const runWithIdempotency = async (req, handler) => {
  const idempotencyKey = readIdempotencyKey(req);
  const hash = idempotencyKey ? requestPayloadHash(req) : null;

  return withTransaction(async (client) => {
    if (idempotencyKey) {
      await client.query(
        `DELETE FROM integration_idempotency_keys
          WHERE tenant_id = $1 AND api_key_id = $2 AND idempotency_key = $3
            AND created_at <= now() - interval '24 hours'`,
        [req.tenantId, req.integrationKey.api_key_id, idempotencyKey],
      );
      const existing = await client.query(
        `SELECT request_hash, status_code, response_body
           FROM integration_idempotency_keys
          WHERE tenant_id = $1 AND api_key_id = $2 AND idempotency_key = $3
          FOR UPDATE`,
        [req.tenantId, req.integrationKey.api_key_id, idempotencyKey],
      );
      if (existing.rowCount) {
        if (existing.rows[0].request_hash !== hash) {
          throw new HttpError(
            422,
            "Idempotency Key Conflict",
            "Idempotency-Key was reused with a different request payload.",
          );
        }
        return {
          statusCode: existing.rows[0].status_code,
          body: existing.rows[0].response_body,
          replayed: true,
        };
      }
    }

    const result = await handler(client);
    if (idempotencyKey) {
      await client.query(
        `INSERT INTO integration_idempotency_keys
          (tenant_id, api_key_id, idempotency_key, method, path, request_hash, status_code, response_body)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
        [
          req.tenantId,
          req.integrationKey.api_key_id,
          idempotencyKey,
          req.method,
          req.baseUrl + req.path,
          hash,
          result.statusCode,
          JSON.stringify(result.body),
        ],
      );
    }
    return { ...result, replayed: false };
  });
};

const employeeSummaryView = (employee) => ({
  employee_id: employee.employee_id,
  employee_number: employee.employee_number,
  name: employee.name,
  email: employee.email || null,
  department_id: employee.department_id,
  department_name: employee.department_name,
  job_id: employee.job_id,
  job_title: employee.job_title,
  status: employee.status,
});

export const getOrganization = async (req) => ({
  tenant_id: req.tenant.tenant_id,
  name: req.tenant.name,
  timezone: req.tenant.timezone,
  locale: req.tenant.locale,
  week_start: req.tenant.week_start,
  currency: req.tenant.currency,
  local_date: todayInZone(req.tenant.timezone),
  server_time: new Date().toISOString(),
});

export const listEmployees = async (req) => {
  const { page, pageSize, offset } = parsePagination(req.query);
  const query = req.query || {};
  const params = [req.tenantId];
  const where = ["e.tenant_id = $1"];
  const add = (sql, value) => {
    params.push(value);
    where.push(sql.replaceAll("$VALUE", `$${params.length}`));
  };

  if (query.status) {
    if (!["active", "inactive"].includes(String(query.status))) {
      throw new HttpError(422, "Invalid Request", "status must be active or inactive.");
    }
    add("e.status = $VALUE", String(query.status));
  }
  if (query.employee_id) add("e.employee_id = $VALUE", String(query.employee_id));
  if (query.employee_number) add("lower(e.employee_number) = lower($VALUE)", String(query.employee_number));
  if (query.department_id) add("e.department_id = $VALUE", String(query.department_id));
  if (query.job_id) add("e.job_id = $VALUE", String(query.job_id));
  if (query.location_id) add("e.location_id = $VALUE", String(query.location_id));
  if (query.manager_id) add("e.manager_id = $VALUE", String(query.manager_id));
  if (query.email) {
    add("lower(COALESCE(u.email, '')) = lower($VALUE)", String(query.email));
  }
  if (query.q) {
    const literal = String(query.q).slice(0, 120).replace(/[\\%_]/g, "\\$&");
    add(
      "(e.name ILIKE $VALUE ESCAPE E'\\\\' OR e.employee_number ILIKE $VALUE ESCAPE E'\\\\' OR e.employee_id ILIKE $VALUE ESCAPE E'\\\\' OR COALESCE(u.email,'') ILIKE $VALUE ESCAPE E'\\\\')",
      `%${literal}%`,
    );
  }

  const fromSql = `
    FROM employees e
    JOIN departments d ON d.tenant_id = e.tenant_id AND d.department_id = e.department_id
    JOIN job_profiles j ON j.tenant_id = e.tenant_id AND j.job_id = e.job_id
    JOIN locations l ON l.tenant_id = e.tenant_id AND l.location_id = e.location_id
    LEFT JOIN employees m ON m.tenant_id = e.tenant_id AND m.employee_id = e.manager_id
    LEFT JOIN LATERAL (
      SELECT email
        FROM users
       WHERE tenant_id = e.tenant_id AND employee_id = e.employee_id
       ORDER BY (status = 'active') DESC, user_id ASC
       LIMIT 1
    ) u ON true
    WHERE ${where.join(" AND ")}`;

  const [countRes, rowsRes] = await Promise.all([
    pool.query(`SELECT count(*)::integer AS total ${fromSql}`, params),
    pool.query(
      `SELECT e.employee_id, e.tenant_id, e.employee_number, e.name, e.status,
              e.start_date, e.department_id, d.name AS department_name,
              e.job_id, j.title AS job_title, j.standard_daily_mins, j.standard_weekly_mins, j.is_ot_eligible,
              e.location_id, l.name AS location_name, l.timezone AS location_timezone,
              e.manager_id, m.name AS manager_name,
              COALESCE(u.email, NULL) AS email
         ${fromSql}
        ORDER BY e.employee_number ASC, e.employee_id ASC
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, pageSize, offset],
    ),
  ]);

  return {
    items: rowsRes.rows,
    ...pageMetadata(countRes.rows[0].total, page, pageSize),
  };
};

export const getAttendanceStatus = async (req) => {
  const timezone = req.tenant.timezone;
  const localDate = todayInZone(timezone);
  const employee = await resolveEmployee(pool, req.tenantId, req.query, { required: false });

  if (employee) {
    const [openRes, summaryRes] = await Promise.all([
      pool.query(
        `SELECT * FROM attendance_sessions
          WHERE tenant_id = $1 AND employee_id = $2 AND status = 'open'
          LIMIT 1`,
        [req.tenantId, employee.employee_id],
      ),
      pool.query(
        `SELECT * FROM attendance_summaries
          WHERE tenant_id = $1 AND employee_id = $2 AND local_date = $3::date
          LIMIT 1`,
        [req.tenantId, employee.employee_id, localDate],
      ),
    ]);
    const openSession = openRes.rows[0]
      ? validateOutput("AttendanceSession", openRes.rows[0])
      : null;
    const todaySummary = summaryRes.rows[0]
      ? validateOutput("AttendanceSummary", summaryRes.rows[0])
      : null;
    return {
      employee: employeeSummaryView(employee),
      timezone,
      local_date: localDate,
      is_clocked_in: Boolean(openSession),
      open_session: openSession,
      today_summary: todaySummary,
    };
  }

  const { page, pageSize, offset } = parsePagination(req.query);
  const params = [req.tenantId, localDate];
  const where = ["e.tenant_id = $1", "e.status = 'active'"];
  const add = (sql, value) => {
    params.push(value);
    where.push(sql.replaceAll("$VALUE", `$${params.length}`));
  };
  if (req.query?.department_id) add("e.department_id = $VALUE", String(req.query.department_id));
  if (req.query?.clocked_in === "true") where.push("open_sess.session_id IS NOT NULL");
  if (req.query?.clocked_in === "false") where.push("open_sess.session_id IS NULL");
  if (req.query?.q) {
    const literal = String(req.query.q).slice(0, 120).replace(/[\\%_]/g, "\\$&");
    add("(e.name ILIKE $VALUE ESCAPE E'\\\\' OR e.employee_number ILIKE $VALUE ESCAPE E'\\\\')", `%${literal}%`);
  }

  const fromSql = `
    FROM employees e
    JOIN departments d ON d.tenant_id = e.tenant_id AND d.department_id = e.department_id
    JOIN job_profiles j ON j.tenant_id = e.tenant_id AND j.job_id = e.job_id
    LEFT JOIN attendance_sessions open_sess
      ON open_sess.tenant_id = e.tenant_id AND open_sess.employee_id = e.employee_id AND open_sess.status = 'open'
    LEFT JOIN attendance_summaries today_sum
      ON today_sum.tenant_id = e.tenant_id AND today_sum.employee_id = e.employee_id AND today_sum.local_date = $2::date
    WHERE ${where.join(" AND ")}`;

  const [countRes, rowsRes] = await Promise.all([
    pool.query(`SELECT count(*)::integer AS total ${fromSql}`, params),
    pool.query(
      `SELECT e.employee_id, e.employee_number, e.name, e.department_id, d.name AS department_name,
              e.job_id, j.title AS job_title, e.status,
              (open_sess.session_id IS NOT NULL) AS is_clocked_in,
              open_sess.session_id, open_sess.clock_in_at, open_sess.source AS session_source,
              today_sum.worked_mins AS today_worked_mins,
              today_sum.scheduled_mins AS today_scheduled_mins,
              today_sum.overtime_mins AS today_overtime_mins,
              today_sum.status AS today_status
         ${fromSql}
        ORDER BY e.employee_number ASC, e.employee_id ASC
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, pageSize, offset],
    ),
  ]);

  return {
    timezone,
    local_date: localDate,
    items: rowsRes.rows,
    ...pageMetadata(countRes.rows[0].total, page, pageSize),
  };
};

export const clockIn = async (req) =>
  runWithIdempotency(req, async (client) => {
    const employee = await resolveEmployee(client, req.tenantId, req.body, {
      requireActive: true,
    });
    const externalReference = parseExternalReference(req.body);
    const existingOpen = await client.query(
      `SELECT * FROM attendance_sessions
        WHERE tenant_id = $1 AND employee_id = $2 AND status = 'open'
        FOR UPDATE`,
      [req.tenantId, employee.employee_id],
    );
    if (existingOpen.rowCount) {
      throw new HttpError(
        409,
        "Already Clocked In",
        "The employee already has an open attendance session.",
        "about:blank",
        { open_session: validateOutput("AttendanceSession", existingOpen.rows[0]) },
      );
    }

    const sessionId = `session-${crypto.randomUUID()}`;
    const clockInAt = new Date().toISOString();
    let row;
    try {
      row = await repository.insert(client, "attendance-sessions", req.tenantId, {
        session_id: sessionId,
        tenant_id: req.tenantId,
        employee_id: employee.employee_id,
        clock_in_at: clockInAt,
        clock_out_at: null,
        source: "external_api",
        status: "open",
        version: 0,
      });
    } catch (error) {
      if (error.code === "23505") {
        throw new HttpError(
          409,
          "Already Clocked In",
          "The employee already has an open attendance session.",
        );
      }
      throw error;
    }

    const dateRes = await client.query(
      `SELECT ($1::timestamptz AT TIME ZONE timezone)::date::text AS local_date, timezone
         FROM tenants WHERE tenant_id = $2`,
      [row.clock_in_at, req.tenantId],
    );
    await writeExternalAudit(
      client,
      req,
      employee,
      "external_clock_in",
      row.session_id,
      externalReference,
      "Employee clocked in via external integration",
    );

    return {
      statusCode: 201,
      body: {
        session: validateOutput("AttendanceSession", row),
        employee: employeeSummaryView(employee),
        timezone: dateRes.rows[0].timezone,
        local_date: dateRes.rows[0].local_date,
      },
    };
  });

export const clockOut = async (req) =>
  runWithIdempotency(req, async (client) => {
    const employee = await resolveEmployee(client, req.tenantId, req.body, {
      requireActive: true,
    });
    const externalReference = parseExternalReference(req.body);
    const openResult = await client.query(
      `SELECT * FROM attendance_sessions
        WHERE tenant_id = $1 AND employee_id = $2 AND status = 'open'
        FOR UPDATE`,
      [req.tenantId, employee.employee_id],
    );
    if (!openResult.rowCount) {
      throw new HttpError(
        409,
        "Not Clocked In",
        "No open attendance session exists for this employee.",
      );
    }

    const current = openResult.rows[0];
    const clockOutAt = new Date().toISOString();
    const row = await repository.replace(
      client,
      "attendance-sessions",
      req.tenantId,
      current.session_id,
      {
        ...current,
        clock_out_at: clockOutAt,
        status: "closed",
        version: current.version + 1,
      },
      current.version,
    );

    const dateRes = await client.query(
      `SELECT ($1::timestamptz AT TIME ZONE timezone)::date::text AS local_date, timezone
         FROM tenants WHERE tenant_id = $2`,
      [current.clock_in_at, req.tenantId],
    );
    const localDate = dateRes.rows[0].local_date;
    const summary = await refreshAttendanceSummary(
      client,
      req.tenantId,
      employee.employee_id,
      localDate,
    );

    await writeExternalAudit(
      client,
      req,
      employee,
      "external_clock_out",
      row.session_id,
      externalReference,
      "Employee clocked out via external integration",
    );

    return {
      statusCode: 200,
      body: {
        session: validateOutput("AttendanceSession", row),
        daily_summary: summary ? validateOutput("AttendanceSummary", summary) : null,
        employee: employeeSummaryView(employee),
        timezone: dateRes.rows[0].timezone,
        local_date: localDate,
      },
    };
  });

export const getMonthlyTimesheet = async (req, { all = false } = {}) => {
  const dates = monthDates(req.query?.month);
  if (!dates) {
    throw new HttpError(422, "Invalid Month", "month must use the YYYY-MM format.");
  }
  const resolvedEmployee = await resolveEmployee(pool, req.tenantId, req.query, {
    required: false,
  });
  const scopedReq = resolvedEmployee
    ? { ...req, query: { ...req.query, employee_id: resolvedEmployee.employee_id } }
    : req;

  const allRows = await queryMonthlyTimesheetRows(scopedReq, dates);
  const enriched = allRows.map((row) => {
    const totalWorkedMins = dates.reduce(
      (sum, day) => sum + Number(row.daily?.[day] || 0),
      0,
    );
    return {
      ...row,
      total_worked_mins: totalWorkedMins,
      total_worked_hours: Math.round((totalWorkedMins / 60) * 100) / 100,
    };
  });

  if (all) {
    return {
      month: req.query.month,
      timezone: req.tenant.timezone,
      dates,
      items: enriched,
      total: enriched.length,
    };
  }

  const { page, pageSize, offset } = parsePagination(req.query);
  return {
    month: req.query.month,
    timezone: req.tenant.timezone,
    dates,
    items: enriched.slice(offset, offset + pageSize),
    ...pageMetadata(enriched.length, page, pageSize),
  };
};

export const exportMonthlyTimesheetCsv = async (req) => {
  const data = await getMonthlyTimesheet(req, { all: true });
  const headers = [
    "employee_number",
    "employee_id",
    "employee_name",
    "email",
    "job_title",
    ...data.dates,
    "total_worked_mins",
    "total_worked_hours",
  ];
  const lines = [
    headers,
    ...data.items.map((row) => [
      row.employee_number,
      row.employee_id,
      row.name,
      row.email || "",
      row.job_title,
      ...data.dates.map((day) => Number(row.daily?.[day] || 0)),
      row.total_worked_mins,
      row.total_worked_hours,
    ]),
  ];
  return {
    month: data.month,
    csv: lines.map((row) => row.map(safeCsvCell).join(",")).join("\n"),
  };
};

export const exportMonthlyTimesheetXls = async (req) => {
  const resolvedEmployee = await resolveEmployee(pool, req.tenantId, req.query, {
    required: false,
  });
  const scopedReq = resolvedEmployee
    ? { ...req, query: { ...req.query, employee_id: resolvedEmployee.employee_id } }
    : req;
  return generateMonthlyTimesheet(scopedReq);
};

export const listAttendanceSessions = async (req) => {
  const { from, to } = parseDateRange(req.query);
  const { page, pageSize, offset } = parsePagination(req.query);
  const resolvedEmployee = await resolveEmployee(pool, req.tenantId, req.query, {
    required: false,
  });
  const status = req.query?.status ? String(req.query.status) : null;
  if (status && !SESSION_STATUSES.has(status)) {
    throw new HttpError(422, "Invalid Request", "Invalid attendance session status filter.");
  }

  const params = [req.tenantId];
  const where = ["s.tenant_id = $1"];
  const add = (sql, value) => {
    params.push(value);
    where.push(sql.replaceAll("$VALUE", `$${params.length}`));
  };
  if (resolvedEmployee) add("s.employee_id = $VALUE", resolvedEmployee.employee_id);
  if (req.query?.department_id) add("e.department_id = $VALUE", String(req.query.department_id));
  if (status) add("s.status = $VALUE", status);
  if (from) add("s.clock_in_at >= ($VALUE::date AT TIME ZONE t.timezone)", from);
  if (to) add("s.clock_in_at < (($VALUE::date + 1)::date AT TIME ZONE t.timezone)", to);

  const fromSql = `
    FROM attendance_sessions s
    JOIN tenants t ON t.tenant_id = s.tenant_id
    JOIN employees e ON e.tenant_id = s.tenant_id AND e.employee_id = s.employee_id
    JOIN departments d ON d.tenant_id = e.tenant_id AND d.department_id = e.department_id
    WHERE ${where.join(" AND ")}`;

  const [countRes, rowsRes] = await Promise.all([
    pool.query(`SELECT count(*)::integer AS total ${fromSql}`, params),
    pool.query(
      `SELECT s.session_id, s.tenant_id, s.employee_id, e.employee_number, e.name AS employee_name,
              e.department_id, d.name AS department_name,
              (s.clock_in_at AT TIME ZONE t.timezone)::date::text AS local_date,
              s.clock_in_at, s.clock_out_at,
              CASE WHEN s.clock_out_at IS NOT NULL
                   THEN floor(extract(epoch FROM (s.clock_out_at - s.clock_in_at)) / 60)::integer
                   ELSE NULL END AS duration_mins,
              s.source, s.status, s.version
         ${fromSql}
        ORDER BY s.clock_in_at DESC, s.session_id ASC
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, pageSize, offset],
    ),
  ]);

  return {
    timezone: req.tenant.timezone,
    items: rowsRes.rows,
    ...pageMetadata(countRes.rows[0].total, page, pageSize),
  };
};

export const listAttendanceSummaries = async (req) => {
  const { from, to } = parseDateRange(req.query);
  const { page, pageSize, offset } = parsePagination(req.query);
  const resolvedEmployee = await resolveEmployee(pool, req.tenantId, req.query, {
    required: false,
  });
  const status = req.query?.status ? String(req.query.status) : null;
  if (status && !SUMMARY_STATUSES.has(status)) {
    throw new HttpError(422, "Invalid Request", "Invalid attendance summary status filter.");
  }

  const params = [req.tenantId];
  const where = ["s.tenant_id = $1"];
  const add = (sql, value) => {
    params.push(value);
    where.push(sql.replaceAll("$VALUE", `$${params.length}`));
  };
  if (resolvedEmployee) add("s.employee_id = $VALUE", resolvedEmployee.employee_id);
  if (req.query?.department_id) add("e.department_id = $VALUE", String(req.query.department_id));
  if (status) add("s.status = $VALUE", status);
  if (from) add("s.local_date >= $VALUE::date", from);
  if (to) add("s.local_date <= $VALUE::date", to);

  const fromSql = `
    FROM attendance_summaries s
    JOIN employees e ON e.tenant_id = s.tenant_id AND e.employee_id = s.employee_id
    JOIN departments d ON d.tenant_id = e.tenant_id AND d.department_id = e.department_id
    JOIN job_profiles j ON j.tenant_id = s.tenant_id AND j.job_id = s.effective_job_id
    WHERE ${where.join(" AND ")}`;

  const [countRes, rowsRes] = await Promise.all([
    pool.query(`SELECT count(*)::integer AS total ${fromSql}`, params),
    pool.query(
      `SELECT s.summary_id, s.tenant_id, s.employee_id, e.employee_number, e.name AS employee_name,
              e.department_id, d.name AS department_name,
              s.local_date, s.worked_mins, s.scheduled_mins, s.overtime_mins,
              s.status, s.exception_codes, s.effective_job_id, j.title AS effective_job_title
         ${fromSql}
        ORDER BY s.local_date DESC, e.employee_number ASC, s.summary_id ASC
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, pageSize, offset],
    ),
  ]);

  return {
    timezone: req.tenant.timezone,
    items: rowsRes.rows,
    ...pageMetadata(countRes.rows[0].total, page, pageSize),
  };
};

export const runPresetReport = async (req, preset, { all = false } = {}) => {
  parseDateRange(req.query);
  if (!all) parsePagination(req.query);
  const resolvedEmployee = await resolveEmployee(pool, req.tenantId, req.query, {
    required: false,
  });
  const scopedReq = {
    ...req,
    params: { ...req.params, preset },
    query: {
      ...req.query,
      ...(resolvedEmployee ? { employee_id: resolvedEmployee.employee_id } : {}),
    },
  };
  return generateReport(scopedReq, { all });
};

export const exportPresetReportCsv = async (req, preset) => {
  const result = await runPresetReport(req, preset, { all: true });
  return {
    result,
    csv: formatOrganizationReportCsv(preset, result),
  };
};

export const listLeaveBalances = async (req) => {
  const { page, pageSize, offset } = parsePagination(req.query);
  const resolvedEmployee = await resolveEmployee(pool, req.tenantId, req.query, {
    required: false,
  });

  const params = [req.tenantId];
  const where = ["e.tenant_id = $1"];
  const add = (sql, value) => {
    params.push(value);
    where.push(sql.replaceAll("$VALUE", `$${params.length}`));
  };
  if (resolvedEmployee) add("e.employee_id = $VALUE", resolvedEmployee.employee_id);
  if (req.query?.status) add("e.status = $VALUE", String(req.query.status));
  if (req.query?.department_id) add("e.department_id = $VALUE", String(req.query.department_id));
  if (req.query?.leave_type_id) add("b.leave_type_id = $VALUE", String(req.query.leave_type_id));

  const fromSql = `
    FROM employees e
    JOIN departments d ON d.tenant_id = e.tenant_id AND d.department_id = e.department_id
    JOIN (
      SELECT DISTINCT ON (lb.tenant_id, lb.employee_id, lb.leave_type_id) lb.*
        FROM leave_balances lb
       WHERE lb.tenant_id = $1
       ORDER BY lb.tenant_id, lb.employee_id, lb.leave_type_id, lb.as_of DESC, lb.balance_id DESC
    ) b ON b.tenant_id = e.tenant_id AND b.employee_id = e.employee_id
    JOIN leave_types lt ON lt.tenant_id = b.tenant_id AND lt.leave_type_id = b.leave_type_id
    WHERE ${where.join(" AND ")}`;

  const [countRes, rowsRes] = await Promise.all([
    pool.query(`SELECT count(*)::integer AS total ${fromSql}`, params),
    pool.query(
      `SELECT b.balance_id, b.tenant_id, e.employee_id, e.employee_number, e.name AS employee_name,
              e.department_id, d.name AS department_name,
              b.leave_type_id, lt.name AS leave_type_name, lt.code AS leave_type_code,
              lt.is_paid, b.unit, b.period,
              b.accrued, b.carried_over, b.manual_adjustments, b.used, b.pending, b.remaining,
              (b.remaining - b.pending)::numeric AS available,
              b.as_of
         ${fromSql}
        ORDER BY e.employee_number ASC, lt.name ASC, b.balance_id ASC
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, pageSize, offset],
    ),
  ]);

  return {
    items: rowsRes.rows,
    ...pageMetadata(countRes.rows[0].total, page, pageSize),
  };
};

export const listLeaveRequests = async (req) => {
  const { from, to } = parseDateRange(req.query);
  const { page, pageSize, offset } = parsePagination(req.query);
  const resolvedEmployee = await resolveEmployee(pool, req.tenantId, req.query, {
    required: false,
  });
  const status = req.query?.status ? String(req.query.status) : null;
  if (status && !LEAVE_STATUSES.has(status)) {
    throw new HttpError(422, "Invalid Request", "Invalid leave request status filter.");
  }

  const params = [req.tenantId];
  const where = ["lr.tenant_id = $1"];
  const add = (sql, value) => {
    params.push(value);
    where.push(sql.replaceAll("$VALUE", `$${params.length}`));
  };
  if (resolvedEmployee) add("lr.employee_id = $VALUE", resolvedEmployee.employee_id);
  if (req.query?.department_id) add("e.department_id = $VALUE", String(req.query.department_id));
  if (req.query?.leave_type_id) add("lr.leave_type_id = $VALUE", String(req.query.leave_type_id));
  if (status) add("lr.status = $VALUE", status);
  if (from) add("lr.end_date >= $VALUE::date", from);
  if (to) add("lr.start_date <= $VALUE::date", to);

  const fromSql = `
    FROM leave_requests lr
    JOIN employees e ON e.tenant_id = lr.tenant_id AND e.employee_id = lr.employee_id
    JOIN departments d ON d.tenant_id = e.tenant_id AND d.department_id = e.department_id
    JOIN leave_types lt ON lt.tenant_id = lr.tenant_id AND lt.leave_type_id = lr.leave_type_id
    LEFT JOIN employees a ON a.tenant_id = lr.tenant_id AND a.employee_id = lr.approver_id
    WHERE ${where.join(" AND ")}`;

  const [countRes, rowsRes] = await Promise.all([
    pool.query(`SELECT count(*)::integer AS total ${fromSql}`, params),
    pool.query(
      `SELECT lr.request_id, lr.tenant_id, lr.employee_id, e.employee_number, e.name AS employee_name,
              e.department_id, d.name AS department_name,
              lr.leave_type_id, lt.name AS leave_type_name, lt.code AS leave_type_code,
              lt.is_paid, lt.unit,
              lr.start_date, lr.end_date, lr.partial_day, lr.partial_start_time,
              lr.partial_end_time, lr.partial_minutes, lr.chargeable_amount,
              lr.status, lr.reason, lr.approver_id, COALESCE(a.name, NULL) AS approver_name,
              lr.submitted_at, lr.decided_at, lr.decision_note, lr.version
         ${fromSql}
        ORDER BY lr.start_date DESC, e.employee_number ASC, lr.request_id ASC
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, pageSize, offset],
    ),
  ]);

  return {
    items: rowsRes.rows,
    ...pageMetadata(countRes.rows[0].total, page, pageSize),
  };
};
