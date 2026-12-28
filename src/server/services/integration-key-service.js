import crypto from "node:crypto";
import { pool, withTransaction } from "../config/database.js";
import { HttpError } from "../views/problem-view.js";

export const INTEGRATION_SCOPES = Object.freeze([
  {
    id: "employees:read",
    label: "Read employees & organization",
    description: "Read organization metadata and match employees by ID, employee number, or email.",
  },
  {
    id: "attendance:read",
    label: "Read attendance sheets & reports",
    description: "Read monthly attendance sheets (JSON/CSV/XLS), clock sessions, daily summaries, payroll timesheets, absenteeism, and overtime reports.",
  },
  {
    id: "attendance:clock",
    label: "Clock in & clock out",
    description: "Read live employee clock status and perform server-verified clock-in and clock-out punches.",
  },
  {
    id: "leave:read",
    label: "Read leave reports & balances",
    description: "Read approved leave-taken reports, leave liability snapshots, employee balances, and leave schedules.",
  },
]);

export const INTEGRATION_SCOPE_SET = new Set(INTEGRATION_SCOPES.map((item) => item.id));

const TOKEN_PREFIX = "tlt_live_";
const BEARER_PATTERN = /^Bearer (tlt_live_[A-Za-z0-9_-]{32,128})$/;
const TOUCH_INTERVAL_MS = 5 * 60 * 1000;

export const hashApiKey = (token) =>
  crypto.createHash("sha256").update(token).digest("hex");

export const parseBearerToken = (authorizationHeader) => {
  if (typeof authorizationHeader !== "string") return null;
  const match = BEARER_PATTERN.exec(authorizationHeader.trim());
  return match ? match[1] : null;
};

export const normalizeScopes = (scopes) => {
  if (!Array.isArray(scopes) || !scopes.length) {
    throw new HttpError(422, "Invalid Request", "Select at least one integration scope.");
  }
  const unique = [];
  for (const scope of scopes) {
    if (typeof scope !== "string" || !INTEGRATION_SCOPE_SET.has(scope)) {
      throw new HttpError(422, "Invalid Request", `Unsupported integration scope: ${String(scope)}.`);
    }
    if (!unique.includes(scope)) unique.push(scope);
  }
  return unique;
};

const normalizeName = (name) => {
  if (typeof name !== "string" || !name.trim()) {
    throw new HttpError(422, "Invalid Request", "API key name is required.");
  }
  const trimmed = name.trim();
  if (trimmed.length > 120) {
    throw new HttpError(422, "Invalid Request", "API key name must not exceed 120 characters.");
  }
  return trimmed;
};

const resolveExpiry = (expiresInDays) => {
  if (expiresInDays === undefined || expiresInDays === null || expiresInDays === "") {
    return null;
  }
  const days = Number(expiresInDays);
  if (!Number.isInteger(days) || days < 1 || days > 3650) {
    throw new HttpError(
      422,
      "Invalid Request",
      "expires_in_days must be a whole number between 1 and 3650.",
    );
  }
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
};

const formatKeyMetadata = (row) => {
  const expired = Boolean(row.expires_at && new Date(row.expires_at).getTime() <= Date.now());
  return {
    api_key_id: row.api_key_id,
    tenant_id: row.tenant_id,
    name: row.name,
    key_prefix: row.key_prefix,
    scopes: row.scopes,
    created_by_user_id: row.created_by_user_id,
    created_by_name: row.created_by_name || null,
    expires_at: row.expires_at,
    revoked_at: row.revoked_at,
    last_used_at: row.last_used_at,
    created_at: row.created_at,
    status: row.revoked_at ? "revoked" : expired ? "expired" : "active",
  };
};

const writeAudit = async (client, req, action, apiKeyId, reason, metadata) => {
  await client.query(
    `INSERT INTO audit_events
      (event_id, tenant_id, actor_user_id, actor_role, action, target_type, target_id, occurred_at, reason, metadata)
     VALUES ($1, $2, $3, $4, $5, 'TenantApiKey', $6, now(), $7, $8::jsonb)`,
    [
      `audit-${crypto.randomUUID()}`,
      req.tenantId,
      req.actor.user_id,
      req.actor.actor_role || "tenant_admin",
      action,
      apiKeyId,
      reason,
      JSON.stringify(metadata),
    ],
  );
};

export const listApiKeys = async (req) => {
  if (!req.tenantId) {
    throw new HttpError(403, "Forbidden", "Choose an organization to manage integration keys.");
  }
  const result = await pool.query(
    `SELECT k.api_key_id, k.tenant_id, k.name, k.key_prefix, k.scopes,
            k.created_by_user_id, COALESCE(u.display_name, k.created_by_user_id) AS created_by_name,
            k.expires_at, k.revoked_at, k.last_used_at, k.created_at
       FROM tenant_api_keys k
       LEFT JOIN users u ON u.tenant_id = k.tenant_id AND u.user_id = k.created_by_user_id
      WHERE k.tenant_id = $1
      ORDER BY k.created_at DESC, k.api_key_id ASC`,
    [req.tenantId],
  );
  return {
    items: result.rows.map(formatKeyMetadata),
    available_scopes: INTEGRATION_SCOPES,
  };
};

