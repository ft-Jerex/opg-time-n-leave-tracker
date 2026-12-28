import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import request from "supertest";
import {
  authenticateApiKey,
  hashApiKey,
  normalizeScopes,
  parseBearerToken,
} from "../../src/server/services/integration-key-service.js";
import {
  clearIntegrationRateLimits,
  createIntegrationAuth,
  integrationRateLimit,
  requireIntegrationScope,
} from "../../src/server/middleware/integration-auth.js";
import {
  parseDateRange,
  parseIsoDate,
  parsePagination,
} from "../../src/server/services/integration-service.js";
import { problem } from "../../src/server/views/problem-view.js";
import { requestId } from "../../src/server/middleware/index.js";

test("parseBearerToken accepts only well-formed tlt_live tokens", () => {
  const valid = `tlt_live_${"a".repeat(48)}`;
  assert.equal(parseBearerToken(`Bearer ${valid}`), valid);
  assert.equal(parseBearerToken(`  Bearer ${valid}  `), valid);
  assert.equal(parseBearerToken("Bearer short"), null);
  assert.equal(parseBearerToken(`Bearer wrong_prefix_${"a".repeat(40)}`), null);
  assert.equal(parseBearerToken(valid), null);
  assert.equal(parseBearerToken(undefined), null);
});

test("normalizeScopes validates and deduplicates integration scopes", () => {
  assert.deepEqual(
    normalizeScopes(["attendance:read", "leave:read", "attendance:read"]),
    ["attendance:read", "leave:read"],
  );
  assert.throws(() => normalizeScopes([]), /at least one/);
  assert.throws(() => normalizeScopes(["admin:all"]), /Unsupported/);
});

test("authenticateApiKey enforces existence, revocation, expiry, and tenant suspension", async () => {
  const token = `tlt_live_${"b".repeat(48)}`;
  const expectedHash = hashApiKey(token);
  const baseRow = {
    api_key_id: "key-1",
    tenant_id: "northstar",
    name: "Portal",
    key_prefix: token.slice(0, 16),
    scopes: ["attendance:read"],
    created_by_user_id: "user-hr",
    expires_at: null,
    revoked_at: null,
    last_used_at: new Date().toISOString(),
    tenant_name: "Northstar",
    timezone: "Asia/Manila",
    locale: "en-US",
    week_start: 1,
    currency: "PHP",
    settings: {},
    tenant_status: "active",
  };

  await assert.rejects(
    () => authenticateApiKey(token, { queryFn: async () => ({ rowCount: 0, rows: [] }) }),
    (err) => err.status === 401,
  );
  await assert.rejects(
    () =>
      authenticateApiKey(token, {
        queryFn: async () => ({
          rowCount: 1,
          rows: [{ ...baseRow, revoked_at: "2026-01-01T00:00:00Z" }],
        }),
      }),
    (err) => err.status === 401 && /revoked/i.test(err.detail),
  );
  await assert.rejects(
    () =>
      authenticateApiKey(token, {
        queryFn: async () => ({
          rowCount: 1,
          rows: [{ ...baseRow, expires_at: "2020-01-01T00:00:00Z" }],
        }),
      }),
    (err) => err.status === 401 && /expired/i.test(err.detail),
  );
  await assert.rejects(
    () =>
      authenticateApiKey(token, {
        queryFn: async () => ({
          rowCount: 1,
          rows: [{ ...baseRow, tenant_status: "suspended" }],
        }),
      }),
    (err) => err.status === 403 && /suspended/i.test(err.detail),
  );

  const queries = [];
  const auth = await authenticateApiKey(token, {
    queryFn: async (sql, params) => {
      queries.push({ sql, params });
      return { rowCount: 1, rows: [{ ...baseRow, last_used_at: null }] };
    },
  });
  assert.equal(queries[0].params[0], expectedHash);
  assert.equal(queries.length, 2);
  assert.equal(auth.tenant.tenant_id, "northstar");
  assert.equal(auth.integrationKey.api_key_id, "key-1");
});

test("integration auth middleware blocks cross-tenant overrides, missing scopes, and rate limits", async () => {
  clearIntegrationRateLimits();
  const previousMax = process.env.INTEGRATION_RATE_MAX;
  process.env.INTEGRATION_RATE_MAX = "3";

  try {
    const app = express();
    app.use(requestId);
    const token = `tlt_live_${"c".repeat(48)}`;
    const authMiddleware = createIntegrationAuth({
      authenticate: async (presented) => {
        if (presented !== token) {
          throw Object.assign(new Error("Invalid"), { status: 401, title: "Unauthorized" });
        }
        return {
          tenant: { tenant_id: "northstar", timezone: "Asia/Manila" },
          integrationKey: {
            api_key_id: "key-test",
            tenant_id: "northstar",
            scopes: ["attendance:read"],
          },
        };
      },
    });
    app.use("/api/v1/integrations/v1", authMiddleware, integrationRateLimit);
    app.get("/api/v1/integrations/v1/attendance/summaries", requireIntegrationScope("attendance:read"), (req, res) => {
      res.json({ tenant_id: req.tenantId });
    });
    app.get("/api/v1/integrations/v1/leave/balances", requireIntegrationScope("leave:read"), (_req, res) => {
      res.json({ ok: true });
    });
    app.use(problem);

    const crossTenant = await request(app)
      .get("/api/v1/integrations/v1/attendance/summaries")
      .set("Authorization", `Bearer ${token}`)
      .set("x-tenant-id", "other-org");
    assert.equal(crossTenant.status, 403);
    assert.equal(crossTenant.headers["cache-control"], "no-store");

    const okRes = await request(app)
      .get("/api/v1/integrations/v1/attendance/summaries")
      .set("Authorization", `Bearer ${token}`);
    assert.equal(okRes.status, 200);
    assert.equal(okRes.body.tenant_id, "northstar");

    const forbiddenScope = await request(app)
      .get("/api/v1/integrations/v1/leave/balances")
      .set("Authorization", `Bearer ${token}`);
    assert.equal(forbiddenScope.status, 403);

    const thirdOk = await request(app)
      .get("/api/v1/integrations/v1/attendance/summaries")
      .set("Authorization", `Bearer ${token}`);
    assert.equal(thirdOk.status, 200);

    const rateLimited = await request(app)
      .get("/api/v1/integrations/v1/attendance/summaries")
      .set("Authorization", `Bearer ${token}`);
    assert.equal(rateLimited.status, 429);
    assert.ok(rateLimited.headers["retry-after"]);
  } finally {
    clearIntegrationRateLimits();
    if (previousMax === undefined) delete process.env.INTEGRATION_RATE_MAX;
    else process.env.INTEGRATION_RATE_MAX = previousMax;
  }
});

test("parseIsoDate, parseDateRange, and parsePagination reject malformed inputs", () => {
  assert.equal(parseIsoDate("2026-02-28", "from"), "2026-02-28");
  assert.throws(() => parseIsoDate("2026-02-30", "from"), /valid calendar date/);
  assert.throws(() => parseIsoDate("2026/02/01", "from"), /YYYY-MM-DD/);
  assert.throws(
    () => parseDateRange({ from: "2026-05-10", to: "2026-05-01" }),
    /on or before/,
  );
  assert.deepEqual(parsePagination({ page: "2", page_size: "50" }), {
    page: 2,
    pageSize: 50,
    offset: 50,
  });
  assert.throws(() => parsePagination({ page: "0" }), /positive whole number/);
  assert.throws(() => parsePagination({ page_size: "500" }), /between 1 and 100/);
});
