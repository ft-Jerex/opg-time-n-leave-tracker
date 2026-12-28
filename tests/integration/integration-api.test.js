import "dotenv/config";
import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import * as XLSX from "xlsx";

const binaryParser = (response, callback) => {
  const chunks = [];
  response.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
  response.on("end", () => callback(null, Buffer.concat(chunks)));
};

const databaseUrl = process.env.TEST_DATABASE_URL;

test(
  "External Integration API enforces tenant isolation, idempotent clock punches, reports, and revocation",
  { skip: !databaseUrl },
  async () => {
    process.env.DATABASE_URL = databaseUrl;
    process.env.JWT_SECRET ||= "integration-jwt-secret-that-is-long-enough";
    process.env.CSRF_SECRET ||= "integration-csrf-secret-that-is-long-enough";
    const [{ createApp }, { pool }, { clearIntegrationRateLimits }] = await Promise.all([
      import("../../src/server/app.js"),
      import("../../src/server/config/database.js"),
      import("../../src/server/middleware/integration-auth.js"),
    ]);
    clearIntegrationRateLimits();
    const app = createApp();

    const hr = request.agent(app);
    const hrLogin = await hr.post("/api/v1/auth/login").send({
      email: "hr@dev.local",
      password: process.env.SEED_HR_PASSWORD || process.env.SEED_ADMIN_PASSWORD,
    });
    assert.equal(hrLogin.status, 200);
    const hrCsrf = hrLogin.body.csrf_token;

    const createdKey = await hr
      .post("/api/v1/hr/integrations/api-keys")
      .set("x-csrf-token", hrCsrf)
      .send({
        name: "External Portal Full Sync",
        scopes: ["employees:read", "attendance:read", "attendance:clock", "leave:read"],
        expires_in_days: 30,
      });
    assert.equal(createdKey.status, 201);
    assert.match(createdKey.body.api_key, /^tlt_live_/);
    const apiKey = createdKey.body.api_key;
    const apiKeyId = createdKey.body.key.api_key_id;

    const clockOnlyKey = await hr
      .post("/api/v1/hr/integrations/api-keys")
      .set("x-csrf-token", hrCsrf)
      .send({
        name: "Kiosk Clock Only",
        scopes: ["attendance:clock"],
      });
    assert.equal(clockOnlyKey.status, 201);

    const keyList = await hr.get("/api/v1/hr/integrations/api-keys");
    assert.equal(keyList.status, 200);
    assert.ok(keyList.body.items.some((item) => item.api_key_id === apiKeyId));
    assert.equal(
      keyList.body.items.some((item) => Object.prototype.hasOwnProperty.call(item, "key_hash")),
      false,
    );

    const org = await request(app)
      .get("/api/v1/integrations/v1/organization")
      .set("Authorization", `Bearer ${apiKey}`);
    assert.equal(org.status, 200);
    assert.equal(org.body.tenant_id, "northstar");
    assert.equal(org.headers["cache-control"], "no-store");

    const crossTenant = await request(app)
      .get("/api/v1/integrations/v1/organization")
      .set("Authorization", `Bearer ${apiKey}`)
      .set("x-tenant-id", "harbor");
    assert.equal(crossTenant.status, 403);

    const uniqueSuffix = Date.now();
    const testEmployeeNumber = `NS-INT-${uniqueSuffix}`;
    const testEmail = `ext-integration-${uniqueSuffix}@dev.local`;
    const createdDir = await hr
      .post("/api/v1/hr/directory")
      .set("x-csrf-token", hrCsrf)
      .send({
        employee_number: testEmployeeNumber,
        name: "External Sync Test Employee",
        job_id: "ns-coordinator",
        manager_id: "ns-alex",
        department_id: "ns-ops",
        location_id: "ns-manila",
        holiday_calendar_id: "ns-ph",
        work_schedule: { schedule_id: "ns-standard" },
        start_date: "2026-01-01",
        status: "active",
        account: {
          enabled: true,
          email: testEmail,
          password: "Integration-Test-Password-2026!",
          roles: ["Employee"],
        },
      });
    assert.equal(createdDir.status, 201);
    const testEmployeeId = createdDir.body.employee.employee_id;

    const employees = await request(app)
      .get(`/api/v1/integrations/v1/employees?employee_number=${encodeURIComponent(testEmployeeNumber)}`)
      .set("Authorization", `Bearer ${apiKey}`);
    assert.equal(employees.status, 200);
    assert.equal(employees.body.items.length, 1);
    assert.equal(employees.body.items[0].employee_id, testEmployeeId);

    const idempotencyKey = `punch-${uniqueSuffix}`;
    const clockInRes = await request(app)
      .post("/api/v1/integrations/v1/attendance/clock-in")
      .set("Authorization", `Bearer ${apiKey}`)
      .set("Idempotency-Key", idempotencyKey)
      .send({ email: testEmail, external_reference: "ext-kiosk-42" });
    assert.equal(clockInRes.status, 201);
    assert.equal(clockInRes.body.session.source, "external_api");
    assert.equal(clockInRes.body.session.status, "open");
    assert.equal(clockInRes.body.employee.employee_id, testEmployeeId);

    const replayedClockIn = await request(app)
      .post("/api/v1/integrations/v1/attendance/clock-in")
      .set("Authorization", `Bearer ${apiKey}`)
      .set("Idempotency-Key", idempotencyKey)
      .send({ email: testEmail, external_reference: "ext-kiosk-42" });
    assert.equal(replayedClockIn.status, 201);
    assert.equal(replayedClockIn.headers["idempotency-replayed"], "true");
    assert.equal(replayedClockIn.body.session.session_id, clockInRes.body.session.session_id);

    const conflictingIdempotency = await request(app)
      .post("/api/v1/integrations/v1/attendance/clock-in")
      .set("Authorization", `Bearer ${apiKey}`)
      .set("Idempotency-Key", idempotencyKey)
      .send({ employee_number: "NS-0001" });
    assert.equal(conflictingIdempotency.status, 422);

    const duplicateClockIn = await request(app)
      .post("/api/v1/integrations/v1/attendance/clock-in")
      .set("Authorization", `Bearer ${apiKey}`)
      .send({ employee_number: testEmployeeNumber });
    assert.equal(duplicateClockIn.status, 409);
    assert.equal(duplicateClockIn.body.open_session.session_id, clockInRes.body.session.session_id);

    const liveStatus = await request(app)
      .get(`/api/v1/integrations/v1/attendance/status?employee_number=${encodeURIComponent(testEmployeeNumber)}`)
      .set("Authorization", `Bearer ${clockOnlyKey.body.api_key}`);
    assert.equal(liveStatus.status, 200);
    assert.equal(liveStatus.body.is_clocked_in, true);

    const scopeBlocked = await request(app)
      .get("/api/v1/integrations/v1/reports/leave-taken")
      .set("Authorization", `Bearer ${clockOnlyKey.body.api_key}`);
    assert.equal(scopeBlocked.status, 403);

    const clockOutRes = await request(app)
      .post("/api/v1/integrations/v1/attendance/clock-out")
      .set("Authorization", `Bearer ${apiKey}`)
      .set("Idempotency-Key", `out-${idempotencyKey}`)
      .send({ employee_number: testEmployeeNumber, external_reference: "ext-kiosk-42" });
    assert.equal(clockOutRes.status, 200);
    assert.equal(clockOutRes.body.session.status, "closed");
    assert.equal(clockOutRes.body.session.session_id, clockInRes.body.session.session_id);
    assert.ok(clockOutRes.body.daily_summary);

    const extAudit = await pool.query(
      "SELECT actor_role, action, metadata FROM audit_events WHERE tenant_id='northstar' AND target_id=$1 ORDER BY occurred_at ASC",
      [clockInRes.body.session.session_id],
    );
    assert.deepEqual(
      extAudit.rows.map((row) => [row.actor_role, row.action, row.metadata.external_reference]),
      [
        ["external_integration", "external_clock_in", "ext-kiosk-42"],
        ["external_integration", "external_clock_out", "ext-kiosk-42"],
      ],
    );

    const sheetJson = await request(app)
      .get("/api/v1/integrations/v1/attendance/timesheet?month=2026-09")
      .set("Authorization", `Bearer ${apiKey}`);
    assert.equal(sheetJson.status, 200);
    assert.equal(sheetJson.body.month, "2026-09");
    assert.ok(Array.isArray(sheetJson.body.dates));
    assert.ok(sheetJson.body.items.length > 0);
    assert.equal(typeof sheetJson.body.items[0].total_worked_mins, "number");

    const sheetCsv = await request(app)
      .get("/api/v1/integrations/v1/attendance/timesheet.csv?month=2026-09")
      .set("Authorization", `Bearer ${apiKey}`);
    assert.equal(sheetCsv.status, 200);
    assert.match(sheetCsv.text, /^employee_number,employee_id,employee_name,/);

    const sheetXls = await request(app)
      .get("/api/v1/integrations/v1/attendance/timesheet.xls?month=2026-09")
      .set("Authorization", `Bearer ${apiKey}`)
      .buffer(true)
      .parse(binaryParser);
    assert.equal(sheetXls.status, 200);
    const workbook = XLSX.read(sheetXls.body, { type: "buffer" });
    assert.deepEqual(workbook.SheetNames, ["Monthly Time Logs_Hours_1", "Monthly Time Logs_Decimal_2"]);

    const sessions = await request(app)
      .get(`/api/v1/integrations/v1/attendance/sessions?employee_number=${encodeURIComponent(testEmployeeNumber)}`)
      .set("Authorization", `Bearer ${apiKey}`);
    assert.equal(sessions.status, 200);
    assert.ok(sessions.body.items.some((row) => row.session_id === clockInRes.body.session.session_id));

    const summaries = await request(app)
      .get("/api/v1/integrations/v1/attendance/summaries?from=2026-09-01&to=2026-09-30")
      .set("Authorization", `Bearer ${apiKey}`);
    assert.equal(summaries.status, 200);

    const payroll = await request(app)
      .get("/api/v1/integrations/v1/reports/payroll-timesheet?from=2026-09-01&to=2026-09-30")
      .set("Authorization", `Bearer ${apiKey}`);
    assert.equal(payroll.status, 200);
    assert.equal(payroll.body.preset, "payroll-timesheet");

    const leaveTaken = await request(app)
      .get("/api/v1/integrations/v1/reports/leave-taken?from=2026-07-01&to=2026-07-31")
      .set("Authorization", `Bearer ${apiKey}`);
    assert.equal(leaveTaken.status, 200);
    assert.equal(leaveTaken.body.preset, "leave-taken");

    const leaveBalances = await request(app)
      .get(`/api/v1/integrations/v1/leave/balances?employee_number=${encodeURIComponent(testEmployeeNumber)}`)
      .set("Authorization", `Bearer ${apiKey}`);
    assert.equal(leaveBalances.status, 200);
    assert.ok(leaveBalances.body.items.length > 0);

    const leaveRequests = await request(app)
      .get("/api/v1/integrations/v1/leave/requests?status=approved")
      .set("Authorization", `Bearer ${apiKey}`);
    assert.equal(leaveRequests.status, 200);

    const revoked = await hr
      .post(`/api/v1/hr/integrations/api-keys/${apiKeyId}/revoke`)
      .set("x-csrf-token", hrCsrf)
      .send({});
    assert.equal(revoked.status, 200);
    assert.equal(revoked.body.status, "revoked");

    const afterRevoke = await request(app)
      .get("/api/v1/integrations/v1/organization")
      .set("Authorization", `Bearer ${apiKey}`);
    assert.equal(afterRevoke.status, 401);
  },
);