export const createApiKey = async (req) => {
  if (!req.tenantId) {
    throw new HttpError(403, "Forbidden", "Choose an organization to manage integration keys.");
  }
  const name = normalizeName(req.body?.name);
  const scopes = normalizeScopes(req.body?.scopes);
  const expiresAt = resolveExpiry(req.body?.expires_in_days);
  const rawSecret = `${TOKEN_PREFIX}${crypto.randomBytes(36).toString("base64url")}`;
  const keyPrefix = rawSecret.slice(0, 16);
  const keyHash = hashApiKey(rawSecret);
  const apiKeyId = `key-${crypto.randomUUID()}`;

  const created = await withTransaction(async (client) => {
    const inserted = await client.query(
      `INSERT INTO tenant_api_keys
        (api_key_id, tenant_id, name, key_prefix, key_hash, scopes, created_by_user_id, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [apiKeyId, req.tenantId, name, keyPrefix, keyHash, scopes, req.actor.user_id, expiresAt],
    );
    await writeAudit(client, req, "integration_api_key_created", apiKeyId, "Integration API key created", {
      api_key_id: apiKeyId,
      key_prefix: keyPrefix,
      key_name: name,
      scopes,
      expires_at: expiresAt,
    });
    return inserted.rows[0];
  });

  return {
    api_key: rawSecret,
    key: formatKeyMetadata({ ...created, created_by_name: req.actor.display_name || null }),
  };
};

export const revokeApiKey = async (req) => {
  if (!req.tenantId) {
    throw new HttpError(403, "Forbidden", "Choose an organization to manage integration keys.");
  }
  const apiKeyId = String(req.params?.api_key_id || "").trim();
  if (!apiKeyId) {
    throw new HttpError(422, "Invalid Request", "api_key_id is required.");
  }
  return withTransaction(async (client) => {
    const current = await client.query(
      `SELECT * FROM tenant_api_keys WHERE tenant_id = $1 AND api_key_id = $2 FOR UPDATE`,
      [req.tenantId, apiKeyId],
    );
    if (!current.rowCount) {
      throw new HttpError(404, "Not Found", "Integration API key was not found.");
    }
    if (current.rows[0].revoked_at) {
      throw new HttpError(409, "Already Revoked", "This integration API key has already been revoked.");
    }
    const updated = await client.query(
      `UPDATE tenant_api_keys
          SET revoked_at = now()
        WHERE tenant_id = $1 AND api_key_id = $2
        RETURNING *`,
      [req.tenantId, apiKeyId],
    );
    await writeAudit(client, req, "integration_api_key_revoked", apiKeyId, "Integration API key revoked", {
      api_key_id: apiKeyId,
      key_prefix: current.rows[0].key_prefix,
      key_name: current.rows[0].name,
    });
    return formatKeyMetadata(updated.rows[0]);
  });
};

export const authenticateApiKey = async (token, { queryFn = (sql, params) => pool.query(sql, params), nowMs = Date.now() } = {}) => {
  if (!token) {
    throw new HttpError(401, "Unauthorized", "A valid integration Bearer token is required.");
  }
  const keyHash = hashApiKey(token);
  const result = await queryFn(
    `SELECT k.api_key_id, k.tenant_id, k.name, k.key_prefix, k.scopes,
            k.created_by_user_id, k.expires_at, k.revoked_at, k.last_used_at,
            t.name AS tenant_name, t.timezone, t.locale, t.week_start, t.currency, t.settings,
            COALESCE(ps.status, 'active') AS tenant_status
       FROM tenant_api_keys k
       JOIN tenants t ON t.tenant_id = k.tenant_id
       LEFT JOIN tenant_platform_state ps ON ps.tenant_id = k.tenant_id
      WHERE k.key_hash = $1
      LIMIT 1`,
    [keyHash],
  );
  if (!result.rowCount) {
    throw new HttpError(401, "Unauthorized", "The integration API key is invalid.");
  }
  const record = result.rows[0];
  if (record.revoked_at) {
    throw new HttpError(401, "Unauthorized", "This integration API key has been revoked.");
  }
  if (record.expires_at && new Date(record.expires_at).getTime() <= nowMs) {
    throw new HttpError(401, "Unauthorized", "This integration API key has expired.");
  }
  if (record.tenant_status !== "active") {
    throw new HttpError(403, "Organization Suspended", "The organization is currently suspended.");
  }

  const lastUsedMs = record.last_used_at ? new Date(record.last_used_at).getTime() : 0;
  if (!lastUsedMs || nowMs - lastUsedMs >= TOUCH_INTERVAL_MS) {
    await queryFn(
      "UPDATE tenant_api_keys SET last_used_at = now() WHERE tenant_id = $1 AND api_key_id = $2",
      [record.tenant_id, record.api_key_id],
    );
  }

  return {
    tenant: {
      tenant_id: record.tenant_id,
      name: record.tenant_name,
      timezone: record.timezone,
      locale: record.locale,
      week_start: record.week_start,
      currency: record.currency,
      settings: record.settings || {},
    },
    integrationKey: {
      api_key_id: record.api_key_id,
      tenant_id: record.tenant_id,
      name: record.name,
      key_prefix: record.key_prefix,
      scopes: record.scopes,
      created_by_user_id: record.created_by_user_id,
    },
  };
};
