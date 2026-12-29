import test from "node:test";
import assert from "node:assert/strict";
import { list } from "../../src/server/models/resource-model.js";

const listingClient = (row) => {
  const statements = [];
  const paramsList = [];
  return {
    statements,
    paramsList,
    async query(sql, params) {
      statements.push(sql);
      paramsList.push(params);
      if (sql.includes("information_schema.columns"))
        return { rowCount: 1, rows: [{ present: 1 }] };
      return { rowCount: 1, rows: [{ ...row, __total_count: "1" }] };
    },
  };
};

test("attendance summaries load newest dates first so fresh overrides stay visible", async () => {
  const client = listingClient({ summary_id: "summary-1" });
  await list(client, "attendance-summaries", "tenant-1");
  assert.match(client.statements.at(-1), /ORDER BY "local_date" DESC/);
});

test("attendance sessions load newest clock-ins first so fresh punches stay visible", async () => {
  const client = listingClient({ session_id: "session-1" });
  await list(client, "attendance-sessions", "tenant-1");
  assert.match(client.statements.at(-1), /ORDER BY "clock_in_at" DESC/);
});

test("attendance sessions apply tenant-timezone from/to date filters on clock_in_at", async () => {
  const client = listingClient({ session_id: "session-1" });
  await list(client, "attendance-sessions", "tenant-1", {
    from: "2026-12-01",
    to: "2026-12-07",
  });
  const sql = client.statements.at(-1);
  const params = client.paramsList.at(-1);
  assert.match(sql, /"clock_in_at" >= \(\$2::date AT TIME ZONE \(SELECT timezone FROM tenants WHERE tenant_id = \$1\)\)/);
  assert.match(sql, /"clock_in_at" < \(\(\$3::date \+ 1\)::date AT TIME ZONE \(SELECT timezone FROM tenants WHERE tenant_id = \$1\)\)/);
  assert.equal(params[1], "2026-12-01");
  assert.equal(params[2], "2026-12-07");
});

test("attendance sessions reject invalid from/to date formats", async () => {
  const client = listingClient({ session_id: "session-1" });
  await assert.rejects(
    () => list(client, "attendance-sessions", "tenant-1", { from: "12/01/2026" }),
    (err) => err?.status === 422 && /YYYY-MM-DD/.test(err.message),
  );
});
