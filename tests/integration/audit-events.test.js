import "dotenv/config";
import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";

test("audit list and CSV share complete tenant-scoped filters", { skip: !process.env.TEST_DATABASE_URL }, async (t) => {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  process.env.JWT_SECRET ||= "integration-jwt-secret-that-is-long-enough";
  process.env.CSRF_SECRET ||= "integration-csrf-secret-that-is-long-enough";
  const [{ createApp }, { pool }] = await Promise.all([
    import("../../src/server/app.js"),
    import("../../src/server/config/database.js"),
  ]);
  const prefix = `audit-regression-${Date.now()}-`;
  const marker = `${prefix}batch`;
  t.after(async () => {
    await pool.query("DELETE FROM audit_events WHERE event_id LIKE $1", [`${prefix}%`]);
    await pool.end();
  });
  await pool.query(
    `INSERT INTO audit_events(event_id,tenant_id,actor_user_id,actor_role,action,target_type,target_id,occurred_at,reason,metadata)
     SELECT $1 || n,'northstar','usr-hr','hr_manager','auditregression','Employee','ns-morgan',
            '2026-09-30T16:30:00Z'::timestamptz + n * interval '1 minute',$2,'{}'::jsonb
       FROM generate_series(1,525) AS n`,
    [prefix, marker],
  );
  const app = createApp();
  const hr = request.agent(app);
  const login = await hr.post("/api/v1/auth/login").send({ email: "hr@dev.local", password: process.env.SEED_HR_PASSWORD });
  assert.equal(login.status, 200);

  await t.test("newest page includes records beyond the generic 100-row limit", async () => {
    const response = await hr.get(`/api/v1/audit-events?q=${encodeURIComponent(marker)}&page=1&page_size=25`);
    assert.equal(response.status, 200);
    assert.equal(response.body.total, 525);
    assert.equal(response.body.items.length, 25);
    assert.equal(response.body.items[0].event_id, `${prefix}525`);
    assert.equal(response.body.items[0].actor_role, "hr_manager");
    assert.equal(response.body.page_count, 21);
    assert.ok(response.body.facets.actions.includes("auditregression"));
    const last = await hr.get(`/api/v1/audit-events?q=${encodeURIComponent(marker)}&page=21&page_size=25`);
    assert.equal(last.body.items.at(-1).event_id, `${prefix}1`);
  });

  await t.test("resolved names and literal wildcard search match CSV", async () => {
    const byName = await hr.get("/api/v1/audit-events?q=Morgan%20Santos&action=auditregression");
    assert.equal(byName.body.total, 525);
    assert.equal(byName.body.items[0].target_name, "Morgan Santos");
    const csv = await hr.get("/api/v1/audit-events/export.csv?q=Morgan%20Santos&action=auditregression");
    assert.equal(csv.status, 200);
    assert.equal(csv.text.trim().split("\n").length, 526);
    const exportedIds = csv.text.trim().split("\n").slice(1).map((line) => line.split(",")[0]);
    assert.equal(new Set(exportedIds).size, 525);
    assert.equal(exportedIds[0], `${prefix}525`);
    assert.equal(exportedIds.at(-1), `${prefix}1`);
    for (const q of ["%", "_"]) {
      const list = await hr.get(`/api/v1/audit-events?q=${encodeURIComponent(q)}&action=auditregression`);
      const exportResult = await hr.get(`/api/v1/audit-events/export.csv?q=${encodeURIComponent(q)}&action=auditregression`);
      assert.equal(list.body.total, 0);
      assert.equal(exportResult.text.trim().split("\n").length, 1);
    }
  });

  await t.test("tenant target names are searchable in the tab and CSV", async () => {
    const query = "q=Northstar%20Civic%20Services&action=seed_initialized";
    const list = await hr.get(`/api/v1/audit-events?${query}`);
    const csv = await hr.get(`/api/v1/audit-events/export.csv?${query}`);
    assert.equal(list.body.total, 1);
    assert.equal(list.body.items[0].target_name, "Northstar Civic Services");
    assert.match(csv.text, /Northstar Civic Services/);
  });

  await t.test("tenant-local date boundaries agree for list and CSV", async () => {
    const params = `q=${encodeURIComponent(marker)}&from=2026-10-01&to=2026-10-01`;
    const list = await hr.get(`/api/v1/audit-events?${params}`);
    const csv = await hr.get(`/api/v1/audit-events/export.csv?${params}`);
    assert.equal(list.body.total, 525);
    assert.equal(csv.text.trim().split("\n").length, 526);
    const previous = await hr.get(`/api/v1/audit-events?${params.replaceAll("2026-10-01", "2026-09-30")}`);
    assert.equal(previous.body.total, 0);
  });

  await t.test("invalid date and range return 422 on both endpoints", async () => {
    for (const suffix of ["from=not-a-date", "from=2026-02-30", "from=2026-10-02&to=2026-10-01"]) {
      assert.equal((await hr.get(`/api/v1/audit-events?${suffix}`)).status, 422);
      assert.equal((await hr.get(`/api/v1/audit-events/export.csv?${suffix}`)).status, 422);
    }
  });

  await t.test("employees and cross-tenant headers cannot read audit data", async () => {
    const employee = request.agent(app);
    await employee.post("/api/v1/auth/login").send({ email: "user@dev.local", password: process.env.SEED_USER_PASSWORD });
    assert.equal((await employee.get("/api/v1/audit-events")).status, 403);
    assert.equal((await employee.get("/api/v1/audit-events/export.csv")).status, 403);
    assert.equal((await hr.get("/api/v1/audit-events").set("x-tenant-id", "harbor")).status, 403);
  });

  await t.test("platform administrator in tenant context can read the Audit tab", async () => {
    const admin = request.agent(app);
    const login = await admin.post("/api/v1/auth/login").send({ email: "admin@dev.local", password: process.env.SEED_ADMIN_PASSWORD });
    assert.equal(login.status, 200);
    assert.equal((await admin.get("/api/v1/audit-events")).status, 403);
    const context = await admin.post("/api/v1/auth/context").set("x-csrf-token", login.body.csrf_token).send({ tenant_id: "northstar" });
    assert.equal(context.status, 200);
    const list = await admin.get("/api/v1/audit-events?page=1&page_size=25");
    assert.equal(list.status, 200, list.body.detail);
    await pool.query(
      `INSERT INTO audit_events(event_id,tenant_id,actor_user_id,actor_role,action,target_type,target_id,occurred_at,reason,metadata)
       VALUES ($1,'harbor','usr-harbor','employee','harborcheck','Employee','hb-rina','2026-10-01T00:00:00Z',$2,'{}'::jsonb)`,
      [`${prefix}harbor`, marker],
    );
    const harborContext = await admin.post("/api/v1/auth/context").set("x-csrf-token", context.body.csrf_token).send({ tenant_id: "harbor" });
    assert.equal(harborContext.status, 200);
    const harborList = await admin.get(`/api/v1/audit-events?q=${encodeURIComponent(marker)}`);
    assert.equal(harborList.status, 200, harborList.body.detail);
    assert.deepEqual(harborList.body.items.map(({ tenant_id }) => tenant_id), ["harbor"]);
    const harborCsv = await admin.get(`/api/v1/audit-events/export.csv?q=${encodeURIComponent(marker)}`);
    assert.equal(harborCsv.status, 200);
    assert.match(harborCsv.text, /hb-rina/);
    assert.equal(harborCsv.text.trim().split("\n").length, 2);
  });

  await t.test("tenant and event time have a matching audit index", async () => {
    const indexes = await pool.query("SELECT indexdef FROM pg_indexes WHERE schemaname=current_schema() AND tablename='audit_events'");
    assert.ok(indexes.rows.some(({ indexdef }) => /\(tenant_id, occurred_at DESC, event_id\)/.test(indexdef)));
  });
});
