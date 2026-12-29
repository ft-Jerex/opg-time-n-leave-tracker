const leaveAmountFormatter = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export {
  DAY_LEAVE_CREDITS_PER_HOUR,
  hasLeavePeriodEnded,
  partialLeaveCharge,
} from "../../shared/leave.js";

export const formatLeaveAmount = (value) => {
  const amount = Number(value);
  return Number.isFinite(amount) ? leaveAmountFormatter.format(amount) : "—";
};

const formatTimeShort = (value) => {
  const match = String(value || "").match(/^(\d{1,2}):(\d{2})/);
  if (!match) return "";
  const hours = Number(match[1]);
  const minutes = match[2];
  const period = hours >= 12 ? "PM" : "AM";
  const hour12 = hours % 12 || 12;
  return `${hour12}:${minutes} ${period}`;
};

const clockMinutesBetween = (start, end) => {
  const s = String(start || "").match(/^(\d{1,2}):(\d{2})/);
  const e = String(end || "").match(/^(\d{1,2}):(\d{2})/);
  if (!s || !e) return 0;
  return (Number(e[1]) * 60 + Number(e[2])) - (Number(s[1]) * 60 + Number(s[2]));
};

export const formatMinutesAsHours = (totalMinutes) => {
  const mins = Math.max(0, Math.round(Number(totalMinutes) || 0));
  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  if (rem === 0) return `${hours} ${hours === 1 ? "hr" : "hrs"}`;
  if (hours === 0) return `${rem} mins`;
  return `${hours}h ${String(rem).padStart(2, "0")}m`;
};

const fallbackWeekdaysCount = (startDate, endDate, holidays = []) => {
  if (!startDate || !endDate || endDate < startDate) return 0;
  const holidayDates = new Set(
    (holidays || []).filter((item) => item?.status === "active").map((item) => item.local_date),
  );
  let count = 0;
  const cursor = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  let guard = 0;
  while (cursor <= end && guard < 366) {
    const day = cursor.getUTCDay();
    const iso = cursor.toISOString().slice(0, 10);
    if (day !== 0 && day !== 6 && !holidayDates.has(iso)) count += 1;
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    guard += 1;
  }
  return count;
};

/**
 * Formats a leave request's schedule mode (Full day, Half day, or Custom hours)
 * along with its equivalent hours and chargeable amount for Team Leave Calendar views.
 */
export const formatTeamLeaveDuration = (item, holidays = []) => {
  const dailyMins = Number(item?.standard_daily_mins) > 0 ? Number(item.standard_daily_mins) : 480;
  const partialDay = item?.partial_day || "none";
  const unit = item?.leave_unit === "hours" ? "hours" : "days";

  if (partialDay === "custom_hours") {
    const minsFromField = Number(item?.partial_minutes);
    const minsFromClock = clockMinutesBetween(item?.partial_start_time, item?.partial_end_time);
    const amount = Number(item?.chargeable_amount);
    const mins =
      minsFromField > 0
        ? minsFromField
        : minsFromClock > 0
          ? minsFromClock
          : Number.isFinite(amount) && amount > 0
            ? unit === "hours"
              ? Math.round(amount * 60)
              : Math.round((amount / 0.11) * 60)
            : 0;
    const hoursText = formatMinutesAsHours(mins);
    const startLabel = formatTimeShort(item?.partial_start_time);
    const endLabel = formatTimeShort(item?.partial_end_time);
    const timeWindow = startLabel && endLabel ? `${startLabel} – ${endLabel}` : "";
    return {
      mode: "custom_hours",
      modeLabel: "Custom hours",
      hoursText,
      timeWindow,
      shortBadge: hoursText,
      summary: timeWindow
        ? `Custom hours · ${hoursText} (${timeWindow})`
        : `Custom hours · ${hoursText}`,
    };
  }

  const rawDays =
    item?.chargeable_amount !== undefined && item?.chargeable_amount !== null
      ? Number(item.chargeable_amount)
      : fallbackWeekdaysCount(item?.start_date, item?.end_date, holidays);

  if (unit === "hours") {
    const mins = Math.round(Math.max(0, rawDays) * 60);
    const hoursText = formatMinutesAsHours(mins);
    const isFullDay = mins === dailyMins && item?.start_date === item?.end_date;
    const isHalfDay = Math.abs(mins - dailyMins / 2) <= 1 && item?.start_date === item?.end_date;
    const modeLabel = isFullDay ? "Full day" : isHalfDay ? "Half day" : "Hourly leave";
    return {
      mode: isHalfDay ? "half_day" : isFullDay ? "full_day" : "hours",
      modeLabel,
      hoursText,
      timeWindow: "",
      shortBadge: isHalfDay ? `Half · ${hoursText}` : hoursText,
      summary: `${modeLabel} · ${hoursText}`,
    };
  }

  const days = Math.max(0, Number.isFinite(rawDays) ? rawDays : 0);
  const mins = Math.round(days * dailyMins);
  const hoursText = formatMinutesAsHours(mins);
  const dayUnit = days === 1 ? "day" : "days";
  const daysText = `${formatLeaveAmount(days)} ${dayUnit}`;

  if (partialDay === "start_half" || partialDay === "end_half" || days === 0.5) {
    const isSingleHalf = days <= 0.5 || item?.start_date === item?.end_date;
    const modeLabel = isSingleHalf ? "Half day" : "Half-day period";
    return {
      mode: "half_day",
      modeLabel,
      hoursText,
      timeWindow: "",
      shortBadge: isSingleHalf ? `Half · ${hoursText}` : `${daysText} · ${hoursText}`,
      summary: `${modeLabel} · ${hoursText} (${daysText})`,
    };
  }

  const modeLabel = days === 1 ? "Full day" : Number.isInteger(days) ? "Full days" : "Leave period";
  return {
    mode: "full_day",
    modeLabel,
    hoursText,
    timeWindow: "",
    shortBadge: days === 1 ? `Full · ${hoursText}` : `${days}d · ${hoursText}`,
    summary: `${modeLabel} · ${hoursText} (${daysText})`,
  };
};
