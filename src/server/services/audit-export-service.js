import { pool } from "../config/database.js";
import { HttpError } from "../views/problem-view.js";

const targetName = `COALESCE(target_user.display_name,target_employee.name,target_department.name,
  CASE WHEN a.target_type='Tenant' AND a.target_id=t.tenant_id THEN t.name END,
  target_job.title,target_leave_type.name,a.metadata->>'employee_name',a.target_id)`;
const from = `FROM audit_events a
  JOIN tenants t ON t.tenant_id=a.tenant_id
  LEFT JOIN users u ON u.tenant_id=a.tenant_id AND u.user_id=a.actor_user_id
  LEFT JOIN users target_user ON a.target_type='User' AND target_user.tenant_id=a.tenant_id AND target_user.user_id=a.target_id
  LEFT JOIN leave_requests target_leave ON a.target_type='LeaveRequest' AND target_leave.tenant_id=a.tenant_id AND target_leave.request_id=a.target_id
  LEFT JOIN attendance_sessions target_session ON a.target_type='AttendanceSession' AND target_session.tenant_id=a.tenant_id AND target_session.session_id=a.target_id
  LEFT JOIN attendance_adjustments target_adjustment ON a.target_type='AttendanceAdjustment' AND target_adjustment.tenant_id=a.tenant_id AND target_adjustment.adjustment_id=a.target_id
  LEFT JOIN overtime_requests target_overtime ON a.target_type='OvertimeRequest' AND target_overtime.tenant_id=a.tenant_id AND target_overtime.overtime_request_id=a.target_id
  LEFT JOIN employees target_employee ON target_employee.tenant_id=a.tenant_id AND target_employee.employee_id=COALESCE(
    CASE WHEN a.target_type='Employee' THEN a.target_id END,
    target_leave.employee_id,target_session.employee_id,target_adjustment.employee_id,target_overtime.employee_id,a.metadata->>'employee_id')
  LEFT JOIN departments target_department ON a.target_type='Department' AND target_department.tenant_id=a.tenant_id AND target_department.department_id=a.target_id
  LEFT JOIN job_profiles target_job ON a.target_type='JobProfile' AND target_job.tenant_id=a.tenant_id AND target_job.job_id=a.target_id
  LEFT JOIN leave_types target_leave_type ON a.target_type='LeaveType' AND target_leave_type.tenant_id=a.tenant_id AND target_leave_type.leave_type_id=a.target_id`;
const columns = `a.event_id,a.tenant_id,a.occurred_at,a.actor_user_id,a.actor_role,COALESCE(u.display_name,a.actor_user_id,'System') AS actor,
  a.action,a.target_type,a.target_id,${targetName} AS target_name,a.reason,a.metadata`;

const validDate = (value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
};

const options = (req) => {
  const query = req.query || {};
  for (const key of ["from", "to"]) {
    if (query[key] && (typeof query[key] !== "string" || !validDate(query[key])))
      throw new HttpError(422, "Invalid Request", `${key} must use a valid YYYY-MM-DD date.`);
  }
  if (query.from && query.to && query.from > query.to)
    throw new HttpError(422, "Invalid Request", "from must be on or before to.");
  const values = [req.tenantId];
  const where = ["a.tenant_id=$1"];
  const add = (expression, value) => {
    values.push(value);
    where.push(expression.replaceAll("$VALUE", `$${values.length}`));
  };
  if (query.q) {
    const literal = String(query.q).slice(0, 120).replace(/[\\%_]/g, "\\$&");
    add(`concat_ws(' ',u.display_name,a.actor_user_id,a.action,a.target_type,a.target_id,${targetName},a.reason) ILIKE $VALUE ESCAPE E'\\\\'`, `%${literal}%`);
  }
  if (query.actor_user_id) add("a.actor_user_id=$VALUE", String(query.actor_user_id));
  if (query.action) add("a.action=$VALUE", String(query.action));
  if (query.target_type) add("a.target_type=$VALUE", String(query.target_type));
  if (query.from) add("a.occurred_at >= ($VALUE::date::timestamp AT TIME ZONE t.timezone)", query.from);
  if (query.to) add("a.occurred_at < (($VALUE::date + 1)::timestamp AT TIME ZONE t.timezone)", query.to);
  return { values, where: where.join(" AND "), direction: query.direction === "asc" ? "ASC" : "DESC" };
};

const pageNumber = (value, fallback, maximum) => {
  if (value === undefined) return fallback;
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 1 || number > maximum)
    throw new HttpError(422, "Invalid Request", "Invalid audit page or page size.");
  return number;
};

export const listAudit = async (req) => {
  const { values, where, direction } = options(req);
  const page = pageNumber(req.query.page, 1, 1000000);
  const pageSize = pageNumber(req.query.page_size, 25, 100);
  const [count, result, facets, actors] = await Promise.all([
    pool.query(`SELECT count(*)::integer AS total ${from} WHERE ${where}`, values),
    pool.query(`SELECT ${columns} ${from} WHERE ${where} ORDER BY a.occurred_at ${direction},a.event_id ASC LIMIT $${values.length + 1} OFFSET $${values.length + 2}`, [...values, pageSize, (page - 1) * pageSize]),
    pool.query("SELECT array_agg(DISTINCT action) AS actions,array_agg(DISTINCT target_type) AS targets FROM audit_events WHERE tenant_id=$1", [req.tenantId]),
    pool.query(`SELECT DISTINCT a.actor_user_id,COALESCE(u.display_name,a.actor_user_id) AS actor
      FROM audit_events a LEFT JOIN users u ON u.tenant_id=a.tenant_id AND u.user_id=a.actor_user_id
      WHERE a.tenant_id=$1 ORDER BY actor,a.actor_user_id`, [req.tenantId]),
  ]);
  const total = count.rows[0].total;
  return {
    items: result.rows, total, page, page_size: pageSize,
    page_count: Math.max(1, Math.ceil(total / pageSize)),
    facets: { actions: facets.rows[0].actions || [], targets: facets.rows[0].targets || [], actors: actors.rows.map(({ actor_user_id, actor }) => [actor_user_id, actor]) },
  };
};

export const auditExportQuery = (req) => options(req);

export const exportAuditBatch = async ({ values, where, direction }, cursor) => {
  const params = [...values];
  let cursorWhere = "";
  if (cursor) {
    params.push(cursor.occurred_at, cursor.event_id);
    const comparison = direction === "ASC" ? ">" : "<";
    cursorWhere = ` AND (a.occurred_at ${comparison} $${params.length - 1} OR (a.occurred_at=$${params.length - 1} AND a.event_id>$${params.length}))`;
  }
  params.push(500);
  const result = await pool.query(`SELECT ${columns} ${from} WHERE ${where}${cursorWhere}
    ORDER BY a.occurred_at ${direction},a.event_id ASC LIMIT $${params.length}`, params);
  return result.rows;
};
