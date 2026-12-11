import { pool } from "../config/database.js";

const tenantId = "opg-ta";
const datePattern = /^\d{4}-\d{2}-\d{2}$/;

export function parseRecruitmentMonth(value) {
  if (typeof value !== "string" || !/^(?:202[1-9]|203[0-5])-(?:0[1-9]|1[0-2])$/.test(value))
    throw new Error("Invalid month");
  return value;
}

function datesInMonth(month) {
  const [year, number] = month.split("-").map(Number);
  const length = new Date(Date.UTC(year, number, 0)).getUTCDate();
  return Array.from({ length }, (_, index) => `${month}-${String(index + 1).padStart(2, "0")}`);
}

function workday(date) {
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  return weekday !== 0 && weekday !== 6;
}

function leaveWeight(leave, date) {
  if (leave.partial_day === "start_half" && date === leave.start_date) return 0.5;
  if (leave.partial_day === "end_half" && date === leave.end_date) return 0.5;
  if (leave.partial_day === "custom_hours") {
    const minutes = Number(leave.partial_minutes);
    const daily = Number(leave.standard_daily_mins);
    return minutes > 0 && daily > 0 ? Math.min(1, Math.round(minutes / daily * 100) / 100) : 0;
  }
  return 1;
}

export function buildRecruitmentTimeInMonth({ month, today, timezone, employees, clockIns, leaves, holidays }) {
  parseRecruitmentMonth(month);
  if (!datePattern.test(today) || typeof timezone !== "string" || !timezone ||
      !Array.isArray(employees) || employees.length > 500 ||
      !Array.isArray(clockIns) || clockIns.length > 10000 ||
      !Array.isArray(leaves) || leaves.length > 3000 ||
      !Array.isArray(holidays) || holidays.length > 3000)
    throw new Error("Invalid tracker response");
  const people = employees.map((employee) => {
    if (typeof employee.employee_id !== "string" || !employee.employee_id || employee.employee_id.length > 100 ||
        typeof employee.name !== "string" || !employee.name.trim() || employee.name.length > 120 ||
        /[\u0000-\u001f\u007f]/.test(employee.name) || !datePattern.test(employee.start_date) ||
        typeof employee.holiday_calendar_id !== "string") throw new Error("Invalid tracker response");
    return { id: employee.employee_id, name: employee.name };
  });
  const personIds = new Set(people.map((person) => person.id));
  if (personIds.size !== people.length) throw new Error("Invalid tracker response");
  const clocked = new Set(clockIns.map((row) => {
    if (!personIds.has(row.employee_id) || !datePattern.test(row.local_date)) throw new Error("Invalid tracker response");
    return `${row.employee_id}\0${row.local_date}`;
  }));
  const holidayKeys = new Set(holidays.map((row) => {
    if (typeof row.holiday_calendar_id !== "string" || !datePattern.test(row.local_date)) throw new Error("Invalid tracker response");
    return `${row.holiday_calendar_id}\0${row.local_date}`;
  }));
  for (const leave of leaves) {
    if (!personIds.has(leave.employee_id) || !datePattern.test(leave.start_date) ||
        !datePattern.test(leave.end_date) || leave.start_date > leave.end_date ||
        !["none", "start_half", "end_half", "custom_hours"].includes(leave.partial_day))
      throw new Error("Invalid tracker response");
  }
  const leavesByEmployee = new Map(people.map((person) => [person.id, []]));
  for (const leave of leaves) leavesByEmployee.get(leave.employee_id).push(leave);
  const leaveDays = people.map((person) => ({ ...person, days: 0 }));
  const days = datesInMonth(month).map((date) => {
    const day = { date, present: [], onLeave: [], absent: [] };
    for (let index = 0; index < employees.length; index += 1) {
      const employee = employees[index];
      const person = people[index];
      if (date < employee.start_date) continue;
      const isWorkday = workday(date) && !holidayKeys.has(`${employee.holiday_calendar_id}\0${date}`);
      const approved = isWorkday ? leavesByEmployee.get(person.id).filter((leave) =>
        leave.start_date <= date && leave.end_date >= date) : [];
      if (approved.length) leaveDays[index].days += Math.max(...approved.map((leave) => leaveWeight(leave, date)));
      if (clocked.has(`${person.id}\0${date}`)) day.present.push(person);
      else if (approved.length) day.onLeave.push(person);
      else if (isWorkday && date < today) day.absent.push(person);
    }
    return day;
  });
  leaveDays.sort((a, b) => b.days - a.days || a.name.localeCompare(b.name));
  return { month, timezone, today, checkedAt: new Date().toISOString(), days, leaveDays };
}

export async function readRecruitmentTimeInMonth(month) {
  parseRecruitmentMonth(month);
  const end = new Date(`${month}-01T12:00:00Z`);
  end.setUTCMonth(end.getUTCMonth() + 1);
  const monthEnd = end.toISOString().slice(0, 10);
  const tenant = await pool.query("SELECT timezone FROM tenants WHERE tenant_id=$1", [tenantId]);
  if (tenant.rowCount !== 1) throw new Error("Tracker tenant unavailable");
  const timezone = tenant.rows[0].timezone;
  const todayParts = new Intl.DateTimeFormat("en-US", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(new Date());
  const todayPart = (type) => todayParts.find((part) => part.type === type)?.value;
  const today = `${todayPart("year")}-${todayPart("month")}-${todayPart("day")}`;
  const [employeeRows, clockRows, leaveRows, holidayRows] = await Promise.all([
    pool.query("SELECT employee_id,name,start_date,holiday_calendar_id FROM employees WHERE tenant_id=$1 AND status='active' ORDER BY name LIMIT 501", [tenantId]),
    pool.query(`SELECT DISTINCT a.employee_id,(a.clock_in_at AT TIME ZONE t.timezone)::date::text AS local_date
      FROM attendance_sessions a JOIN tenants t ON t.tenant_id=a.tenant_id
      WHERE a.tenant_id=$1 AND a.status <> 'voided'
        AND a.clock_in_at >= ($2::date AT TIME ZONE t.timezone)
        AND a.clock_in_at < ($3::date AT TIME ZONE t.timezone) LIMIT 10001`, [tenantId, `${month}-01`, monthEnd]),
    pool.query(`SELECT l.employee_id,l.start_date::text,l.end_date::text,l.partial_day,l.partial_minutes,j.standard_daily_mins
      FROM leave_requests l JOIN employees e ON e.tenant_id=l.tenant_id AND e.employee_id=l.employee_id
      JOIN job_profiles j ON j.tenant_id=e.tenant_id AND j.job_id=e.job_id
      WHERE l.tenant_id=$1 AND l.status='approved' AND l.start_date < $3::date AND l.end_date >= $2::date LIMIT 3001`,
      [tenantId, `${month}-01`, monthEnd]),
    pool.query("SELECT holiday_calendar_id,local_date::text FROM holidays WHERE tenant_id=$1 AND status='active' AND local_date >= $2::date AND local_date < $3::date LIMIT 3001", [tenantId, `${month}-01`, monthEnd]),
  ]);
  return buildRecruitmentTimeInMonth({ month, today, timezone, employees: employeeRows.rows,
    clockIns: clockRows.rows, leaves: leaveRows.rows, holidays: holidayRows.rows });
}
