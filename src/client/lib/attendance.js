export const completedRecordedSeconds = ({
  summaryMinutes,
  closedSessionSeconds,
  standardDailyMins,
  isOvertimeEligible,
}) => {
  const seconds = Math.max(
    Math.max(0, Number(summaryMinutes) || 0) * 60,
    Math.max(0, Number(closedSessionSeconds) || 0),
  );
  if (isOvertimeEligible || standardDailyMins === null || standardDailyMins === undefined)
    return seconds;
  const limitSeconds = Math.max(0, Number(standardDailyMins) || 0) * 60;
  return Math.min(seconds, limitSeconds);
};

export const shouldConfirmEarlyClockOut = (workedSeconds, dailyLimitMins) =>
  Number.isFinite(dailyLimitMins) && workedSeconds < dailyLimitMins * 60;

export const weeklyCompletedSeconds = ({
  dates,
  summaries,
  employeeId,
  standardDailyMins,
  isOvertimeEligible,
}) => {
  const minutesByDate = new Map();
  for (const row of summaries || []) {
    if (row.employee_id !== employeeId || !dates.includes(row.local_date)) continue;
    minutesByDate.set(
      row.local_date,
      Math.max(minutesByDate.get(row.local_date) || 0, Number(row.worked_mins) || 0),
    );
  }
  const days = dates.map((localDate) => ({
    localDate,
    seconds: completedRecordedSeconds({
      summaryMinutes: minutesByDate.get(localDate) || 0,
      closedSessionSeconds: 0,
      standardDailyMins,
      isOvertimeEligible,
    }),
  }));
  return {
    days,
    totalSeconds: days.reduce((sum, day) => sum + day.seconds, 0),
  };
};

export const employeePresence = ({ employeeId, sessions, leaveRequests, localDate }) => {
  const onLeave = (leaveRequests || []).some(
    (item) =>
      item.employee_id === employeeId &&
      item.status === "approved" &&
      item.start_date <= localDate &&
      item.end_date >= localDate,
  );
  if (onLeave) return "on_leave";
  return (sessions || []).some(
    (item) => item.employee_id === employeeId && item.status === "open",
  )
    ? "clocked_in"
    : "clocked_out";
};

/**
 * Returns active employees visible in Who's in, always including the signed-in viewer.
 */
export const whosInEmployees = (employees, user) => {
  const isHrScope = Boolean(user?.capabilities?.includes("users:write"));
  const viewerId = user?.employee_id;
  return (employees || []).filter((item) => {
    if (item?.status !== "active") return false;
    if (isHrScope) return true;
    return item.employee_id === viewerId || item.manager_id === viewerId;
  });
};
