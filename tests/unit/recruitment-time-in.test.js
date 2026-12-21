import test from "node:test";
import assert from "node:assert/strict";
import { buildRecruitmentTimeInMonth, parseRecruitmentMonth } from "../../src/server/services/recruitment-time-in-service.js";
import express from "express";
import request from "supertest";
import { recruitmentTimeInRoutes } from "../../src/server/routes/recruitment-time-in-routes.js";

test("time-in month accepts only bounded YYYY-MM values", () => {
  assert.equal(parseRecruitmentMonth("2026-12"), "2026-12");
  for (const invalid of ["2026-13", "2026-1", "2026-12-01", "2100-01", "1900-01", "../2026-12"])
    assert.throws(() => parseRecruitmentMonth(invalid));
});

test("clock-in wins over approved leave and below-standard hours still mean present", () => {
  const result = buildRecruitmentTimeInMonth({
    month: "2026-12", today: "2026-12-05", timezone: "Asia/Manila",
    employees: [{ employee_id: "e1", name: "Ada Example", start_date: "2026-01-01", holiday_calendar_id: "hc1" }],
    clockIns: [{ employee_id: "e1", local_date: "2026-12-01" }],
    leaves: [{ employee_id: "e1", start_date: "2026-12-01", end_date: "2026-12-02", partial_day: "none", chargeable_amount: 2 }],
    holidays: [{ holiday_calendar_id: "hc1", local_date: "2026-12-03" }],
  });
  assert.equal(result.days.find((day) => day.date === "2026-12-01").present[0].id, "e1");
  assert.equal(result.days.find((day) => day.date === "2026-12-02").onLeave[0].id, "e1");
  assert.equal(result.days.find((day) => day.date === "2026-12-03").absent.length, 0);
  assert.equal(result.days.find((day) => day.date === "2026-12-04").absent[0].id, "e1");
  assert.equal(result.days.find((day) => day.date === "2026-12-05").absent.length, 0);
  assert.equal(result.days.find((day) => day.date === "2026-12-07").absent.length, 0);
  assert.equal(result.leaveDays[0].days, 2);
});

test("leave chart counts a half day as half and ignores weekend and other employee holidays", () => {
  const result = buildRecruitmentTimeInMonth({
    month: "2026-12", today: "2026-12-10", timezone: "Asia/Manila",
    employees: [{ employee_id: "e1", name: "Ada Example", start_date: "2026-01-01", holiday_calendar_id: "hc1" }],
    clockIns: [],
    leaves: [{ employee_id: "e1", start_date: "2026-12-04", end_date: "2026-12-07", partial_day: "start_half", chargeable_amount: 1.5 }],
    holidays: [],
  });
  assert.equal(result.leaveDays[0].days, 1.5);
  assert.equal(result.days.find((day) => day.date === "2026-12-05").onLeave.length, 0);
});

test("server feed requires its dedicated secret and accepts only a month", async () => {
  const app = express();
  const secret = "local-test-secret-longer-than-32-characters";
  const calls = [];
  recruitmentTimeInRoutes(app, { secret, readMonth: async (month) => { calls.push(month); return { month }; } });
  const path = "/api/v1/integrations/recruitment-time-in?month=2026-12";
  assert.equal((await request(app).get(path)).status, 401);
  assert.equal((await request(app).get(path).set("Authorization", "Bearer wrong-secret-longer-than-32-characters")).status, 401);
  assert.equal((await request(app).get(`${path}&tenant=other`).set("Authorization", `Bearer ${secret}`)).status, 400);
  const valid = await request(app).get(path).set("Authorization", `Bearer ${secret}`);
  assert.equal(valid.status, 200);
  assert.equal(valid.headers["cache-control"], "no-store");
  assert.deepEqual(calls, ["2026-12"]);
});
