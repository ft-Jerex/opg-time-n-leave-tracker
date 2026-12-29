import React, { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  BarChart3,
  Briefcase,
  Building2,
  CalendarDays,
  CalendarRange,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock3,
  Eye,
  EyeOff,
  FileCheck2,
  Filter,
  Globe,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  MoreHorizontal,
  Network,
  Palmtree,
  PauseCircle,
  Pencil,
  PlayCircle,
  Plug,
  RefreshCw,
  Save,
  ScrollText,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  UserCheck,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { api } from "./lib/api";
import { employeePresence, weeklyCompletedSeconds, whosInEmployees } from "./lib/attendance";
import {
  formatLeaveAmount,
  formatTeamLeaveDuration,
  hasLeavePeriodEnded,
  partialLeaveCharge,
} from "./lib/leave";
import { groupLeavePolicies } from "./lib/leave-policy-groups";
import { normalizeSearchQuery } from "../shared/search";
import { Button } from "./components/ui/button";
import { AnimatedContent } from "./components/ui/animated-content";
import { CardMoreMenu, ResponsiveDataTable } from "./components/ui/responsive-table";
import { UsDateField } from "./components/us-date-field";
import {
  addLocalDays,
  isWeekendDate,
  localDateForTimeZone,
  monthDateForTimeZone,
  monthGrid,
  teamLeaveDay,
  weekdayLabels,
  workWeekDates,
  workWeekLabel,
  workWeekStart,
} from "./lib/calendar";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "./components/ui/card";
import "./index.css";

const employeeResources = [
  "tenants",
  "employees",
  "attendance-sessions",
  "attendance-summaries",
  "attendance-adjustments",
  "leave-types",
  "leave-balances",
  "leave-ledger-entries",
  "leave-requests",
  "overtime-requests",
  "holidays",
  "alerts",
];
const administratorResources = [
  "users",
  "departments",
  "locations",
  "work-schedules",
  "job-profiles",
  "job-leave-policies",
  "attachments",
  "holiday-calendars",
];
const resourceNames = [...employeeResources, ...administratorResources];
const emptyData = {
  ...Object.fromEntries(resourceNames.map((name) => [name, []])),
  "audit-events": [],
  "job-profile": null,
  "leave-options": [],
};

import {
  human,
  date,
  dateTime,
  formatDuration,
  sessionSeconds,
  roleFor,
  initials,
  chargeableDays,
  timeIntervalMinutes,
  routePageFromHash,
  readViewState,
  writeViewState,
  useDataViewState,
  useDebouncedValue,
  Loading,
  ErrorState,
  Empty,
  Status,
  ModalCloseContext,
  useAnimatedPresence,
  closeDialogWithAnimation,
  ModalCancelButton,
  Modal,
  DetailList,
  Toast,
  formatHoursMins,
  formatClockValue,
  leaveCadenceLabel,
  formatCount,
  Metric,
  Pagination,
  LegacyFilterToolbar,
  FilterToolbar,
  Header,
  LocalDateTime,
  Field,
  Row,
} from "./lib/workspace-ui.jsx";
import {
  AuthShell,
  AuthLayout,
  Login,
  ForgotPassword,
  TenantRegistration,
} from "./pages/auth-pages.jsx";
import {
  PlatformOverview,
  PlatformAccess,
  PlatformAudit,
  PlatformSettings,
} from "./pages/platform-pages.jsx";
import {
  Overrides,
  OrganizationReports,
  Reports,
  Policies,
  Audit,
  OrganizationOverview,
  Integrations,
} from "./pages/hr-admin-pages.jsx";
import {
  Departments,
  Directory,
  Jobs,
} from "./pages/directory-pages.jsx";

const calendarMonthForDate = (localDate) => {
  const [year, month] = localDate.split("-").map(Number);
  return new Date(year, month - 1, 1);
};

function WorkWeekDatePicker({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const [menuPresent, menuShown] = useAnimatedPresence(open);
  const [visibleMonth, setVisibleMonth] = useState(() =>
    calendarMonthForDate(value),
  );
  const containerRef = useRef(null);
  const selectedWeekStart = workWeekStart(value);
  const selectedWeekEnd = addLocalDays(selectedWeekStart, 4);
  const year = visibleMonth.getFullYear();
  const month = visibleMonth.getMonth();
  const { daysInMonth, leadingDays } = monthGrid(year, month, 1);
  const monthLabel = new Intl.DateTimeFormat("en", {
    month: "long",
    year: "numeric",
  }).format(visibleMonth);
  const selectedDateLabel = new Intl.DateTimeFormat("en", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00Z`));

  useEffect(() => {
    if (open) setVisibleMonth(calendarMonthForDate(value));
  }, [open, value]);

  useEffect(() => {
    if (!open) return;
    const closeOnOutsideClick = (event) => {
      if (!containerRef.current?.contains(event.target)) setOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  return (
    <div className="relative" ref={containerRef}>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        className="min-h-[44px] sm:min-h-0"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((current) => !current)}
      >
        <CalendarDays className="h-4 w-4 text-[#B3B3B3]" aria-hidden="true" />
        <span className="tabular-nums">{selectedDateLabel}</span>
      </Button>
      {menuPresent && (
        <div
          data-direction="right-down"
          data-open={menuShown ? "true" : "false"}
          inert={!open}
          className="glass-surface dropdown-panel absolute right-[-44px] z-30 mt-2 w-[min(19rem,calc(100vw-2rem))] rounded-[20px] border p-4 text-white sm:right-0"
          role="dialog"
          aria-label="Choose a work week"
        >
          <div className="mb-3 flex items-center justify-between">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Previous month"
              onClick={() =>
                setVisibleMonth((current) =>
                  new Date(current.getFullYear(), current.getMonth() - 1, 1),
                )
              }
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </Button>
            <b className="text-sm font-semibold text-white">{monthLabel}</b>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Next month"
              onClick={() =>
                setVisibleMonth((current) =>
                  new Date(current.getFullYear(), current.getMonth() + 1, 1),
                )
              }
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
          <div className="grid grid-cols-7 gap-1">
            {weekdayLabels(1).map((day) => (
              <span
                className="py-1 text-center text-xs font-medium text-[#A3A3A3]"
                key={day}
              >
                {day}
              </span>
            ))}
            {Array.from({ length: leadingDays }, (_, index) => (
              <span aria-hidden="true" key={`blank-${index}`} />
            ))}
            {Array.from({ length: daysInMonth }, (_, index) => {
              const localDate = `${year}-${String(month + 1).padStart(2, "0")}-${String(index + 1).padStart(2, "0")}`;
              const weekend = isWeekendDate(localDate);
              const inSelectedWeek =
                localDate >= selectedWeekStart && localDate <= selectedWeekEnd;
              return (
                <button
                  type="button"
                  disabled={weekend}
                  aria-label={
                    weekend
                      ? `${date(localDate)}, weekend unavailable`
                      : `Select the week containing ${date(localDate)}`
                  }
                  className={`h-8 rounded-[8px] text-sm tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    weekend
                      ? "cursor-not-allowed text-[#6E6E6E]"
                      : inSelectedWeek
                        ? "bg-[#2A2A2A] font-semibold text-white hover:bg-[#333333]"
                        : "text-[#E5E5E5] hover:bg-white/10 hover:text-white"
                  }`}
                  key={localDate}
                  onClick={() => {
                    onChange(localDate);
                    setOpen(false);
                  }}
                >
                  {index + 1}
                </button>
              );
            })}
          </div>
          <p className="mt-3 text-center text-xs text-[#A3A3A3]">
            Saturdays and Sundays are unavailable.
          </p>
        </div>
      )}
    </div>
  );
}

function WeeklyRecordedHours({ data, employee, tenant }) {
  const timeZone = tenant?.timezone || "UTC";
  const [selectedDate, setSelectedDate] = useState(() =>
    localDateForTimeZone(timeZone),
  );
  const [slideDirection, setSlideDirection] = useState("");
  const [weekResult, setWeekResult] = useState({ key: "", items: [] });
  const [weekSessionsResult, setWeekSessionsResult] = useState({ key: "", items: [] });
  const [loadingKey, setLoadingKey] = useState("");
  const [loadError, setLoadError] = useState("");
  const dates = useMemo(() => workWeekDates(selectedDate), [selectedDate]);
  const from = dates[0];
  const to = dates[4];
  const stepWeek = useCallback((nextValueOrUpdater) => {
    setSelectedDate((current) => {
      const next =
        typeof nextValueOrUpdater === "function"
          ? nextValueOrUpdater(current)
          : nextValueOrUpdater;
      if (next && next !== current) {
        setSlideDirection(next < current ? "backward" : "forward");
      }
      return next;
    });
  }, []);
  const employeeId = employee?.employee_id;
  const weekKey = `${employeeId || "none"}:${from}:${to}`;
  const cachedRows = useMemo(
    () =>
      data["attendance-summaries"].filter(
        (item) =>
          item.employee_id === employeeId &&
          item.local_date >= from &&
          item.local_date <= to,
      ),
    [data, employeeId, from, to],
  );

  useEffect(() => {
    setSelectedDate(localDateForTimeZone(timeZone));
  }, [employeeId, timeZone]);

  useEffect(() => {
    let cancelled = false;
    setWeekResult({ key: weekKey, items: cachedRows });
    setLoadError("");
    if (!employeeId) return () => {
      cancelled = true;
    };
    setLoadingKey(weekKey);
    Promise.all([
      api.list("attendance-summaries", {
        employee_id: employeeId,
        from,
        to,
        limit: 100,
        sort: "local_date",
        direction: "asc",
      }),
      api.list("attendance-sessions", {
        employee_id: employeeId,
        from,
        to,
        limit: 200,
        sort: "clock_in_at",
        direction: "asc",
      }),
    ])
      .then(([items, sessionItems]) => {
        if (!cancelled) {
          setWeekResult({ key: weekKey, items });
          setWeekSessionsResult({ key: weekKey, items: sessionItems });
        }
      })
      .catch((error) => {
        if (!cancelled)
          setLoadError(error?.message || "The selected week could not be loaded.");
      })
      .finally(() => {
        if (!cancelled)
          setLoadingKey((current) => (current === weekKey ? "" : current));
      });
    return () => {
      cancelled = true;
    };
  }, [cachedRows, employeeId, from, to, weekKey]);

  const summaries = weekResult.key === weekKey ? weekResult.items : cachedRows;
  const weekSessions = weekSessionsResult.key === weekKey
    ? weekSessionsResult.items
    : (data["attendance-sessions"] || []);
  const jobProfile = data["job-profile"];
  const weekly = weeklyCompletedSeconds({
    dates,
    summaries,
    employeeId,
    standardDailyMins: jobProfile?.standard_daily_mins,
    isOvertimeEligible: Boolean(jobProfile?.is_ot_eligible),
  });

  const sessionsByDate = useMemo(() => {
    const map = new Map();
    const dateFormatter = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    for (const session of weekSessions || []) {
      if (session.employee_id !== employeeId || !session.clock_in_at || session.status === "voided") continue;
      const localDate = dateFormatter.format(new Date(session.clock_in_at)).replaceAll("/", "-");
      if (localDate < from || localDate > to) continue;
      const current = map.get(localDate) || {
        firstIn: session.clock_in_at,
        lastOut: session.clock_out_at || null,
        hasOpen: session.status === "open",
      };
      if (new Date(session.clock_in_at) < new Date(current.firstIn)) {
        current.firstIn = session.clock_in_at;
      }
      if (session.clock_out_at && (!current.lastOut || new Date(session.clock_out_at) > new Date(current.lastOut))) {
        current.lastOut = session.clock_out_at;
      }
      if (session.status === "open") current.hasOpen = true;
      map.set(localDate, current);
    }
    return map;
  }, [weekSessions, employeeId, from, to, timeZone]);

  const summaryByDate = useMemo(() => {
    const map = new Map();
    for (const row of summaries || []) {
      if (row.employee_id === employeeId) map.set(row.local_date, row);
    }
    return map;
  }, [summaries, employeeId]);

  const recordedDays = useMemo(
    () =>
      [...weekly.days]
        .filter((day) => day.seconds > 0 || sessionsByDate.has(day.localDate))
        .reverse(),
    [weekly.days, sessionsByDate],
  );

  const dayLabel = (localDate) =>
    new Intl.DateTimeFormat("en", {
      weekday: "short",
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    }).format(new Date(`${localDate}T00:00:00Z`));

  const timeLabel = (iso) =>
    new Intl.DateTimeFormat("en", {
      timeStyle: "short",
      timeZone,
    }).format(new Date(iso));

  return (
    <section aria-labelledby="recorded-hours-title" className="flex h-full flex-col gap-3">
      <div className="flex flex-col gap-2.5 sm:min-h-[32px] sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2 sm:justify-start">
          <h2 id="recorded-hours-title" className="text-base font-semibold text-white">
            Recorded hours
          </h2>
          <span className="text-xs text-[#A8A8A8] tabular-nums">
            <span className="hidden sm:inline">· </span>
            Weekly total{" "}
            <span className="font-mono font-semibold text-white">
              {formatDuration(weekly.totalSeconds)}
            </span>
            {loadingKey === weekKey ? " · Updating…" : ""}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 sm:justify-end">
          <Button
            type="button"
            variant="secondary"
            size="icon"
            className="h-11 w-11 sm:h-8 sm:w-8"
            aria-label="Previous week"
            onClick={() => stepWeek((current) => addLocalDays(current, -7))}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </Button>
          <WorkWeekDatePicker value={selectedDate} onChange={stepWeek} />
          <Button
            type="button"
            variant="secondary"
            size="icon"
            className="h-11 w-11 sm:h-8 sm:w-8"
            aria-label="Next week"
            onClick={() => stepWeek((current) => addLocalDays(current, 7))}
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </div>

      <div className="overflow-hidden rounded-[12px]">
        <div
          key={from}
          className={
            slideDirection === "backward"
              ? "recorded-week-backward"
              : slideDirection === "forward"
                ? "recorded-week-forward"
                : undefined
          }
        >
          {recordedDays.length ? (
            <div className="h-[272px] overflow-y-auto rounded-[12px] border border-[#262626] bg-[#121212]">
              <div
                className={`divide-y divide-[#1F1F1F] ${recordedDays.length < 5 ? "border-b border-[#1F1F1F]" : ""}`}
              >
                {recordedDays.map((day) => {
                  const sessionInfo = sessionsByDate.get(day.localDate);
                  const summary = summaryByDate.get(day.localDate);
                  const timeRange = sessionInfo
                    ? `${timeLabel(sessionInfo.firstIn)} – ${sessionInfo.hasOpen ? "Clocked in" : sessionInfo.lastOut ? timeLabel(sessionInfo.lastOut) : "Completed"}`
                    : summary?.status
                      ? `${human(summary.status)} workday`
                      : "Recorded";
                  return (
                    <div
                      key={day.localDate}
                      className="flex min-h-[54px] items-center justify-between gap-4 px-4 py-2"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white">{dayLabel(day.localDate)}</p>
                        <p className="text-xs text-[#A3A3A3] tabular-nums">{timeRange}</p>
                      </div>
                      <span className="shrink-0 font-mono text-sm font-semibold tabular-nums text-white">
                        {formatDuration(day.seconds)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <Empty
              className="flex h-[272px] flex-col items-center justify-center"
              title="No timed-in days this week"
              detail={`Clock in to start logging hours for ${workWeekLabel(selectedDate)}.`}
            />
          )}
        </div>
      </div>

      {loadError && (
        <p className="flex items-center gap-2 text-sm text-[#FDE68A]" role="status">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          {loadError} Showing the attendance records already loaded on this page.
        </p>
      )}
    </section>
  );
}

function Dashboard({
  data,
  employee,
  onNavigate,
  onClock,
  busy,
  canClock,
  tenant,
}) {
  const open = data["attendance-sessions"].find(
    (item) =>
      item.status === "open" && item.employee_id === employee?.employee_id,
  );
  const summaries = data["attendance-summaries"].filter(
    (item) => item.employee_id === employee?.employee_id,
  );
  const leaveOptions = data["leave-options"] || [];
  const requests = data["leave-requests"].filter(
    (item) => item.employee_id === employee?.employee_id,
  );
  const recentSummaries = [...summaries].sort((left, right) =>
    right.local_date.localeCompare(left.local_date),
  );
  const [tick, setTick] = useState(Date.now());
  useEffect(() => {
    if (!open) return;
    const timer = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [open?.session_id]);
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: tenant?.timezone || "UTC",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })
    .format(new Date())
    .replaceAll("/", "-");
  const elapsedSeconds = open ? sessionSeconds(open, tick) : 0;
  const todayMinutes =
    summaries.find((item) => item.local_date === today)?.worked_mins || 0;
  const todayClosedSessionSeconds = data["attendance-sessions"]
    .filter(
      (item) =>
        item.employee_id === employee?.employee_id &&
        item.status === "closed" &&
        Boolean(item.clock_out_at) &&
        new Intl.DateTimeFormat("en-CA", {
          timeZone: tenant?.timezone || "UTC",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        })
          .format(new Date(item.clock_in_at))
          .replaceAll("/", "-") === today,
    )
    .reduce((sum, item) => sum + sessionSeconds(item), 0);
  const hasClosedToday = data["attendance-sessions"].some(
    (item) =>
      item.employee_id === employee?.employee_id &&
      item.status === "closed" &&
      Boolean(item.clock_out_at) &&
      new Intl.DateTimeFormat("en-CA", {
        timeZone: tenant?.timezone || "UTC",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      })
        .format(new Date(item.clock_in_at))
        .replaceAll("/", "-") === today,
  );
  const canResumeToday = !open && (hasClosedToday || todayMinutes > 0);
  const jobProfile = data["job-profile"];
  const dailyLimitMins = jobProfile?.standard_daily_mins === null || jobProfile?.standard_daily_mins === undefined
    ? null
    : Number(jobProfile.standard_daily_mins);
  const uncappedTodaySeconds =
    Math.max(todayMinutes * 60, todayClosedSessionSeconds) + elapsedSeconds;
  const todaySeconds = dailyLimitMins === null || jobProfile?.is_ot_eligible
    ? uncappedTodaySeconds
    : Math.min(uncappedTodaySeconds, Math.max(0, dailyLimitMins) * 60);
  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="monochrome-hero rounded-[12px] border p-4 text-white sm:p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
              Make your time count.
            </h1>
            <p className="mt-1.5 text-sm text-[#B8B8B8] sm:mt-2">
              Clock your work, review exceptions, and keep leave plans moving.
            </p>
            <div
              className="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-4"
              aria-live="polite"
            >
              <div
                className="flex items-center justify-between gap-3 rounded-[8px] border border-[#2F2F2F] bg-[#0E0E0E]/90 px-4 py-2.5 sm:block sm:py-2"
                aria-label={`Live work timer ${formatDuration(elapsedSeconds)}`}
              >
                <p className="text-xs font-medium text-[#A8A8A8]">Live timer</p>
                <p className="font-mono text-xl font-bold tracking-tight tabular-nums text-white sm:mt-1 sm:text-2xl">
                  {formatDuration(elapsedSeconds)}
                </p>
              </div>
              <p className="text-xs font-medium text-[#D4D4D4] tabular-nums sm:text-sm">
                Today: {formatDuration(todaySeconds)}
                {open
                  ? ` · Active since ${new Intl.DateTimeFormat("en", { timeStyle: "short", timeZone: tenant?.timezone || "UTC" }).format(new Date(open.clock_in_at))}`
                  : " · Currently clocked out"}
                {dailyLimitMins !== null
                  ? ` · Daily limit ${formatDuration(dailyLimitMins * 60)}`
                  : ""}
              </p>
            </div>
          </div>
          {canClock && (
            <Button
              disabled={busy}
              onClick={onClock}
              className="w-full shrink-0 md:w-auto"
            >
              {busy ? (
                <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : canResumeToday ? (
                <PlayCircle className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Clock3 className="h-4 w-4" aria-hidden="true" />
              )}
              {open
                ? `Clock out · ${formatDuration(elapsedSeconds)}`
                : canResumeToday
                  ? "Resume"
                  : "Clock in"}
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
        {[
          [
            leaveOptions.length,
            leaveOptions.length === 1 ? "Leave type available" : "Leave types available",
          ],
          [
            requests.filter((r) => r.status === "pending").length,
            requests.filter((r) => r.status === "pending").length === 1
              ? "Pending request"
              : "Pending requests",
          ],
          [
            summaries.filter(
              (s) => !["complete", "leave", "holiday"].includes(s.status),
            ).length,
            summaries.filter(
              (s) => !["complete", "leave", "holiday"].includes(s.status),
            ).length === 1
              ? "Attendance exception"
              : "Attendance exceptions",
          ],
        ].map(([value, label]) => (
          <Card key={label} className="monochrome-stat">
            <CardContent className="p-3.5 sm:p-6">
              <p className="text-2xl font-bold tabular-nums text-white sm:text-3xl">{value}</p>
              <p className="mt-1.5 text-xs leading-snug text-[#B8B8B8] sm:mt-2 sm:text-sm">
                {label}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid items-stretch gap-6 lg:grid-cols-12">
        <div className="flex flex-col lg:col-span-8">
          <WeeklyRecordedHours data={data} employee={employee} tenant={tenant} />
        </div>

        <section aria-labelledby="leave-balances-title" className="flex h-full flex-col gap-3 lg:col-span-4">
          <div className="flex min-h-[32px] items-center justify-between gap-2">
            <h2 id="leave-balances-title" className="text-base font-semibold text-white">
              Leave balances
            </h2>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => onNavigate("leave")}
            >
              Request leave
            </Button>
          </div>
          {leaveOptions.length ? (
            <div className="grid grid-cols-2 flex-1 gap-2.5 sm:gap-3 lg:h-[272px] lg:grid-cols-1 lg:auto-rows-fr">
              {leaveOptions.map((option) => (
                <button
                  key={option.policy_id}
                  type="button"
                  onClick={() => onNavigate("leave")}
                  className="monochrome-stat-interactive flex w-full flex-col justify-between rounded-[12px] border p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:p-4"
                >
                  <div>
                    <div className="flex flex-col gap-0.5 sm:flex-row sm:items-center sm:justify-between sm:gap-2">
                      <p className="text-xs font-semibold text-white sm:text-sm">{option.name}</p>
                      <span className="text-[11px] font-medium text-[#A8A8A8] sm:text-xs">
                        {leaveCadenceLabel(option)}
                      </span>
                    </div>
                    <p className="mt-2 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 sm:gap-2">
                      <span className="text-xl font-bold tracking-tight tabular-nums text-white sm:text-2xl">
                        {formatLeaveAmount(option.remaining)}
                      </span>
                      <span className="text-[11px] text-[#B3B3B3] sm:text-xs">
                        {option.unit} remaining
                      </span>
                    </p>
                  </div>
                  <p className="mt-2 border-t border-[#222222] pt-2 text-[11px] leading-snug text-[#A8A8A8] tabular-nums sm:text-xs">
                    {formatLeaveAmount(option.available)} available · {formatLeaveAmount(option.pending)} pending
                  </p>
                </button>
              ))}
            </div>
          ) : (
            <Empty
              className="flex flex-1 flex-col items-center justify-center"
              title="No leave policies assigned"
              detail="Your current job has no active leave mappings."
            />
          )}
        </section>
      </div>

      <section aria-labelledby="recent-attendance-title" className="space-y-3">
        <div className="flex items-center justify-between gap-4">
          <h2 id="recent-attendance-title" className="text-base font-semibold text-white">
            Recent attendance
          </h2>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => onNavigate("attendance")}
          >
            View all
          </Button>
        </div>
        {summaries.length ? (
          <>
            <div className="divide-y divide-[#1F1F1F] border-t border-[#262626] md:hidden">
              {recentSummaries.slice(0, 7).map((item) => (
                <div key={item.summary_id} className="space-y-1.5 py-3.5">
                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => onNavigate("attendance")}
                      className="rounded-[4px] text-left text-sm font-semibold text-white hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      {date(item.local_date)}
                    </button>
                    <Status value={item.status} minimal />
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs tabular-nums text-[#A3A3A3]">
                    <span>
                      Worked{" "}
                      <span className="font-mono font-medium text-[#E5E5E5]">
                        {formatHoursMins(item.worked_mins)}
                      </span>
                    </span>
                    <span>
                      Scheduled{" "}
                      <span className="font-mono">{formatHoursMins(item.scheduled_mins)}</span>
                    </span>
                    {Number(item.overtime_mins) > 0 ? (
                      <span>
                        OT <span className="font-mono">{formatHoursMins(item.overtime_mins)}</span>
                      </span>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
            <div
              tabIndex={0}
              role="region"
              aria-label="Recent attendance"
              className="hidden overflow-x-auto rounded-[12px] border border-[#262626] bg-[#121212] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent md:block"
            >
              <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#242424] bg-[#171717] text-xs font-semibold text-[#B3B3B3]">
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Date
                    </th>
                    <th scope="col" className="px-4 py-3 text-right font-semibold">
                      Worked
                    </th>
                    <th scope="col" className="px-4 py-3 text-right font-semibold">
                      Scheduled
                    </th>
                    <th scope="col" className="px-4 py-3 text-right font-semibold">
                      Overtime
                    </th>
                    <th scope="col" className="px-4 py-3 text-right font-semibold">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1F1F1F]">
                  {recentSummaries.slice(0, 7).map((item) => (
                    <tr
                      key={item.summary_id}
                      className="transition-colors hover:bg-[#171717]"
                    >
                      <td className="px-4 py-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onNavigate("attendance")}
                          className="rounded-[4px] text-left font-semibold text-white hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                        >
                          {date(item.local_date)}
                        </button>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap font-mono tabular-nums text-[#E5E5E5]">
                        {formatHoursMins(item.worked_mins)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap font-mono tabular-nums text-[#B3B3B3]">
                        {formatHoursMins(item.scheduled_mins)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap font-mono tabular-nums text-[#B3B3B3]">
                        {Number(item.overtime_mins) > 0
                          ? formatHoursMins(item.overtime_mins)
                          : "—"}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <Status value={item.status} minimal />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <Empty
            title="No attendance yet"
            detail="Clock in to begin your attendance history."
          />
        )}
      </section>
    </div>
  );
}

function CalendarToolbar({
  searchAriaLabel,
  searchPlaceholder,
  query,
  onQueryChange,
  filterAriaLabel,
  filterValue,
  onFilterChange,
  filterOptions,
  hasFilters,
  onClearFilters,
  viewGroupAriaLabel,
  view,
  onViewChange,
  tableLabel = "Table",
}) {
  return (
    <div className="grid grid-cols-[auto_1fr] items-center gap-2.5 sm:flex sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
      <div className="relative col-span-2 min-w-0 sm:order-1 sm:w-80 sm:flex-none lg:w-[26rem]">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#A3A3A3] sm:h-4 sm:w-4"
          aria-hidden="true"
        />
        <input
          aria-label={searchAriaLabel}
          type="search"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder={searchPlaceholder}
          className="h-9 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] pl-8 pr-3 text-sm text-white placeholder:text-[#A3A3A3] outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30 sm:h-10 sm:pl-9"
        />
      </div>

      <div
        role="group"
        aria-label={viewGroupAriaLabel}
        className="order-2 col-start-1 row-start-2 inline-flex h-9 shrink-0 items-center gap-1 rounded-[8px] border border-[#2E2E2E] bg-[#161616] p-1 sm:order-3 sm:ml-auto sm:h-10"
      >
        <button
          type="button"
          onClick={() => onViewChange("calendar")}
          className={`h-7 rounded-[6px] px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:h-8 sm:px-3 ${
            view === "calendar"
              ? "bg-[#2A2A2A] text-white"
              : "text-[#A3A3A3] hover:text-white"
          }`}
        >
          Month
        </button>
        <button
          type="button"
          onClick={() => onViewChange("table")}
          className={`h-7 rounded-[6px] px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:h-8 sm:px-3 ${
            view === "table"
              ? "bg-[#2A2A2A] text-white"
              : "text-[#A3A3A3] hover:text-white"
          }`}
        >
          {tableLabel}
        </button>
      </div>

      <div className="order-3 col-start-2 row-start-2 w-full max-w-[9rem] justify-self-end sm:order-2 sm:w-44 sm:max-w-none">
        <select
          aria-label={filterAriaLabel}
          value={filterValue}
          onChange={(event) => onFilterChange(event.target.value)}
          className="glass-select h-9 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-2.5 text-xs font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30 sm:h-10 sm:px-3 sm:text-sm"
        >
          {filterOptions.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>

      {hasFilters ? (
        <Button
          variant="ghost"
          size="sm"
          className="order-4 col-span-2 h-9 w-full sm:order-2 sm:h-10 sm:w-auto"
          onClick={onClearFilters}
        >
          Clear filters
        </Button>
      ) : null}
    </div>
  );
}

function MonthlyCalendar({
  ariaLabel,
  calendarDate,
  monthOffset,
  onPrevMonth,
  onNextMonth,
  onToday,
  weekStart,
  todayKey,
  legend = [],
  renderDay,
  getMobileDay,
  onMobileDateSelect,
}) {
  const year = calendarDate.getFullYear();
  const month = calendarDate.getMonth();
  const calendarKey = `${year}-${String(month + 1).padStart(2, "0")}`;
  const { daysInMonth, leadingDays } = monthGrid(year, month, weekStart);
  const trailingDays = (7 - ((leadingDays + daysInMonth) % 7)) % 7;
  const prevMonthDays = new Date(year, month, 0).getDate();
  const weekdays = weekdayLabels(weekStart);
  const monthLabel = calendarDate.toLocaleDateString("en", {
    month: "long",
    year: "numeric",
  });
  const defaultMobileDate =
    todayKey && todayKey.startsWith(calendarKey) ? todayKey : `${calendarKey}-01`;
  const [selectedMobileDate, setSelectedMobileDate] = useState(defaultMobileDate);
  const [mobileDayModalOpen, setMobileDayModalOpen] = useState(false);
  useEffect(() => {
    setSelectedMobileDate(
      todayKey && todayKey.startsWith(calendarKey) ? todayKey : `${calendarKey}-01`,
    );
    setMobileDayModalOpen(false);
  }, [calendarKey, todayKey]);
  const mobileSelectedInfo = getMobileDay ? getMobileDay(selectedMobileDate) : null;
  const mobileSelectedHeading = selectedMobileDate
    ? new Intl.DateTimeFormat("en", {
        month: "long",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      }).format(new Date(`${selectedMobileDate}T00:00:00Z`))
    : "";
  const mobileSelectedSubtitle = selectedMobileDate
    ? [
        new Intl.DateTimeFormat("en", {
          weekday: "long",
          timeZone: "UTC",
        }).format(new Date(`${selectedMobileDate}T00:00:00Z`)),
        selectedMobileDate === todayKey
          ? "Today"
          : isWeekendDate(selectedMobileDate)
            ? "Weekend"
            : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : "";

  const chipToneClass = (tone) => {
    if (tone === "emerald") {
      return "border-l-2 border-[#34D399] bg-[#0E291C]/90 text-[#6EE7B7]";
    }
    if (tone === "amber") {
      return "border-l-2 border-[#FBBF24] bg-[#29200A]/90 text-[#FDE68A]";
    }
    if (tone === "violet") {
      return "border-l-2 border-[#A78BFA] bg-[#1A1625] text-[#DDD6FE]";
    }
    if (tone === "sky") {
      return "border-l-2 border-[#38BDF8] bg-[#0F2429] text-[#7DD3FC]";
    }
    if (tone === "red") {
      return "border-l-2 border-[#F87171] bg-[#2C1215]/90 text-[#FCA5A5]";
    }
    return "border-l-2 border-[#525252] bg-[#1D1D1D] text-[#E5E5E5]";
  };

  return (
    <div
      className={
        getMobileDay
          ? "md:overflow-hidden md:rounded-[12px] md:border md:border-[#262626] md:bg-[#121212]"
          : "overflow-hidden rounded-[12px] border border-[#262626] bg-[#121212]"
      }
    >
      <div
        className={
          getMobileDay
            ? "flex flex-wrap items-center justify-between gap-2 pb-3 md:border-b md:border-[#242424] md:bg-[#171717] md:px-4 md:py-3"
            : "flex flex-wrap items-center justify-between gap-3 border-b border-[#242424] bg-[#171717] px-4 py-3"
        }
      >
        <div className="flex flex-wrap items-center gap-4">
          <h3 className="text-base font-semibold tracking-tight text-white tabular-nums">
            {monthLabel}
          </h3>
          {legend.length ? (
            <div className="hidden items-center gap-4 md:flex">
              {legend.map(([label, dotClass]) => (
                <span key={label} className="inline-flex items-center gap-2 text-xs text-[#A8A8A8]">
                  <span aria-hidden="true" className={`h-2 w-2 rounded-full ${dotClass}`} />
                  {label}
                </span>
              ))}
            </div>
          ) : null}
        </div>
        <div className="flex items-center gap-1.5 sm:gap-2">
          <Button
            type="button"
            variant="secondary"
            size="icon"
            className="h-8 w-8"
            aria-label="Previous month"
            onClick={onPrevMonth}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="h-8 px-2.5 sm:px-3"
            disabled={monthOffset === 0}
            onClick={onToday}
          >
            Today
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="icon"
            className="h-8 w-8"
            aria-label="Next month"
            onClick={onNextMonth}
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {getMobileDay ? (
        <div
          className="md:hidden"
          role="region"
          aria-label={ariaLabel ? `${ariaLabel} (mobile)` : `${monthLabel} mobile calendar`}
        >
          <div className="overflow-hidden rounded-[12px] border border-[#262626] bg-[#121212]">
            <div className="grid grid-cols-7 border-b border-[#242424] bg-[#161616] text-center">
              {weekdays.map((day) => (
                <div key={day} className="py-2 text-xs font-medium text-[#9E9E9E]">
                  {day}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7">
              {Array.from({ length: leadingDays }, (_, index) => (
                <div
                  key={`m-lead-${index}`}
                  aria-hidden="true"
                  className="min-h-[76px] border-b border-r border-[#1F1F1F] bg-[#0E0E0E]/60 p-1 text-left [&:nth-child(7n)]:border-r-0"
                >
                  <span className="inline-flex h-6 w-6 items-center justify-center text-xs tabular-nums text-[#525252]">
                    {prevMonthDays - leadingDays + 1 + index}
                  </span>
                </div>
              ))}
              {Array.from({ length: daysInMonth }, (_, index) => {
                const dayNum = index + 1;
                const localDate = `${calendarKey}-${String(dayNum).padStart(2, "0")}`;
                const weekend = isWeekendDate(localDate);
                const isToday = localDate === todayKey;
                const isSelected = localDate === selectedMobileDate;
                const dayInfo = getMobileDay(localDate);
                const chips = dayInfo?.chips || [];
                const visibleChips = chips.slice(0, 2);
                const overflowCount = Math.max(0, chips.length - 2);
                const dots = !chips.length ? (dayInfo?.dots || []).slice(0, 3) : [];
                return (
                  <button
                    key={`m-${localDate}`}
                    type="button"
                    onClick={() => {
                      setSelectedMobileDate(localDate);
                      onMobileDateSelect?.(localDate);
                      setMobileDayModalOpen(true);
                    }}
                    aria-pressed={isSelected}
                    aria-label={`${localDate}${dayInfo?.summary ? `: ${dayInfo.summary}` : ""}`}
                    className={`flex min-h-[76px] min-w-0 w-full flex-col items-stretch justify-start overflow-hidden border-b border-r border-[#1F1F1F] p-1 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent [&:nth-child(7n)]:border-r-0 ${
                      isSelected
                        ? "bg-white/[0.06]"
                        : weekend
                          ? "bg-[#0F0F0F]"
                          : "bg-[#121212]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-0.5">
                      <span
                        className={`inline-flex h-6 items-center px-1 text-xs tabular-nums ${
                          isToday
                            ? "font-bold text-accent"
                            : isSelected
                              ? "font-semibold text-white"
                              : weekend
                                ? "font-medium text-[#737373]"
                                : "font-semibold text-[#E5E5E5]"
                        }`}
                      >
                        {dayNum}
                      </span>
                    </div>
                    {visibleChips.length ? (
                      <div className="mt-1 space-y-1">
                        {visibleChips.map((chip, chipIndex) => (
                          <div
                            key={`${localDate}-chip-${chipIndex}`}
                            className={`w-full truncate rounded-[4px] px-[3px] py-[2px] text-[10px] font-medium leading-[1.2] tracking-tight ${chipToneClass(chip.tone)}`}
                          >
                            {chip.label}
                          </div>
                        ))}
                        {overflowCount > 0 ? (
                          <div className="px-0.5 text-[10px] font-semibold text-[#A3A3A3] tabular-nums">
                            +{overflowCount} more
                          </div>
                        ) : null}
                      </div>
                    ) : dots.length ? (
                      <div className="mt-1.5 flex items-center gap-1 px-1" aria-hidden="true">
                        {dots.map((dotClass, dotIndex) => (
                          <span key={dotIndex} className={`h-1.5 w-1.5 rounded-full ${dotClass}`} />
                        ))}
                      </div>
                    ) : null}
                  </button>
                );
              })}
              {Array.from({ length: trailingDays }, (_, index) => (
                <div
                  key={`m-trail-${index}`}
                  aria-hidden="true"
                  className="min-h-[76px] border-b border-r border-[#1F1F1F] bg-[#0E0E0E]/60 p-1 text-left [&:nth-child(7n)]:border-r-0"
                >
                  <span className="inline-flex h-6 w-6 items-center justify-center text-xs tabular-nums text-[#525252]">
                    {index + 1}
                  </span>
                </div>
              ))}
            </div>
          </div>
          {legend.length ? (
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5">
              {legend.map(([label, dotClass]) => (
                <span key={label} className="inline-flex items-center gap-1.5 text-xs text-[#A3A3A3]">
                  <span aria-hidden="true" className={`h-2 w-2 rounded-full ${dotClass}`} />
                  {label}
                </span>
              ))}
            </div>
          ) : null}
          {mobileDayModalOpen ? (
            <Modal
              title={mobileSelectedHeading}
              subtitle={mobileSelectedSubtitle}
              close={() => setMobileDayModalOpen(false)}
              maxWidth="max-w-md"
            >
              {mobileSelectedInfo?.modalContent ? (
                mobileSelectedInfo.modalContent
              ) : mobileSelectedInfo?.agenda ? (
                <div className="divide-y divide-white/10 -my-1">
                  {mobileSelectedInfo.agenda}
                </div>
              ) : (
                <p className="py-6 text-center text-sm text-[#8C8C8C]">
                  No events recorded for this date.
                </p>
              )}
            </Modal>
          ) : null}
        </div>
      ) : null}

      <div
        role="region"
        aria-label={ariaLabel || `${monthLabel} calendar`}
        className={getMobileDay ? "hidden overflow-x-auto md:block" : "overflow-x-auto"}
      >
        <div className="min-w-[680px]">
          <div className="grid grid-cols-7 border-b border-[#222222] bg-[#151515]">
            {weekdays.map((day) => (
              <div
                key={day}
                className="px-3 py-2 text-xs font-semibold text-[#A8A8A8]"
              >
                {day}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-[1px] bg-[#222222]">
            {Array.from({ length: leadingDays }, (_, index) => (
              <div
                key={`lead-${index}`}
                aria-hidden="true"
                className="min-h-[104px] bg-[#0C0C0C] p-3"
              >
                <span className="text-xs font-medium tabular-nums text-[#666666]">
                  {prevMonthDays - leadingDays + 1 + index}
                </span>
              </div>
            ))}
            {Array.from({ length: daysInMonth }, (_, index) => {
              const dayNum = index + 1;
              const localDate = `${calendarKey}-${String(dayNum).padStart(2, "0")}`;
              const weekend = isWeekendDate(localDate);
              const isToday = localDate === todayKey;
              return (
                <div
                  key={localDate}
                  className={`flex min-h-[104px] flex-col justify-between p-3 transition-colors ${
                    weekend ? "bg-[#0E0E0E]" : "bg-[#121212] hover:bg-[#161616]"
                  }`}
                >
                  {renderDay({ localDate, dayNum, isToday, weekend })}
                </div>
              );
            })}
            {Array.from({ length: trailingDays }, (_, index) => (
              <div
                key={`trail-${index}`}
                aria-hidden="true"
                className="min-h-[104px] bg-[#0C0C0C] p-3"
              >
                <span className="text-xs font-medium tabular-nums text-[#666666]">
                  {index + 1}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function Attendance({
  data,
  employee,
  refresh,
  notify,
  canWrite,
  canRequestOvertime,
  tenant,
  embedded = false,
  correctionModalOpen,
  onCorrectionModalChange,
  overtimeModalOpen,
  onOvertimeModalChange,
}) {
  const [internalModal, setInternalModal] = useState(false);
  const modal = correctionModalOpen ?? internalModal;
  const setModal = onCorrectionModalChange ?? setInternalModal;
  const [internalOvertimeModal, setInternalOvertimeModal] = useState(false);
  const otModal = overtimeModalOpen ?? internalOvertimeModal;
  const setOtModal = onOvertimeModalChange ?? setInternalOvertimeModal;
  const [view, setView] = useState("calendar");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [monthOffset, setMonthOffset] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [busy, setBusy] = useState(false);
  const [selectedAdjustment, setSelectedAdjustment] = useState(null);
  const [formErrors, setFormErrors] = useState({});
  const formRef = useRef(null);
  const [fullSummaries, setFullSummaries] = useState(null);
  const [fullSessions, setFullSessions] = useState(null);
  const timeZone = tenant?.timezone || "UTC";
  const todayKey = localDateForTimeZone(timeZone);
  useEffect(() => {
    const employeeId = employee?.employee_id;
    if (!employeeId) return undefined;
    let cancelled = false;
    Promise.all([
      api.listAll("attendance-summaries", { employee_id: employeeId }),
      api.listAll("attendance-sessions", { employee_id: employeeId }),
    ])
      .then(([summaryRows, sessionRows]) => {
        if (!cancelled) {
          setFullSummaries(summaryRows);
          setFullSessions(sessionRows);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [employee?.employee_id, data["attendance-summaries"], data["attendance-sessions"]]);
  const [form, setForm] = useState({
    local_date: todayKey,
    start: "09:00",
    end: "17:00",
    reason: "",
  });
  const updateForm = (patch) => {
    setForm((current) => ({ ...current, ...patch }));
    setFormErrors((current) => {
      const next = { ...current };
      Object.keys(patch).forEach((key) => delete next[key]);
      delete next.form;
      return next;
    });
  };
  const validateForm = () => {
    const next = {};
    if (!form.local_date) next.local_date = "Choose the date to correct.";
    if (!form.start) next.start = "Enter a clock-in time.";
    if (!form.end) next.end = "Enter a clock-out time.";
    if (form.start && form.end && form.end <= form.start) {
      next.end = "Clock-out time must be later than clock-in time.";
    }
    if (!form.reason.trim()) next.reason = "Explain what needs correcting.";
    return next;
  };
  const submit = async (event) => {
    event.preventDefault();
    const nextErrors = validateForm();
    if (Object.keys(nextErrors).length) {
      setFormErrors(nextErrors);
      window.setTimeout(() => {
        formRef.current?.querySelector("[aria-invalid=\"true\"]")?.focus();
      }, 0);
      return;
    }
    setBusy(true);
    try {
      const row = await api.create("attendance-adjustments", {
        employee_id: employee.employee_id,
        local_date: form.local_date,
        original: {},
        proposed: { clock_in: form.start, clock_out: form.end },
        reason: form.reason,
        attachment_ids: [],
        status: "draft",
        submitted_at: new Date().toISOString(),
        decided_by: null,
        decided_at: null,
        decision_note: null,
        version: 0,
      });
      await api.transition(
        `/attendance-adjustments/${row.adjustment_id}/submit`,
        {},
        row.version,
      );
      notify("Attendance adjustment submitted.");
      setModal(false);
      await refresh({ background: true });
    } catch (e) {
      if (e.status === 409) await refresh({ background: true });
      setFormErrors({ form: e.message });
      notify(e.message, "error");
    } finally {
      setBusy(false);
    }
  };
  const withdraw = async (item) => {
    if (!window.confirm("Withdraw this pending attendance correction?")) return;
    try {
      await api.transition(
        `/attendance-adjustments/${item.adjustment_id}/withdraw`,
        {},
        item.version,
      );
      notify("Attendance correction withdrawn.");
      setSelectedAdjustment(null);
      await refresh({ background: true });
    } catch (error) {
      notify(error.message, "error");
    }
  };
  const summaries = (fullSummaries ?? data["attendance-summaries"])
    .filter((item) => item.employee_id === employee?.employee_id)
    .filter((item) => statusFilter === "all" || item.status === statusFilter)
    .filter((item) =>
      `${item.local_date} ${item.status} ${item.exception_codes?.join(" ") || ""}`
        .toLowerCase()
        .includes(query.toLowerCase()),
    )
    .sort((left, right) => right.local_date.localeCompare(left.local_date));
  const personalAdjustments = data["attendance-adjustments"].filter(
    (item) => item.employee_id === employee?.employee_id,
  );
  const sessionsByDate = useMemo(() => {
    const map = new Map();
    const dateFormatter = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    for (const session of fullSessions ?? data["attendance-sessions"] ?? []) {
      if (session.employee_id !== employee?.employee_id || !session.clock_in_at || session.status === "voided") continue;
      const localDate = dateFormatter.format(new Date(session.clock_in_at)).replaceAll("/", "-");
      const current = map.get(localDate) || {
        firstIn: session.clock_in_at,
        lastOut: session.clock_out_at || null,
        hasOpen: session.status === "open",
      };
      if (new Date(session.clock_in_at) < new Date(current.firstIn)) {
        current.firstIn = session.clock_in_at;
      }
      if (session.clock_out_at && (!current.lastOut || new Date(session.clock_out_at) > new Date(current.lastOut))) {
        current.lastOut = session.clock_out_at;
      }
      if (session.status === "open") current.hasOpen = true;
      map.set(localDate, current);
    }
    return map;
  }, [fullSessions, data, employee?.employee_id, timeZone]);

  const holidayByDate = useMemo(() => {
    const map = new Map();
    for (const item of data.holidays || []) {
      if (item.status === "active") map.set(item.local_date, item);
    }
    return map;
  }, [data.holidays]);

  const leaveTypeById = useMemo(
    () => new Map((data["leave-types"] || []).map((item) => [item.leave_type_id, item.name])),
    [data],
  );

  const approvedLeaveByDate = useMemo(() => {
    const map = new Map();
    for (const item of data["leave-requests"] || []) {
      if (item.employee_id !== employee?.employee_id || item.status !== "approved") continue;
      let cursor = item.start_date;
      let safety = 0;
      while (cursor <= item.end_date && safety < 90) {
        if (!isWeekendDate(cursor)) map.set(cursor, item);
        cursor = addLocalDays(cursor, 1);
        safety += 1;
      }
    }
    return map;
  }, [data, employee?.employee_id]);

  const formatShortTime = (iso) =>
    new Intl.DateTimeFormat("en", { timeStyle: "short", timeZone }).format(new Date(iso));

  const pageCount = Math.max(1, Math.ceil(summaries.length / pageSize));
  const visibleSummaries = summaries.slice((page - 1) * pageSize, page * pageSize);
  const calendarDate = monthDateForTimeZone(timeZone, monthOffset);
  const monthLabel = calendarDate.toLocaleDateString("en", { month: "long", year: "numeric" });
  const resetFilters = () => {
    setQuery("");
    setStatusFilter("all");
    setPage(1);
  };
  const hasFilters = Boolean(query.trim()) || statusFilter !== "all";

  return (
    <div className="space-y-6 pb-8 sm:pb-0">
      {!embedded ? (
        <Header
          title="Attendance"
          detail="Review recorded sessions, daily summaries, and correction requests."
          action={
            <div className="flex flex-wrap items-center gap-2">
              {canRequestOvertime ? (
                <Button variant="secondary" onClick={() => setOtModal(true)}>
                  Request overtime
                </Button>
              ) : null}
              {canWrite ? <Button onClick={() => setModal(true)}>Request correction</Button> : null}
            </div>
          }
        />
      ) : null}

      <div className="space-y-4">
        <CalendarToolbar
          searchAriaLabel="Search attendance"
          searchPlaceholder="Search date or status…"
          query={query}
          onQueryChange={(value) => {
            setQuery(value);
            setPage(1);
          }}
          filterAriaLabel="Attendance status filter"
          filterValue={statusFilter}
          onFilterChange={(value) => {
            setStatusFilter(value);
            setPage(1);
          }}
          filterOptions={[
            ["all", "All statuses"],
            ...["complete", "below_standard", "missing_punch", "absent", "leave", "holiday"].map(
              (value) => [value, human(value)],
            ),
          ]}
          hasFilters={hasFilters}
          onClearFilters={resetFilters}
          viewGroupAriaLabel="Attendance view"
          view={view}
          onViewChange={setView}
          tableLabel="Table"
        />

        <AnimatedContent
          key={view}
          distance={10}
          direction="vertical"
          duration={0.22}
          ease="power3.out"
          initialOpacity={0}
          scrollTrigger={false}
        >
          {view === "calendar" ? (
            <MonthlyCalendar
            ariaLabel={`${monthLabel} attendance calendar`}
            calendarDate={calendarDate}
            monthOffset={monthOffset}
            onPrevMonth={() => setMonthOffset((value) => value - 1)}
            onNextMonth={() => setMonthOffset((value) => value + 1)}
            onToday={() => setMonthOffset(0)}
            weekStart={tenant?.week_start}
            todayKey={todayKey}
            legend={[
              ["Complete", "bg-[#34D399]"],
              ["Attention", "bg-[#FBBF24]"],
              ["Holiday", "bg-[#A78BFA]"],
            ]}
            getMobileDay={(localDate) => {
              const row = summaries.find((item) => item.local_date === localDate);
              const sessionInfo = sessionsByDate.get(localDate);
              const holiday = holidayByDate.get(localDate);
              const leave = approvedLeaveByDate.get(localDate);
              const isComplete = row?.status === "complete";
              const isCritical = row && ["missing_punch", "absent"].includes(row.status);
              const dots = [];
              const chips = [];
              if (holiday) {
                dots.push("bg-[#A78BFA]");
                chips.push({ label: holiday.name, tone: "violet" });
              }
              if (leave) {
                dots.push("bg-[#38BDF8]");
                chips.push({ label: "On leave", tone: "sky" });
              }
              if (row) {
                const statusTone = isComplete ? "emerald" : isCritical ? "red" : "amber";
                dots.push(
                  isComplete ? "bg-[#34D399]" : isCritical ? "bg-[#F87171]" : "bg-[#FBBF24]",
                );
                chips.push({
                  label: isComplete ? formatHoursMins(row.worked_mins) : human(row.status),
                  tone: statusTone,
                });
              } else if (sessionInfo?.hasOpen) {
                dots.push("bg-[#34D399]");
                chips.push({ label: "Clocked in", tone: "emerald" });
              }
              const items = [];
              if (holiday) {
                items.push(
                  <section key="h" className="py-3.5 first:pt-1 last:pb-1 space-y-1.5">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-medium text-[#A3A3A3]">Holiday</span>
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#DDD6FE]">
                        <span className="h-2 w-2 rounded-full bg-[#A78BFA]" aria-hidden="true" />
                        {human(holiday.observance_type)}
                      </span>
                    </div>
                    <p className="text-base font-semibold text-white">{holiday.name}</p>
                    {holiday.description ? (
                      <p className="text-sm leading-relaxed text-[#A3A3A3]">{holiday.description}</p>
                    ) : null}
                  </section>,
                );
              }
              if (leave) {
                const leaveLabel = leaveTypeById.get(leave.leave_type_id) || "On leave";
                items.push(
                  <section key="l" className="py-3.5 first:pt-1 last:pb-1 space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-medium text-[#A3A3A3]">Leave</span>
                      <Status value={leave.status} minimal />
                    </div>
                    <p className="text-base font-semibold text-white">{leaveLabel}</p>
                    <dl className="space-y-2 border-t border-white/10 pt-3 text-sm">
                      <div className="flex items-baseline justify-between gap-4">
                        <dt className="text-xs font-medium text-[#A3A3A3]">Dates</dt>
                        <dd className="text-right tabular-nums text-[#E5E5E5]">
                          {date(leave.start_date)} – {date(leave.end_date)}
                        </dd>
                      </div>
                      {leave.chargeable_amount !== undefined ? (
                        <div className="flex items-baseline justify-between gap-4">
                          <dt className="text-xs font-medium text-[#A3A3A3]">Duration</dt>
                          <dd className="text-right tabular-nums text-[#E5E5E5]">
                            {formatLeaveAmount(leave.chargeable_amount)}{" "}
                            {Number(leave.chargeable_amount) === 1 ? "day" : "days"}
                          </dd>
                        </div>
                      ) : null}
                    </dl>
                    {leave.reason ? (
                      <p className="text-xs leading-relaxed text-[#B3B3B3]">{leave.reason}</p>
                    ) : null}
                  </section>,
                );
              }
              if (row) {
                items.push(
                  <section key="r" className="py-3.5 first:pt-1 last:pb-1 space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-medium text-[#A3A3A3]">Attendance</span>
                      <Status value={row.status} minimal />
                    </div>
                    <p className="font-mono text-2xl font-bold tracking-tight tabular-nums text-white">
                      {formatHoursMins(row.worked_mins)}
                    </p>
                    <dl className="space-y-2 border-t border-white/10 pt-3 text-sm">
                      {sessionInfo ? (
                        <div className="flex items-baseline justify-between gap-4">
                          <dt className="text-xs font-medium text-[#A3A3A3]">Session window</dt>
                          <dd className="font-medium tabular-nums text-[#E5E5E5]">
                            {formatShortTime(sessionInfo.firstIn)} –{" "}
                            {sessionInfo.hasOpen
                              ? "Now"
                              : sessionInfo.lastOut
                                ? formatShortTime(sessionInfo.lastOut)
                                : "Recorded"}
                          </dd>
                        </div>
                      ) : null}
                      <div className="flex items-baseline justify-between gap-4">
                        <dt className="text-xs font-medium text-[#A3A3A3]">Scheduled</dt>
                        <dd className="font-mono tabular-nums text-[#E5E5E5]">
                          {formatHoursMins(row.scheduled_mins)}
                        </dd>
                      </div>
                      {Number(row.overtime_mins) > 0 ? (
                        <div className="flex items-baseline justify-between gap-4">
                          <dt className="text-xs font-medium text-[#A3A3A3]">Overtime</dt>
                          <dd className="font-mono font-semibold tabular-nums text-[#FDE68A]">
                            {formatHoursMins(row.overtime_mins)}
                          </dd>
                        </div>
                      ) : null}
                    </dl>
                  </section>,
                );
              } else if (sessionInfo?.hasOpen) {
                items.push(
                  <section key="o" className="py-3.5 first:pt-1 last:pb-1 space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-medium text-[#A3A3A3]">Attendance</span>
                      <Status value="clocked_in" minimal />
                    </div>
                    <p className="text-sm font-medium tabular-nums text-[#E5E5E5]">
                      Active session since {formatShortTime(sessionInfo.firstIn)}
                    </p>
                  </section>,
                );
              }
              return {
                dots,
                chips,
                summary: row ? human(row.status) : holiday?.name || (leave ? "On leave" : ""),
                agenda: items.length ? items : null,
              };
            }}
            renderDay={({ localDate, dayNum, isToday }) => {
              const row = summaries.find((item) => item.local_date === localDate);
              const sessionInfo = sessionsByDate.get(localDate);
              const holiday = holidayByDate.get(localDate);
              const leave = approvedLeaveByDate.get(localDate);
              const isComplete = row?.status === "complete";
              const isCritical = row && ["missing_punch", "absent"].includes(row.status);
              return (
                <>
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={
                        isToday
                          ? "inline-flex h-6 w-6 items-center justify-center rounded-full bg-white text-xs font-bold tabular-nums text-[#0A0A0A]"
                          : "text-xs font-semibold tabular-nums text-[#D4D4D4]"
                      }
                    >
                      {dayNum}
                    </span>
                    {row ? (
                      <span className="font-mono text-[11px] font-medium tabular-nums text-[#D4D4D4]">
                        {formatHoursMins(row.worked_mins)}
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-2 space-y-1">
                    {holiday ? (
                      <div
                        title={holiday.name}
                        className="truncate rounded-[6px] border-l-2 border-[#A78BFA] bg-[#1A1625] px-2 py-1 text-[11px] font-medium text-[#DDD6FE]"
                      >
                        {holiday.name}
                      </div>
                    ) : null}
                    {leave ? (
                      <div className="truncate rounded-[6px] border-l-2 border-[#38BDF8] bg-[#0F2429] px-2 py-1 text-[11px] font-medium text-[#7DD3FC]">
                        On leave
                      </div>
                    ) : null}
                    {row ? (
                      <div
                        className={`rounded-[6px] border-l-2 px-2 py-1 ${
                          isComplete
                            ? "border-[#34D399] bg-[#0E291C]/80"
                            : isCritical
                              ? "border-[#F87171] bg-[#2C1215]/80"
                              : "border-[#FBBF24] bg-[#29200A]/80"
                        }`}
                      >
                        <p
                          className={`truncate text-[11px] font-semibold ${
                            isComplete
                              ? "text-[#6EE7B7]"
                              : isCritical
                                ? "text-[#FCA5A5]"
                                : "text-[#FDE68A]"
                          }`}
                        >
                          {human(row.status)}
                        </p>
                        {sessionInfo ? (
                          <p className="truncate text-[10px] tabular-nums text-[#B3B3B3]">
                            {formatShortTime(sessionInfo.firstIn)} –{" "}
                            {sessionInfo.hasOpen
                              ? "Now"
                              : sessionInfo.lastOut
                                ? formatShortTime(sessionInfo.lastOut)
                                : ""}
                          </p>
                        ) : null}
                      </div>
                    ) : sessionInfo?.hasOpen ? (
                      <div className="rounded-[6px] border-l-2 border-[#34D399] bg-[#0E291C]/80 px-2 py-1">
                        <p className="truncate text-[11px] font-semibold text-[#6EE7B7]">
                          Clocked in
                        </p>
                        <p className="truncate text-[10px] tabular-nums text-[#B3B3B3]">
                          {formatShortTime(sessionInfo.firstIn)} – Now
                        </p>
                      </div>
                    ) : null}
                  </div>
                </>
              );
            }}
          />
        ) : visibleSummaries.length ? (
          <div className="space-y-3">
            <div className="divide-y divide-[#1F1F1F] border-t border-[#262626] md:hidden">
              {visibleSummaries.map((item) => (
                <div key={item.summary_id} className="space-y-1.5 py-3.5">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm font-semibold text-white">{date(item.local_date)}</span>
                    <Status value={item.status} minimal />
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs tabular-nums text-[#A3A3A3]">
                    <span>
                      Worked{" "}
                      <span className="font-mono font-medium text-[#E5E5E5]">
                        {formatHoursMins(item.worked_mins)}
                      </span>
                    </span>
                    <span>
                      Scheduled{" "}
                      <span className="font-mono">{formatHoursMins(item.scheduled_mins)}</span>
                    </span>
                    {Number(item.overtime_mins) > 0 ? (
                      <span>
                        OT <span className="font-mono">{formatHoursMins(item.overtime_mins)}</span>
                      </span>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
            <div
              tabIndex={0}
              role="region"
              aria-label="Attendance records"
              className="hidden overflow-x-auto rounded-[12px] border border-[#262626] bg-[#121212] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent md:block"
            >
              <table className="w-full min-w-[620px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#242424] bg-[#171717] text-xs font-semibold text-[#B3B3B3]">
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Date
                    </th>
                    <th scope="col" className="px-4 py-3 text-right font-semibold">
                      Worked
                    </th>
                    <th scope="col" className="px-4 py-3 text-right font-semibold">
                      Scheduled
                    </th>
                    <th scope="col" className="px-4 py-3 text-right font-semibold">
                      Overtime
                    </th>
                    <th scope="col" className="px-4 py-3 text-right font-semibold">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1F1F1F]">
                  {visibleSummaries.map((item) => (
                    <tr key={item.summary_id} className="transition-colors hover:bg-[#171717]">
                      <td className="px-4 py-3 whitespace-nowrap font-semibold text-white">
                        {date(item.local_date)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap font-mono tabular-nums text-[#E5E5E5]">
                        {formatHoursMins(item.worked_mins)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap font-mono tabular-nums text-[#B3B3B3]">
                        {formatHoursMins(item.scheduled_mins)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap font-mono tabular-nums text-[#B3B3B3]">
                        {Number(item.overtime_mins) > 0
                          ? formatHoursMins(item.overtime_mins)
                          : "—"}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <Status value={item.status} minimal />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={page}
              pageCount={pageCount}
              pageSize={pageSize}
              total={summaries.length}
              onPage={setPage}
              onPageSize={(value) => {
                setPageSize(value);
                setPage(1);
              }}
            />
          </div>
        ) : (
          <Empty
            title="No attendance matches"
            detail="Clear the search or status filter."
            action={
              hasFilters ? (
                <Button variant="secondary" size="sm" onClick={resetFilters}>
                  Clear filters
                </Button>
              ) : null
            }
          />
          )}
        </AnimatedContent>
      </div>

      {canRequestOvertime ? (
        <OvertimeRequest
          data={data}
          employee={employee}
          refresh={refresh}
          notify={notify}
          open={otModal}
          onClose={() => setOtModal(false)}
          hideTrigger={embedded || Boolean(onOvertimeModalChange)}
        />
      ) : null}

      <section aria-labelledby="correction-requests-title" className="space-y-4 pt-2">
        <h2 id="correction-requests-title" className="text-base font-semibold text-white">
          Correction requests
        </h2>
        {personalAdjustments.length ? (
          <div className="divide-y divide-[#1F1F1F] border-t border-[#262626] md:rounded-[12px] md:border md:bg-[#121212]">
            {personalAdjustments.map((item) => (
              <button
                type="button"
                key={item.adjustment_id}
                onClick={() => setSelectedAdjustment(item)}
                className="group flex w-full items-start justify-between gap-3 py-3.5 text-left transition-colors hover:bg-white/[0.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent md:px-4"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span className="text-sm font-semibold text-white transition-colors group-hover:text-accent">
                      {date(item.local_date)}
                    </span>
                    {(item.proposed?.clock_in || item.proposed?.clock_out) ? (
                      <span className="text-xs font-medium tabular-nums text-[#A3A3A3]">
                        {formatClockValue(item.proposed?.clock_in || item.original?.clock_in)} –{" "}
                        {formatClockValue(item.proposed?.clock_out || item.original?.clock_out)}
                      </span>
                    ) : null}
                  </div>
                  <p className="line-clamp-2 text-xs leading-relaxed text-[#B3B3B3]">
                    {item.reason}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2 pt-0.5">
                  <Status value={item.status} minimal />
                  <ChevronRight
                    className="h-4 w-4 text-[#666666] transition-colors group-hover:text-[#A3A3A3]"
                    aria-hidden="true"
                  />
                </div>
              </button>
            ))}
          </div>
        ) : (
          <Empty
            title="No correction requests"
            detail="Your submitted adjustments will appear here."
          />
        )}
      </section>

      {selectedAdjustment ? (
        <Modal
          title="Correction request"
          subtitle={date(selectedAdjustment.local_date)}
          close={() => setSelectedAdjustment(null)}
          maxWidth="max-w-md"
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-medium text-[#A3A3A3]">Status</span>
              <Status value={selectedAdjustment.status} />
            </div>
            <dl className="space-y-2.5 border-t border-white/10 pt-3.5 text-sm">
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-xs font-medium text-[#A3A3A3]">Date</dt>
                <dd className="text-right font-medium text-white">
                  {date(selectedAdjustment.local_date)}
                </dd>
              </div>
              {(selectedAdjustment.proposed?.clock_in || selectedAdjustment.proposed?.clock_out) ? (
                <div className="flex items-baseline justify-between gap-4">
                  <dt className="text-xs font-medium text-[#A3A3A3]">Time window</dt>
                  <dd className="text-right font-mono tabular-nums text-[#E5E5E5]">
                    {formatClockValue(
                      selectedAdjustment.proposed?.clock_in || selectedAdjustment.original?.clock_in,
                    )}{" "}
                    –{" "}
                    {formatClockValue(
                      selectedAdjustment.proposed?.clock_out || selectedAdjustment.original?.clock_out,
                    )}
                  </dd>
                </div>
              ) : null}
              {selectedAdjustment.submitted_at ? (
                <div className="flex items-baseline justify-between gap-4">
                  <dt className="text-xs font-medium text-[#A3A3A3]">Submitted</dt>
                  <dd className="text-right tabular-nums text-[#D4D4D4]">
                    {dateTime(selectedAdjustment.submitted_at)}
                  </dd>
                </div>
              ) : null}
            </dl>
            <div className="border-t border-white/10 pt-3.5 space-y-1.5">
              <p className="text-xs font-medium text-[#A3A3A3]">Reason</p>
              <p className="text-sm leading-relaxed text-[#E5E5E5]">
                {selectedAdjustment.reason}
              </p>
            </div>
            {selectedAdjustment.decision_note ? (
              <div className="border-t border-white/10 pt-3.5 space-y-1.5">
                <p className="text-xs font-medium text-[#A3A3A3]">Decision note</p>
                <p className="text-sm leading-relaxed text-[#D4D4D4]">
                  {selectedAdjustment.decision_note}
                </p>
              </div>
            ) : null}
            {canWrite && selectedAdjustment.status === "pending" ? (
              <div className="border-t border-white/10 pt-4">
                <Button
                  type="button"
                  variant="secondary"
                  className="min-h-[44px] w-full sm:w-auto"
                  onClick={() => withdraw(selectedAdjustment)}
                >
                  Withdraw request
                </Button>
              </div>
            ) : null}
          </div>
        </Modal>
      ) : null}

      {modal && (
        <Modal
          title="Request attendance correction"
          close={() => setModal(false)}
        >
          <form ref={formRef} onSubmit={submit} className="space-y-4" noValidate>
            <Field
              label="Date"
              type="date"
              value={form.local_date}
              required
              error={formErrors.local_date}
              onChange={(v) => updateForm({ local_date: v })}
            />
            <div className="grid grid-cols-2 gap-3">
              <Field
                label="Clock in"
                type="time"
                value={form.start}
                required
                error={formErrors.start}
                onChange={(v) => updateForm({ start: v })}
              />
              <Field
                label="Clock out"
                type="time"
                value={form.end}
                required
                error={formErrors.end}
                onChange={(v) => updateForm({ end: v })}
              />
            </div>
            <Field
              label="Reason"
              value={form.reason}
              required
              error={formErrors.reason}
              helperText="Explain what needs correcting and, if relevant, what caused the mismatch."
              onChange={(v) => updateForm({ reason: v })}
            />
            {formErrors.form ? (
              <p
                role="alert"
                className="rounded-[8px] border border-[#5C2323] bg-[#1A1010] p-3 text-sm text-[#FECACA]"
              >
                {formErrors.form}
              </p>
            ) : null}
            <Button disabled={busy} className="w-full">
              {busy ? "Submitting…" : "Submit for approval"}
            </Button>
          </form>
        </Modal>
      )}
    </div>
  );
}

function OvertimeRequest({
  data,
  employee,
  refresh,
  notify,
  open,
  onClose,
  hideTrigger = false,
}) {
  const [internalModal, setInternalModal] = useState(false);
  const modal = open ?? internalModal;
  const closeModal = () => {
    setInternalModal(false);
    onClose?.();
  };
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    local_date: new Date().toISOString().slice(0, 10),
    start_time: "18:00",
    end_time: "20:00",
    reason: "",
  });
  const requests = data["overtime-requests"]
    .filter((item) => item.employee_id === employee?.employee_id)
    .sort((left, right) => right.local_date.localeCompare(left.local_date));
  const minutes = timeIntervalMinutes(form.start_time, form.end_time);
  const submit = async (event) => {
    event.preventDefault();
    if (minutes <= 0) {
      notify("End time must be after start time.", "error");
      return;
    }
    setBusy(true);
    try {
      const row = await api.create("overtime-requests", {
        employee_id: employee.employee_id,
        local_date: form.local_date,
        start_time: form.start_time,
        end_time: form.end_time,
        requested_mins: minutes,
        reason: form.reason,
        status: "draft",
        approver_id: null,
        submitted_at: null,
        decided_at: null,
        decision_note: null,
        version: 0,
        created_at: new Date().toISOString(),
      });
      await api.transition(`/overtime-requests/${row.overtime_request_id}/submit`, {}, row.version);
      notify("Overtime request submitted for approval.");
      closeModal();
      setForm({ ...form, reason: "" });
      await refresh({ background: true });
    } catch (error) {
      notify(error.message, "error");
    } finally {
      setBusy(false);
    }
  };
  const withdraw = async (item) => {
    if (!window.confirm("Withdraw this pending overtime request?")) return;
    try {
      await api.transition(`/overtime-requests/${item.overtime_request_id}/withdraw`, {}, item.version);
      notify("Overtime request withdrawn.");
      await refresh({ background: true });
    } catch (error) {
      notify(error.message, "error");
    }
  };
  return (
    <>
      {!hideTrigger ? (
        <Button variant="secondary" onClick={() => setInternalModal(true)}>
          Request overtime
        </Button>
      ) : null}
      {modal ? (
        <Modal title="Request overtime" close={closeModal}>
          <form onSubmit={submit} className="space-y-4">
            <Field
              label="Date"
              type="date"
              required
              value={form.local_date}
              onChange={(value) => setForm({ ...form, local_date: value })}
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                label="Start time"
                type="time"
                required
                value={form.start_time}
                onChange={(value) => setForm({ ...form, start_time: value })}
              />
              <Field
                label="End time"
                type="time"
                required
                value={form.end_time}
                onChange={(value) => setForm({ ...form, end_time: value })}
              />
            </div>
            <Field
              label="Reason"
              required
              value={form.reason}
              onChange={(value) => setForm({ ...form, reason: value })}
            />
            <div className="rounded-[12px] border border-[#292929] bg-[#161616] p-4 text-sm">
              Requested overtime:{" "}
              <b className="tabular-nums text-white">{Math.max(0, minutes)} minutes</b>
              <p className="mt-1 text-xs text-[#A3A3A3]">
                Your reporting manager is the normal approver. HR can approve organization-wide requests.
              </p>
            </div>
            <Button className="w-full" disabled={busy || minutes <= 0}>
              {busy ? "Submitting…" : "Submit for approval"}
            </Button>
          </form>
        </Modal>
      ) : null}
      {requests.length ? (
        <section aria-labelledby="overtime-requests-title" className="space-y-3">
          <h2 id="overtime-requests-title" className="text-base font-semibold text-white">
            Overtime requests
          </h2>
          <div className="rounded-[12px] border border-[#262626] bg-[#121212]">
            <div className="divide-y divide-[#1F1F1F]">
              {requests.map((item) => (
                <div
                  className="flex flex-col justify-between gap-3 px-4 py-3 sm:flex-row sm:items-center"
                  key={item.overtime_request_id}
                >
                  <div>
                    <p className="text-sm font-semibold tabular-nums text-white">
                      {date(item.local_date)} · {item.start_time.slice(0, 5)}–{item.end_time.slice(0, 5)}
                    </p>
                    <p className="mt-1 text-xs text-[#A3A3A3] tabular-nums">
                      {formatHoursMins(item.requested_mins)} · {item.reason}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <Status value={item.status} minimal />
                    {item.status === "pending" ? (
                      <Button variant="secondary" size="sm" onClick={() => withdraw(item)}>
                        Withdraw
                      </Button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      ) : null}
    </>
  );
}

function Leave({
  data,
  employee,
  refresh,
  notify,
  canWrite,
  tenant,
  embedded = false,
  requestModalOpen,
  onRequestModalChange,
}) {
  // HR can load tenant-wide data for team and organization workspaces, but
  // this page is the signed-in employee's personal leave workspace.
  const leaveOptions = data["leave-options"] || [];
  const personalLedgerEntries = data["leave-ledger-entries"].filter(
    (item) => item.employee_id === employee.employee_id,
  );
  const personalRequests = data["leave-requests"].filter(
    (item) => item.employee_id === employee.employee_id,
  );
  const [internalModal, setInternalModal] = useState(false);
  const modal = requestModalOpen ?? internalModal;
  const setModal = onRequestModalChange ?? setInternalModal;
  const [busy, setBusy] = useState(false);
  const [currentTime, setCurrentTime] = useState(() => Date.now());
  const [formErrors, setFormErrors] = useState({});
  const formRef = useRef(null);
  const timeZone = tenant?.timezone || "UTC";
  const todayKey = localDateForTimeZone(timeZone);
  const types = leaveOptions;
  const [form, setForm] = useState({
    leave_type_id: "",
    start_date: "",
    end_date: "",
    partial_day: "none",
    partial_start_time: "07:00",
    partial_end_time: "10:00",
    reason: "",
  });
  const selectedType = types.find((type) => type.leave_type_id === form.leave_type_id);
  const customMinutes = timeIntervalMinutes(form.partial_start_time, form.partial_end_time);
  const projectedDays = Math.max(
    0,
    form.partial_day === "custom_hours"
      ? form.start_date === form.end_date && customMinutes > 0
        ? partialLeaveCharge(customMinutes, selectedType?.unit)
        : 0
      : chargeableDays(form.start_date, form.end_date, data.holidays) -
        (form.partial_day === "none" ? 0 : 0.5),
  );
  const selectedBalance = selectedType;
  const updateForm = (patch) => {
    setForm((current) => ({ ...current, ...patch }));
    setFormErrors((current) => {
      const next = { ...current };
      Object.keys(patch).forEach((key) => delete next[key]);
      if ("start_date" in patch || "end_date" in patch) {
        delete next.dateRange;
      }
      if ("partial_start_time" in patch || "partial_end_time" in patch) {
        delete next.partial_end_time;
      }
      delete next.form;
      return next;
    });
  };
  const validateForm = () => {
    const next = {};
    if (!form.leave_type_id) next.leave_type_id = "Choose a leave type.";
    if (!form.start_date) next.start_date = "Enter a valid From date as MM/DD/YYYY.";
    if (!form.end_date) next.end_date = "Enter a valid To date as MM/DD/YYYY.";
    if (form.start_date && form.end_date && form.end_date < form.start_date) {
      next.end_date = "The To date must be on or after the From date.";
    } else if (
      form.partial_day === "custom_hours" &&
      form.start_date &&
      form.end_date &&
      form.start_date !== form.end_date
    ) {
      next.end_date = "Custom-hour leave must use the same date for From and To.";
    } else if (form.partial_day === "custom_hours" && customMinutes <= 0) {
      next.partial_end_time = "End time must be later than start time.";
    } else if (
      form.start_date &&
      form.end_date &&
      form.partial_day !== "custom_hours" &&
      projectedDays <= 0
    ) {
      next.dateRange =
        "Choose at least one working day; weekends and holidays are not chargeable.";
    }
    if (!form.reason.trim()) next.reason = "Explain why you need this leave.";
    if (
      selectedType &&
      !selectedType.allow_negative &&
      projectedDays > Number(selectedType.available)
    ) {
      next.form = `This request exceeds the ${formatLeaveAmount(selectedType.available)} ${selectedType.unit} currently available after pending requests.`;
    }
    return next;
  };
  useEffect(() => {
    if (types[0] && !form.leave_type_id)
      setForm((value) => ({ ...value, leave_type_id: types[0].leave_type_id }));
  }, [types, form.leave_type_id]);
  useEffect(() => {
    if (selectedType && !selectedType.allow_partial_day && form.partial_day !== "none")
      setForm((value) => ({ ...value, partial_day: "none" }));
  }, [selectedType, form.partial_day]);
  useEffect(() => {
    const timer = window.setInterval(() => setCurrentTime(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const submit = async (event) => {
    event.preventDefault();
    const nextErrors = validateForm();
    if (Object.keys(nextErrors).length) {
      setFormErrors(nextErrors);
      window.setTimeout(() => {
        formRef.current?.querySelector("[aria-invalid=\"true\"]")?.focus();
      }, 0);
      return;
    }
    setBusy(true);
    let createdRow = null;
    try {
      createdRow = await api.create("leave-requests", {
        employee_id: employee.employee_id,
        leave_type_id: form.leave_type_id,
        start_date: form.start_date,
        end_date: form.end_date,
        partial_day: form.partial_day,
        partial_start_time: form.partial_day === "custom_hours" ? form.partial_start_time : null,
        partial_end_time: form.partial_day === "custom_hours" ? form.partial_end_time : null,
        partial_minutes:
          form.partial_day === "custom_hours"
            ? timeIntervalMinutes(form.partial_start_time, form.partial_end_time)
            : null,
        chargeable_amount: projectedDays,
        reason: form.reason,
        attachment_ids: [],
        status: "draft",
        approver_id: null,
        submitted_at: null,
        decided_at: null,
        decision_note: null,
        version: 0,
      });
      await api.transition(
        `/leave-requests/${createdRow.request_id}/submit`,
        {},
        createdRow.version,
      );
      notify("Leave request submitted.");
      setModal(false);
      await refresh({ background: true });
    } catch (e) {
      if (createdRow) {
        try {
          await api.remove(
            "leave-requests",
            createdRow.request_id,
            createdRow.version,
          );
        } catch (cleanupError) {
          if (cleanupError.status !== 409) console.error(cleanupError);
        }
      }
      setFormErrors({ form: e.message });
      notify(e.message, "error");
    } finally {
      setBusy(false);
    }
  };
  const typeName = (id) =>
    types.find((type) => type.leave_type_id === id)?.name || "Leave";
  const [busyRequestId, setBusyRequestId] = useState("");
  const transitionRequest = async (item, action, confirmation, successMessage) => {
    if (!window.confirm(confirmation)) return;
    setBusyRequestId(item.request_id);
    try {
      await api.transition(
        `/leave-requests/${item.request_id}/${action}`,
        {},
        item.version,
      );
      notify(successMessage);
      await refresh({ background: true });
    } catch (error) {
      notify(error.message, "error");
    } finally {
      setBusyRequestId("");
    }
  };
  const withdraw = (item) =>
    transitionRequest(
      item,
      "withdraw",
      "Withdraw this pending leave request?",
      "Leave request withdrawn.",
    );
  const cancel = (item) =>
    transitionRequest(
      item,
      "cancel",
      "Cancel this approved leave request? The charged leave will be returned to your balance.",
      "Approved leave cancelled and balance restored.",
    );
  const submitDraft = async (item) => {
    setBusyRequestId(item.request_id);
    try {
      await api.transition(
        `/leave-requests/${item.request_id}/submit`,
        {},
        item.version,
      );
      notify("Draft leave request submitted.");
      await refresh({ background: true });
    } catch (error) {
      notify(error.message, "error");
    } finally {
      setBusyRequestId("");
    }
  };
  const discardDraft = async (item) => {
    if (!window.confirm("Discard this draft leave request?")) return;
    setBusyRequestId(item.request_id);
    try {
      await api.remove("leave-requests", item.request_id, item.version);
      notify("Draft leave request discarded.");
      await refresh({ background: true });
    } catch (error) {
      notify(error.message, "error");
    } finally {
      setBusyRequestId("");
    }
  };
  const [view, setView] = useState("calendar");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [monthOffset, setMonthOffset] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const leaveRows = personalRequests
    .filter((item) => statusFilter === "all" || item.status === statusFilter)
    .filter((item) =>
      `${typeName(item.leave_type_id)} ${item.reason} ${item.start_date} ${item.end_date}`
        .toLowerCase()
        .includes(query.toLowerCase()),
    )
    .sort((left, right) => right.start_date.localeCompare(left.start_date));
  const leavePageCount = Math.max(1, Math.ceil(leaveRows.length / pageSize));
  const visibleLeaveRows = leaveRows.slice((page - 1) * pageSize, page * pageSize);
  const calendarLeaveRows = leaveRows.filter((item) =>
    ["pending", "approved"].includes(item.status),
  );
  const leaveCalendarDate = monthDateForTimeZone(timeZone, monthOffset);
  const leaveMonthLabel = leaveCalendarDate.toLocaleDateString("en", {
    month: "long",
    year: "numeric",
  });
  const holidayByDate = useMemo(() => {
    const map = new Map();
    for (const item of data.holidays || []) {
      if (item.status === "active") map.set(item.local_date, item);
    }
    return map;
  }, [data.holidays]);

  const leaveTypeById = useMemo(
    () => new Map((data["leave-types"] || []).map((item) => [item.leave_type_id, item.name])),
    [data],
  );
  const resetFilters = () => {
    setQuery("");
    setStatusFilter("all");
    setPage(1);
  };
  const hasFilters = Boolean(query.trim()) || statusFilter !== "all";

  return (
    <div className="space-y-6 pb-8 sm:pb-0">
      {!embedded ? (
        <Header
          title="Leave"
          detail="View balances and submit time-away requests."
          action={
            canWrite ? (
              <Button onClick={() => { setFormErrors({}); setModal(true); }}>
                Request leave
              </Button>
            ) : null
          }
        />
      ) : null}

      <div className="space-y-4">
        <CalendarToolbar
          searchAriaLabel="Search leave"
          searchPlaceholder="Search leave or reason…"
          query={query}
          onQueryChange={(value) => {
            setQuery(value);
            setPage(1);
          }}
          filterAriaLabel="Leave status filter"
          filterValue={statusFilter}
          onFilterChange={(value) => {
            setStatusFilter(value);
            setPage(1);
          }}
          filterOptions={[
            ["all", "All statuses"],
            ...["draft", "pending", "approved", "rejected", "withdrawn", "cancelled"].map(
              (value) => [value, human(value)],
            ),
          ]}
          hasFilters={hasFilters}
          onClearFilters={resetFilters}
          viewGroupAriaLabel="Leave view"
          view={view}
          onViewChange={setView}
          tableLabel="List"
        />

        <AnimatedContent
          key={view}
          distance={10}
          direction="vertical"
          duration={0.22}
          ease="power3.out"
          initialOpacity={0}
          scrollTrigger={false}
        >
          {view === "calendar" ? (
            <MonthlyCalendar
            ariaLabel={`${leaveMonthLabel} leave calendar`}
            calendarDate={leaveCalendarDate}
            monthOffset={monthOffset}
            onPrevMonth={() => setMonthOffset((value) => value - 1)}
            onNextMonth={() => setMonthOffset((value) => value + 1)}
            onToday={() => setMonthOffset(0)}
            weekStart={tenant?.week_start}
            todayKey={todayKey}
            legend={[
              ["Approved", "bg-[#34D399]"],
              ["Pending", "bg-[#FBBF24]"],
              ["Holiday", "bg-[#A78BFA]"],
            ]}
            getMobileDay={(localDate) => {
              const chargeable = chargeableDays(localDate, localDate, data.holidays) > 0;
              const holiday = holidayByDate.get(localDate);
              const matches = chargeable
                ? calendarLeaveRows.filter(
                    (item) => item.start_date <= localDate && item.end_date >= localDate,
                  )
                : [];
              const dots = [];
              const chips = [];
              if (holiday) {
                dots.push("bg-[#A78BFA]");
                chips.push({ label: holiday.name, tone: "violet" });
              }
              matches.forEach((item) => {
                chips.push({
                  label: typeName(item.leave_type_id),
                  tone: item.status === "approved" ? "emerald" : "amber",
                });
              });
              if (matches.some((item) => item.status === "approved")) dots.push("bg-[#34D399]");
              if (matches.some((item) => item.status === "pending")) dots.push("bg-[#FBBF24]");
              const items = [];
              if (holiday) {
                items.push(
                  <section key="h" className="py-3.5 first:pt-1 last:pb-1 space-y-1.5">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-medium text-[#A3A3A3]">Holiday</span>
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#DDD6FE]">
                        <span className="h-2 w-2 rounded-full bg-[#A78BFA]" aria-hidden="true" />
                        {human(holiday.observance_type)}
                      </span>
                    </div>
                    <p className="text-base font-semibold text-white">{holiday.name}</p>
                    {holiday.description ? (
                      <p className="text-sm leading-relaxed text-[#A3A3A3]">{holiday.description}</p>
                    ) : null}
                  </section>,
                );
              }
              matches.forEach((item) => {
                items.push(
                  <section key={item.request_id} className="py-3.5 first:pt-1 last:pb-1 space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-medium text-[#A3A3A3]">Leave request</span>
                      <Status value={item.status} minimal />
                    </div>
                    <p className="text-base font-semibold text-white">{typeName(item.leave_type_id)}</p>
                    <dl className="space-y-2 border-t border-white/10 pt-3 text-sm">
                      <div className="flex items-baseline justify-between gap-4">
                        <dt className="text-xs font-medium text-[#A3A3A3]">Dates</dt>
                        <dd className="text-right tabular-nums text-[#E5E5E5]">
                          {date(item.start_date)} – {date(item.end_date)}
                        </dd>
                      </div>
                      <div className="flex items-baseline justify-between gap-4">
                        <dt className="text-xs font-medium text-[#A3A3A3]">Duration</dt>
                        <dd className="text-right tabular-nums text-[#E5E5E5]">
                          {formatLeaveAmount(item.chargeable_amount)}{" "}
                          {Number(item.chargeable_amount) === 1 ? "day" : "days"}
                        </dd>
                      </div>
                    </dl>
                    {item.reason ? (
                      <p className="text-xs leading-relaxed text-[#B3B3B3]">{item.reason}</p>
                    ) : null}
                  </section>,
                );
              });
              return {
                dots,
                chips,
                summary: holiday?.name || matches.map((item) => typeName(item.leave_type_id)).join(", "),
                agenda: items.length ? items : null,
              };
            }}
            renderDay={({ localDate, dayNum, isToday }) => {
              const chargeable = chargeableDays(localDate, localDate, data.holidays) > 0;
              const holiday = holidayByDate.get(localDate);
              const matches = chargeable
                ? calendarLeaveRows.filter(
                    (item) => item.start_date <= localDate && item.end_date >= localDate,
                  )
                : [];
              return (
                <>
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={
                        isToday
                          ? "inline-flex h-6 w-6 items-center justify-center rounded-full bg-white text-xs font-bold tabular-nums text-[#0A0A0A]"
                          : "text-xs font-semibold tabular-nums text-[#D4D4D4]"
                      }
                    >
                      {dayNum}
                    </span>
                  </div>
                  <div className="mt-2 space-y-1">
                    {holiday ? (
                      <div
                        title={holiday.name}
                        className="truncate rounded-[6px] border-l-2 border-[#A78BFA] bg-[#1A1625] px-2 py-1 text-[11px] font-medium text-[#DDD6FE]"
                      >
                        {holiday.name}
                      </div>
                    ) : null}
                    {matches.map((item) => {
                      const approved = item.status === "approved";
                      return (
                        <div
                          key={item.request_id}
                          title={`${typeName(item.leave_type_id)} · ${human(item.status)}`}
                          className={`truncate rounded-[6px] border-l-2 px-2 py-1 text-[11px] font-medium ${
                            approved
                              ? "border-[#34D399] bg-[#0E291C]/80 text-[#6EE7B7]"
                              : "border-[#FBBF24] bg-[#29200A]/80 text-[#FDE68A]"
                          }`}
                        >
                          {typeName(item.leave_type_id)}
                        </div>
                      );
                    })}
                  </div>
                </>
              );
            }}
          />
        ) : visibleLeaveRows.length ? (
          <div className="space-y-3">
            <div className="divide-y divide-[#1F1F1F] border-t border-[#262626] md:hidden">
              {visibleLeaveRows.map((item) => (
                <div key={item.request_id} className="space-y-1.5 py-3.5">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm font-semibold text-white">
                      {typeName(item.leave_type_id)}
                    </span>
                    <Status value={item.status} minimal />
                  </div>
                  <p className="text-xs tabular-nums text-[#A3A3A3]">
                    {date(item.start_date)} – {date(item.end_date)} ·{" "}
                    {formatLeaveAmount(item.chargeable_amount)}{" "}
                    {Number(item.chargeable_amount) === 1 ? "day" : "days"}
                  </p>
                  {item.reason ? (
                    <p className="text-xs text-[#8C8C8C]">{item.reason}</p>
                  ) : null}
                </div>
              ))}
            </div>
            <div
              tabIndex={0}
              role="region"
              aria-label="Leave requests"
              className="hidden overflow-x-auto rounded-[12px] border border-[#262626] bg-[#121212] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent md:block"
            >
              <table className="w-full min-w-[680px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#242424] bg-[#171717] text-xs font-semibold text-[#B3B3B3]">
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Leave type
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Dates
                    </th>
                    <th scope="col" className="px-4 py-3 text-right font-semibold">
                      Charge
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Reason
                    </th>
                    <th scope="col" className="px-4 py-3 text-right font-semibold">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1F1F1F]">
                  {visibleLeaveRows.map((item) => (
                    <tr key={item.request_id} className="transition-colors hover:bg-[#171717]">
                      <td className="px-4 py-3 font-semibold text-white">
                        {typeName(item.leave_type_id)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap tabular-nums text-[#D4D4D4]">
                        {date(item.start_date)} – {date(item.end_date)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap font-mono tabular-nums text-[#E5E5E5]">
                        {formatLeaveAmount(item.chargeable_amount)}
                      </td>
                      <td className="max-w-xs truncate px-4 py-3 text-[#B3B3B3]">{item.reason}</td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <Status value={item.status} minimal />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={page}
              pageCount={leavePageCount}
              pageSize={pageSize}
              total={leaveRows.length}
              onPage={setPage}
              onPageSize={(value) => {
                setPageSize(value);
                setPage(1);
              }}
            />
          </div>
        ) : (
          <Empty
            title="No leave matches"
            detail="Clear the search or status filter."
            action={
              hasFilters ? (
                <Button variant="secondary" size="sm" onClick={resetFilters}>
                  Clear filters
                </Button>
              ) : null
            }
          />
          )}
        </AnimatedContent>
      </div>

      <section aria-labelledby="leave-tab-balances-title" className="space-y-3">
        <h2 id="leave-tab-balances-title" className="text-base font-semibold text-white">
          Leave balances
        </h2>
        {leaveOptions.length ? (
          <div className="divide-y divide-[#1F1F1F] border-t border-[#262626] md:grid md:grid-cols-2 md:gap-4 md:divide-y-0 md:border-t-0 lg:grid-cols-3">
            {leaveOptions.map((item) => (
              <div
                key={item.policy_id}
                className="py-3.5 md:monochrome-stat md:rounded-[12px] md:border md:p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-white">{typeName(item.leave_type_id)}</p>
                  <span className="text-xs font-medium text-[#A8A8A8]">
                    {leaveCadenceLabel(item)}
                  </span>
                </div>
                <p className="mt-2 flex items-baseline gap-2">
                  <span className="text-2xl font-bold tracking-tight tabular-nums text-white">
                    {formatLeaveAmount(item.remaining)}
                  </span>
                  <span className="text-xs text-[#B3B3B3]">{item.unit} remaining</span>
                </p>
                <p className="mt-2 border-t border-[#222222] pt-2 text-xs text-[#A8A8A8] tabular-nums">
                  {formatLeaveAmount(item.available)} available · {formatLeaveAmount(item.pending)} pending · {formatLeaveAmount(item.used)} used
                </p>
                <details className="mt-3 text-xs">
                  <summary className="cursor-pointer font-semibold text-[#D4D4D4] hover:text-white">
                    Balance details and ledger
                  </summary>
                  <div className="mt-3 grid grid-cols-2 gap-3 border-t border-[#222222] pt-3">
                    <Row label="Accrued" value={formatLeaveAmount(item.accrued)} />
                    <Row label="Carried over" value={formatLeaveAmount(item.carried_over)} />
                    <Row label="Manual" value={formatLeaveAmount(item.manual_adjustments)} />
                    <Row label="Allowance" value={formatLeaveAmount(item.annual_allotment)} />
                    <Row label="As of" value={item.as_of ? date(item.as_of) : "Not credited yet"} />
                  </div>
                  <div className="mt-3 divide-y divide-[#1F1F1F]">
                    {personalLedgerEntries
                      .filter((entry) => entry.leave_type_id === item.leave_type_id)
                      .map((entry) => (
                        <div key={entry.entry_id} className="py-2">
                          <p className="font-semibold text-white tabular-nums">
                            {human(entry.entry_type)} · {formatLeaveAmount(entry.amount)}
                          </p>
                          <p className="mt-1 text-xs text-[#A3A3A3]">
                            {date(entry.effective_date)} · {entry.reason}
                          </p>
                        </div>
                      ))}
                  </div>
                </details>
              </div>
            ))}
          </div>
        ) : (
          <Empty
            title="No eligible leave balances"
            detail="Your active job has no assigned leave policies."
          />
        )}
      </section>

      <section aria-labelledby="leave-request-history-title" className="space-y-3">
        <h2 id="leave-request-history-title" className="text-base font-semibold text-white">
          Request history
        </h2>
        {personalRequests.length ? (
          <div className="divide-y divide-[#1F1F1F] border-t border-[#262626] md:rounded-[12px] md:border md:bg-[#121212]">
            {visibleLeaveRows.map((item) => (
              <div
                className="flex flex-col justify-between gap-3 py-3.5 md:flex-row md:items-center md:px-4 md:py-3"
                key={item.request_id}
              >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white">{typeName(item.leave_type_id)}</p>
                    <p className="mt-1 text-xs text-[#A3A3A3] tabular-nums">
                      {date(item.start_date)} – {date(item.end_date)} ·{" "}
                      {item.partial_day === "custom_hours"
                        ? `${item.partial_start_time?.slice(0, 5)}–${item.partial_end_time?.slice(0, 5)} · `
                        : ""}
                      {formatLeaveAmount(item.chargeable_amount)}{" "}
                      {Number(item.chargeable_amount) === 1 ? "day" : "days"} · {item.reason}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center justify-between gap-3 md:justify-end">
                    <Status value={item.status} minimal />
                    <div className="flex items-center gap-2">
                    {canWrite && item.status === "draft" && (
                      <>
                        <Button
                          size="sm"
                          disabled={Boolean(busyRequestId)}
                          onClick={() => submitDraft(item)}
                        >
                          {busyRequestId === item.request_id ? "Submitting…" : "Submit draft"}
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={Boolean(busyRequestId)}
                          onClick={() => discardDraft(item)}
                        >
                          Discard
                        </Button>
                      </>
                    )}
                    {canWrite && item.status === "pending" && (
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={Boolean(busyRequestId)}
                        onClick={() => withdraw(item)}
                      >
                        {busyRequestId === item.request_id ? "Withdrawing…" : "Withdraw"}
                      </Button>
                    )}
                    {canWrite &&
                      item.status === "approved" &&
                      !hasLeavePeriodEnded(
                        item,
                        tenant?.timezone || "UTC",
                        new Date(currentTime),
                      ) && (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={Boolean(busyRequestId)}
                          onClick={() => cancel(item)}
                        >
                          {busyRequestId === item.request_id ? "Cancelling…" : "Cancel leave"}
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
          </div>
        ) : (
          <Empty
            title="No leave requests"
            detail="Use Request leave to plan time away."
          />
        )}
      </section>

      {modal && (
        <Modal title="Request leave" close={() => setModal(false)}>
          <form ref={formRef} onSubmit={submit} className="space-y-4" noValidate>
            <label className="block text-sm font-semibold">
              Leave type<span aria-hidden="true" className="ml-1 text-red-700">*</span>
              <select
                id="leave-type"
                aria-label="Leave type"
                aria-invalid={Boolean(formErrors.leave_type_id)}
                aria-describedby={formErrors.leave_type_id ? "leave-type-error" : undefined}
                required
                value={form.leave_type_id}
                onChange={(e) => updateForm({ leave_type_id: e.target.value })}
                className={`glass-select mt-2 h-10 w-full rounded-[8px] border bg-white px-3 text-sm ${formErrors.leave_type_id ? "border-red-500" : ""}`}
              >
                {types.map((type) => (
                  <option key={type.leave_type_id} value={type.leave_type_id}>
                    {type.name} — {formatLeaveAmount(type.remaining)} {type.unit} remaining
                  </option>
                ))}
              </select>
              {formErrors.leave_type_id ? (
                <p id="leave-type-error" role="alert" className="mt-1 text-sm font-normal text-red-700">
                  {formErrors.leave_type_id}
                </p>
              ) : null}
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <UsDateField
                label="From"
                value={form.start_date}
                required
                error={formErrors.start_date}
                onChange={(v) => updateForm({ start_date: v })}
              />
              <UsDateField
                label="To"
                value={form.end_date}
                required
                min={form.start_date || undefined}
                error={formErrors.end_date || formErrors.dateRange}
                onChange={(v) => updateForm({ end_date: v })}
              />
            </div>
            <label className="block text-sm font-semibold">
              Duration
              <select
                aria-label="Leave duration"
                value={form.partial_day}
                disabled={selectedType && !selectedType.allow_partial_day}
                onChange={(e) => updateForm({ partial_day: e.target.value })}
                className="glass-select mt-2 h-10 w-full rounded-[8px] border bg-white px-3 text-sm"
              >
                <option value="none">Full days</option>
                <option value="start_half">Half day on start</option>
                <option value="end_half">Half day on end</option>
                <option value="custom_hours">Custom hours</option>
              </select>
              {selectedType && !selectedType.allow_partial_day ? (
                <span className="mt-1 block text-xs font-normal text-muted-foreground">
                  This leave policy allows full days only.
                </span>
              ) : null}
            </label>
            {form.partial_day === "custom_hours" && (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field
                  label="Partial start"
                  type="time"
                  required
                  value={form.partial_start_time}
                  onChange={(value) => updateForm({ partial_start_time: value })}
                />
                <Field
                  label="Partial end"
                  type="time"
                  required
                  value={form.partial_end_time}
                  error={formErrors.partial_end_time}
                  onChange={(value) => updateForm({ partial_end_time: value })}
                />
                <p className="text-xs text-muted-foreground sm:col-span-2">
                  Times use the organization timezone. Custom-hour leave must use the same date.
                </p>
              </div>
            )}
            <Field
              label="Reason"
              value={form.reason}
              required
              helperText="Briefly explain why you need leave; include relevant context your approver should know."
              error={formErrors.reason}
              onChange={(v) => updateForm({ reason: v })}
            />
            <div className="rounded-[12px] border border-[#292929] bg-[#161616] p-4 text-sm">
              <b className="text-white">Request preview</b>
              <p className="mt-1 text-[#D4D4D4] tabular-nums">
                Projected charge:{" "}
                {!form.start_date || !form.end_date || formErrors.dateRange || formErrors.end_date
                  ? "Enter a valid working-day range"
                  : `${projectedDays.toFixed(2)} ${selectedType?.unit || "unit"}`}
              </p>
              <p className="mt-1 text-[#A8A8A8] tabular-nums">
                Projected available after this request:{" "}
                {!form.start_date || !form.end_date || formErrors.dateRange || formErrors.end_date
                  ? "—"
                  : selectedBalance
                    ? formatLeaveAmount(Number(selectedBalance.available) - projectedDays)
                    : "Unavailable"}
              </p>
            </div>
            {formErrors.form ? (
              <p
                role="alert"
                className="rounded-[8px] border border-[#5C2323] bg-[#1A1010] p-3 text-sm text-[#FECACA]"
              >
                {formErrors.form}
              </p>
            ) : null}
            <Button disabled={busy || !types.length} aria-busy={busy} className="w-full">
              {busy ? "Submitting…" : "Submit request"}
            </Button>
          </form>
        </Modal>
      )}
    </div>
  );
}

const CALENDAR_TABS = ["attendance", "leave", "holidays"];

function CalendarWorkspace({
  tab,
  onTabChange,
  data,
  employee,
  refresh,
  notify,
  canWriteAttendance,
  canRequestOvertime,
  canWriteLeave,
  canManageHolidays = false,
  tenant,
}) {
  const [correctionModal, setCorrectionModal] = useState(false);
  const [overtimeModal, setOvertimeModal] = useState(false);
  const [leaveModal, setLeaveModal] = useState(false);
  const [holidayModal, setHolidayModal] = useState(false);
  const [slideReverse, setSlideReverse] = useState(false);
  const prevTabRef = useRef(tab);
  const attendanceTabRef = useRef(null);
  const leavesTabRef = useRef(null);
  const holidaysTabRef = useRef(null);

  const selectTab = (nextTab) => {
    const prevIdx = CALENDAR_TABS.indexOf(prevTabRef.current);
    const nextIdx = CALENDAR_TABS.indexOf(nextTab);
    setSlideReverse(nextIdx < prevIdx);
    prevTabRef.current = nextTab;
    onTabChange(nextTab);
  };

  useEffect(() => {
    const prevIdx = CALENDAR_TABS.indexOf(prevTabRef.current);
    const nextIdx = CALENDAR_TABS.indexOf(tab);
    if (prevIdx !== nextIdx) {
      setSlideReverse(nextIdx < prevIdx);
      prevTabRef.current = tab;
    }
  }, [tab]);

  const tabRefs = {
    attendance: attendanceTabRef,
    leave: leavesTabRef,
    holidays: holidaysTabRef,
  };

  const handleTabKeyDown = (event) => {
    const currentIdx = Math.max(0, CALENDAR_TABS.indexOf(tab));
    if (event.key === "ArrowRight") {
      event.preventDefault();
      const next = CALENDAR_TABS[(currentIdx + 1) % CALENDAR_TABS.length];
      selectTab(next);
      window.setTimeout(() => tabRefs[next].current?.focus(), 0);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      const next =
        CALENDAR_TABS[(currentIdx - 1 + CALENDAR_TABS.length) % CALENDAR_TABS.length];
      selectTab(next);
      window.setTimeout(() => tabRefs[next].current?.focus(), 0);
    } else if (event.key === "Home") {
      event.preventDefault();
      selectTab("attendance");
      attendanceTabRef.current?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      selectTab("holidays");
      holidaysTabRef.current?.focus();
    }
  };

  return (
    <div className="space-y-6 pb-8 sm:pb-0">
      <Header
        title="Calendar"
        detail={
          tab === "attendance"
            ? "Review recorded sessions, monthly attendance, and correction requests."
            : tab === "leave"
              ? "View leave schedules, monthly balances, and time-off requests."
              : "View public, company, and optional holidays across your workspace calendar."
        }
        action={
          tab === "attendance" ? (
            <div className="flex flex-wrap items-center gap-2">
              {canRequestOvertime ? (
                <Button
                  size="sm"
                  variant="secondary"
                  className="h-9 px-3 text-xs sm:h-10 sm:px-4 sm:text-sm"
                  onClick={() => setOvertimeModal(true)}
                >
                  Request overtime
                </Button>
              ) : null}
              {canWriteAttendance ? (
                <Button
                  size="sm"
                  className="h-9 px-3 text-xs sm:h-10 sm:px-4 sm:text-sm"
                  onClick={() => setCorrectionModal(true)}
                >
                  Request correction
                </Button>
              ) : null}
            </div>
          ) : tab === "leave" ? (
            canWriteLeave ? (
              <Button
                size="sm"
                className="h-9 px-3 text-xs sm:h-10 sm:px-4 sm:text-sm"
                onClick={() => setLeaveModal(true)}
              >
                Request leave
              </Button>
            ) : null
          ) : canManageHolidays ? (
            <Button
              size="sm"
              className="h-9 px-3 text-xs sm:h-10 sm:px-4 sm:text-sm"
              onClick={() => setHolidayModal(true)}
            >
              Add holiday
            </Button>
          ) : null
        }
      />

      <div
        role="tablist"
        aria-label="Calendar sections"
        onKeyDown={handleTabKeyDown}
        className="tab-underline-list flex items-center gap-5 border-b border-[#262626] sm:gap-6"
      >
        <button
          ref={attendanceTabRef}
          id="calendar-tab-attendance"
          type="button"
          role="tab"
          aria-selected={tab === "attendance"}
          tabIndex={tab === "attendance" ? 0 : -1}
          onClick={() => selectTab("attendance")}
          className={`tab-underline-item relative pb-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:pb-3 sm:text-sm ${
            tab === "attendance" ? "text-white" : "text-[#A3A3A3] hover:text-white"
          }`}
        >
          Attendance
        </button>
        <button
          ref={leavesTabRef}
          id="calendar-tab-leave"
          type="button"
          role="tab"
          aria-selected={tab === "leave"}
          tabIndex={tab === "leave" ? 0 : -1}
          onClick={() => selectTab("leave")}
          className={`tab-underline-item relative pb-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:pb-3 sm:text-sm ${
            tab === "leave" ? "text-white" : "text-[#A3A3A3] hover:text-white"
          }`}
        >
          Leaves
        </button>
        <button
          ref={holidaysTabRef}
          id="calendar-tab-holidays"
          type="button"
          role="tab"
          aria-selected={tab === "holidays"}
          tabIndex={tab === "holidays" ? 0 : -1}
          onClick={() => selectTab("holidays")}
          className={`tab-underline-item relative pb-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:pb-3 sm:text-sm ${
            tab === "holidays" ? "text-white" : "text-[#A3A3A3] hover:text-white"
          }`}
        >
          Holidays
        </button>
      </div>

      <div
        role="tabpanel"
        aria-labelledby={
          tab === "attendance"
            ? "calendar-tab-attendance"
            : tab === "leave"
              ? "calendar-tab-leave"
              : "calendar-tab-holidays"
        }
      >
        <AnimatedContent
          key={tab}
          direction="horizontal"
          distance={16}
          reverse={slideReverse}
          duration={0.24}
          ease="power3.out"
          initialOpacity={0}
          scrollTrigger={false}
        >
          {tab === "attendance" ? (
            <Attendance
              embedded
              data={data}
              employee={employee}
              refresh={refresh}
              notify={notify}
              canWrite={canWriteAttendance}
              canRequestOvertime={canRequestOvertime}
              tenant={tenant}
              correctionModalOpen={correctionModal}
              onCorrectionModalChange={setCorrectionModal}
              overtimeModalOpen={overtimeModal}
              onOvertimeModalChange={setOvertimeModal}
            />
          ) : tab === "leave" ? (
            <Leave
              embedded
              data={data}
              employee={employee}
              refresh={refresh}
              notify={notify}
              canWrite={canWriteLeave}
              tenant={tenant}
              requestModalOpen={leaveModal}
              onRequestModalChange={setLeaveModal}
            />
          ) : (
            <Holidays
              embedded
              data={data}
              canManage={canManageHolidays}
              refresh={refresh}
              notify={notify}
              tenant={tenant}
              addModalOpen={holidayModal}
              onAddModalChange={setHolidayModal}
            />
          )}
        </AnimatedContent>
      </div>
    </div>
  );
}

function Holidays({
  data,
  canManage = false,
  refresh,
  notify,
  embedded = false,
  tenant = null,
  addModalOpen,
  onAddModalChange,
}) {
  const calendars = data["holiday-calendars"] || [];
  const [internalModal, setInternalModal] = useState(false);
  const modal = addModalOpen !== undefined ? addModalOpen : internalModal;
  const setModal = onAddModalChange || setInternalModal;
  const [confirmItem, setConfirmItem] = useState(null);
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [view, setView] = useState("calendar");
  const [monthOffset, setMonthOffset] = useState(0);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");
  const timeZone = tenant?.timezone || "UTC";
  const todayKey = localDateForTimeZone(timeZone);
  const [form, setForm] = useState({
    holiday_calendar_id: "",
    name: "",
    local_date: todayKey,
    observance_type: "public",
    description: "",
  });

  useEffect(() => {
    if (calendars[0] && !form.holiday_calendar_id)
      setForm((value) => ({
        ...value,
        holiday_calendar_id: calendars[0].holiday_calendar_id,
      }));
  }, [calendars, form.holiday_calendar_id]);

  const allHolidays = useMemo(
    () =>
      [...(data.holidays || [])].sort((a, b) =>
        String(a.local_date || "").localeCompare(String(b.local_date || "")),
      ),
    [data.holidays],
  );

  const normalizedQuery = query.trim().toLowerCase();
  const filteredHolidays = useMemo(
    () =>
      allHolidays.filter((item) => {
        if (typeFilter !== "all" && item.observance_type !== typeFilter) return false;
        if (!normalizedQuery) return true;
        const haystack = `${item.name || ""} ${item.description || ""} ${item.observance_type || ""} ${item.local_date || ""} ${date(item.local_date)}`.toLowerCase();
        return haystack.includes(normalizedQuery);
      }),
    [allHolidays, normalizedQuery, typeFilter],
  );

  const holidaysByDate = useMemo(() => {
    const map = new Map();
    for (const item of filteredHolidays) {
      if (item.status !== "active") continue;
      const existing = map.get(item.local_date) || [];
      existing.push(item);
      map.set(item.local_date, existing);
    }
    return map;
  }, [filteredHolidays]);

  const calendarDate = monthDateForTimeZone(timeZone, monthOffset);
  const monthLabel = calendarDate.toLocaleDateString("en", { month: "long", year: "numeric" });
  const hasFilters = Boolean(query.trim()) || typeFilter !== "all";
  const resetFilters = () => {
    setQuery("");
    setTypeFilter("all");
  };

  const activeCount = allHolidays.filter((item) => item.status === "active").length;
  const publicCount = allHolidays.filter(
    (item) => item.status === "active" && item.observance_type === "public",
  ).length;
  const companyCount = allHolidays.filter(
    (item) => item.status === "active" && item.observance_type === "company",
  ).length;

  const submit = async (e) => {
    e.preventDefault();
    setFormError("");
    if (!form.name.trim()) {
      setFormError("Enter a holiday name.");
      return;
    }
    if (!form.local_date) {
      setFormError("Choose a holiday date.");
      return;
    }
    setBusy(true);
    try {
      await api.create("holidays", {
        ...form,
        name: form.name.trim(),
        description: form.description?.trim() || null,
        status: "active",
      });
      notify("Holiday published.");
      setModal(false);
      setForm((value) => ({
        ...value,
        name: "",
        description: "",
      }));
      await refresh({ background: true });
    } catch (error) {
      setFormError(error.message);
    } finally {
      setBusy(false);
    }
  };

  const confirmDeactivate = async () => {
    if (!confirmItem) return;
    setBusy(true);
    try {
      await api.update("holidays", confirmItem.holiday_id, {
        ...confirmItem,
        status: "inactive",
      });
      notify("Holiday deactivated.");
      setConfirmItem(null);
      await refresh({ background: true });
    } catch (error) {
      notify(error.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const observanceStyle = (type) => {
    if (type === "company") return "border-[#FBBF24] bg-[#29200A]/80 text-[#FDE68A]";
    if (type === "optional") return "border-[#38BDF8] bg-[#0F2429] text-[#7DD3FC]";
    return "border-[#A78BFA] bg-[#1A1625] text-[#DDD6FE]";
  };

  const observanceDot = (type) => {
    if (type === "company") return "bg-[#FBBF24]";
    if (type === "optional") return "bg-[#38BDF8]";
    return "bg-[#A78BFA]";
  };

  const holidayScheduleParts = (isoDate) => {
    if (!isoDate) return { month: "—", day: "—", weekday: "" };
    const parsed = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`);
    return {
      month: new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" }).format(parsed),
      day: new Intl.DateTimeFormat("en", { day: "numeric", timeZone: "UTC" }).format(parsed),
      weekday: new Intl.DateTimeFormat("en", { weekday: "short", timeZone: "UTC" }).format(parsed),
    };
  };

  const holidayTable = filteredHolidays.length ? (
    <>
      <div
        role="region"
        aria-label="Holiday schedule"
        className="divide-y divide-[#1F1F1F] border-t border-[#262626] md:hidden"
      >
        {filteredHolidays.map((item) => {
          const parts = holidayScheduleParts(item.local_date);
          return (
            <div
              key={item.holiday_id}
              className="flex items-start justify-between gap-3 py-3.5"
            >
              <div className="flex min-w-0 items-start gap-3">
                <div
                  className="flex w-11 shrink-0 flex-col items-center rounded-[8px] border border-[#262626] bg-[#141414] py-1.5 text-center tabular-nums"
                  aria-hidden="true"
                >
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-[#A3A3A3]">
                    {parts.month}
                  </span>
                  <span className="text-base font-bold leading-tight text-white">
                    {parts.day}
                  </span>
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white">{item.name}</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[#A3A3A3]">
                    <span
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${observanceDot(item.observance_type)}`}
                      aria-hidden="true"
                    />
                    <span>{human(item.observance_type)}</span>
                    {parts.weekday ? <span>· {parts.weekday}</span> : null}
                  </p>
                  {item.description ? (
                    <p className="mt-1 text-xs leading-relaxed text-[#8C8C8C]">
                      {item.description}
                    </p>
                  ) : null}
                </div>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-2">
                <Status value={item.status} minimal />
                {canManage && item.status === "active" ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busy}
                    onClick={() => setConfirmItem(item)}
                  >
                    Deactivate
                  </Button>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
      <div
        tabIndex={0}
        role="region"
        aria-label="Holiday schedule"
        className="hidden overflow-x-auto rounded-[12px] border border-[#262626] bg-[#121212] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent md:block"
      >
        <table className="w-full min-w-[640px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-[#242424] bg-[#171717] text-xs font-semibold text-[#B3B3B3]">
              <th scope="col" className="px-4 py-3 font-semibold">
                Date
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                Holiday
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                Type
              </th>
              <th scope="col" className="px-4 py-3 text-right font-semibold">
                Status
              </th>
              {canManage ? (
                <th scope="col" className="px-4 py-3 text-right font-semibold">
                  Actions
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1F1F1F]">
            {filteredHolidays.map((item) => (
              <tr key={item.holiday_id} className="transition-colors hover:bg-[#171717]">
                <td className="px-4 py-3 whitespace-nowrap font-semibold tabular-nums text-white">
                  {date(item.local_date)}
                </td>
                <td className="px-4 py-3">
                  <p className="font-semibold text-white">{item.name}</p>
                  {item.description ? (
                    <p className="mt-0.5 text-xs text-[#A3A3A3]">{item.description}</p>
                  ) : null}
                </td>
                <td className="px-4 py-3 whitespace-nowrap text-xs font-medium text-[#D4D4D4]">
                  {human(item.observance_type)}
                </td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  <Status value={item.status} minimal />
                </td>
                {canManage ? (
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    {item.status === "active" ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={busy}
                        onClick={() => setConfirmItem(item)}
                      >
                        Deactivate
                      </Button>
                    ) : (
                      <span className="text-xs text-[#737373]">Inactive</span>
                    )}
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  ) : (
    <Empty
      title={hasFilters ? "No holiday matches" : "No holidays scheduled"}
      detail={
        hasFilters
          ? "Clear the search or type filter."
          : "Your organization has not published holidays yet."
      }
      action={
        hasFilters ? (
          <Button variant="secondary" size="sm" onClick={resetFilters}>
            Clear filters
          </Button>
        ) : null
      }
    />
  );

  return (
    <div className="space-y-6 pb-8 sm:pb-0">
      {!embedded ? (
        <Header
          title="Holiday calendar"
          detail="Public, company, and optional holidays for your location."
          action={
            canManage ? <Button onClick={() => setModal(true)}>Add holiday</Button> : null
          }
        />
      ) : null}

      <div className="space-y-4">
        <CalendarToolbar
          searchAriaLabel="Search holidays"
          searchPlaceholder="Search holidays…"
          query={query}
          onQueryChange={setQuery}
          filterAriaLabel="Holiday type filter"
          filterValue={typeFilter}
          onFilterChange={setTypeFilter}
          filterOptions={[
            ["all", "All types"],
            ["public", "Public"],
            ["company", "Company"],
            ["optional", "Optional"],
          ]}
          hasFilters={hasFilters}
          onClearFilters={resetFilters}
          viewGroupAriaLabel="Holiday view"
          view={view}
          onViewChange={setView}
          tableLabel="Table"
        />

        <p className="text-xs tabular-nums text-[#A3A3A3]">
          {allHolidays.length} {allHolidays.length === 1 ? "holiday" : "holidays"} ·{" "}
          {activeCount} active · {publicCount} public · {companyCount} company
        </p>

        <AnimatedContent
          key={view}
          distance={10}
          direction="vertical"
          duration={0.22}
          ease="power3.out"
          initialOpacity={0}
          scrollTrigger={false}
        >
          {view === "calendar" ? (
            <MonthlyCalendar
              ariaLabel={`${monthLabel} holiday calendar`}
              calendarDate={calendarDate}
              monthOffset={monthOffset}
              onPrevMonth={() => setMonthOffset((value) => value - 1)}
              onNextMonth={() => setMonthOffset((value) => value + 1)}
              onToday={() => setMonthOffset(0)}
              weekStart={tenant?.week_start}
              todayKey={todayKey}
              legend={[
                ["Public", "bg-[#A78BFA]"],
                ["Company", "bg-[#FBBF24]"],
                ["Optional", "bg-[#38BDF8]"],
              ]}
              getMobileDay={(localDate) => {
                const dayHolidays = holidaysByDate.get(localDate) || [];
                const dots = dayHolidays.map((item) => observanceDot(item.observance_type));
                const chips = dayHolidays.map((item) => ({
                  label: item.name,
                  tone:
                    item.observance_type === "company"
                      ? "amber"
                      : item.observance_type === "optional"
                        ? "sky"
                        : "violet",
                }));
                const items = dayHolidays.map((item) => (
                  <section key={item.holiday_id} className="py-3.5 first:pt-1 last:pb-1 space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-medium text-[#A3A3A3]">Holiday</span>
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#E5E5E5]">
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${observanceDot(item.observance_type)}`}
                          aria-hidden="true"
                        />
                        {human(item.observance_type)}
                      </span>
                    </div>
                    <p className="text-base font-semibold text-white">{item.name}</p>
                    {item.description ? (
                      <p className="text-sm leading-relaxed text-[#A3A3A3]">{item.description}</p>
                    ) : null}
                  </section>
                ));
                return {
                  dots,
                  chips,
                  summary: dayHolidays.map((item) => item.name).join(", "),
                  agenda: items.length ? items : null,
                };
              }}
              renderDay={({ localDate, dayNum, isToday }) => {
                const dayHolidays = holidaysByDate.get(localDate) || [];
                return (
                  <>
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={
                          isToday
                            ? "inline-flex h-6 w-6 items-center justify-center rounded-full bg-white text-xs font-bold tabular-nums text-[#0A0A0A]"
                            : "text-xs font-semibold tabular-nums text-[#D4D4D4]"
                        }
                      >
                        {dayNum}
                      </span>
                    </div>
                    <div className="mt-2 space-y-1">
                      {dayHolidays.map((holiday) => (
                        <div
                          key={holiday.holiday_id}
                          title={`${holiday.name} · ${human(holiday.observance_type)}`}
                          className={`truncate rounded-[6px] border-l-2 px-2 py-1 text-[11px] font-medium ${observanceStyle(holiday.observance_type)}`}
                        >
                          {holiday.name}
                        </div>
                      ))}
                    </div>
                  </>
                );
              }}
            />
          ) : (
            holidayTable
          )}
        </AnimatedContent>
      </div>

      {view === "calendar" ? (
        <section aria-labelledby="holiday-schedule-title" className="space-y-3">
          <h2 id="holiday-schedule-title" className="text-base font-semibold text-white">
            Holiday schedule
          </h2>
          {holidayTable}
        </section>
      ) : null}

      {modal && (
        <Modal
          title="Add holiday"
          close={() => {
            setFormError("");
            setModal(false);
          }}
        >
          <form className="space-y-4" onSubmit={submit} noValidate>
            <label className="block text-sm font-medium text-[#E5E5E5]">
              Calendar
              <select
                aria-label="Holiday calendar"
                value={form.holiday_calendar_id}
                onChange={(e) =>
                  setForm({ ...form, holiday_calendar_id: e.target.value })
                }
                className="glass-select mt-2 h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
              >
                {calendars.map((item) => (
                  <option
                    key={item.holiday_calendar_id}
                    value={item.holiday_calendar_id}
                  >
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <Field
              label="Holiday name"
              required
              placeholder="e.g. Christmas Eve"
              value={form.name}
              onChange={(v) => {
                setFormError("");
                setForm({ ...form, name: v });
              }}
            />
            <Field
              label="Holiday date"
              type="date"
              required
              value={form.local_date}
              onChange={(v) => {
                setFormError("");
                setForm({ ...form, local_date: v });
              }}
            />
            <label className="block text-sm font-medium text-[#E5E5E5]">
              Observance
              <select
                aria-label="Observance type"
                value={form.observance_type}
                onChange={(e) =>
                  setForm({ ...form, observance_type: e.target.value })
                }
                className="glass-select mt-2 h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
              >
                <option value="public">Public</option>
                <option value="company">Company</option>
                <option value="optional">Optional</option>
              </select>
            </label>
            <Field
              label="Description"
              placeholder="Optional note on observance or closure"
              value={form.description}
              onChange={(v) => setForm({ ...form, description: v })}
            />
            {formError ? (
              <p
                role="alert"
                className="rounded-[8px] border border-red-500/40 bg-red-950/50 px-3 py-2 text-xs font-medium text-red-200"
              >
                {formError}
              </p>
            ) : null}
            <div className="flex items-center justify-end gap-2 pt-2">
              <ModalCancelButton
                onClick={() => {
                  setFormError("");
                  setModal(false);
                }}
              >
                Cancel
              </ModalCancelButton>
              <Button disabled={!calendars.length || busy}>
                {busy ? "Publishing…" : "Publish holiday"}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {confirmItem && (
        <Modal
          title="Deactivate holiday"
          closeDisabled={busy}
          close={() => !busy && setConfirmItem(null)}
        >
          <div className="space-y-4">
            <p className="text-sm text-[#D4D4D4]">
              Deactivate <span className="font-semibold text-white">{confirmItem.name}</span> (
              {date(confirmItem.local_date)})? Future calculations will no longer treat this date as
              an active holiday.
            </p>
            <div className="flex items-center justify-end gap-2">
              <ModalCancelButton
                disabled={busy}
                onClick={() => setConfirmItem(null)}
              >
                Cancel
              </ModalCancelButton>
              <Button type="button" disabled={busy} onClick={confirmDeactivate}>
                {busy ? "Deactivating…" : "Deactivate"}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
function Profile({ user, employee, tenant, notify }) {
  const [passwords, setPasswords] = useState({ current: "", next: "", confirm: "" });
  const [passwordError, setPasswordError] = useState("");
  const [changingPassword, setChangingPassword] = useState(false);
  const updatePassword = (key, value) => {
    setPasswords((current) => ({ ...current, [key]: value }));
    setPasswordError("");
  };
  const submitPassword = async (event) => {
    event.preventDefault();
    if (passwords.next.length < 12) {
      setPasswordError("The new password must be at least 12 characters.");
      return;
    }
    if (passwords.next !== passwords.confirm) {
      setPasswordError("The new passwords do not match.");
      return;
    }
    setChangingPassword(true);
    setPasswordError("");
    try {
      await api.changePassword(passwords.current, passwords.next);
      setPasswords({ current: "", next: "", confirm: "" });
      notify("Your password was changed successfully.");
    } catch (failure) {
      setPasswordError(failure.message);
    } finally {
      setChangingPassword(false);
    }
  };
  return (
    <div className="space-y-6 pb-8 sm:space-y-8 sm:pb-0">
      <Header
        title="Profile settings"
        detail="Manage your workspace account details, employment assignment, and password."
      />

      <section
        aria-labelledby="profile-account-title"
        className="grid gap-4 border-t border-[#222222] pt-6 sm:gap-6 sm:pt-8 lg:grid-cols-[260px_1fr] lg:gap-12"
      >
        <div>
          <h2 id="profile-account-title" className="text-base font-semibold text-white">
            Account &amp; assignment
          </h2>
          <p className="mt-1 text-sm text-[#A3A3A3]">
            Your verified identity and organizational placement.
          </p>
        </div>

        <div className="space-y-4 sm:space-y-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3.5 sm:gap-4">
              <div className="grid h-12 w-12 shrink-0 place-items-center rounded-[12px] border border-[#2E2E2E] bg-[#161616] text-base font-bold text-white sm:h-14 sm:w-14 sm:text-lg">
                {initials(employee?.name || user.display_name)}
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="truncate text-base font-bold tracking-tight text-white sm:text-lg">
                  {employee?.name || user.display_name}
                </h3>
                <p className="mt-0.5 truncate text-xs text-[#A3A3A3] sm:text-sm">{user.email}</p>
              </div>
            </div>
            <div className="shrink-0">
              <Status value={employee?.status || user.status} minimal />
            </div>
          </div>

          <dl className="divide-y divide-[#1D1D1D] border-t border-[#1D1D1D] text-sm sm:grid sm:grid-cols-2 sm:gap-x-8 sm:gap-y-5 sm:divide-y-0 sm:pt-6 xl:grid-cols-4">
            <div className="flex items-baseline justify-between gap-4 py-3 sm:block sm:py-0">
              <dt className="shrink-0 text-xs font-medium text-[#A3A3A3]">Employee number</dt>
              <dd className="text-right text-sm font-semibold tabular-nums text-white sm:mt-1 sm:text-left">
                {employee?.employee_number || "Platform account"}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-4 py-3 sm:block sm:py-0">
              <dt className="shrink-0 text-xs font-medium text-[#A3A3A3]">Start date</dt>
              <dd className="text-right text-sm font-semibold tabular-nums text-white sm:mt-1 sm:text-left">
                {employee?.start_date ? date(employee.start_date) : "—"}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-4 py-3 sm:block sm:py-0">
              <dt className="shrink-0 text-xs font-medium text-[#A3A3A3]">Organization</dt>
              <dd className="min-w-0 break-words text-right text-sm font-semibold text-white sm:mt-1 sm:text-left">
                {tenant?.name || "Platform global"}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-4 py-3 sm:block sm:py-0">
              <dt className="shrink-0 text-xs font-medium text-[#A3A3A3]">Access</dt>
              <dd className="text-right text-sm font-semibold text-white sm:mt-1 sm:text-left">
                {roleFor(user)}
              </dd>
            </div>
          </dl>
        </div>
      </section>

      <section
        aria-labelledby="profile-password-title"
        className="grid gap-4 border-t border-[#222222] pt-6 sm:gap-6 sm:pt-8 lg:grid-cols-[260px_1fr] lg:gap-12"
      >
        <div>
          <h2 id="profile-password-title" className="text-base font-semibold text-white">
            Password &amp; security
          </h2>
          <p className="mt-1 text-sm text-[#A3A3A3]">
            Use at least 12 characters with a unique combination of words or symbols.
          </p>
        </div>

        <form className="max-w-2xl space-y-4 sm:space-y-5" onSubmit={submitPassword} noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Field
                label="Current password"
                type="password"
                autoComplete="current-password"
                required
                value={passwords.current}
                onChange={(value) => updatePassword("current", value)}
              />
            </div>
            <Field
              label="New password"
              type="password"
              autoComplete="new-password"
              minLength="12"
              required
              value={passwords.next}
              helperText="Use at least 12 characters."
              onChange={(value) => updatePassword("next", value)}
            />
            <Field
              label="Confirm new password"
              type="password"
              autoComplete="new-password"
              minLength="12"
              required
              value={passwords.confirm}
              onChange={(value) => updatePassword("confirm", value)}
            />
          </div>
          {passwordError ? (
            <p
              role="alert"
              className="rounded-[8px] border border-red-500/40 bg-red-950/50 px-3 py-2 text-xs font-medium text-red-200"
            >
              {passwordError}
            </p>
          ) : null}
          <div className="border-t border-[#1D1D1D] pt-4 sm:flex sm:items-center sm:justify-start sm:border-t-0 sm:pt-0">
            <Button
              className="h-10 w-full sm:w-auto"
              disabled={
                changingPassword ||
                !passwords.current ||
                !passwords.next ||
                !passwords.confirm
              }
            >
              {changingPassword ? "Changing password…" : "Change password"}
            </Button>
          </div>
        </form>
      </section>
    </div>
  );
}
function Approvals({ data, refresh, notify }) {
  const [query, setQuery] = useState("");
  const [kindFilter, setKindFilter] = useState("all");
  const [selected, setSelected] = useState(null);
  const [decision, setDecision] = useState(null);
  const [busyId, setBusyId] = useState("");
  const employees = new Map(data.employees.map((item) => [item.employee_id, item]));
  const leaveTypes = new Map(data["leave-types"].map((item) => [item.leave_type_id, item]));
  const pending = [
    ...data["leave-requests"]
      .filter((i) => i.status === "pending")
      .map((i) => ({ ...i, kind: "leave" })),
    ...data["attendance-adjustments"]
      .filter((i) => i.status === "pending")
      .map((i) => ({ ...i, kind: "adjustment" })),
    ...data["overtime-requests"]
      .filter((i) => i.status === "pending")
      .map((i) => ({ ...i, kind: "overtime" })),
  ].map((item) => ({
    ...item,
    employee: employees.get(item.employee_id),
    leaveType: leaveTypes.get(item.leave_type_id),
  }));
  const timeZone = data?.tenants?.[0]?.timezone || "UTC";
  const normalizedQuery = query.trim().toLowerCase();
  const visiblePending = pending
    .filter((item) => {
      const kindLabel =
        item.kind === "leave"
          ? "leave"
          : item.kind === "adjustment"
            ? "adjustment correction"
            : "overtime";
      const haystack = [
        item.employee?.name,
        item.employee?.employee_number,
        item.reason,
        item.leaveType?.name,
        kindLabel,
        item.start_date,
        item.end_date,
        item.local_date,
        item.start_date ? date(item.start_date) : "",
        item.end_date ? date(item.end_date) : "",
        item.local_date ? date(item.local_date) : "",
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return (
        (kindFilter === "all" || item.kind === kindFilter) &&
        (!normalizedQuery || haystack.includes(normalizedQuery))
      );
    })
    .sort((a, b) =>
      String(b.submitted_at || b.local_date || b.start_date || "").localeCompare(
        String(a.submitted_at || a.local_date || a.start_date || ""),
      ),
    );
  const itemKey = (item) => item.request_id || item.adjustment_id || item.overtime_request_id;
  const decide = async (item, decision) => {
    const key = itemKey(item);
    setBusyId(`${key}:${decision}`);
    try {
      const resource =
        item.kind === "leave"
          ? "leave-requests"
          : item.kind === "adjustment"
            ? "attendance-adjustments"
            : "overtime-requests";
      const id = key;
      await api.transition(`/${resource}/${id}/${decision}`, {}, item.version);
      notify(`${human(item.kind)} ${decision === "approve" ? "approved" : "rejected"}.`);
      setSelected(null);
      setDecision(null);
      await refresh({ background: true });
    } catch (e) {
      if (e.status === 409) await refresh({ background: true });
      notify(e.message, "error");
    } finally {
      setBusyId("");
    }
  };
  const openDecision = (item, nextDecision) => {
    setSelected(item);
    setDecision(nextDecision);
  };
  const hasFilters = Boolean(query.trim()) || kindFilter !== "all";
  const resetFilters = () => {
    setQuery("");
    setKindFilter("all");
  };
  const leaveCount = pending.filter((i) => i.kind === "leave").length;
  const adjustmentCount = pending.filter((i) => i.kind === "adjustment").length;
  const overtimeCount = pending.filter((i) => i.kind === "overtime").length;
  const selectedKey = selected ? itemKey(selected) : "";
  const selectedBusy = selected && decision ? busyId === `${selectedKey}:${decision}` : false;
  const kindBadge = (kind) =>
    kind === "leave"
      ? "Leave"
      : kind === "adjustment"
        ? "Correction"
        : "Overtime";

  return (
    <div className="space-y-5 pb-8 sm:space-y-6 sm:pb-4 md:pb-0">
      <Header
        title="Approvals"
        detail="Review pending requests in your authorized team scope."
      />

      {pending.length ? (
        <div className="space-y-3">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
            <div className="relative w-full sm:w-96 lg:w-[28rem]">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#A3A3A3] sm:h-4 sm:w-4"
                aria-hidden="true"
              />
              <input
                aria-label="Search approvals"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search employee, reason, type, or date…"
                className="h-9 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] pl-8 pr-3 text-sm text-white placeholder:text-[#A3A3A3] outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30 sm:h-10 sm:pl-9"
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 sm:gap-3">
              {hasFilters ? (
                <Button variant="ghost" size="sm" className="h-9 sm:h-10" onClick={resetFilters}>
                  Clear filters
                </Button>
              ) : null}
              <div className="w-auto min-w-[9.5rem] sm:w-48">
                <select
                  aria-label="Approval request type"
                  value={kindFilter}
                  onChange={(event) => setKindFilter(event.target.value)}
                  className="glass-select h-9 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-2.5 text-xs font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30 sm:h-10 sm:px-3 sm:text-sm"
                >
                  <option value="all">All request types</option>
                  <option value="leave">Leave</option>
                  <option value="adjustment">Correction</option>
                  <option value="overtime">Overtime</option>
                </select>
              </div>
            </div>
          </div>

          <p className="text-xs tabular-nums text-[#A3A3A3]">
            {visiblePending.length} showing · {leaveCount} leave · {adjustmentCount} correction ·{" "}
            {overtimeCount} overtime
          </p>
        </div>
      ) : null}

      {visiblePending.length ? (
        <div className="divide-y divide-[#1F1F1F] border-t border-[#262626] md:rounded-[12px] md:border md:bg-[#121212]">
          {visiblePending.map((item) => (
            <div
              key={itemKey(item)}
              className="flex flex-col justify-between gap-3 py-4 transition-colors md:flex-row md:items-center md:gap-4 md:px-5 md:hover:bg-[#171717]"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <h2 className="text-sm font-semibold text-white">
                    {item.employee?.name || "Unknown employee"}
                  </h2>
                  <span className="rounded-[6px] border border-[#2E2E2E] bg-[#181818] px-2 py-0.5 text-[11px] font-medium text-[#D4D4D4]">
                    {kindBadge(item.kind)}
                  </span>
                  {item.kind === "leave" ? (
                    <span className="text-xs tabular-nums text-[#B3B3B3]">
                      {item.leaveType?.name || "Leave"} · {date(item.start_date)} –{" "}
                      {date(item.end_date)} · {formatLeaveAmount(item.chargeable_amount)}{" "}
                      {Number(item.chargeable_amount) === 1 ? "day" : "days"}
                    </span>
                  ) : null}
                  {item.kind === "adjustment" ? (
                    <span className="text-xs tabular-nums text-[#B3B3B3]">
                      {date(item.local_date)}
                      {item.proposed?.clock_in || item.proposed?.clock_out
                        ? ` · ${formatClockValue(item.proposed?.clock_in || item.original?.clock_in, timeZone)} – ${formatClockValue(item.proposed?.clock_out || item.original?.clock_out, timeZone)}`
                        : ""}
                    </span>
                  ) : null}
                  {item.kind === "overtime" ? (
                    <span className="text-xs tabular-nums text-[#B3B3B3]">
                      {date(item.local_date)} · {formatClockValue(item.start_time, timeZone)} –{" "}
                      {formatClockValue(item.end_time, timeZone)} ·{" "}
                      {formatHoursMins(item.requested_mins)}
                    </span>
                  ) : null}
                </div>
                <p className="text-xs text-[#A3A3A3]">
                  {item.reason || "No reason provided"}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  className="h-7 px-2.5 text-xs md:h-8 md:px-3"
                  onClick={() => openDecision(item, "reject")}
                >
                  Reject
                </Button>
                <Button
                  size="sm"
                  className="h-7 bg-[#F5F5F5] px-2.5 text-xs text-[#0A0A0A] hover:bg-[#E5E5E5] md:h-8 md:px-3"
                  onClick={() => openDecision(item, "approve")}
                >
                  Approve
                </Button>
              </div>
            </div>
          ))}
        </div>
      ) : pending.length ? (
        <Empty
          title="No approvals match"
          detail="Clear the search or request type filter to see pending requests."
          action={
            hasFilters ? (
              <Button variant="secondary" size="sm" onClick={resetFilters}>
                Clear filters
              </Button>
            ) : null
          }
        />
      ) : (
        <Empty
          title="Inbox cleared"
          detail="There are no pending requests in your scope."
        />
      )}

      {selected && decision ? (
        <Modal
          title={`${decision === "approve" ? "Approve" : "Reject"} ${kindBadge(selected.kind).toLowerCase()} request`}
          closeDisabled={selectedBusy}
          close={() => {
            if (!selectedBusy) {
              setSelected(null);
              setDecision(null);
            }
          }}
        >
          <div className="space-y-4">
            <p className="text-sm text-[#B3B3B3]">
              Confirm this decision for the request below. This action updates the request workflow status.
            </p>
            <div className="space-y-2 rounded-[8px] border border-[#262626] bg-[#161616] p-4 text-sm text-[#D4D4D4]">
              <div className="flex items-center justify-between gap-3">
                <p className="font-semibold text-white">
                  {selected.employee?.name || "Unknown employee"}
                </p>
                {selected.employee?.employee_number ? (
                  <span className="text-xs tabular-nums text-[#A3A3A3]">
                    {selected.employee.employee_number}
                  </span>
                ) : null}
              </div>
              <p className="text-xs text-[#A3A3A3]">
                <span className="font-medium text-[#E5E5E5]">Type:</span>{" "}
                {kindBadge(selected.kind)}
              </p>
              <p className="text-xs text-[#A3A3A3]">
                <span className="font-medium text-[#E5E5E5]">Reason:</span>{" "}
                {selected.reason || "No reason provided"}
              </p>
              {selected.kind === "leave" ? (
                <p className="text-xs tabular-nums text-[#A3A3A3]">
                  <span className="font-medium text-[#E5E5E5]">Dates:</span>{" "}
                  {date(selected.start_date)} – {date(selected.end_date)} ·{" "}
                  {selected.leaveType?.name || "Leave"} ·{" "}
                  {formatLeaveAmount(selected.chargeable_amount)}{" "}
                  {Number(selected.chargeable_amount) === 1 ? "day" : "days"}
                </p>
              ) : null}
              {selected.kind === "adjustment" ? (
                <p className="text-xs tabular-nums text-[#A3A3A3]">
                  <span className="font-medium text-[#E5E5E5]">Date:</span>{" "}
                  {date(selected.local_date)}
                  {selected.proposed?.clock_in || selected.proposed?.clock_out
                    ? ` · ${formatClockValue(selected.proposed?.clock_in || selected.original?.clock_in, timeZone)} – ${formatClockValue(selected.proposed?.clock_out || selected.original?.clock_out, timeZone)}`
                    : ""}
                </p>
              ) : null}
              {selected.kind === "overtime" ? (
                <p className="text-xs tabular-nums text-[#A3A3A3]">
                  <span className="font-medium text-[#E5E5E5]">Schedule:</span>{" "}
                  {date(selected.local_date)} ·{" "}
                  {formatClockValue(selected.start_time, timeZone)} –{" "}
                  {formatClockValue(selected.end_time, timeZone)} ·{" "}
                  {formatHoursMins(selected.requested_mins)}
                </p>
              ) : null}
            </div>
            <div className="flex justify-end gap-2">
              <ModalCancelButton
                disabled={selectedBusy}
                onClick={() => {
                  setSelected(null);
                  setDecision(null);
                }}
              >
                Cancel
              </ModalCancelButton>
              <Button
                aria-busy={selectedBusy}
                disabled={selectedBusy}
                onClick={() => decide(selected, decision)}
              >
                {selectedBusy
                  ? "Saving…"
                  : decision === "approve"
                    ? "Confirm approval"
                    : "Confirm rejection"}
              </Button>
            </div>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
function TeamDashboard({ data, user, onNavigate }) {
  const [dashboard, setDashboard] = useState(null);
  const [timesheetsPage, setTimesheetsPage] = useState(null);
  const [error, setError] = useState("");
  const load = useCallback(
    () =>
      Promise.all([
        api.teamDashboard(),
        api.teamTimesheets({ page: 1, page_size: 6 }).catch(() => null),
      ])
        .then(([dashResult, tsResult]) => {
          setDashboard(dashResult);
          setTimesheetsPage(tsResult);
        })
        .catch((failure) => setError(failure.message)),
    [],
  );
  useEffect(() => {
    load();
  }, [load]);

  const tenant = data?.tenants?.[0];
  const timeZone = tenant?.timezone || "UTC";
  const today = localDateForTimeZone(timeZone);
  const isHrScope = Boolean(user?.capabilities?.includes("users:write"));

  const scopedEmployees = useMemo(() => {
    const active = (data?.employees || []).filter((item) => item.status === "active");
    return isHrScope
      ? active
      : active.filter(
          (item) =>
            item.manager_id === user?.employee_id &&
            item.employee_id !== user?.employee_id,
        );
  }, [data?.employees, isHrScope, user?.employee_id]);

  const scopedIds = useMemo(
    () => new Set(scopedEmployees.map((item) => item.employee_id)),
    [scopedEmployees],
  );
  const employeesById = useMemo(
    () => new Map((data?.employees || []).map((item) => [item.employee_id, item])),
    [data?.employees],
  );
  const departmentsById = useMemo(
    () => new Map((data?.departments || []).map((item) => [item.department_id, item.name])),
    [data?.departments],
  );
  const leaveTypesById = useMemo(
    () => new Map((data?.["leave-types"] || []).map((item) => [item.leave_type_id, item.name])),
    [data?.["leave-types"]],
  );

  const reportList = useMemo(() => {
    const sessions = data?.["attendance-sessions"] || [];
    const leaveRequests = data?.["leave-requests"] || [];
    const order = { clocked_in: 0, on_leave: 1, clocked_out: 2 };
    return scopedEmployees
      .map((emp) => {
        const presence = employeePresence({
          employeeId: emp.employee_id,
          sessions,
          leaveRequests,
          localDate: today,
        });
        return {
          ...emp,
          presence,
          departmentName: departmentsById.get(emp.department_id) || "Team member",
        };
      })
      .sort(
        (a, b) =>
          (order[a.presence] ?? 9) - (order[b.presence] ?? 9) ||
          a.name.localeCompare(b.name),
      );
  }, [data, departmentsById, scopedEmployees, today]);

  const pendingApprovals = useMemo(() => {
    const leaves = (data?.["leave-requests"] || [])
      .filter((item) => item.status === "pending" && scopedIds.has(item.employee_id))
      .map((item) => ({
        key: `leave-${item.request_id}`,
        employeeName: employeesById.get(item.employee_id)?.name || "Team member",
        kind: leaveTypesById.get(item.leave_type_id) || "Leave request",
        meta: `${date(item.start_date)} – ${date(item.end_date)} · ${formatLeaveAmount(item.chargeable_amount)} ${Number(item.chargeable_amount) === 1 ? "day" : "days"}`,
        reason: item.reason,
        sortAt: item.submitted_at || item.start_date || "",
      }));
    const corrections = (data?.["attendance-adjustments"] || [])
      .filter((item) => item.status === "pending" && scopedIds.has(item.employee_id))
      .map((item) => ({
        key: `adj-${item.adjustment_id}`,
        employeeName: employeesById.get(item.employee_id)?.name || "Team member",
        kind: "Attendance correction",
        meta: `${date(item.local_date)}${
          item.proposed?.clock_in || item.proposed?.clock_out
            ? ` · ${formatClockValue(item.proposed?.clock_in || item.original?.clock_in, timeZone)} – ${formatClockValue(item.proposed?.clock_out || item.original?.clock_out, timeZone)}`
            : ""
        }`,
        reason: item.reason,
        sortAt: item.submitted_at || item.local_date || "",
      }));
    const overtimes = (data?.["overtime-requests"] || [])
      .filter((item) => item.status === "pending" && scopedIds.has(item.employee_id))
      .map((item) => ({
        key: `ot-${item.overtime_request_id}`,
        employeeName: employeesById.get(item.employee_id)?.name || "Team member",
        kind: "Overtime request",
        meta: `${date(item.local_date)} · ${formatHoursMins(item.requested_mins)}`,
        reason: item.reason,
        sortAt: item.submitted_at || item.local_date || "",
      }));
    return [...leaves, ...corrections, ...overtimes].sort((a, b) =>
      String(b.sortAt).localeCompare(String(a.sortAt)),
    );
  }, [data, employeesById, leaveTypesById, scopedIds, timeZone]);

  const overtimeList = useMemo(() => {
    const rank = { pending: 0, approved: 1, rejected: 2 };
    return (data?.["overtime-requests"] || [])
      .filter((item) => scopedIds.has(item.employee_id))
      .map((item) => ({
        ...item,
        employeeName: employeesById.get(item.employee_id)?.name || "Team member",
      }))
      .sort(
        (a, b) =>
          (rank[a.status] ?? 9) - (rank[b.status] ?? 9) ||
          String(b.local_date || "").localeCompare(String(a.local_date || "")),
      );
  }, [data, employeesById, scopedIds]);

  if (error) return <ErrorState message={error} retry={load} />;
  if (!dashboard) return <Loading />;

  const directReportCount = dashboard.direct_reports ?? reportList.length;
  const timesheetRows =
    timesheetsPage?.items?.length ? timesheetsPage.items : dashboard.timesheets?.items || [];
  const timesheetTotal =
    timesheetsPage?.total ?? dashboard.timesheets?.total ?? timesheetRows.length;
  const pendingCount = Math.max(dashboard.pending_approvals || 0, pendingApprovals.length);
  const overtimeCount = overtimeList.length || dashboard.pending_overtime_approvals || 0;

  const presenceBadge = (presence) => {
    if (presence === "clocked_in")
      return { dot: "bg-emerald-400", text: "text-emerald-300", label: "Clocked in" };
    if (presence === "on_leave")
      return { dot: "bg-sky-400", text: "text-sky-300", label: "On leave" };
    return { dot: "bg-[#666666]", text: "text-[#A3A3A3]", label: human(presence || "clocked_out") };
  };

  return (
    <div className="space-y-6 pb-8 sm:pb-0">
      <Header
        title="Team dashboard"
        detail="Live direct-report coverage, timesheets, approvals, and overtime requests."
      />

      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
        <Metric value={directReportCount} label="Active direct reports" />
        <Metric value={timesheetTotal} label="Recent timesheets" />
        <Metric value={pendingCount} label="Pending approvals" />
        <Metric value={overtimeCount} label="Overtime requests" />
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <section aria-labelledby="team-active-reports-title" className="flex min-w-0 flex-col space-y-3 lg:col-span-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-baseline gap-2">
              <h2 id="team-active-reports-title" className="text-base font-semibold text-white">
                Active direct reports
              </h2>
              <span className="text-xs font-medium tabular-nums text-[#A3A3A3]">
                {directReportCount}
              </span>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              aria-label="View all active direct reports"
              onClick={() => onNavigate("whos-in")}
            >
              View all
            </Button>
          </div>
          {reportList.length ? (
            <div className="flex-1 divide-y divide-[#1F1F1F] border-t border-[#262626] md:rounded-[12px] md:border md:bg-[#121212]">
              {reportList.slice(0, 6).map((emp) => {
                const badge = presenceBadge(emp.presence);
                return (
                  <div
                    key={emp.employee_id}
                    className="flex items-center justify-between gap-3 px-0 py-3.5 md:px-4 md:py-3"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[8px] border border-[#2E2E2E] bg-[#1A1A1A] text-xs font-semibold text-white">
                        {initials(emp.name)}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-white">{emp.name}</p>
                        <p className="truncate text-xs text-[#A3A3A3]">
                          {emp.employee_number} · {emp.departmentName}
                        </p>
                      </div>
                    </div>
                    <span className={`inline-flex shrink-0 items-center gap-1.5 text-xs font-medium ${badge.text}`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${badge.dot}`} aria-hidden="true" />
                      {badge.label}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-1 items-center justify-center border-t border-[#262626] px-0 py-8 text-sm text-[#8E8E8E] md:rounded-[12px] md:border md:bg-[#121212] md:px-4 md:py-10">
              No active direct reports in scope.
            </div>
          )}
        </section>

        <section aria-labelledby="team-recent-timesheets-title" className="flex min-w-0 flex-col space-y-3 lg:col-span-7">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-baseline gap-2">
              <h2 id="team-recent-timesheets-title" className="text-base font-semibold text-white">
                Recent timesheets
              </h2>
              <span className="text-xs font-medium tabular-nums text-[#A3A3A3]">
                {timesheetTotal}
              </span>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              aria-label="View all recent timesheets"
              onClick={() => onNavigate("whos-in")}
            >
              View all
            </Button>
          </div>
          {timesheetRows.length ? (
            <div
              tabIndex={0}
              role="region"
              aria-label="Recent team timesheets"
              className="flex-1 overflow-x-auto rounded-[12px] border border-[#262626] bg-[#121212] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <table className="w-full min-w-[520px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#242424] bg-[#171717] text-xs font-semibold text-[#B3B3B3]">
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Employee
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Date
                    </th>
                    <th scope="col" className="px-4 py-3 text-right font-semibold">
                      Worked
                    </th>
                    <th scope="col" className="px-4 py-3 text-right font-semibold">
                      Overtime
                    </th>
                    <th scope="col" className="px-4 py-3 text-right font-semibold">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1F1F1F]">
                  {timesheetRows.slice(0, 6).map((item) => (
                    <tr key={item.summary_id} className="transition-colors hover:bg-[#171717]">
                      <td className="px-4 py-3 font-semibold text-white">{item.name}</td>
                      <td className="px-4 py-3 whitespace-nowrap tabular-nums text-[#D4D4D4]">
                        {date(item.local_date)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap font-mono tabular-nums text-[#E5E5E5]">
                        {formatHoursMins(item.worked_mins)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap font-mono tabular-nums text-[#B3B3B3]">
                        {Number(item.overtime_mins) > 0
                          ? formatHoursMins(item.overtime_mins)
                          : "—"}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <Status value={item.status} minimal />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="flex flex-1 items-center justify-center rounded-[12px] border border-[#262626] bg-[#121212] px-4 py-10 text-sm text-[#8E8E8E]">
              No recent timesheets recorded.
            </div>
          )}
        </section>

        <section aria-labelledby="team-pending-approvals-title" className="flex min-w-0 flex-col space-y-3 lg:col-span-7">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-baseline gap-2">
              <h2 id="team-pending-approvals-title" className="text-base font-semibold text-white">
                Pending approvals
              </h2>
              <span className="text-xs font-medium tabular-nums text-[#A3A3A3]">
                {pendingCount}
              </span>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              aria-label="View all pending approvals"
              onClick={() => onNavigate("approvals")}
            >
              View all
            </Button>
          </div>
          {pendingApprovals.length ? (
            <div className="flex-1 divide-y divide-[#1F1F1F] border-t border-[#262626] md:rounded-[12px] md:border md:bg-[#121212]">
              {pendingApprovals.slice(0, 5).map((item) => (
                <div
                  key={item.key}
                  className="flex items-start justify-between gap-3 px-0 py-3.5 md:items-center md:px-4 md:py-3"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <p className="text-sm font-semibold text-white">{item.employeeName}</p>
                      <span className="text-xs font-medium text-[#D4D4D4]">{item.kind}</span>
                    </div>
                    <p className="mt-1 truncate text-xs text-[#A3A3A3] tabular-nums">
                      {item.meta}
                      {item.reason ? ` · ${item.reason}` : ""}
                    </p>
                  </div>
                  <div className="shrink-0 pt-0.5 md:pt-0">
                    <Status value="pending" minimal />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex flex-1 items-center justify-center border-t border-[#262626] px-0 py-8 text-sm text-[#8E8E8E] md:rounded-[12px] md:border md:bg-[#121212] md:px-4 md:py-10">
              No pending approvals waiting in queue.
            </div>
          )}
        </section>

        <section aria-labelledby="team-overtime-requests-title" className="flex min-w-0 flex-col space-y-3 lg:col-span-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-baseline gap-2">
              <h2 id="team-overtime-requests-title" className="text-base font-semibold text-white">
                Overtime requests
              </h2>
              <span className="text-xs font-medium tabular-nums text-[#A3A3A3]">
                {overtimeCount}
              </span>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              aria-label="View all overtime requests"
              onClick={() => onNavigate("approvals")}
            >
              View all
            </Button>
          </div>
          {overtimeList.length ? (
            <div className="flex-1 divide-y divide-[#1F1F1F] border-t border-[#262626] md:rounded-[12px] md:border md:bg-[#121212]">
              {overtimeList.slice(0, 5).map((item) => (
                <div
                  key={item.overtime_request_id}
                  className="flex items-start justify-between gap-3 px-0 py-3.5 md:items-center md:px-4 md:py-3"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <p className="truncate text-sm font-semibold text-white">
                        {item.employeeName}
                      </p>
                      <span className="text-xs font-medium tabular-nums text-[#D4D4D4]">
                        {date(item.local_date)}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-xs text-[#A3A3A3] tabular-nums">
                      {formatClockValue(item.start_time, timeZone)} –{" "}
                      {formatClockValue(item.end_time, timeZone)} ·{" "}
                      {formatHoursMins(item.requested_mins)}
                      {item.reason ? ` · ${item.reason}` : ""}
                    </p>
                  </div>
                  <div className="shrink-0 pt-0.5 md:pt-0">
                    <Status value={item.status} minimal />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex flex-1 items-center justify-center border-t border-[#262626] px-0 py-8 text-sm text-[#8E8E8E] md:rounded-[12px] md:border md:bg-[#121212] md:px-4 md:py-10">
              No overtime requests submitted.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function LegacyTeamDashboard({ data, user, onNavigate }) {
  const team = data.employees.filter(
    (item) => item.employee_id !== user.employee_id && item.status === "active",
  );
  const teamIds = new Set(team.map((item) => item.employee_id));
  const open = data["attendance-sessions"].filter(
    (item) => teamIds.has(item.employee_id) && item.status === "open",
  ).length;
  const pending =
    data["leave-requests"].filter(
      (item) => teamIds.has(item.employee_id) && item.status === "pending",
    ).length +
    data["attendance-adjustments"].filter(
      (item) => teamIds.has(item.employee_id) && item.status === "pending",
    ).length;
  return (
    <div className="space-y-5">
      <Header
        title="Team dashboard"
        detail="Live direct-report coverage, approvals, and workload signals."
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <Metric value={team.length} label="Active direct reports" />
        <Metric value={open} label="Clocked in" />
        <Metric value={pending} label="Pending approvals" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Button variant="outline" onClick={() => onNavigate("whos-in")}>
          View presence
        </Button>
        <Button variant="outline" onClick={() => onNavigate("team-calendar")}>
          Review coverage
        </Button>
      </div>
    </div>
  );
}

function WhosIn({ data, user, tenant }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [view, setView] = useState("table");
  const [selectedMember, setSelectedMember] = useState(null);
  const timeZone = tenant?.timezone || "UTC";
  const today = localDateForTimeZone(timeZone);
  const [selectedDate, setSelectedDate] = useState(today);
  const [monthOffset, setMonthOffset] = useState(0);
  const [monthRecords, setMonthRecords] = useState(() => new Map());
  const [loadingMonth, setLoadingMonth] = useState(false);
  const [monthError, setMonthError] = useState("");
  const datePickerRef = useRef(null);

  const calendarDate = monthDateForTimeZone(timeZone, monthOffset);
  const monthLabel = calendarDate.toLocaleDateString("en", { month: "long", year: "numeric" });
  const activeMonthKey =
    view === "calendar"
      ? `${calendarDate.getUTCFullYear()}-${String(calendarDate.getUTCMonth() + 1).padStart(2, "0")}`
      : /^\d{4}-\d{2}-\d{2}$/.test(selectedDate)
        ? selectedDate.slice(0, 7)
        : today.slice(0, 7);

  useEffect(() => {
    if (!/^\d{4}-\d{2}$/.test(activeMonthKey)) return;
    let active = true;
    const [year, month] = activeMonthKey.split("-").map(Number);
    const monthStart = `${activeMonthKey}-01`;
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const monthEnd = `${activeMonthKey}-${String(lastDay).padStart(2, "0")}`;
    setLoadingMonth(true);
    setMonthError("");
    Promise.all([
      api.listAll("attendance-sessions", { from: monthStart, to: monthEnd }),
      api.listAll("attendance-summaries", { from: monthStart, to: monthEnd }),
      api.listAll("leave-requests", { from: monthStart, to: monthEnd }),
    ])
      .then(([sessions, summaries, leaveRequests]) => {
        if (!active) return;
        setMonthRecords((previous) => {
          const next = new Map(previous);
          next.set(activeMonthKey, { sessions, summaries, leaveRequests });
          return next;
        });
      })
      .catch((failure) => {
        if (active) setMonthError(failure?.message || "Unable to load attendance history.");
      })
      .finally(() => {
        if (active) setLoadingMonth(false);
      });
    return () => {
      active = false;
    };
  }, [activeMonthKey]);

  const activeMonthData = monthRecords.get(activeMonthKey);

  const mergedSessions = useMemo(() => {
    const byId = new Map();
    for (const record of monthRecords.values()) {
      for (const session of record.sessions || []) byId.set(session.session_id, session);
    }
    for (const session of data["attendance-sessions"] || []) byId.set(session.session_id, session);
    return [...byId.values()].filter((session) => session.status !== "voided");
  }, [data, monthRecords]);

  const mergedSummaries = useMemo(() => {
    const byId = new Map();
    for (const record of monthRecords.values()) {
      for (const summary of record.summaries || []) byId.set(summary.summary_id, summary);
    }
    for (const summary of data["attendance-summaries"] || []) byId.set(summary.summary_id, summary);
    return [...byId.values()];
  }, [data, monthRecords]);

  const mergedLeaveRequests = useMemo(() => {
    const byId = new Map();
    for (const record of monthRecords.values()) {
      for (const req of record.leaveRequests || []) byId.set(req.request_id, req);
    }
    for (const req of data["leave-requests"] || []) byId.set(req.request_id, req);
    return [...byId.values()];
  }, [data, monthRecords]);

  const departmentsById = useMemo(
    () => new Map((data.departments || []).map((item) => [item.department_id, item.name])),
    [data.departments],
  );

  const scopedEmployees = useMemo(
    () => whosInEmployees(data.employees, user),
    [data.employees, user],
  );

  const scopedEmployeeIds = useMemo(
    () => new Set(scopedEmployees.map((item) => item.employee_id)),
    [scopedEmployees],
  );

  // Index closed/open sessions by employee and tenant-local date for daily team history.
  const sessionsByEmpDate = useMemo(() => {
    const map = new Map();
    for (const session of mergedSessions) {
      if (!scopedEmployeeIds.has(session.employee_id) || !session.clock_in_at) continue;
      const localDate = localDateForTimeZone(timeZone, new Date(session.clock_in_at));
      const key = `${session.employee_id}|${localDate}`;
      const current = map.get(key) || {
        firstIn: session.clock_in_at,
        lastOut: session.clock_out_at || null,
        hasOpen: false,
        completedSeconds: 0,
      };
      if (session.clock_in_at < current.firstIn) current.firstIn = session.clock_in_at;
      if (session.status === "open") {
        current.hasOpen = true;
        current.lastOut = null;
      } else if (session.clock_out_at) {
        if (!current.hasOpen && (!current.lastOut || session.clock_out_at > current.lastOut)) {
          current.lastOut = session.clock_out_at;
        }
        const diff = Math.max(
          0,
          Math.floor((new Date(session.clock_out_at) - new Date(session.clock_in_at)) / 1000),
        );
        current.completedSeconds += diff;
      }
      map.set(key, current);
    }
    return map;
  }, [mergedSessions, scopedEmployeeIds, timeZone]);

  const summariesByEmpDate = useMemo(() => {
    const map = new Map();
    for (const summary of mergedSummaries) {
      if (!scopedEmployeeIds.has(summary.employee_id)) continue;
      map.set(`${summary.employee_id}|${summary.local_date}`, summary);
    }
    return map;
  }, [mergedSummaries, scopedEmployeeIds]);

  // Aggregate per-date team counts so the Calendar view highlights active days.
  const teamStatsByDate = useMemo(() => {
    const map = new Map();
    for (const emp of scopedEmployees) {
      for (const summary of mergedSummaries) {
        if (summary.employee_id !== emp.employee_id) continue;
        const entry = map.get(summary.local_date) || { recorded: new Set(), openCount: 0 };
        entry.recorded.add(emp.employee_id);
        map.set(summary.local_date, entry);
      }
      for (const session of mergedSessions) {
        if (session.employee_id !== emp.employee_id || !session.clock_in_at) continue;
        const d = localDateForTimeZone(timeZone, new Date(session.clock_in_at));
        const entry = map.get(d) || { recorded: new Set(), openCount: 0 };
        entry.recorded.add(emp.employee_id);
        if (session.status === "open") entry.openCount += 1;
        map.set(d, entry);
      }
    }
    return map;
  }, [mergedSessions, mergedSummaries, scopedEmployees, timeZone]);

  const rows = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    const order = { clocked_in: 0, on_leave: 1, clocked_out: 2 };
    return scopedEmployees
      .map((item) => {
        const key = `${item.employee_id}|${selectedDate}`;
        const daySession = sessionsByEmpDate.get(key) || null;
        const daySummary = summariesByEmpDate.get(key) || null;
        const onLeave = mergedLeaveRequests.some(
          (req) =>
            req.employee_id === item.employee_id &&
            req.status === "approved" &&
            req.start_date <= selectedDate &&
            req.end_date >= selectedDate,
        );
        const presence = onLeave
          ? "on_leave"
          : selectedDate === today
            ? employeePresence({
                employeeId: item.employee_id,
                sessions: mergedSessions,
                leaveRequests: mergedLeaveRequests,
                localDate: selectedDate,
              })
            : daySession?.hasOpen
              ? "clocked_in"
              : "clocked_out";
        const workedMins = daySummary
          ? Number(daySummary.worked_mins || 0)
          : daySession?.completedSeconds
            ? Math.floor(daySession.completedSeconds / 60)
            : 0;
        const hasActivity = Boolean(daySession || daySummary || onLeave);
        return {
          ...item,
          departmentName: departmentsById.get(item.department_id) || "—",
          presence,
          daySession,
          daySummary,
          workedMins,
          hasActivity,
        };
      })
      .filter((item) => {
        if (filter !== "all" && item.presence !== filter) return false;
        if (!normalizedQuery) return true;
        const haystack = `${item.name} ${item.employee_number || ""} ${item.departmentName}`.toLowerCase();
        return haystack.includes(normalizedQuery);
      })
      .sort(
        (a, b) =>
          Number(b.hasActivity) - Number(a.hasActivity) ||
          (order[a.presence] ?? 9) - (order[b.presence] ?? 9) ||
          a.name.localeCompare(b.name),
      );
  }, [
    departmentsById,
    filter,
    mergedLeaveRequests,
    mergedSessions,
    query,
    scopedEmployees,
    selectedDate,
    sessionsByEmpDate,
    summariesByEmpDate,
    today,
  ]);

  const selectDateAndSyncMonth = (isoDate) => {
    if (!isoDate) return;
    setSelectedDate(isoDate);
    const base = monthDateForTimeZone(timeZone, 0);
    const [y, m] = isoDate.split("-").map(Number);
    if (y && m) {
      setMonthOffset((y - base.getUTCFullYear()) * 12 + (m - 1 - base.getUTCMonth()));
    }
  };

  const hasFilters = Boolean(query.trim()) || filter !== "all";
  const resetFilters = () => {
    setQuery("");
    setFilter("all");
  };
  const clockedInCount = rows.filter((r) => r.presence === "clocked_in").length;
  const recordedCount = rows.filter((r) => r.daySession || r.daySummary).length;
  const onLeaveCount = rows.filter((r) => r.presence === "on_leave").length;

  const formatMemberTime = (item) => {
    if (item.daySession?.firstIn) {
      const start = formatClockValue(item.daySession.firstIn, timeZone);
      const end = item.daySession.hasOpen
        ? "Active"
        : item.daySession.lastOut
          ? formatClockValue(item.daySession.lastOut, timeZone)
          : "—";
      return `${start} – ${end}`;
    }
    return "—";
  };

  const rosterTable = rows.length ? (
    <>
      <div
        role="region"
        aria-label={`Team presence summary for ${date(selectedDate)}`}
        className="overflow-hidden border-t border-[#262626] md:hidden"
      >
        <table className="w-full table-fixed border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-[#242424] text-xs font-semibold text-[#B3B3B3]">
              <th scope="col" className="w-[56%] py-2.5 pr-2 font-semibold">
                Employee
              </th>
              <th scope="col" className="w-[44%] py-2.5 pl-2 text-right font-semibold">
                Time
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1F1F1F]">
            {rows.map((item) => (
              <tr
                key={item.employee_id}
                onClick={() => setSelectedMember(item)}
                className="cursor-pointer transition-colors active:bg-white/[0.04]"
              >
                <td className="py-3 pr-2 align-middle">
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      setSelectedMember(item);
                    }}
                    className="flex w-full min-w-0 items-center gap-2.5 rounded-[8px] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[8px] border border-[#2E2E2E] bg-[#1A1A1A] text-xs font-semibold text-white">
                      {initials(item.name)}
                    </span>
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5 text-sm font-semibold text-white">
                        <span className="truncate">{item.name}</span>
                        {item.employee_id === user?.employee_id ? (
                          <span className="shrink-0 rounded border border-accent/40 bg-accent/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-accent">
                            You
                          </span>
                        ) : null}
                      </span>
                      <span className="mt-0.5 block truncate text-xs tabular-nums text-[#A3A3A3]">
                        {item.employee_number}
                      </span>
                    </span>
                  </button>
                </td>
                <td className="py-3 pl-2 text-right align-middle whitespace-nowrap">
                  <div className="inline-flex items-center justify-end gap-2">
                    <div className="text-right">
                      <p className="font-mono text-xs font-medium tabular-nums text-[#E5E5E5]">
                        {formatMemberTime(item)}
                      </p>
                      <div className="mt-0.5 flex justify-end whitespace-nowrap">
                        <Status value={item.presence} minimal />
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-[#666666]" aria-hidden="true" />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div
        tabIndex={0}
        role="region"
        aria-label={`Team presence for ${date(selectedDate)}`}
        className="hidden overflow-x-auto rounded-[12px] border border-[#262626] bg-[#121212] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent md:block"
      >
        <table className="w-full min-w-[740px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-[#242424] bg-[#171717] text-xs font-semibold text-[#B3B3B3]">
              <th scope="col" className="px-4 py-3 font-semibold">
                Employee
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                Department
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                Date
              </th>
              <th scope="col" className="px-4 py-3 text-right font-semibold">
                Time in
              </th>
              <th scope="col" className="px-4 py-3 text-right font-semibold">
                Time out
              </th>
              <th scope="col" className="px-4 py-3 text-right font-semibold">
                Worked
              </th>
              <th scope="col" className="px-4 py-3 text-right font-semibold">
                Status
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1F1F1F]">
            {rows.map((item) => (
              <tr
                key={item.employee_id}
                onClick={() => setSelectedMember(item)}
                className="cursor-pointer transition-colors hover:bg-[#171717]"
              >
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[8px] border border-[#2E2E2E] bg-[#1A1A1A] text-xs font-semibold text-white">
                      {initials(item.name)}
                    </span>
                    <div className="min-w-0">
                      <p className="flex items-center gap-2 truncate font-semibold text-white">
                        <span className="truncate">{item.name}</span>
                        {item.employee_id === user?.employee_id ? (
                          <span className="shrink-0 rounded border border-accent/40 bg-accent/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-accent">
                            You
                          </span>
                        ) : null}
                      </p>
                      <p className="text-xs tabular-nums text-[#A3A3A3]">{item.employee_number}</p>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3 text-[#D4D4D4]">{item.departmentName}</td>
                <td className="px-4 py-3 whitespace-nowrap tabular-nums text-[#D4D4D4]">
                  {date(selectedDate)}
                </td>
                <td className="px-4 py-3 text-right whitespace-nowrap font-mono tabular-nums text-[#E5E5E5]">
                  {item.daySession?.firstIn
                    ? formatClockValue(item.daySession.firstIn, timeZone)
                    : "—"}
                </td>
                <td className="px-4 py-3 text-right whitespace-nowrap font-mono tabular-nums text-[#E5E5E5]">
                  {item.daySession?.hasOpen
                    ? "Active"
                    : item.daySession?.lastOut
                      ? formatClockValue(item.daySession.lastOut, timeZone)
                      : "—"}
                </td>
                <td className="px-4 py-3 text-right whitespace-nowrap font-mono tabular-nums text-[#B3B3B3]">
                  {item.workedMins > 0 ? formatHoursMins(item.workedMins) : "—"}
                </td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  <Status value={item.presence} minimal />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  ) : (
    <Empty
      title="No team members match"
      detail="Clear the search or status filter to see the roster."
      action={
        hasFilters ? (
          <Button variant="secondary" size="sm" onClick={resetFilters}>
            Clear filters
          </Button>
        ) : null
      }
    />
  );

  return (
    <div className="space-y-5 pb-8 sm:space-y-6 sm:pb-4 md:pb-0">
      <Header
        title="Who’s in"
        detail="Daily team presence and time-in / time-out history."
      />

      <div className="space-y-3">
        <div className="grid grid-cols-[auto_1fr] items-center gap-2.5 sm:flex sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
          <div className="relative col-span-2 min-w-0 sm:order-1 sm:w-80 sm:flex-none lg:w-[26rem]">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#A3A3A3] sm:h-4 sm:w-4"
              aria-hidden="true"
            />
            <input
              aria-label="Search team"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search employee, ID, or department…"
              className="h-9 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] pl-8 pr-3 text-sm text-white placeholder:text-[#A3A3A3] outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30 sm:h-10 sm:pl-9"
            />
          </div>

          <div
            role="group"
            aria-label="Team presence view"
            className="order-2 col-start-1 row-start-2 inline-flex h-9 shrink-0 items-center gap-1 rounded-[8px] border border-[#2E2E2E] bg-[#161616] p-1 sm:order-3 sm:h-10"
          >
            <button
              type="button"
              onClick={() => setView("table")}
              className={`h-7 rounded-[6px] px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:h-8 sm:px-3 ${
                view === "table"
                  ? "bg-[#2A2A2A] text-white"
                  : "text-[#A3A3A3] hover:text-white"
              }`}
            >
              Table
            </button>
            <button
              type="button"
              onClick={() => setView("calendar")}
              className={`h-7 rounded-[6px] px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:h-8 sm:px-3 ${
                view === "calendar"
                  ? "bg-[#2A2A2A] text-white"
                  : "text-[#A3A3A3] hover:text-white"
              }`}
            >
              Calendar
            </button>
          </div>

          <div className="order-3 col-start-2 row-start-2 flex items-center justify-end gap-2 sm:order-2 sm:ml-auto">
            {hasFilters ? (
              <Button variant="ghost" size="sm" className="hidden h-10 sm:inline-flex" onClick={resetFilters}>
                Clear filters
              </Button>
            ) : null}
            <div className="w-auto min-w-[8.75rem] sm:w-44">
              <select
                aria-label="Presence status"
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
                className="glass-select h-9 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-2.5 text-xs font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30 sm:h-10 sm:px-3 sm:text-sm"
              >
                <option value="all">All statuses</option>
                <option value="clocked_in">Clocked in</option>
                <option value="clocked_out">Clocked out</option>
                <option value="on_leave">On leave</option>
              </select>
            </div>
          </div>

          {hasFilters ? (
            <Button
              variant="ghost"
              size="sm"
              className="order-4 col-span-2 h-9 w-full sm:hidden"
              onClick={resetFilters}
            >
              Clear filters
            </Button>
          ) : null}
        </div>

        <p className="text-xs tabular-nums text-[#A3A3A3]">
          {rows.length} {rows.length === 1 ? "member" : "members"} · {clockedInCount} clocked
          in · {recordedCount} recorded · {onLeaveCount} on leave
          {loadingMonth && !activeMonthData ? " · Loading history…" : ""}
          {monthError ? ` · ${monthError}` : ""}
        </p>

        <AnimatedContent
          key={view}
          distance={10}
          direction="vertical"
          duration={0.22}
          ease="power3.out"
          initialOpacity={0}
          scrollTrigger={false}
        >
          {view === "calendar" ? (
            <div className="space-y-6">
              <MonthlyCalendar
                ariaLabel={`${monthLabel} team presence calendar`}
                calendarDate={calendarDate}
                monthOffset={monthOffset}
                onPrevMonth={() => setMonthOffset((value) => value - 1)}
                onNextMonth={() => setMonthOffset((value) => value + 1)}
                onToday={() => {
                  setMonthOffset(0);
                  setSelectedDate(today);
                }}
                weekStart={tenant?.week_start}
                todayKey={today}
                legend={[
                  ["Recorded", "bg-[#34D399]"],
                  ["Active now", "bg-[#FBBF24]"],
                ]}
                getMobileDay={(localDate) => {
                  const stats = teamStatsByDate.get(localDate);
                  const count = stats?.recorded?.size || 0;
                  const openCount = stats?.openCount || 0;
                  const dots = [];
                  const chips = [];
                  if (openCount > 0) {
                    dots.push("bg-[#FBBF24]");
                    chips.push({ label: `${openCount} in`, tone: "amber" });
                  }
                  if (count > 0) {
                    dots.push("bg-[#34D399]");
                    chips.push({ label: `${count} logs`, tone: "emerald" });
                  }
                  const summaryText = [
                    openCount > 0 ? `${openCount} clocked in` : null,
                    count > 0 ? `${count} recorded ${count === 1 ? "log" : "logs"}` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ");
                  return {
                    dots,
                    chips,
                    summary: summaryText,
                    agenda: summaryText ? (
                      <div className="space-y-3 py-1">
                        <p className="text-sm text-[#E5E5E5]">{summaryText}</p>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          className="min-h-[44px] w-full"
                          onClick={() => {
                            selectDateAndSyncMonth(localDate);
                            setView("table");
                          }}
                        >
                          View roster for {date(localDate)}
                        </Button>
                      </div>
                    ) : null,
                  };
                }}
                renderDay={({ localDate, dayNum, isToday }) => {
                  const stats = teamStatsByDate.get(localDate);
                  const isSelected = localDate === selectedDate;
                  const count = stats?.recorded?.size || 0;
                  const openCount = stats?.openCount || 0;
                  return (
                    <button
                      type="button"
                      onClick={() => setSelectedDate(localDate)}
                      className={`-m-2 flex h-[calc(100%+1rem)] w-[calc(100%+1rem)] flex-col justify-between p-2 text-left transition-colors hover:bg-white/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent ${
                        isSelected ? "ring-1 ring-inset ring-accent/70 bg-white/[0.04]" : ""
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className={
                            isToday
                              ? "inline-flex h-6 w-6 items-center justify-center rounded-full bg-white text-xs font-bold tabular-nums text-[#0A0A0A]"
                              : isSelected
                                ? "text-xs font-bold tabular-nums text-accent"
                                : "text-xs font-semibold tabular-nums text-[#D4D4D4]"
                          }
                        >
                          {dayNum}
                        </span>
                      </div>
                      <div className="mt-2 space-y-1">
                        {openCount > 0 ? (
                          <div className="truncate rounded-[6px] border-l-2 border-[#FBBF24] bg-[#29200A]/80 px-2 py-1 text-[11px] font-medium tabular-nums text-[#FDE68A]">
                            {openCount} clocked in
                          </div>
                        ) : null}
                        {count > 0 ? (
                          <div className="truncate rounded-[6px] border-l-2 border-[#34D399] bg-[#0E291C]/80 px-2 py-1 text-[11px] font-medium tabular-nums text-[#6EE7B7]">
                            {count} {count === 1 ? "log" : "logs"}
                          </div>
                        ) : null}
                      </div>
                    </button>
                  );
                }}
              />
              <div className="space-y-3">
                <div className="flex flex-col items-center gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                  <h2 className="self-start text-base font-semibold text-white sm:self-auto">
                    Team logs · {date(selectedDate)}
                  </h2>
                  <div className="flex w-full items-center justify-center gap-1.5 sm:w-auto sm:justify-end">
                    <button
                      type="button"
                      onClick={() => selectDateAndSyncMonth(addLocalDays(selectedDate, -1))}
                      aria-label="Previous day"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] border border-[#2E2E2E] bg-[#161616] text-[#D4D4D4] transition-colors hover:border-[#454545] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => selectDateAndSyncMonth(today)}
                      disabled={selectedDate === today}
                      className="inline-flex h-8 items-center rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-xs font-semibold text-[#D4D4D4] transition-colors hover:border-[#454545] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-45"
                    >
                      Today
                    </button>
                    <button
                      type="button"
                      onClick={() => selectDateAndSyncMonth(addLocalDays(selectedDate, 1))}
                      aria-label="Next day"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] border border-[#2E2E2E] bg-[#161616] text-[#D4D4D4] transition-colors hover:border-[#454545] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
                {rosterTable}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-col items-center gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <h2 className="self-start text-base font-semibold text-white sm:self-auto">
                  Team attendance · {date(selectedDate)}
                </h2>
                <div className="flex w-full items-center justify-center gap-1.5 sm:w-auto sm:justify-end">
                  <button
                    type="button"
                    onClick={() => selectDateAndSyncMonth(addLocalDays(selectedDate, -1))}
                    aria-label="Previous day"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] border border-[#2E2E2E] bg-[#161616] text-[#D4D4D4] transition-colors hover:border-[#454545] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => {
                        if (datePickerRef.current?.showPicker) datePickerRef.current.showPicker();
                        else datePickerRef.current?.focus();
                      }}
                      aria-label="Select attendance date"
                      className="inline-flex h-8 items-center gap-2 rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-xs font-semibold tabular-nums text-white transition-colors hover:border-[#454545] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      <CalendarDays className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                      <span>{date(selectedDate)}</span>
                    </button>
                    <input
                      ref={datePickerRef}
                      type="date"
                      aria-label="Attendance history date"
                      value={selectedDate}
                      onChange={(event) => selectDateAndSyncMonth(event.target.value)}
                      className="pointer-events-none absolute inset-0 opacity-0"
                      tabIndex={-1}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => selectDateAndSyncMonth(today)}
                    disabled={selectedDate === today}
                    className="inline-flex h-8 items-center rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-xs font-semibold text-[#D4D4D4] transition-colors hover:border-[#454545] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-45"
                  >
                    Today
                  </button>
                  <button
                    type="button"
                    onClick={() => selectDateAndSyncMonth(addLocalDays(selectedDate, 1))}
                    aria-label="Next day"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] border border-[#2E2E2E] bg-[#161616] text-[#D4D4D4] transition-colors hover:border-[#454545] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
              {rosterTable}
            </div>
          )}
        </AnimatedContent>
      </div>

      {selectedMember ? (
        <Modal
          title={selectedMember.name}
          subtitle={
            [
              selectedMember.employee_number,
              selectedMember.departmentName && selectedMember.departmentName !== "—"
                ? selectedMember.departmentName
                : null,
            ]
              .filter(Boolean)
              .join(" · ") || undefined
          }
          close={() => setSelectedMember(null)}
          maxWidth="max-w-md"
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-medium text-[#A3A3A3]">Status</span>
              <Status value={selectedMember.presence} />
            </div>
            <dl className="space-y-2.5 border-t border-white/10 pt-3.5 text-sm">
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-xs font-medium text-[#A3A3A3]">Department</dt>
                <dd className="text-right font-medium text-white">
                  {selectedMember.departmentName}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-xs font-medium text-[#A3A3A3]">Date</dt>
                <dd className="text-right tabular-nums text-[#E5E5E5]">
                  {date(selectedDate)}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-xs font-medium text-[#A3A3A3]">Time in</dt>
                <dd className="text-right font-mono tabular-nums text-[#E5E5E5]">
                  {selectedMember.daySession?.firstIn
                    ? formatClockValue(selectedMember.daySession.firstIn, timeZone)
                    : "—"}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-xs font-medium text-[#A3A3A3]">Time out</dt>
                <dd className="text-right font-mono tabular-nums text-[#E5E5E5]">
                  {selectedMember.daySession?.hasOpen
                    ? "Active"
                    : selectedMember.daySession?.lastOut
                      ? formatClockValue(selectedMember.daySession.lastOut, timeZone)
                      : "—"}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-xs font-medium text-[#A3A3A3]">Worked</dt>
                <dd className="text-right font-mono font-semibold tabular-nums text-white">
                  {selectedMember.workedMins > 0
                    ? formatHoursMins(selectedMember.workedMins)
                    : "—"}
                </dd>
              </div>
              {selectedMember.daySummary?.status ? (
                <div className="flex items-baseline justify-between gap-4">
                  <dt className="text-xs font-medium text-[#A3A3A3]">Daily summary</dt>
                  <dd className="text-right text-[#D4D4D4]">
                    {human(selectedMember.daySummary.status)}
                  </dd>
                </div>
              ) : null}
            </dl>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

function TeamCalendar({ data, user }) {
  const [rows, setRows] = useState([]);
  const [error, setError] = useState("");
  const load = useCallback(
    () => api.teamCalendar().then(setRows).catch((failure) => setError(failure.message)),
    [],
  );
  useEffect(() => {
    load();
  }, [load]);
  if (error) return <ErrorState message={error} retry={load} />;
  if (!rows) return <Loading />;
  const names = new Map(data.employees.map((item) => [item.employee_id, item.name]));
  return (
    <TeamCalendarView
      rows={rows}
      names={names}
      leaveTypes={new Map(data["leave-types"].map((item) => [item.leave_type_id, item.name]))}
      holidays={data.holidays || []}
      weekStart={data.tenants[0]?.week_start}
      timeZone={data.tenants[0]?.timezone}
    />
  );
}

function TeamCalendarView({
  rows,
  names,
  leaveTypes,
  holidays = [],
  weekStart,
  timeZone,
}) {
  const [includePending, setIncludePending] = useState(false);
  const [view, setView] = useState("month");
  const [query, setQuery] = useState("");
  const [monthOffset, setMonthOffset] = useState(0);
  const todayKey = localDateForTimeZone(timeZone);
  const [selectedDate, setSelectedDate] = useState(todayKey);

  const normalizedQuery = query.trim().toLowerCase();
  const searchedRows = useMemo(
    () =>
      rows
        .filter((item) => {
          if (!normalizedQuery) return true;
          const employeeName = names.get(item.employee_id) || item.name || "";
          const leaveTypeName = leaveTypes.get(item.leave_type_id) || "";
          const haystack =
            `${employeeName} ${leaveTypeName} ${item.leave_type_id} ${item.reason || ""} ${item.start_date} ${item.end_date}`.toLowerCase();
          return haystack.includes(normalizedQuery);
        })
        .filter((item) => includePending || item.status !== "pending")
        .sort((left, right) => left.start_date.localeCompare(right.start_date)),
    [rows, names, leaveTypes, normalizedQuery, includePending],
  );

  const visibleRows = useMemo(
    () =>
      searchedRows.filter(
        (item) => item.status === "approved" || item.status === "pending",
      ),
    [searchedRows],
  );

  const holidayByDate = useMemo(() => {
    const map = new Map();
    for (const item of holidays) {
      if (item.status === "active") map.set(item.local_date, item);
    }
    return map;
  }, [holidays]);

  const summary = useMemo(() => {
    let approved = 0;
    let pending = 0;
    const awayToday = new Set();
    for (const item of rows) {
      if (item.status === "approved") {
        approved += 1;
        if (
          !isWeekendDate(todayKey) &&
          item.start_date <= todayKey &&
          item.end_date >= todayKey
        ) {
          awayToday.add(item.employee_id);
        }
      } else if (item.status === "pending") {
        pending += 1;
      }
    }
    return { approved, pending, awayToday: awayToday.size };
  }, [rows, todayKey]);

  const calendarDate = monthDateForTimeZone(timeZone, monthOffset);
  const monthLabel = calendarDate.toLocaleDateString("en", {
    month: "long",
    year: "numeric",
  });
  const selectedDayDetails = useMemo(
    () => teamLeaveDay(searchedRows, selectedDate, includePending),
    [searchedRows, selectedDate, includePending],
  );
  const selectedHoliday = holidayByDate.get(selectedDate);
  const selectedDayLabel = new Date(`${selectedDate}T12:00:00`).toLocaleDateString("en", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });

  const hasFilters = Boolean(query.trim()) || includePending;
  const resetFilters = () => {
    setQuery("");
    setIncludePending(false);
  };

  return (
    <div className="space-y-5 pb-6 sm:space-y-6 sm:pb-4 md:pb-0">
      <Header
        title="Team leave calendar"
        detail="Upcoming approved team leave, pending coverage, and company holidays."
      />

      <p className="text-sm text-[#A3A3A3] tabular-nums">
        {summary.approved} approved · {summary.pending} pending · {summary.awayToday} away today
      </p>

      <div className="grid grid-cols-[auto_1fr] items-center gap-2.5 lg:flex lg:flex-row lg:items-center lg:justify-between lg:gap-3">
        <div className="relative col-span-2 min-w-0 lg:order-1 lg:w-[28rem] lg:flex-none">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#A3A3A3] sm:h-4 sm:w-4"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Search team leave"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search employee, leave type, or reason…"
            className="h-9 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] pl-8 pr-3 text-sm text-white placeholder:text-[#A3A3A3] outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30 sm:h-10 sm:pl-9"
          />
        </div>

        <div
          role="group"
          aria-label="Team leave view"
          className="order-2 col-start-1 row-start-2 inline-flex h-9 shrink-0 items-center gap-1 rounded-[8px] border border-[#2E2E2E] bg-[#161616] p-1 sm:h-10 lg:order-3"
        >
          {[
            ["month", "Month"],
            ["timeline", "Timeline"],
          ].map(([id, label]) => {
            const active = view === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={active}
                onClick={() => setView(id)}
                className={`h-7 rounded-[6px] px-2.5 text-xs font-semibold transition-colors sm:h-8 sm:px-3 ${
                  active ? "bg-[#262626] text-white" : "text-[#A3A3A3] hover:text-white"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        <div className="order-3 col-start-2 row-start-2 flex items-center justify-end gap-2 lg:order-2 lg:ml-auto lg:gap-3">
          {hasFilters ? (
            <Button type="button" variant="ghost" size="sm" className="hidden h-10 sm:inline-flex" onClick={resetFilters}>
              Clear filters
            </Button>
          ) : null}
          <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-2.5 text-xs font-medium text-[#E5E5E5] transition-colors hover:border-[#454545] sm:h-10 sm:px-3 sm:text-sm">
            <input
              type="checkbox"
              checked={includePending}
              onChange={(event) => setIncludePending(event.target.checked)}
              className="h-3.5 w-3.5 rounded border-[#454545] bg-[#121212] accent-[#FACC15] sm:h-4 sm:w-4"
            />
            <span>Include pending</span>
          </label>
        </div>

        {hasFilters ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="order-4 col-span-2 h-9 w-full sm:hidden"
            onClick={resetFilters}
          >
            Clear filters
          </Button>
        ) : null}
      </div>

      <AnimatedContent
        key={view}
        distance={10}
        direction="vertical"
        duration={0.22}
        ease="power3.out"
        initialOpacity={0}
        scrollTrigger={false}
      >
        {view === "month" ? (
          <div className="space-y-5 sm:space-y-4">
            <MonthlyCalendar
              ariaLabel={`${monthLabel} team leave calendar`}
              calendarDate={calendarDate}
              monthOffset={monthOffset}
              onPrevMonth={() => setMonthOffset((value) => value - 1)}
              onNextMonth={() => setMonthOffset((value) => value + 1)}
              onToday={() => {
                setMonthOffset(0);
                setSelectedDate(todayKey);
              }}
              weekStart={weekStart}
              todayKey={todayKey}
              onMobileDateSelect={setSelectedDate}
              legend={[
                ["Approved", "bg-[#34D399]"],
                ["Pending", "bg-[#FBBF24]"],
                ["Overlap", "bg-[#F87171]"],
                ["Holiday", "bg-[#A78BFA]"],
              ]}
              getMobileDay={(localDate) => {
                const { scheduled, repeatedEmployee, details } = teamLeaveDay(
                  searchedRows,
                  localDate,
                  includePending,
                );
                const holiday = holidayByDate.get(localDate);
                const dots = [];
                const chips = [];
                if (holiday) {
                  dots.push("bg-[#A78BFA]");
                  chips.push({ label: holiday.name, tone: "violet" });
                }
                scheduled.forEach((item) => {
                  const employeeName = names.get(item.employee_id) || item.name || "Team member";
                  const isPending = item.status === "pending";
                  const tone = repeatedEmployee ? "red" : isPending ? "amber" : "emerald";
                  dots.push(
                    repeatedEmployee
                      ? "bg-[#F87171]"
                      : isPending
                        ? "bg-[#FBBF24]"
                        : "bg-[#34D399]",
                  );
                  chips.push({ label: employeeName, tone });
                });
                const items = [];
                if (holiday) {
                  items.push(
                    <section key="h" className="space-y-1.5 py-3.5 first:pt-1 last:pb-1">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-xs font-medium text-[#A3A3A3]">Holiday</span>
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#DDD6FE]">
                          <span className="h-2 w-2 rounded-full bg-[#A78BFA]" aria-hidden="true" />
                          {human(holiday.observance_type)}
                        </span>
                      </div>
                      <p className="text-base font-semibold text-white">{holiday.name}</p>
                      {holiday.description ? (
                        <p className="text-sm leading-relaxed text-[#A3A3A3]">
                          {holiday.description}
                        </p>
                      ) : null}
                    </section>,
                  );
                }
                details.forEach((item) => {
                  const employeeName = names.get(item.employee_id) || item.name || "Team member";
                  const leaveLabel =
                    item.leave_type_name || leaveTypes.get(item.leave_type_id) || "Leave";
                  const duration = formatTeamLeaveDuration(item, holidays);
                  items.push(
                    <section key={item.request_id} className="space-y-3 py-3.5 first:pt-1 last:pb-1">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-xs font-medium text-[#A3A3A3]">Team leave</span>
                        <Status value={item.status} minimal />
                      </div>
                      <p className="text-base font-semibold text-white">{employeeName}</p>
                      <dl className="space-y-2 border-t border-white/10 pt-3 text-sm">
                        <div className="flex items-baseline justify-between gap-4">
                          <dt className="text-xs font-medium text-[#A3A3A3]">Leave type</dt>
                          <dd className="text-right text-[#E5E5E5]">{leaveLabel}</dd>
                        </div>
                        <div className="flex items-baseline justify-between gap-4">
                          <dt className="text-xs font-medium text-[#A3A3A3]">Dates</dt>
                          <dd className="text-right tabular-nums text-[#E5E5E5]">
                            {date(item.start_date)} – {date(item.end_date)}
                          </dd>
                        </div>
                        <div className="flex items-baseline justify-between gap-4">
                          <dt className="text-xs font-medium text-[#A3A3A3]">Schedule</dt>
                          <dd className="text-right text-[#E5E5E5]">
                            {duration.modeLabel}
                            {duration.timeWindow ? ` · ${duration.timeWindow}` : ""}
                          </dd>
                        </div>
                        <div className="flex items-baseline justify-between gap-4">
                          <dt className="text-xs font-medium text-[#A3A3A3]">Duration</dt>
                          <dd className="text-right tabular-nums text-[#E5E5E5]">
                            {duration.summary}
                          </dd>
                        </div>
                      </dl>
                      {item.reason ? (
                        <p className="text-xs leading-relaxed text-[#B3B3B3]">{item.reason}</p>
                      ) : null}
                    </section>,
                  );
                });
                return {
                  dots,
                  chips,
                  summary: `${scheduled.length} scheduled${holiday ? `, ${holiday.name}` : ""}`,
                  agenda: items.length ? items : null,
                };
              }}
              renderDay={({ localDate, dayNum, isToday }) => {
                const { scheduled, repeatedEmployee } = teamLeaveDay(
                  searchedRows,
                  localDate,
                  includePending,
                );
                const holiday = holidayByDate.get(localDate);
                const isSelected = localDate === selectedDate;
                return (
                  <button
                    type="button"
                    onClick={() => setSelectedDate(localDate)}
                    aria-label={`${localDate}: ${scheduled.length} scheduled leave${scheduled.length === 1 ? "" : "s"}${holiday ? `, ${holiday.name}` : ""}`}
                    className={`-m-2 flex h-[calc(100%+1rem)] w-[calc(100%+1rem)] flex-col justify-between p-2 text-left transition-colors hover:bg-white/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent ${
                      isSelected ? "bg-white/[0.04] ring-1 ring-inset ring-accent/70" : ""
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={
                          isToday
                            ? "inline-flex h-6 w-6 items-center justify-center rounded-full bg-white text-xs font-bold tabular-nums text-[#0A0A0A]"
                            : "text-xs font-semibold tabular-nums text-[#D4D4D4]"
                        }
                      >
                        {dayNum}
                      </span>
                      {scheduled.length > 0 ? (
                        <span className="text-[11px] font-medium tabular-nums text-[#A3A3A3]">
                          {scheduled.length}
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-2 space-y-1">
                      {holiday ? (
                        <div
                          title={holiday.name}
                          className="truncate rounded-[6px] border-l-2 border-[#A78BFA] bg-[#1A1625] px-2 py-1 text-[11px] font-medium text-[#DDD6FE]"
                        >
                          {holiday.name}
                        </div>
                      ) : null}
                      {scheduled.slice(0, 2).map((item) => {
                        const employeeName = names.get(item.employee_id) || item.name || "Team member";
                        const leaveLabel =
                          item.leave_type_name || leaveTypes.get(item.leave_type_id) || "Leave";
                        const duration = formatTeamLeaveDuration(item, holidays);
                        const isPending = item.status === "pending";
                        return (
                          <div
                            key={item.request_id}
                            title={`${employeeName} · ${leaveLabel} · ${duration.summary}${isPending ? " (Pending)" : ""}`}
                            className={`flex items-center justify-between gap-1.5 rounded-[6px] border-l-2 px-2 py-1 text-[11px] font-medium ${
                              repeatedEmployee
                                ? "border-[#F87171] bg-[#2D1215]/90 text-[#FCA5A5]"
                                : isPending
                                  ? "border-[#FBBF24] bg-[#29200A]/80 text-[#FDE68A]"
                                  : "border-[#34D399] bg-[#0E291C]/80 text-[#6EE7B7]"
                            }`}
                          >
                            <span className="truncate">{employeeName}</span>
                            <span className="shrink-0 tabular-nums opacity-85">
                              {duration.shortBadge}
                            </span>
                          </div>
                        );
                      })}
                      {scheduled.length > 2 ? (
                        <div className="px-1 text-[11px] font-medium text-[#A3A3A3] tabular-nums">
                          +{scheduled.length - 2} more
                        </div>
                      ) : null}
                    </div>
                  </button>
                );
              }}
            />

            <section
              aria-label="Selected day details"
              className="border-t border-[#262626] pt-4 md:rounded-[12px] md:border md:bg-[#121212] md:p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 md:border-b md:border-[#242424]">
                <div>
                  <h3 className="text-sm font-semibold text-white">{selectedDayLabel}</h3>
                  {selectedHoliday ? (
                    <p className="mt-0.5 text-xs text-[#DDD6FE]">
                      Holiday: {selectedHoliday.name}
                    </p>
                  ) : null}
                </div>
                <span className="text-xs text-[#A3A3A3] tabular-nums">
                  {selectedDayDetails.scheduled.length} scheduled
                  {selectedDayDetails.details.length > selectedDayDetails.scheduled.length
                    ? ` · ${selectedDayDetails.details.length - selectedDayDetails.scheduled.length} inactive`
                    : ""}
                </span>
              </div>

              {selectedDayDetails.details.length ? (
                <div className="divide-y divide-[#1F1F1F] border-t border-[#242424] md:mt-3 md:border-t-0">
                  {selectedDayDetails.details.map((item) => {
                    const employeeName = names.get(item.employee_id) || item.name || "Team member";
                    const leaveLabel =
                      item.leave_type_name || leaveTypes.get(item.leave_type_id) || "Leave";
                    const duration = formatTeamLeaveDuration(item, holidays);
                    return (
                      <div
                        key={item.request_id}
                        className="flex items-start justify-between gap-3 py-3.5 md:items-center md:py-3 md:first:pt-1 md:last:pb-0"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <p className="truncate text-sm font-semibold text-white">
                            {employeeName}
                          </p>
                          <p className="text-xs leading-relaxed text-[#A3A3A3] tabular-nums">
                            {leaveLabel} · {date(item.start_date)} – {date(item.end_date)} ·{" "}
                            {duration.summary}
                            {item.reason ? ` · ${item.reason}` : ""}
                          </p>
                        </div>
                        <div className="shrink-0 pt-0.5 md:pt-0">
                          <Status value={item.status} minimal />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="pt-2 text-sm text-[#A3A3A3]">
                  No team leave recorded for this day.
                </p>
              )}
            </section>
          </div>
        ) : visibleRows.length ? (
          <>
            <div className="divide-y divide-[#1F1F1F] border-t border-[#262626] md:hidden">
              {visibleRows.map((item) => {
                const duration = formatTeamLeaveDuration(item, holidays);
                return (
                  <div key={item.request_id} className="space-y-1.5 py-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-white">
                          {names.get(item.employee_id) || item.name || "Team member"}
                        </p>
                        <p className="text-xs text-[#B3B3B3]">
                          {item.leave_type_name || leaveTypes.get(item.leave_type_id) || "Leave"}
                        </p>
                      </div>
                      <div className="shrink-0 pt-0.5">
                        <Status value={item.status} minimal />
                      </div>
                    </div>
                    <p className="text-xs tabular-nums text-[#A3A3A3]">
                      {date(item.start_date)} – {date(item.end_date)} · {duration.summary}
                    </p>
                    {item.reason ? (
                      <p className="text-xs leading-relaxed text-[#8C8C8C]">{item.reason}</p>
                    ) : null}
                  </div>
                );
              })}
            </div>
            <div
              tabIndex={0}
              role="region"
              aria-label="Team leave timeline"
              className="hidden overflow-x-auto rounded-[12px] border border-[#262626] bg-[#121212] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent md:block"
            >
            <table className="w-full min-w-[680px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#242424] bg-[#171717] text-xs font-semibold text-[#B3B3B3]">
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Employee
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Leave type
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Dates
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Duration
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Reason
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#222222]">
                {visibleRows.map((item) => {
                  const duration = formatTeamLeaveDuration(item, holidays);
                  const durationDays =
                    item.chargeable_amount ??
                    chargeableDays(item.start_date, item.end_date, holidays);
                  return (
                    <tr key={item.request_id} className="transition-colors hover:bg-[#171717]">
                      <td className="px-4 py-3 font-semibold text-white">
                        {names.get(item.employee_id) || item.name || "Team member"}
                      </td>
                      <td className="px-4 py-3 text-[#E5E5E5]">
                        {item.leave_type_name || leaveTypes.get(item.leave_type_id) || "Leave"}
                      </td>
                      <td className="px-4 py-3 tabular-nums text-[#E5E5E5]">
                        {date(item.start_date)} – {date(item.end_date)}
                      </td>
                      <td className="px-4 py-3 tabular-nums text-[#D4D4D4]">
                        <span className="block font-medium text-white">
                          {duration.modeLabel} · {duration.hoursText}
                        </span>
                        <span className="block text-xs text-[#A3A3A3]">
                          {duration.timeWindow ? `${duration.timeWindow} · ` : ""}
                          {formatLeaveAmount(durationDays)}{" "}
                          {Number(durationDays) === 1 ? "day" : "days"}
                        </span>
                      </td>
                      <td className="max-w-[260px] truncate px-4 py-3 text-[#A3A3A3]">
                        {item.reason || "—"}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex justify-end">
                          <Status value={item.status} minimal />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        ) : (
          <Empty
            title="No scheduled team leave"
            detail="Approved leave will appear here; enable Include pending or adjust your search."
          />
        )}
      </AnimatedContent>
    </div>
  );
}

function Alerts({ data }) {
  const [severity, setSeverity] = useState("all");
  const names = new Map(
    data.employees.map((item) => [item.employee_id, item.name]),
  );
  const rows = data.alerts.filter(
    (item) => severity === "all" || item.severity === severity,
  );
  return (
    <div className="space-y-5">
      <Header
        title="Overtime and limit alerts"
        detail="Direct-report workload signals calculated by the backend."
        action={
          <label className="text-sm font-semibold">
            Severity
            <select
              aria-label="Alert severity"
              value={severity}
              onChange={(e) => setSeverity(e.target.value)}
              className="ml-2 h-10 rounded-lg border bg-white px-3"
            >
              <option value="all">All</option>
              <option value="info">Info</option>
              <option value="warning">Warning</option>
              <option value="critical">Critical</option>
            </select>
          </label>
        }
      />
      {rows.length ? (
        <div className="grid gap-3 lg:grid-cols-2">
          {rows.map((item) => (
            <Card key={item.alert_id}>
              <CardContent className="pt-6">
                <div className="flex justify-between gap-3">
                  <div>
                    <h2>{names.get(item.employee_id) || item.employee_id}</h2>
                    <p className="text-sm text-muted-foreground">
                      {human(item.type)} · {date(item.period_start)} –{" "}
                      {date(item.period_end)}
                    </p>
                  </div>
                  <Status value={item.severity} />
                </div>
                <p className="mt-4 font-semibold">
                  {item.current_mins} of {item.threshold_mins} minutes
                </p>
                <p className="text-sm text-muted-foreground">
                  Variance: {item.current_mins - item.threshold_mins} minutes ·{" "}
                  {human(item.status)}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <Empty
          title="No alerts match"
          detail="There are no workload alerts for this severity."
        />
      )}
    </div>
  );
}

function Shell({ user, data, loading, error, refresh, logout, onContextChange }) {
  const role = roleFor(user);
  const platformGlobal = user.actor_kind === "platform" && !user.active_tenant_id;
  const isHr = user.roles?.includes("HR Manager") || role === "HR Manager";
  const isManager = user.roles?.includes("Reporting Manager") || role === "Reporting Manager";
  const [page, setPage] = useState(() => {
    const initial = routePageFromHash() || (platformGlobal ? "platform-overview" : "dashboard");
    if (["attendance", "leave", "holidays"].includes(initial)) return "calendar";
    if (initial === "alerts") return "team-dashboard";
    return initial;
  });
  const [calendarTab, setCalendarTab] = useState(() => {
    const initial = routePageFromHash();
    return initial === "leave" ? "leave" : initial === "holidays" ? "holidays" : "attendance";
  });
  const [mobile, setMobile] = useState(false);
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth >= 1024 : true,
  );
  const drawerRef = useRef(null);
  const drawerCloseRef = useRef(null);
  const mobileMenuTriggerRef = useRef(null);
  const contentWrapperRef = useRef(null);
  useEffect(() => {
    const mq = window.matchMedia?.("(min-width: 1024px)");
    if (!mq) return undefined;
    const syncDesktop = () => {
      setIsDesktop(mq.matches);
      if (mq.matches) setMobile(false);
    };
    syncDesktop();
    mq.addEventListener("change", syncDesktop);
    return () => mq.removeEventListener("change", syncDesktop);
  }, []);
  useEffect(() => {
    if (!mobile || isDesktop) return undefined;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    const wrapper = contentWrapperRef.current;
    if (wrapper) wrapper.inert = true;

    const focusTimer = window.setTimeout(() => {
      drawerCloseRef.current?.focus();
    }, 10);

    const handleDrawerKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setMobile(false);
        return;
      }
      if (event.key !== "Tab" || !drawerRef.current) return;
      const focusable = Array.from(
        drawerRef.current.querySelectorAll(
          'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => el.offsetParent !== null);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleDrawerKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener("keydown", handleDrawerKeyDown);
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
      if (wrapper) wrapper.inert = false;
      mobileMenuTriggerRef.current?.focus();
    };
  }, [mobile, isDesktop]);
  const [toast, setToast] = useState(null);
  const [busy, setBusy] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [profileMenuPresent, profileMenuShown] = useAnimatedPresence(profileMenuOpen);
  const logoutDialogRef = useRef(null);
  const profileMenuContainerRef = useRef(null);
  const profileMenuTriggerRef = useRef(null);
  const profileMenuItemRefs = useRef([]);
  const openLogoutConfirm = () => {
    const dialog = logoutDialogRef.current;
    if (!dialog) return;
    dialog.removeAttribute("data-closing");
    if (!dialog.open) dialog.showModal();
  };
  const closeLogoutConfirm = useCallback(() => {
    const dialog = logoutDialogRef.current;
    closeDialogWithAnimation(dialog, () => {
      if (dialog?.open) dialog.close();
    });
  }, []);
  useEffect(() => {
    const dialog = logoutDialogRef.current;
    if (!dialog) return undefined;
    const handleCancel = (event) => {
      event.preventDefault();
      closeLogoutConfirm();
    };
    dialog.addEventListener("cancel", handleCancel);
    return () => dialog.removeEventListener("cancel", handleCancel);
  }, [closeLogoutConfirm]);
  const confirmLogout = async () => {
    closeLogoutConfirm();
    await logout();
  };
  useEffect(() => {
    if (!profileMenuOpen) return undefined;
    const handlePointerDown = (event) => {
      if (!profileMenuContainerRef.current?.contains(event.target)) {
        setProfileMenuOpen(false);
      }
    };
    const handleFocusIn = (event) => {
      if (!profileMenuContainerRef.current?.contains(event.target)) {
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("focusin", handleFocusIn);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("focusin", handleFocusIn);
    };
  }, [profileMenuOpen]);
  const openProfileMenuAndFocus = (index = 0) => {
    setProfileMenuOpen(true);
    window.setTimeout(() => {
      profileMenuItemRefs.current[index]?.focus();
    }, 0);
  };
  const handleProfileTriggerKeyDown = (event) => {
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      openProfileMenuAndFocus(event.key === "ArrowUp" ? 1 : 0);
    } else if (event.key === "Escape" && profileMenuOpen) {
      event.preventDefault();
      setProfileMenuOpen(false);
    }
  };
  const handleProfileMenuKeyDown = (event) => {
    const items = profileMenuItemRefs.current.filter(Boolean);
    const currentIndex = items.indexOf(document.activeElement);
    if (event.key === "ArrowDown") {
      event.preventDefault();
      items[(currentIndex + 1 + items.length) % items.length]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      items[(currentIndex - 1 + items.length) % items.length]?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      items[items.length - 1]?.focus();
    } else if (event.key === "Escape") {
      event.preventDefault();
      setProfileMenuOpen(false);
      profileMenuTriggerRef.current?.focus();
    } else if (event.key === "Tab") {
      setProfileMenuOpen(false);
    }
  };
  const [groups, setGroups] = useState({ workspace: true, team: true, organization: true, platform: true });
  useEffect(() => {
    const syncFromHash = () => {
      const next = routePageFromHash();
      if (!next) return;
      if (next === "attendance" || next === "leave" || next === "holidays") {
        setCalendarTab(next);
        setPage("calendar");
        return;
      }
      if (next === "alerts") {
        setPage("team-dashboard");
        return;
      }
      setPage(next);
    };
    window.addEventListener("hashchange", syncFromHash);
    return () => window.removeEventListener("hashchange", syncFromHash);
  }, []);
  useEffect(() => {
    const tabLabel =
      calendarTab === "leave"
        ? "Leaves"
        : calendarTab === "holidays"
          ? "Holidays"
          : "Attendance";
    document.title = `${page === "calendar" ? `Calendar · ${tabLabel}` : human(page)} · Time & Leave Tracker`;
  }, [page, calendarTab]);
  useEffect(() => {
    if (platformGlobal && !page.startsWith("platform-") && page !== "profile") {
      setPage("platform-overview");
    }
    if (!platformGlobal && page.startsWith("platform-")) setPage("dashboard");
  }, [platformGlobal, page]);
  const notify = (message, type = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3500);
  };
  useEffect(() => {
    if (sessionStorage.getItem("tlt_password_reset_success") !== "1") return;
    sessionStorage.removeItem("tlt_password_reset_success");
    notify("Your password was reset successfully.");
  }, []);
  let nav = [
    ["dashboard", "Dashboard", LayoutDashboard],
    ["attendance", "Attendance", Clock3],
    ["leave", "Leave", Palmtree],
    ["holidays", "Holidays", CalendarDays],
    ["profile", "Profile", UserRound],
  ];
  if (role === "Manager" && scope === "team")
    nav = [
      ["team-dashboard", "Team dashboard", LayoutDashboard],
      ["approvals", "Approvals", ClipboardCheck],
      ["whos-in", "Who’s in", Users],
      ["team-calendar", "Team leave calendar", CalendarDays],
    ];
  if (role === "Administrator") {
    nav.splice(4, 0, ["approvals", "Approvals", ClipboardCheck]);
    nav.splice(
      5,
      0,
      ["jobs", "Jobs", ShieldCheck],
      ["directory", "Directory", Users],
      ["policies", "Policies", ShieldCheck],
      ["overrides", "Overrides", ClipboardCheck],
      ["reports", "Reports", LayoutDashboard],
      ["audit", "Audit", ShieldCheck],
    );
  }
  const navGroups = platformGlobal
    ? [{ id: "platform", label: "Platform", items: [["platform-overview", "Overview", Globe], ["platform-access", "Access & Roles", KeyRound], ["platform-audit", "Audit Log", ScrollText], ["platform-settings", "Settings", Settings]] }]
    : [
        { id: "workspace", label: "My workspace", items: [["dashboard", "Dashboard", LayoutDashboard], ["calendar", "Calendar", CalendarDays]] },
        ...(isManager || isHr ? [{ id: "team", label: "Team", items: [["team-dashboard", "Team dashboard", Activity], ["approvals", "Approvals", ClipboardCheck], ["whos-in", "Who’s in", UserCheck], ["team-calendar", "Team leave calendar", CalendarRange]] }] : []),
        ...(isHr ? [{ id: "organization", label: "Organization", items: [["organization", "Overview", Building2], ["departments", "Departments", Network], ["jobs", "Jobs & policies", Briefcase], ["directory", "Directory", Users], ["policies", "Leave policies", FileCheck2], ["overrides", "Overrides", SlidersHorizontal], ["reports", "Reports", BarChart3], ["integrations", "Integrations", Plug], ["audit", "Audit", ShieldCheck]] }] : []),
      ];
  const employee =
    data.employees.find((item) => item.employee_id === user.employee_id) ||
    data.employees[0];
  const tenant = data.tenants[0];
  const canClock = user.capabilities.includes("attendance:write");
  const canRequestLeave = user.capabilities.includes("leave:write");
  const clock = async () => {
    setBusy(true);
    try {
      const open = data["attendance-sessions"].find(
        (item) =>
          item.employee_id === employee.employee_id && item.status === "open",
      );
      const todayKey = new Intl.DateTimeFormat("en-CA", {
        timeZone: tenant?.timezone || "UTC",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      })
        .format(new Date())
        .replaceAll("/", "-");
      const hasSessionToday = data["attendance-sessions"].some(
        (item) =>
          item.employee_id === employee.employee_id &&
          item.status === "closed" &&
          new Intl.DateTimeFormat("en-CA", {
            timeZone: tenant?.timezone || "UTC",
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
          })
            .format(new Date(item.clock_in_at))
            .replaceAll("/", "-") === todayKey,
      );
      await api.transition(
        `/attendance-sessions/${open ? "clock-out" : "clock-in"}`,
      );
      notify(
        open
          ? "Clocked out successfully."
          : hasSessionToday
            ? "Work session resumed."
            : "Clocked in successfully.",
      );
      await refresh({ background: true });
    } catch (e) {
      notify(e.message, "error");
    } finally {
      setBusy(false);
    }
  };
  const choose = (value) => {
    setMobile(false);
    if (value === "attendance" || value === "leave" || value === "holidays") {
      setCalendarTab(value);
      setPage("calendar");
      window.location.hash = `/app/${value}`;
      return;
    }
    setPage(value);
    window.location.hash = `/app/${value}`;
  };
  const enterTenant = async (tenantId) => {
    try {
      const next = await api.context(tenantId);
      onContextChange(next);
      window.location.hash = "/app/dashboard";
    } catch (failure) {
      notify(failure.message, "error");
    }
  };
  const exitTenant = async () => {
    try {
      const next = await api.context(null);
      onContextChange(next);
      window.location.hash = "/app/platform-overview";
    } catch (failure) {
      notify(failure.message, "error");
    }
  };
  let content;
  if (loading) content = <Loading />;
  else if (error) content = <ErrorState message={error} retry={refresh} />;
  else if (platformGlobal && page === "platform-overview")
    content = <PlatformOverview onEnter={enterTenant} notify={notify} />;
  else if (platformGlobal && page === "platform-access") content = <PlatformAccess />;
  else if (platformGlobal && page === "platform-audit") content = <PlatformAudit />;
  else if (platformGlobal && page === "platform-settings") content = <PlatformSettings />;
  else if (platformGlobal && page === "profile")
    content = <Profile user={user} employee={null} tenant={null} notify={notify} />;
  else if (platformGlobal)
    content = <Empty title="Platform view unavailable" detail="Choose a platform workspace from the navigation." />;
  else if (page === "dashboard")
    content = (
      <Dashboard
        data={data}
        employee={employee}
        onNavigate={choose}
        onClock={clock}
        busy={busy}
        canClock={canClock}
        tenant={tenant}
      />
    );
  else if (page === "calendar" || page === "attendance" || page === "leave" || page === "holidays")
    content = (
      <CalendarWorkspace
        tab={calendarTab}
        onTabChange={(nextTab) => {
          setCalendarTab(nextTab);
          window.history.replaceState(
            null,
            "",
            `#/app/${nextTab === "leave" ? "leave" : nextTab === "holidays" ? "holidays" : "attendance"}`,
          );
        }}
        data={data}
        employee={employee}
        refresh={refresh}
        notify={notify}
        canWriteAttendance={canClock}
        canRequestOvertime={user.capabilities.includes("overtime-requests:write")}
        canWriteLeave={canRequestLeave}
        canManageHolidays={isHr}
        tenant={tenant}
      />
    );
  else if (page === "profile")
    content = <Profile user={user} employee={employee} tenant={tenant} notify={notify} />;
  else if (page === "organization") content = <OrganizationOverview data={data} onNavigate={choose} />;
  else if (page === "approvals")
    content = <Approvals data={data} refresh={refresh} notify={notify} />;
  else if (page === "team-dashboard")
    content = <TeamDashboard data={data} user={user} onNavigate={choose} />;
  else if (page === "whos-in") content = <WhosIn data={data} user={user} tenant={tenant} />;
  else if (page === "team-calendar")
    content = <TeamCalendar data={data} user={user} />;
  else if (page === "jobs")
    content = <Jobs data={data} refresh={refresh} notify={notify} />;
  else if (page === "departments") content = <Departments data={data} refresh={refresh} notify={notify} />;
  else if (page === "directory") content = <Directory data={data} refresh={refresh} notify={notify} user={user} onUserChange={onContextChange} />;
  else if (page === "policies")
    content = <Policies data={data} refresh={refresh} notify={notify} />;
  else if (page === "overrides")
    content = (
      <Overrides data={data} refresh={refresh} notify={notify} user={user} tenant={tenant} />
    );
  else if (page === "reports")
    content = <OrganizationReports data={data} tenant={{ ...tenant, departments: data.departments }} />;
  else if (page === "integrations") content = <Integrations notify={notify} tenant={tenant} />;
  else if (page === "audit") content = <Audit data={data} notify={notify} />;
  else content = <Empty title="Page unavailable" detail="Choose a workspace page from the navigation." />;
  const mobilePageTitles = {
    dashboard: "Dashboard",
    calendar: "Calendar",
    "team-dashboard": "Team dashboard",
    approvals: "Approvals",
    "whos-in": "Who’s in",
    "team-calendar": "Team leave calendar",
    organization: "Organization",
    departments: "Departments",
    jobs: "Jobs & policies",
    directory: "Directory",
    policies: "Leave policies",
    overrides: "Overrides",
    reports: "Reports",
    integrations: "Integrations",
    audit: "Audit",
    profile: "Profile",
    "platform-overview": "Overview",
    "platform-access": "Access & Roles",
    "platform-audit": "Audit Log",
    "platform-settings": "Settings",
  };
  const mobilePageTitle = mobilePageTitles[page] || human(page);
  const orgNavItems = !platformGlobal ? navGroups.flatMap((group) => group.items) : [];
  const useBottomTabs = !platformGlobal && orgNavItems.length > 0 && orgNavItems.length <= 5;
  const drawerActive = !isDesktop && mobile;

  return (
    <div className="workspace-dark relative min-h-dvh bg-[#0A0A0A] text-white">
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_75%_40%_at_55%_-10%,rgba(255,255,255,0.035),transparent)]" />
      <aside
        id="mobile-nav-drawer"
        ref={drawerRef}
        role={drawerActive ? "dialog" : undefined}
        aria-modal={drawerActive ? "true" : undefined}
        aria-label="Primary navigation drawer"
        inert={!isDesktop && !mobile}
        className={`glass-surface fixed inset-y-0 left-0 z-40 flex w-72 max-w-[85vw] flex-col overflow-hidden rounded-r-[20px] border-r pl-[max(1rem,env(safe-area-inset-left,0px))] pr-4 pt-[max(1rem,env(safe-area-inset-top,0px))] pb-[max(1rem,env(safe-area-inset-bottom,0px))] text-white transition-transform duration-200 ease-out lg:w-60 lg:max-w-none lg:translate-x-0 lg:rounded-tr-none lg:p-4 ${mobile ? "translate-x-0" : "-translate-x-full"}`}
      >
        <div className="relative flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-[8px] border border-[#2E2E2E] bg-[#1A1A1A] font-bold text-white">
              TL
            </div>
            <div className="min-w-0">
              <b className="block truncate">Time & Leave</b>
              <p className="truncate text-xs text-[#A8A8A8]">{role}</p>
            </div>
          </div>
          <button
            ref={drawerCloseRef}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-[8px] text-[#D4D4D4] transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent lg:hidden"
            onClick={() => setMobile(false)}
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        {user.actor_kind === "platform" && user.active_tenant_id ? (
          <div className="relative mt-4 flex items-center justify-between gap-2 rounded-[12px] border border-white/10 bg-white/[0.04] px-3 py-2">
            <span className="wrap-anywhere min-w-0 text-xs font-semibold text-[#E5E5E5]">
              {tenant?.name || user.active_tenant_id}
            </span>
            <button
              type="button"
              onClick={exitTenant}
              className="min-h-[44px] shrink-0 rounded-[8px] border border-[#2E2E2E] bg-[#1C1C1C] px-3 py-1 text-xs font-semibold text-[#F5F5F5] transition-colors hover:border-[#404040] hover:bg-[#242424] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent lg:min-h-0 lg:px-2"
            >
              Exit organization
            </button>
          </div>
        ) : null}
        <nav className="relative mt-6 min-h-0 flex-1 space-y-6 overflow-y-auto pr-1" aria-label="Primary navigation">
          {navGroups.map((group) => (
            <section
              key={group.id}
              className={useBottomTabs && group.id === "workspace" ? "hidden lg:block" : undefined}
            >
              {group.id === "platform" ? (
                <p className="px-3 pb-2 text-xs font-medium text-[#A8A8A8]">
                  Platform
                </p>
              ) : (
                <button
                  type="button"
                  className="flex min-h-[44px] w-full items-center justify-between rounded-[8px] px-3 pb-2 text-left text-xs font-medium text-[#A8A8A8] transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent lg:min-h-0"
                  aria-expanded={groups[group.id]}
                  onClick={() => setGroups((current) => ({ ...current, [group.id]: !current[group.id] }))}
                >
                  {group.label}
                  <span aria-hidden="true">{groups[group.id] ? "−" : "+"}</span>
                </button>
              )}
              {(group.id === "platform" || groups[group.id]) && (
                <div className="space-y-1">
                  {group.items.map(([id, label, Icon]) => {
                    const active = page === id;
                    return (
                      <button
                        key={id}
                        onClick={() => choose(id)}
                        aria-current={active ? "page" : undefined}
                        className={`group flex min-h-[44px] w-full min-w-0 items-center gap-3 rounded-[8px] px-3 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-[#141414] lg:min-h-0 ${active ? "bg-white/[0.08] font-semibold text-white" : "font-medium text-[#B8B8B8] hover:bg-white/[0.05] hover:text-white"}`}
                      >
                        <Icon
                          className={`h-4 w-4 shrink-0 transition-colors ${active ? "text-accent" : "text-[#A3A3A3] group-hover:text-white"}`}
                          aria-hidden="true"
                        />
                        <span className="truncate">{label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          ))}
        </nav>
        <div
          ref={profileMenuContainerRef}
          className="relative mt-4 shrink-0 border-t border-white/10 pt-4"
        >
          {profileMenuPresent ? (
            <div
              id="sidebar-profile-menu"
              role="menu"
              aria-labelledby="sidebar-profile-trigger"
              data-direction="up"
              data-open={profileMenuShown ? "true" : "false"}
              inert={!profileMenuOpen}
              onKeyDown={handleProfileMenuKeyDown}
              className="origin-menu-surface dropdown-panel origin-bottom absolute inset-x-0 bottom-full z-50 mb-2 rounded-[14px] border p-1.5 backdrop-blur-xl"
            >
              <button
                ref={(node) => {
                  profileMenuItemRefs.current[0] = node;
                }}
                type="button"
                role="menuitem"
                onClick={() => {
                  setProfileMenuOpen(false);
                  choose("profile");
                }}
                className={`flex min-h-[44px] w-full items-center gap-2.5 rounded-[8px] px-3 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent lg:min-h-0 ${
                  page === "profile"
                    ? "bg-white/[0.1] font-semibold text-white"
                    : "font-medium text-[#E5E5E5] hover:bg-white/[0.08] hover:text-white"
                }`}
              >
                <UserRound
                  className={`h-4 w-4 shrink-0 ${page === "profile" ? "text-accent" : "text-[#A3A3A3]"}`}
                  aria-hidden="true"
                />
                <span>Profile settings</span>
              </button>
              <hr aria-hidden="true" className="my-1 border-white/10" />
              <button
                ref={(node) => {
                  profileMenuItemRefs.current[1] = node;
                }}
                type="button"
                role="menuitem"
                onClick={() => {
                  setProfileMenuOpen(false);
                  openLogoutConfirm();
                }}
                className="flex min-h-[44px] w-full items-center gap-2.5 rounded-[8px] px-3 py-2 text-left text-sm font-medium text-[#E5E5E5] transition-colors hover:bg-red-500/15 hover:text-red-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent lg:min-h-0"
              >
                <LogOut className="h-4 w-4 shrink-0 text-[#A3A3A3]" aria-hidden="true" />
                <span>Log out</span>
              </button>
            </div>
          ) : null}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setProfileMenuOpen(false);
                choose("profile");
              }}
              aria-current={page === "profile" ? "page" : undefined}
              className={`flex min-h-[44px] min-w-0 flex-1 items-center gap-3 rounded-[10px] px-2 py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent lg:min-h-0 ${
                page === "profile"
                  ? "bg-white/[0.08]"
                  : "hover:bg-white/[0.05]"
              }`}
            >
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[8px] border border-[#2E2E2E] bg-[#1B1B1B] text-xs font-semibold text-[#E5E5E5]">
                {initials(user.display_name)}
              </span>
              <span className="truncate text-sm font-medium text-white">
                {user.display_name}
              </span>
            </button>
            <button
              ref={profileMenuTriggerRef}
              id="sidebar-profile-trigger"
              type="button"
              aria-label="Account options"
              aria-haspopup="menu"
              aria-expanded={profileMenuOpen}
              aria-controls="sidebar-profile-menu"
              onClick={() => setProfileMenuOpen((open) => !open)}
              onKeyDown={handleProfileTriggerKeyDown}
              className={`grid h-11 w-11 shrink-0 place-items-center rounded-[8px] text-[#A3A3A3] transition-colors hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent lg:h-8 lg:w-8 ${
                profileMenuOpen ? "bg-white/[0.1] text-white" : ""
              }`}
            >
              <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </aside>
      {mobile && (
        <button
          type="button"
          className="fixed inset-0 z-30 bg-black/65 backdrop-blur-[2px] lg:hidden"
          onClick={() => setMobile(false)}
          aria-label="Close navigation overlay"
        />
      )}
      <div ref={contentWrapperRef} className="relative lg:pl-60">
        {platformGlobal ? (
          <header className="glass-surface sticky top-0 z-20 flex min-h-[calc(3.5rem+env(safe-area-inset-top,0px))] items-center justify-between border-b pl-[max(0.75rem,env(safe-area-inset-left,0px))] pr-[max(0.75rem,env(safe-area-inset-right,0px))] pt-[env(safe-area-inset-top,0px)] lg:hidden">
            <button
              ref={mobileMenuTriggerRef}
              type="button"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-[8px] text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              onClick={() => setMobile(true)}
              aria-label="Open navigation"
              aria-expanded={mobile}
              aria-controls="mobile-nav-drawer"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <span className="min-w-0 flex-1 truncate px-2 text-center text-sm font-semibold text-white">
              {mobilePageTitle}
            </span>
            <div className="h-11 w-11 shrink-0 lg:hidden" aria-hidden="true" />
          </header>
        ) : (
          <header className="glass-surface sticky top-0 z-20 flex min-h-[calc(3.5rem+env(safe-area-inset-top,0px))] min-w-0 items-center justify-between border-b pl-[max(0.75rem,env(safe-area-inset-left,0px))] pr-[max(0.75rem,env(safe-area-inset-right,0px))] pt-[env(safe-area-inset-top,0px)] lg:h-16 lg:min-h-0 lg:justify-center lg:px-8 lg:pt-0">
            <button
              ref={mobileMenuTriggerRef}
              type="button"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-[8px] text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent lg:hidden"
              onClick={() => setMobile(true)}
              aria-label="Open navigation"
              aria-expanded={mobile}
              aria-controls="mobile-nav-drawer"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <span className="min-w-0 flex-1 truncate px-2 text-center text-sm font-semibold text-white lg:hidden">
              {mobilePageTitle}
            </span>
            <div className="h-11 w-11 shrink-0 lg:hidden" aria-hidden="true" />
            <div
              className="hidden text-center text-sm font-semibold text-[#D4D4D4] lg:block"
              aria-label="Current local date and time"
            >
              <LocalDateTime />
            </div>
          </header>
        )}
        <main
          className={`mx-auto max-w-7xl px-4 pt-6 sm:px-6 sm:pt-8 lg:px-8 lg:pt-8 ${
            useBottomTabs
              ? "pb-[calc(6rem+env(safe-area-inset-bottom,0px))] lg:pb-12"
              : "pb-[max(3rem,calc(2rem+env(safe-area-inset-bottom,0px)))] sm:pb-10 lg:pb-12"
          }`}
        >
          <AnimatedContent
            key={`${user.active_tenant_id || "platform"}-${page}`}
            distance={14}
            direction="vertical"
            duration={0.28}
            ease="power3.out"
            initialOpacity={0}
            scrollTrigger={false}
          >
            {content}
          </AnimatedContent>
        </main>
        {useBottomTabs ? (
          <nav
            aria-label="Primary destinations"
            className="glass-surface fixed inset-x-0 bottom-0 z-20 border-t pb-[env(safe-area-inset-bottom,0px)] pl-[env(safe-area-inset-left,0px)] pr-[env(safe-area-inset-right,0px)] lg:hidden"
          >
            <div className="flex h-14 items-stretch justify-around">
              {orgNavItems.map(([id, label, Icon]) => {
                const active = page === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => choose(id)}
                    aria-current={active ? "page" : undefined}
                    className={`flex min-h-[44px] flex-1 flex-col items-center justify-center gap-0.5 px-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                      active ? "font-semibold text-accent" : "text-[#B3B3B3]"
                    }`}
                  >
                    <Icon
                      className={`h-5 w-5 shrink-0 ${active ? "text-accent" : "text-[#A3A3A3]"}`}
                      aria-hidden="true"
                    />
                    <span className="truncate">{label}</span>
                  </button>
                );
              })}
            </div>
          </nav>
        ) : null}
      </div>
      <dialog
        ref={logoutDialogRef}
        aria-labelledby="logout-confirm-title"
        closedby="any"
        className="glass-surface m-auto w-[calc(100%-2rem)] max-w-sm rounded-[20px] border p-6 text-white"
      >
        <div className="flex items-start gap-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-[8px] border border-[#2E2E2E] bg-[#1C1C1C] text-white">
            <LogOut className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2 id="logout-confirm-title" className="text-lg font-semibold text-white">
              Sign out of OPG Workforce?
            </h2>
            <p className="mt-1 text-sm text-[#B3B3B3]">
              You will need to sign in again to access your workspace.
            </p>
          </div>
        </div>
        <div className="mt-6 flex items-center justify-end gap-3">
          <Button
            type="button"
            variant="secondary"
            autoFocus
            onClick={closeLogoutConfirm}
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={confirmLogout}
          >
            Sign out
          </Button>
        </div>
      </dialog>
      <Toast toast={toast} />
    </div>
  );
}

function InvitationAccept({ onLogin, passwordReset = false }) {
  const token = new URLSearchParams(window.location.hash.split("?")[1] || "").get("token") || "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (event) => {
    event.preventDefault();
    if (password.length < 12) {
      setError("Use at least 12 characters for your password.");
      return;
    }
    if (password !== confirm) {
      setError("The passwords do not match.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const account = await api.acceptInvitation(token, password);
      localStorage.setItem("tlt_has_session", "1");
      if (passwordReset) sessionStorage.setItem("tlt_password_reset_success", "1");
      onLogin(account);
      window.location.hash = "/app/dashboard";
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };
  const title = passwordReset ? "Reset your password" : "Set up your account";
  const detail = passwordReset
    ? "Choose a strong new password to regain access to your workspace."
    : "Create a password to activate your organization account.";
  const action = passwordReset ? "Reset password" : "Activate account";
  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-[#0A0A0A] p-5 text-white sm:p-8">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_78%_18%,rgba(255,191,0,0.22),transparent_55%)]" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_18%_85%,rgba(255,191,0,0.09),transparent_50%)]" />
      <section
        aria-label={title}
        className="relative w-full max-w-lg overflow-hidden rounded-3xl border border-white/20 bg-white/[0.08] p-8 shadow-[0_28px_70px_rgba(0,0,0,0.7),inset_0_1px_0_rgba(255,255,255,0.25)] backdrop-blur-2xl sm:p-10"
      >
        <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-white/[0.08] to-transparent" />
        <div className="relative">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="grid h-11 w-11 place-items-center rounded-xl bg-accent font-bold text-accent-foreground shadow-sm">
                TL
              </div>
              <div>
                <p className="text-sm font-bold leading-tight text-white">OPG Workforce</p>
                <p className="text-xs text-neutral-300">
                  {passwordReset ? "Password reset" : "Organization invitation"}
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-300">
              <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
              Secure link
            </span>
          </div>

          <div className="mt-8">
            <h1 className="text-3xl tracking-tight text-white sm:text-4xl">{title}</h1>
            <p className="mt-2.5 text-sm leading-relaxed text-neutral-300">{detail}</p>
          </div>

          <form className="mt-8 space-y-6" onSubmit={submit} noValidate>
            {!token ? (
              <div
                role="alert"
                className="flex gap-2.5 rounded-2xl border border-red-400/40 bg-red-500/15 p-3.5 text-sm text-red-200"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>This {passwordReset ? "password reset" : "invitation"} link is missing its token.</span>
              </div>
            ) : null}

            <div>
              <label className="block text-sm font-semibold text-neutral-100" htmlFor="reset-password">
                Password<span aria-hidden="true" className="ml-1 text-accent">*</span>
              </label>
              <div className="relative mt-2">
                <input
                  id="reset-password"
                  name="password"
                  autoComplete="new-password"
                  enterKeyHint="next"
                  type={showPassword ? "text" : "password"}
                  placeholder="Enter at least 12 characters"
                  minLength={12}
                  required
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setError("");
                  }}
                  className="h-12 w-full rounded-full border border-white/20 bg-white/10 pl-5 pr-12 text-sm text-white placeholder:text-neutral-400 outline-none transition focus:border-accent focus:bg-white/[0.14] focus:ring-2 focus:ring-accent/50"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((visible) => !visible)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                  className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-full text-neutral-300 transition hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <p className="mt-2 px-2 text-xs text-neutral-400">Minimum 12 characters required.</p>
            </div>

            <div>
              <label className="block text-sm font-semibold text-neutral-100" htmlFor="reset-confirm-password">
                Confirm password<span aria-hidden="true" className="ml-1 text-accent">*</span>
              </label>
              <div className="relative mt-2">
                <input
                  id="reset-confirm-password"
                  name="confirmPassword"
                  autoComplete="new-password"
                  enterKeyHint="done"
                  type={showConfirm ? "text" : "password"}
                  placeholder="Re-enter your new password"
                  minLength={12}
                  required
                  value={confirm}
                  onChange={(e) => {
                    setConfirm(e.target.value);
                    setError("");
                  }}
                  className="h-12 w-full rounded-full border border-white/20 bg-white/10 pl-5 pr-12 text-sm text-white placeholder:text-neutral-400 outline-none transition focus:border-accent focus:bg-white/[0.14] focus:ring-2 focus:ring-accent/50"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm((visible) => !visible)}
                  aria-label={showConfirm ? "Hide confirm password" : "Show confirm password"}
                  aria-pressed={showConfirm}
                  className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-full text-neutral-300 transition hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error ? (
              <div
                role="alert"
                className="flex gap-2.5 rounded-2xl border border-red-400/40 bg-red-500/15 p-3.5 text-sm text-red-200"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            ) : null}

            <div className="pt-1">
              <Button
                type="submit"
                disabled={busy || !token}
                className="h-12 w-full rounded-full bg-accent font-bold text-accent-foreground shadow-lg shadow-black/25 hover:bg-accent/90"
              >
                {busy ? (
                  <>
                    <RefreshCw className="h-4 w-4 animate-spin" /> {passwordReset ? "Resetting…" : "Activating…"}
                  </>
                ) : (
                  <>
                    {action} <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </Button>
            </div>
          </form>

          <div className="mt-7 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-5 text-xs text-neutral-400">
            <span>OPG Time &amp; Leave Tracker</span>
            <a
              href="#/login"
              className="font-semibold text-accent no-underline transition-colors hover:text-accent/80"
            >
              Back to sign in
            </a>
          </div>
        </div>
      </section>
    </main>
  );
}

const hasSessionCookieHint = () =>
  document.cookie.split("; ").some((item) => item.startsWith("tlt_csrf="));

function App() {
  const [user, setUser] = useState(null);
  const [hash, setHash] = useState(() => window.location.hash);
  const [checking, setChecking] = useState(true);
  const [sessionError, setSessionError] = useState("");
  const [data, setData] = useState(emptyData);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const lastSessionCheckRef = useRef(0);
  const refresh = useCallback(async ({ background = false } = {}) => {
    if (!user) return;
    if (user.actor_kind === "platform" && !user.active_tenant_id) {
      setData(emptyData);
      setError("");
      setLoading(false);
      return;
    }
    if (!background) setLoading(true);
    setError("");
    try {
      const selectedResources = user.capabilities.includes("users:write")
        ? resourceNames
        : employeeResources;
      const bulkResources = new Set([
        "employees",
        "attendance-sessions",
        "attendance-summaries",
        "attendance-adjustments",
        "leave-ledger-entries",
        "leave-requests",
        "overtime-requests",
        "holidays",
      ]);
      const values = await Promise.all([
        ...selectedResources.map((name) =>
          api.list(name, bulkResources.has(name) ? { limit: 500 } : {}),
        ),
        api.myJobProfile(),
        api.myLeaveOptions(),
      ]);
      setData({
        ...emptyData,
        ...Object.fromEntries(
          selectedResources.map((name, index) => [name, values[index]]),
        ),
        "job-profile": values[selectedResources.length],
        "leave-options": values[selectedResources.length + 1],
      });
    } catch (failure) {
      if (failure.status === 401) {
        setUser(null);
      } else setError(failure.message);
    } finally {
      setLoading(false);
    }
  }, [user]);
  useEffect(() => {
    const onHashChange = () => setHash(window.location.hash);
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);
  const restoreSession = useCallback(async (attempt = 0) => {
    setSessionError("");
    try {
      const account = await api.me();
      localStorage.setItem("tlt_has_session", "1");
      lastSessionCheckRef.current = Date.now();
      setUser(account);
      setChecking(false);
    } catch (failure) {
      if (failure?.status === 401) {
        localStorage.removeItem("tlt_has_session");
        setUser(null);
        setChecking(false);
        return;
      }
      if (attempt < 1) {
        setTimeout(() => {
          restoreSession(attempt + 1);
        }, 600);
        return;
      }
      // Preserve session state across transient network/serverless errors.
      setSessionError(
        failure?.message ||
          "Unable to reach the server right now. Your session is still saved.",
      );
      setChecking(false);
    }
  }, []);
  useEffect(() => {
    if (!localStorage.getItem("tlt_has_session") && !hasSessionCookieHint()) {
      setChecking(false);
      return;
    }
    restoreSession(0);
  }, [restoreSession]);
  useEffect(() => {
    if (user) refresh();
  }, [user, refresh]);
  useEffect(() => {
    if (!user) return undefined;
    const onVisibilityChange = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastSessionCheckRef.current < 6 * 60 * 60 * 1000) return;
      api
        .me()
        .then((account) => {
          lastSessionCheckRef.current = Date.now();
          setUser(account);
        })
        .catch(() => {});
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () =>
      document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [user]);
  useEffect(() => {
    const expired = () => {
      localStorage.removeItem("tlt_has_session");
      setSessionError("");
      setUser(null);
      setData(emptyData);
    };
    window.addEventListener("tlt:unauthorized", expired);
    return () => window.removeEventListener("tlt:unauthorized", expired);
  }, []);
  const logout = async () => {
    try {
      await api.logout();
    } finally {
      localStorage.removeItem("tlt_has_session");
      setSessionError("");
      setUser(null);
      setData(emptyData);
      window.location.hash = "/login";
    }
  };
  if (checking)
    return (
      <main className="grid min-h-dvh place-items-center bg-background">
        <div className="text-center">
          <h1 className="sr-only">Restoring secure session</h1>
          <RefreshCw className="mx-auto h-8 w-8 animate-spin text-primary" />
          <p className="mt-3 text-sm font-semibold">
            Restoring secure session…
          </p>
        </div>
      </main>
    );
  const isInvitationRoute = hash.startsWith("#/accept-invitation");
  const isPasswordResetRoute = hash.startsWith("#/reset-password");
  const isForgotPasswordRoute = hash.startsWith("#/forgot-password");
  const isRegistrationRoute = hash.startsWith("#/register");
  const isExplicitAuthRoute =
    hash.startsWith("#/login") ||
    isForgotPasswordRoute ||
    isRegistrationRoute ||
    isInvitationRoute ||
    isPasswordResetRoute;
  if (sessionError && !user && !isExplicitAuthRoute)
    return (
      <main className="grid min-h-dvh place-items-center bg-background px-4">
        <div className="w-full max-w-md rounded-[12px] border border-[#262626] bg-[#141414] p-6 text-center shadow-xl">
          <h1 className="text-lg font-semibold text-white">
            Unable to reconnect
          </h1>
          <p className="mt-2 text-sm text-[#B3B3B3]">{sessionError}</p>
          <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-center">
            <Button
              type="button"
              onClick={() => {
                setChecking(true);
                restoreSession(0);
              }}
            >
              Retry
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                localStorage.removeItem("tlt_has_session");
                setSessionError("");
                window.location.hash = "/login";
              }}
            >
              Sign in again
            </Button>
          </div>
        </div>
      </main>
    );
  const authRouteKey = isForgotPasswordRoute
    ? "forgot"
    : isRegistrationRoute
      ? "register"
      : isInvitationRoute
        ? "invite"
        : "login";
  return isPasswordResetRoute ? (
    <AnimatedContent
      key="reset-password"
      distance={10}
      direction="vertical"
      duration={0.26}
      ease="power3.out"
      initialOpacity={0}
      scrollTrigger={false}
    >
      <InvitationAccept onLogin={setUser} passwordReset />
    </AnimatedContent>
  ) : user ? (
    <Shell
      user={user}
      data={data}
      loading={loading}
      error={error}
      refresh={refresh}
      logout={logout}
      onContextChange={setUser}
    />
  ) : authRouteKey === "login" || authRouteKey === "forgot" || authRouteKey === "register" ? (
    <AuthShell
      routeKey={authRouteKey}
      maxWidth={isRegistrationRoute ? "max-w-[640px]" : "max-w-[420px]"}
      label={
        isRegistrationRoute
          ? "Register your organization"
          : isForgotPasswordRoute
            ? "Reset your password"
            : "Sign in"
      }
    >
      {authRouteKey === "login" ? (
        <Login onLogin={setUser} />
      ) : isForgotPasswordRoute ? (
        <ForgotPassword />
      ) : (
        <TenantRegistration onLogin={setUser} />
      )}
    </AuthShell>
  ) : (
    <AnimatedContent
      key={authRouteKey}
      distance={10}
      direction="vertical"
      duration={0.26}
      ease="power3.out"
      initialOpacity={0}
      scrollTrigger={false}
    >
      <InvitationAccept onLogin={setUser} />
    </AnimatedContent>
  );
}

const root =
  globalThis.__timeLeaveTrackerRoot ||
  createRoot(document.getElementById("root"));
globalThis.__timeLeaveTrackerRoot = root;
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

