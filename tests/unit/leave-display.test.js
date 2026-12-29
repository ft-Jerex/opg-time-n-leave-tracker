import test from "node:test";
import assert from "node:assert/strict";
import {
  formatLeaveAmount,
  formatTeamLeaveDuration,
  hasLeavePeriodEnded,
  partialLeaveCharge,
} from "../../src/client/lib/leave.js";

test("leave amounts display with exactly two decimal places", () => {
  assert.equal(formatLeaveAmount(2.333333), "2.33");
  assert.equal(formatLeaveAmount("28"), "28.00");
  assert.equal(formatLeaveAmount(-1.5), "-1.50");
});

test("day-based hourly leave charges 0.11 credits per hour", () => {
  assert.equal(partialLeaveCharge(60, "days"), 0.11);
  assert.equal(partialLeaveCharge(180, "days"), 0.33);
  assert.equal(partialLeaveCharge(90, "days"), 0.17);
});

test("hour-unit leave balances continue charging actual hours", () => {
  assert.equal(partialLeaveCharge(90, "hours"), 1.5);
});

test("full-day leave remains cancellable through its end date", () => {
  const leave = { end_date: "2026-11-12", partial_day: "none" };
  assert.equal(
    hasLeavePeriodEnded(leave, "Asia/Manila", new Date("2026-11-12T15:59:59Z")),
    false,
  );
  assert.equal(
    hasLeavePeriodEnded(leave, "Asia/Manila", new Date("2026-11-12T16:00:00Z")),
    true,
  );
});

test("custom-hour leave becomes non-cancellable after its end time", () => {
  const leave = {
    end_date: "2026-11-12",
    partial_day: "custom_hours",
    partial_end_time: "10:00:00",
  };
  assert.equal(
    hasLeavePeriodEnded(leave, "Asia/Manila", new Date("2026-11-12T02:00:00Z")),
    false,
  );
  assert.equal(
    hasLeavePeriodEnded(leave, "Asia/Manila", new Date("2026-11-12T02:00:01Z")),
    true,
  );
});

test("invalid leave amounts display as unavailable", () => {
  assert.equal(formatLeaveAmount(undefined), "—");
});

test("team leave duration formats full-day, half-day, and custom-hour leaves", () => {
  const fullDay = formatTeamLeaveDuration({
    start_date: "2026-12-10",
    end_date: "2026-12-10",
    partial_day: "none",
    chargeable_amount: 1,
    standard_daily_mins: 480,
    leave_unit: "days",
  });
  assert.equal(fullDay.mode, "full_day");
  assert.equal(fullDay.modeLabel, "Full day");
  assert.equal(fullDay.hoursText, "8 hrs");
  assert.equal(fullDay.shortBadge, "Full · 8 hrs");
  assert.equal(fullDay.summary, "Full day · 8 hrs (1.00 day)");

  const halfDay = formatTeamLeaveDuration({
    start_date: "2026-12-10",
    end_date: "2026-12-10",
    partial_day: "start_half",
    chargeable_amount: 0.5,
    standard_daily_mins: 480,
    leave_unit: "days",
  });
  assert.equal(halfDay.mode, "half_day");
  assert.equal(halfDay.modeLabel, "Half day");
  assert.equal(halfDay.hoursText, "4 hrs");
  assert.equal(halfDay.shortBadge, "Half · 4 hrs");
  assert.equal(halfDay.summary, "Half day · 4 hrs (0.50 days)");

  const multiDayHalf = formatTeamLeaveDuration({
    start_date: "2026-12-10",
    end_date: "2026-12-11",
    partial_day: "end_half",
    chargeable_amount: 1.5,
    standard_daily_mins: 480,
    leave_unit: "days",
  });
  assert.equal(multiDayHalf.mode, "half_day");
  assert.equal(multiDayHalf.modeLabel, "Half-day period");
  assert.equal(multiDayHalf.hoursText, "12 hrs");
  assert.equal(multiDayHalf.summary, "Half-day period · 12 hrs (1.50 days)");

  const customHours = formatTeamLeaveDuration({
    start_date: "2026-12-10",
    end_date: "2026-12-10",
    partial_day: "custom_hours",
    partial_start_time: "09:00:00",
    partial_end_time: "11:00:00",
    partial_minutes: 120,
    chargeable_amount: 0.22,
    standard_daily_mins: 480,
    leave_unit: "days",
  });
  assert.equal(customHours.mode, "custom_hours");
  assert.equal(customHours.modeLabel, "Custom hours");
  assert.equal(customHours.hoursText, "2 hrs");
  assert.equal(customHours.timeWindow, "9:00 AM – 11:00 AM");
  assert.equal(customHours.summary, "Custom hours · 2 hrs (9:00 AM – 11:00 AM)");
});
