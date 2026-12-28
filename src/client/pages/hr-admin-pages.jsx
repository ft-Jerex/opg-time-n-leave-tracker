import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Filter,
  KeyRound,
  MoreHorizontal,
  Plus,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import { api } from "../lib/api";
import {
  formatLeaveAmount,
  hasLeavePeriodEnded,
  partialLeaveCharge,
} from "../lib/leave";
import { groupLeavePolicies } from "../lib/leave-policy-groups";
import { Button } from "../components/ui/button";
import { AnimatedContent } from "../components/ui/animated-content";
import { CardMoreMenu, ResponsiveDataTable } from "../components/ui/responsive-table";
import { UsDateField } from "../components/us-date-field";
import { addLocalDays, localDateForTimeZone } from "../lib/calendar";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../components/ui/card";
import {
  DetailList,
  Empty,
  ErrorState,
  Field,
  FilterToolbar,
  Header,
  Loading,
  Metric,
  Modal,
  ModalCancelButton,
  Pagination,
  Row,
  Status,
  chargeableDays,
  date,
  dateTime,
  formatCount,
  formatDuration,
  human,
  initials,
  leaveCadenceLabel,
  roleFor,
  timeIntervalMinutes,
  useDataViewState,
  useDebouncedValue,
} from "../lib/workspace-ui.jsx";

const OVERRIDE_TABS = [
  { id: "balance", label: "Adjust balance" },
  { id: "missed-leave", label: "Missed leave" },
  { id: "reclassify-leave", label: "Reclassify leave" },
  { id: "clock-out", label: "Clock out" },
  { id: "attendance", label: "Add attendance" },
];

function Overrides({ data, refresh, notify, user, tenant }) {
  const employees = data.employees.filter((item) => item.status === "active");
  const types = data["leave-types"].filter((item) => item.status === "active");
  const timeZone = tenant?.timezone || "UTC";
  const today = localDateForTimeZone(timeZone);
  const [activeTab, setActiveTab] = useState("balance");
  const [slideReverse, setSlideReverse] = useState(false);
  const tabRefs = useRef({});
  const [form, setForm] = useState({
    employee_id: "",
    leave_type_id: "",
    amount: "",
    effective_date: today,
    reason: "",
  });
  const [timeForm, setTimeForm] = useState({
    employee_id: "",
    local_date: today,
    clock_in_time: "09:00",
    clock_out_time: "",
    reason: "",
  });
  const [openSessions, setOpenSessions] = useState(null);
  const [clockOutLoadError, setClockOutLoadError] = useState("");
  const [clockOutForm, setClockOutForm] = useState({
    employee_id: "",
    clock_out_date: "",
    clock_out_time: "",
    reason: "",
  });
  const [clockOutBusy, setClockOutBusy] = useState(false);

  const loadOpenSessions = useCallback(() => {
    // shortcut: The picker loads up to 500 open sessions; paginate if a tenant exceeds that.
    return api
      .list("attendance-sessions", { status: "open", limit: 500 })
      .then((rows) => {
        setOpenSessions(rows);
        setClockOutLoadError("");
      })
      .catch((error) => setClockOutLoadError(error.message));
  }, []);

  useEffect(() => {
    loadOpenSessions();
  }, [loadOpenSessions]);

  const [leaveForm, setLeaveForm] = useState({
    employee_id: "",
    leave_type_id: "",
    start_date: today,
    end_date: today,
    duration: "full_day",
    start_time: "09:00",
    end_time: "10:00",
    reason: "",
  });
  const [correction, setCorrection] = useState({
    employee_id: "",
    local_date: "",
    request_id: "",
    leave_type_id: "",
    reason: "",
  });
  const [correctionRequests, setCorrectionRequests] = useState([]);
  const [correctionError, setCorrectionError] = useState("");
  const [correctionLoading, setCorrectionLoading] = useState(false);
  const [correctionBusy, setCorrectionBusy] = useState(false);
  const correctionEmployeeId = correction.employee_id || employees[0]?.employee_id || "";
  useEffect(() => {
    if (!correctionEmployeeId || !correction.local_date) {
      setCorrectionRequests([]);
      setCorrectionError("");
      return;
    }
    let active = true;
    setCorrectionRequests([]);
    setCorrectionError("");
    setCorrectionLoading(true);
    api
      .list("leave-requests", {
        employee_id: correctionEmployeeId,
        status: "approved",
        from: correction.local_date,
        to: correction.local_date,
        limit: 500,
      })
      .then((rows) => {
        if (!active) return;
        const matches = rows.filter(
          (row) =>
            row.end_date < today &&
            data["leave-types"].find((type) => type.leave_type_id === row.leave_type_id)
              ?.is_paid === false,
        );
        setCorrectionRequests(matches);
        setCorrection((value) => ({
          ...value,
          request_id: matches[0]?.request_id || "",
          leave_type_id: "",
        }));
      })
      .catch((error) => {
        if (active) setCorrectionError(error.message);
      })
      .finally(() => {
        if (active) setCorrectionLoading(false);
      });
    return () => {
      active = false;
    };
  }, [correctionEmployeeId, correction.local_date, today, data["leave-types"]]);
  const correctionRequest = correctionRequests.find(
    (row) => row.request_id === correction.request_id,
  );
  const correctionSourceType = data["leave-types"].find(
    (type) => type.leave_type_id === correctionRequest?.leave_type_id,
  );
  const correctionPaidTypes = types.filter(
    (type) => type.is_paid && type.unit === correctionSourceType?.unit,
  );
  const correctionSourceBalance = data["leave-balances"].find(
    (row) =>
      row.employee_id === correctionEmployeeId &&
      row.leave_type_id === correctionRequest?.leave_type_id,
  );
  const correctionPaidBalance = data["leave-balances"].find(
    (row) =>
      row.employee_id === correctionEmployeeId &&
      row.leave_type_id === correction.leave_type_id,
  );
  useEffect(() => {
    setForm((value) => ({
      ...value,
      employee_id: value.employee_id || employees[0]?.employee_id || "",
      leave_type_id: value.leave_type_id || types[0]?.leave_type_id || "",
    }));
    setLeaveForm((value) => ({
      ...value,
      employee_id: value.employee_id || employees[0]?.employee_id || "",
      leave_type_id: value.leave_type_id || types[0]?.leave_type_id || "",
    }));
  }, [employees.length, types.length]);

  const selectTab = (nextTab) => {
    const prevIdx = OVERRIDE_TABS.findIndex((item) => item.id === activeTab);
    const nextIdx = OVERRIDE_TABS.findIndex((item) => item.id === nextTab);
    setSlideReverse(nextIdx < prevIdx);
    setActiveTab(nextTab);
  };

  const handleTabKeyDown = (event) => {
    const currentIdx = Math.max(
      0,
      OVERRIDE_TABS.findIndex((item) => item.id === activeTab),
    );
    let nextTab = null;
    if (event.key === "ArrowRight") {
      nextTab = OVERRIDE_TABS[(currentIdx + 1) % OVERRIDE_TABS.length].id;
    } else if (event.key === "ArrowLeft") {
      nextTab =
        OVERRIDE_TABS[(currentIdx - 1 + OVERRIDE_TABS.length) % OVERRIDE_TABS.length].id;
    } else if (event.key === "Home") {
      nextTab = OVERRIDE_TABS[0].id;
    } else if (event.key === "End") {
      nextTab = OVERRIDE_TABS[OVERRIDE_TABS.length - 1].id;
    }
    if (!nextTab) return;
    event.preventDefault();
    selectTab(nextTab);
    window.setTimeout(() => tabRefs.current[nextTab]?.focus(), 0);
  };

  const balance = data["leave-balances"].find(
    (item) =>
      item.employee_id === form.employee_id &&
      item.leave_type_id === form.leave_type_id,
  );
  const after = balance
    ? Number(balance.remaining) + Number(form.amount || 0)
    : null;
  const leaveType = types.find((item) => item.leave_type_id === leaveForm.leave_type_id);
  const leaveBalance = data["leave-balances"].find(
    (item) =>
      item.employee_id === leaveForm.employee_id &&
      item.leave_type_id === leaveForm.leave_type_id,
  );
  const leaveMinutes = timeIntervalMinutes(leaveForm.start_time, leaveForm.end_time);
  const leaveCharge =
    leaveForm.duration === "custom_hours"
      ? partialLeaveCharge(leaveMinutes, leaveType?.unit)
      : chargeableDays(leaveForm.start_date, leaveForm.end_date, data.holidays);
  const leaveAfter = leaveBalance
    ? Number(leaveBalance.remaining) - leaveCharge
    : null;

  const submit = async (e) => {
    e.preventDefault();
    if (
      !window.confirm(
        `Apply a ${form.amount} manual leave adjustment? This ledger entry is append-only.`,
      )
    )
      return;
    try {
      await api.create("leave-ledger-entries", {
        employee_id: form.employee_id,
        leave_type_id: form.leave_type_id,
        effective_date: form.effective_date,
        amount: Number(form.amount),
        entry_type: "manual_adjustment",
        source_id: `manual-${Date.now()}`,
        reason: form.reason,
        created_by: user.user_id,
        created_at: new Date().toISOString(),
      });
      notify("Manual balance adjustment applied.");
      setForm({ ...form, amount: "", reason: "" });
      await refresh();
    } catch (error) {
      notify(error.message, "error");
    }
  };

  const submitTimeOverride = async (e) => {
    e.preventDefault();
    if (
      !window.confirm(
        "Apply this attendance override immediately? Any overlapping session will be voided and preserved in the audit history.",
      )
    )
      return;
    try {
      const result = await api.createAttendanceOverride({
        employee_id: timeForm.employee_id || employees[0]?.employee_id,
        local_date: timeForm.local_date,
        clock_in_time: timeForm.clock_in_time,
        clock_out_time: timeForm.clock_out_time || null,
        reason: timeForm.reason,
      });
      notify(
        result.replaced_session_ids?.length
          ? "Attendance added and overlapping session replaced."
          : "Attendance added.",
      );
      setTimeForm({ ...timeForm, clock_out_time: "", reason: "" });
      await Promise.all([refresh(), loadOpenSessions()]);
    } catch (error) {
      notify(error.message, "error");
    }
  };

  const selectedOpenSession = openSessions?.find(
    (item) =>
      item.employee_id === (clockOutForm.employee_id || openSessions[0]?.employee_id),
  );
  const selectedOpenName =
    employees.find((item) => item.employee_id === selectedOpenSession?.employee_id)
      ?.name || selectedOpenSession?.employee_id;
  const openSince =
    selectedOpenSession &&
    new Intl.DateTimeFormat("en-PH", {
      timeZone,
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(selectedOpenSession.clock_in_at));

  const submitClockOut = async (event) => {
    event.preventDefault();
    if (
      !selectedOpenSession ||
      !window.confirm(
        `Clock out ${selectedOpenName} at ${clockOutForm.clock_out_date} ${clockOutForm.clock_out_time} (${timeZone})? Their session started ${openSince}.`,
      )
    )
      return;
    setClockOutBusy(true);
    try {
      await api.clockOutEmployee({
        ...clockOutForm,
        employee_id: selectedOpenSession.employee_id,
      });
      notify(`${selectedOpenName} clocked out.`);
      setClockOutForm({
        employee_id: "",
        clock_out_date: "",
        clock_out_time: "",
        reason: "",
      });
      setOpenSessions((sessions) =>
        sessions.filter((item) => item.session_id !== selectedOpenSession.session_id),
      );
      await refresh();
    } catch (error) {
      notify(error.message, "error");
    } finally {
      setClockOutBusy(false);
    }
  };

  const submitLeaveOverride = async (event) => {
    event.preventDefault();
    const employeeName =
      employees.find((item) => item.employee_id === leaveForm.employee_id)?.name ||
      "this employee";
    if (
      !window.confirm(
        `Record ${formatLeaveAmount(leaveCharge)} leave credits for ${employeeName}? This immediately approves the leave and deducts the balance.`,
      )
    )
      return;
    try {
      await api.createLeaveOverride({
        ...leaveForm,
        end_date:
          leaveForm.duration === "custom_hours"
            ? leaveForm.start_date
            : leaveForm.end_date,
        start_time:
          leaveForm.duration === "custom_hours" ? leaveForm.start_time : null,
        end_time:
          leaveForm.duration === "custom_hours" ? leaveForm.end_time : null,
      });
      notify("Leave recorded and balance deducted.");
      setLeaveForm((value) => ({ ...value, reason: "" }));
      await refresh();
    } catch (error) {
      notify(error.message, "error");
    }
  };
  const submitCorrection = async (event) => {
    event.preventDefault();
    if (
      !correctionRequest ||
      !correction.leave_type_id ||
      !window.confirm(
        `Change ${date(correctionRequest.start_date)} leave from ${correctionSourceType?.name} to ${correctionPaidTypes.find((type) => type.leave_type_id === correction.leave_type_id)?.name}? This returns the unpaid leave charge and deducts ${formatLeaveAmount(correctionRequest.chargeable_amount)} paid leave credits.`,
      )
    )
      return;
    setCorrectionBusy(true);
    try {
      await api.reclassifyLeave(
        correctionRequest.request_id,
        {
          leave_type_id: correction.leave_type_id,
          reason: correction.reason,
        },
        correctionRequest.version,
      );
      notify("Past leave changed to paid leave and balances updated.");
      setCorrection((value) => ({
        ...value,
        local_date: "",
        request_id: "",
        leave_type_id: "",
        reason: "",
      }));
      await refresh();
    } catch (error) {
      notify(error.message, "error");
    } finally {
      setCorrectionBusy(false);
    }
  };

  const selectClass =
    "glass-select mt-2 h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30";
  const openSessionCount = openSessions ? openSessions.length : null;
  return (
    <div className="space-y-6 pb-8 sm:pb-0">
      <Header
        title="Override controls"
        detail="Append-only leave adjustments, retroactive leave entries, session clock-outs, and attendance overrides."
      />
      <p className="text-xs text-[#9E9E9E] tabular-nums">
        {formatCount(employees.length, "active employee", "active employees")} ·{" "}
        {formatCount(types.length, "leave type", "leave types")} ·{" "}
        {openSessionCount === null
          ? "Checking open sessions…"
          : formatCount(openSessionCount, "open session", "open sessions")}
      </p>

      <div
        role="tablist"
        aria-label="Override sections"
        onKeyDown={handleTabKeyDown}
        className="flex flex-wrap items-center gap-2 border-b border-[#262626] pb-3 sm:flex-nowrap sm:gap-6 sm:overflow-x-auto sm:pb-0"
      >
        {OVERRIDE_TABS.map((item) => {
          const selected = activeTab === item.id;
          return (
            <button
              key={item.id}
              ref={(node) => {
                tabRefs.current[item.id] = node;
              }}
              id={`override-tab-${item.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              tabIndex={selected ? 0 : -1}
              onClick={() => selectTab(item.id)}
              className={`relative shrink-0 whitespace-nowrap rounded-[8px] border px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:-mb-px sm:rounded-none sm:border-0 sm:border-b-2 sm:bg-transparent sm:px-0 sm:py-0 sm:pb-3 sm:text-sm ${
                selected
                  ? "border-accent/50 bg-[#202020] text-accent sm:border-accent sm:bg-transparent sm:text-white"
                  : "border-[#262626] bg-[#141414] text-[#A3A3A3] hover:text-white sm:border-transparent sm:bg-transparent"
              }`}
            >
              <span>{item.label}</span>
              {item.id === "clock-out" && openSessionCount !== null ? (
                <span
                  className={`ml-1.5 text-[11px] font-medium tabular-nums sm:text-xs ${
                    selected ? "text-accent/80 sm:text-[#B3B3B3]" : "text-[#8C8C8C]"
                  }`}
                >
                  ({openSessionCount})
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        aria-labelledby={`override-tab-${activeTab}`}
        className="pt-1"
      >
        <AnimatedContent
          key={activeTab}
          direction="horizontal"
          distance={16}
          reverse={slideReverse}
          duration={0.24}
          ease="power3.out"
          initialOpacity={0}
          scrollTrigger={false}
        >
          {activeTab === "balance" ? (
            <section className="space-y-6" aria-labelledby="override-balance-heading">
              <div className="space-y-1">
                <h2 id="override-balance-heading" className="text-lg font-semibold text-white">
                  Adjust leave balance
                </h2>
                <p className="text-sm text-[#A3A3A3]">
                  Add or subtract balance credits directly on the ledger without creating a dated leave record.
                </p>
              </div>
              <form onSubmit={submit} className="space-y-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block text-sm font-semibold text-white">
                    Employee
                    <select
                      aria-label="Override employee"
                      value={form.employee_id}
                      onChange={(e) => setForm({ ...form, employee_id: e.target.value })}
                      className={selectClass}
                    >
                      {employees.map((item) => (
                        <option key={item.employee_id} value={item.employee_id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-sm font-semibold text-white">
                    Leave type
                    <select
                      aria-label="Override leave type"
                      value={form.leave_type_id}
                      onChange={(e) => setForm({ ...form, leave_type_id: e.target.value })}
                      className={selectClass}
                    >
                      {types.map((item) => (
                        <option key={item.leave_type_id} value={item.leave_type_id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field
                    label="Signed amount"
                    type="number"
                    step="0.25"
                    placeholder="e.g. 2.00 or -1.00"
                    required
                    value={form.amount}
                    onChange={(v) => setForm({ ...form, amount: v })}
                  />
                  <Field
                    label="Effective date"
                    type="date"
                    required
                    value={form.effective_date}
                    onChange={(v) => setForm({ ...form, effective_date: v })}
                  />
                </div>
                <Field
                  label="Required reason"
                  placeholder="Provide the audit reason for this adjustment"
                  required
                  value={form.reason}
                  onChange={(v) => setForm({ ...form, reason: v })}
                />
                <div className="flex flex-col gap-4 border-t border-[#262626] pt-5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-0.5 text-sm">
                    <p className="text-xs font-medium text-[#8C8C8C]">Balance preview</p>
                    <p className="font-semibold text-white tabular-nums">
                      {balance
                        ? `${formatLeaveAmount(balance.remaining)} → ${formatLeaveAmount(after)} ${balance.unit}`
                        : "No matching balance exists"}
                    </p>
                  </div>
                  <Button
                    type="submit"
                    disabled={!balance || !Number(form.amount)}
                    className="sm:shrink-0"
                  >
                    Confirm adjustment
                  </Button>
                </div>
              </form>
            </section>
          ) : null}

          {activeTab === "missed-leave" ? (
            <section className="space-y-6" aria-labelledby="override-missed-leave-heading">
              <div className="space-y-1">
                <h2 id="override-missed-leave-heading" className="text-lg font-semibold text-white">
                  Record missed leave
                </h2>
                <p className="text-sm text-[#A3A3A3]">
                  Immediately record approved leave for an employee who did not file a request, deduct their balance, and sync leave calendars.
                </p>
              </div>
              <form onSubmit={submitLeaveOverride} className="space-y-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block text-sm font-semibold text-white">
                    Employee
                    <select
                      aria-label="Leave deduction employee"
                      required
                      value={leaveForm.employee_id}
                      onChange={(event) =>
                        setLeaveForm({ ...leaveForm, employee_id: event.target.value })
                      }
                      className={selectClass}
                    >
                      {employees.map((item) => (
                        <option key={item.employee_id} value={item.employee_id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-sm font-semibold text-white">
                    Leave type
                    <select
                      aria-label="Leave deduction type"
                      required
                      value={leaveForm.leave_type_id}
                      onChange={(event) =>
                        setLeaveForm({ ...leaveForm, leave_type_id: event.target.value })
                      }
                      className={selectClass}
                    >
                      {types.map((item) => (
                        <option key={item.leave_type_id} value={item.leave_type_id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                {leaveForm.duration === "full_day" ? (
                  <div className="grid gap-4 sm:grid-cols-3">
                    <label className="block text-sm font-semibold text-white">
                      Duration
                      <select
                        aria-label="Leave deduction duration"
                        value={leaveForm.duration}
                        onChange={(event) =>
                          setLeaveForm({
                            ...leaveForm,
                            duration: event.target.value,
                            ...(event.target.value === "custom_hours"
                              ? { end_date: leaveForm.start_date }
                              : {}),
                          })
                        }
                        className={selectClass}
                      >
                        <option value="full_day">Full working day(s)</option>
                        <option value="custom_hours">Specific hours</option>
                      </select>
                    </label>
                    <Field
                      label="From date"
                      type="date"
                      required
                      value={leaveForm.start_date}
                      onChange={(value) =>
                        setLeaveForm({ ...leaveForm, start_date: value })
                      }
                    />
                    <Field
                      label="To date"
                      type="date"
                      required
                      min={leaveForm.start_date}
                      value={leaveForm.end_date}
                      onChange={(value) =>
                        setLeaveForm({ ...leaveForm, end_date: value })
                      }
                    />
                  </div>
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <label className="block text-sm font-semibold text-white">
                      Duration
                      <select
                        aria-label="Leave deduction duration"
                        value={leaveForm.duration}
                        onChange={(event) =>
                          setLeaveForm({
                            ...leaveForm,
                            duration: event.target.value,
                            ...(event.target.value === "custom_hours"
                              ? { end_date: leaveForm.start_date }
                              : {}),
                          })
                        }
                        className={selectClass}
                      >
                        <option value="full_day">Full working day(s)</option>
                        <option value="custom_hours">Specific hours</option>
                      </select>
                    </label>
                    <Field
                      label="Date"
                      type="date"
                      required
                      value={leaveForm.start_date}
                      onChange={(value) =>
                        setLeaveForm({ ...leaveForm, start_date: value, end_date: value })
                      }
                    />
                    <Field
                      label="Start time"
                      type="time"
                      required
                      value={leaveForm.start_time}
                      onChange={(value) =>
                        setLeaveForm({ ...leaveForm, start_time: value })
                      }
                    />
                    <Field
                      label="End time"
                      type="time"
                      required
                      value={leaveForm.end_time}
                      onChange={(value) =>
                        setLeaveForm({ ...leaveForm, end_time: value })
                      }
                    />
                  </div>
                )}
                <Field
                  label="Required reason"
                  placeholder="Provide the reason for recording this missed leave"
                  required
                  value={leaveForm.reason}
                  onChange={(value) => setLeaveForm({ ...leaveForm, reason: value })}
                />
                <div className="flex flex-col gap-4 border-t border-[#262626] pt-5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-0.5 text-sm">
                    <p className="text-xs font-medium text-[#8C8C8C]">Deduction preview</p>
                    <p className="font-semibold text-white tabular-nums">
                      {leaveBalance
                        ? `${formatLeaveAmount(leaveBalance.remaining)} → ${formatLeaveAmount(leaveAfter)} ${leaveBalance.unit}`
                        : "No matching balance exists"}
                    </p>
                    {leaveForm.duration === "custom_hours" && leaveType?.unit !== "hours" ? (
                      <p className="text-xs text-[#A3A3A3]">
                        Hourly rate: 0.11 credits per hour
                      </p>
                    ) : null}
                  </div>
                  <Button
                    type="submit"
                    disabled={
                      !leaveBalance || leaveCharge <= 0 || !leaveForm.reason.trim()
                    }
                    className="sm:shrink-0"
                  >
                    Record and deduct leave
                  </Button>
                </div>
              </form>
            </section>
          ) : null}

          {activeTab === "reclassify-leave" ? (
            <section className="space-y-6" aria-labelledby="override-reclassify-heading">
              <div className="space-y-1">
                <h2 id="override-reclassify-heading" className="text-lg font-semibold text-white">
                  Correct past unpaid leave
                </h2>
                <p className="text-sm text-[#A3A3A3]">
                  Change an approved past leave entry to paid leave. Both balances and the audit history are updated.
                </p>
              </div>
              <form onSubmit={submitCorrection} className="space-y-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block text-sm font-semibold text-white">
                    Employee
                    <select
                      aria-label="Correction employee"
                      value={correctionEmployeeId}
                      onChange={(event) =>
                        setCorrection({
                          ...correction,
                          employee_id: event.target.value,
                          request_id: "",
                          leave_type_id: "",
                        })
                      }
                      className={selectClass}
                    >
                      {data.employees.map((item) => (
                        <option key={item.employee_id} value={item.employee_id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <Field
                    label="Leave date"
                    type="date"
                    required
                    max={addLocalDays(today, -1)}
                    value={correction.local_date}
                    onChange={(value) =>
                      setCorrection({
                        ...correction,
                        local_date: value,
                        request_id: "",
                        leave_type_id: "",
                      })
                    }
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block text-sm font-semibold text-white">
                    Approved unpaid leave
                    <select
                      aria-label="Leave to correct"
                      required
                      value={correction.request_id}
                      onChange={(event) =>
                        setCorrection({
                          ...correction,
                          request_id: event.target.value,
                          leave_type_id: "",
                        })
                      }
                      className={selectClass}
                    >
                      <option value="">Choose leave</option>
                      {correctionRequests.map((item) => (
                        <option key={item.request_id} value={item.request_id}>
                          {date(item.start_date)} – {date(item.end_date)} ·{" "}
                          {data["leave-types"].find((type) => type.leave_type_id === item.leave_type_id)?.name} ·{" "}
                          {formatLeaveAmount(item.chargeable_amount)} credits
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-sm font-semibold text-white">
                    Paid leave type
                    <select
                      aria-label="New paid leave type"
                      required
                      value={correction.leave_type_id}
                      onChange={(event) =>
                        setCorrection({ ...correction, leave_type_id: event.target.value })
                      }
                      className={selectClass}
                    >
                      <option value="">Choose paid leave</option>
                      {correctionPaidTypes.map((item) => (
                        <option key={item.leave_type_id} value={item.leave_type_id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                {correctionError ? (
                  <p role="alert" className="text-sm text-[#FCA5A5]">
                    {correctionError}
                  </p>
                ) : null}
                {correctionLoading ? (
                  <p className="text-sm text-[#A3A3A3]">Finding approved unpaid leave…</p>
                ) : null}
                {correction.local_date &&
                !correctionLoading &&
                !correctionRequests.length &&
                !correctionError ? (
                  <p className="text-sm text-[#A3A3A3]">
                    No approved unpaid leave found for this employee and date.
                  </p>
                ) : null}
                <Field
                  label="Correction reason"
                  placeholder="Provide the reason for changing this leave to paid leave"
                  required
                  value={correction.reason}
                  onChange={(value) => setCorrection({ ...correction, reason: value })}
                />
                <div className="flex flex-col gap-4 border-t border-[#262626] pt-5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-0.5 text-sm">
                    <p className="text-xs font-medium text-[#8C8C8C]">Balance preview</p>
                    <p className="font-semibold text-white tabular-nums">
                      Unpaid:{" "}
                      {correctionSourceBalance && correctionRequest
                        ? `${formatLeaveAmount(correctionSourceBalance.remaining)} → ${formatLeaveAmount(Number(correctionSourceBalance.remaining) + Number(correctionRequest.chargeable_amount))} ${correctionSourceBalance.unit}`
                        : "Select leave"}
                    </p>
                    <p className="font-semibold text-white tabular-nums">
                      Paid:{" "}
                      {correctionPaidBalance && correctionRequest
                        ? `${formatLeaveAmount(correctionPaidBalance.remaining)} → ${formatLeaveAmount(Number(correctionPaidBalance.remaining) - Number(correctionRequest.chargeable_amount))} ${correctionPaidBalance.unit}`
                        : "Select a paid leave type"}
                    </p>
                  </div>
                  <Button
                    type="submit"
                    disabled={
                      correctionBusy ||
                      !correctionRequest ||
                      !correctionPaidBalance ||
                      !correctionSourceBalance ||
                      !correction.reason.trim()
                    }
                    className="sm:shrink-0"
                  >
                    {correctionBusy ? "Correcting…" : "Change to paid leave"}
                  </Button>
                </div>
              </form>
            </section>
          ) : null}

          {activeTab === "clock-out" ? (
            <section className="space-y-6" aria-labelledby="override-clock-out-heading">
              <div className="space-y-1">
                <h2 id="override-clock-out-heading" className="text-lg font-semibold text-white">
                  Clock out employee
                </h2>
                <p className="text-sm text-[#A3A3A3]">
                  Close an open session at the recorded local date and time. The original clock-in stays in the audit history.
                </p>
              </div>
              {clockOutLoadError ? (
                <p
                  role="alert"
                  className="rounded-[8px] border border-[#5C2323] bg-[#1A1010] px-4 py-3 text-sm text-[#FCA5A5]"
                >
                  Could not load open sessions: {clockOutLoadError}
                </p>
              ) : openSessions === null ? (
                <p className="text-sm text-[#A3A3A3]">Loading open sessions…</p>
              ) : openSessions.length ? (
                <form onSubmit={submitClockOut} className="space-y-5">
                  <div className="grid gap-4 sm:grid-cols-2 sm:items-end">
                    <label className="block text-sm font-semibold text-white">
                      Employee
                      <select
                        aria-label="Employee to clock out"
                        required
                        value={clockOutForm.employee_id || openSessions[0].employee_id}
                        onChange={(event) =>
                          setClockOutForm({
                            ...clockOutForm,
                            employee_id: event.target.value,
                          })
                        }
                        className={selectClass}
                      >
                        {openSessions.map((session) => (
                          <option key={session.session_id} value={session.employee_id}>
                            {employees.find(
                              (item) => item.employee_id === session.employee_id,
                            )?.name || session.employee_id}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div>
                      <span className="block text-sm font-semibold text-[#D4D4D4]">
                        Active session started
                      </span>
                      <p className="mt-2 flex h-10 items-center rounded-[8px] border border-[#262626] bg-[#121212] px-3 text-sm font-medium text-[#E5E5E5] tabular-nums">
                        {openSince} ({timeZone})
                      </p>
                    </div>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field
                      label="Clock-out date"
                      type="date"
                      required
                      value={clockOutForm.clock_out_date}
                      onChange={(value) =>
                        setClockOutForm({ ...clockOutForm, clock_out_date: value })
                      }
                    />
                    <Field
                      label="Clock-out time"
                      type="time"
                      required
                      value={clockOutForm.clock_out_time}
                      onChange={(value) =>
                        setClockOutForm({ ...clockOutForm, clock_out_time: value })
                      }
                    />
                  </div>
                  <Field
                    label="Required reason"
                    placeholder="Provide the reason for closing this session"
                    required
                    value={clockOutForm.reason}
                    onChange={(value) =>
                      setClockOutForm({ ...clockOutForm, reason: value })
                    }
                  />
                  <div className="flex flex-col gap-4 border-t border-[#262626] pt-5 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs text-[#9E9E9E]">
                      Uses tenant timezone ({timeZone}) and retains the original clock-in in audit logs.
                    </p>
                    <Button type="submit" disabled={clockOutBusy} className="sm:shrink-0">
                      {clockOutBusy ? "Clocking out…" : "Clock out employee"}
                    </Button>
                  </div>
                </form>
              ) : (
                <Empty
                  title="No active clock-ins"
                  detail="No employees are currently clocked in."
                />
              )}
            </section>
          ) : null}

          {activeTab === "attendance" ? (
            <section className="space-y-6" aria-labelledby="override-attendance-heading">
              <div className="space-y-1">
                <h2 id="override-attendance-heading" className="text-lg font-semibold text-white">
                  Add employee time
                </h2>
                <p className="text-sm text-[#A3A3A3]">
                  Immediately record or replace attendance for an employee. Existing overlapping sessions are voided, never deleted.
                </p>
              </div>
              <form onSubmit={submitTimeOverride} className="space-y-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block text-sm font-semibold text-white">
                    Employee
                    <select
                      aria-label="Attendance override employee"
                      required
                      value={timeForm.employee_id || employees[0]?.employee_id || ""}
                      onChange={(e) =>
                        setTimeForm({ ...timeForm, employee_id: e.target.value })
                      }
                      className={selectClass}
                    >
                      {employees.map((item) => (
                        <option key={item.employee_id} value={item.employee_id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <Field
                    label="Date"
                    type="date"
                    required
                    value={timeForm.local_date}
                    onChange={(value) =>
                      setTimeForm({ ...timeForm, local_date: value })
                    }
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field
                    label="Clock in"
                    type="time"
                    required
                    value={timeForm.clock_in_time}
                    onChange={(value) =>
                      setTimeForm({ ...timeForm, clock_in_time: value })
                    }
                  />
                  <Field
                    label="Clock out"
                    type="time"
                    required
                    value={timeForm.clock_out_time}
                    onChange={(value) =>
                      setTimeForm({ ...timeForm, clock_out_time: value })
                    }
                  />
                </div>
                <Field
                  label="Required reason"
                  placeholder="Provide the reason for this attendance override"
                  required
                  value={timeForm.reason}
                  onChange={(value) => setTimeForm({ ...timeForm, reason: value })}
                />
                <div className="flex flex-col gap-4 border-t border-[#262626] pt-5 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-xs text-[#9E9E9E]">
                    Overlapping sessions on this date are voided and preserved in audit history.
                  </p>
                  <Button type="submit" className="sm:shrink-0">
                    Apply attendance override
                  </Button>
                </div>
              </form>
            </section>
          ) : null}
        </AnimatedContent>
      </div>
    </div>
  );
}

function LegacyOrganizationReports({ data, tenant }) {
  const today = new Date().toISOString().slice(0, 10);
  const defaults = { preset: "payroll-timesheet", query: "", status: "all", department: "all", manager: "all", job: "all", location: "all", from: `${today.slice(0, 8)}01`, to: today, sort: "name", page: "1", pageSize: "25" };
  const [view, setView, resetView] = useDataViewState("organization-reports", defaults);
  const preset = view.preset;
  const query = view.query;
  const status = view.status;
  const department = view.department;
  const manager = view.manager;
  const job = view.job;
  const location = view.location;
  const from = view.from;
  const to = view.to;
  const sort = view.sort;
  const page = Number(view.page) || 1;
  const pageSize = Number(view.pageSize) || 25;
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { setReport(await api.report(preset, { q: query, status: status === "all" ? "" : status, department_id: department === "all" ? "" : department, manager_id: manager === "all" ? "" : manager, job_id: job === "all" ? "" : job, location_id: location === "all" ? "" : location, from, to, sort, page, page_size: pageSize })); } catch (failure) { setError(failure.message); } finally { setLoading(false); }
  }, [preset, query, status, department, manager, job, location, from, to, sort, page, pageSize]);
  useEffect(() => { load(); }, [load]);
  const download = async () => { try { const result = await api.downloadCsv(`/reports/${preset}.csv?${new URLSearchParams({ q: query, status: status === "all" ? "" : status, department_id: department === "all" ? "" : department, manager_id: manager === "all" ? "" : manager, job_id: job === "all" ? "" : job, location_id: location === "all" ? "" : location, from, to, sort })}`); const link = document.createElement("a"); link.href = URL.createObjectURL(result.blob); link.download = result.filename; link.click(); URL.revokeObjectURL(link.href); } catch (failure) { setError(failure.message); } };
   const columns = preset === "payroll-timesheet" ? [["name", "Employee"], ["department_name", "Department"], ["manager_name", "Manager"], ["worked_mins", "Worked minutes"], ["overtime_mins", "Attendance OT"], ["approved_overtime_mins", "Approved OT"], ["paid_leave_units", "Paid leave"], ["unpaid_leave_units", "Unpaid leave"]] : preset === "organization-absenteeism" ? [["name", "Employee"], ["department_name", "Department"], ["absent_days", "Absent"], ["leave_days", "Approved leave"], ["incomplete_days", "Incomplete"], ["recorded_days", "Recorded days"]] : preset === "overtime-by-department" ? [["department_name", "Department"], ["employee_count", "Employees"], ["overtime_mins", "Attendance OT"], ["approved_overtime_mins", "Approved OT"], ["limit_exception_mins", "Limit exceptions"]] : [["name", "Employee"], ["department_name", "Department"], ["leave_type_name", "Leave type"], ["remaining", "Balance"], ["unit", "Unit"], ["estimated_value", "Estimated value"]];
  return <div className="space-y-5"><Header title="Organization reports" detail="Tenant-wide reporting for HR and payroll preparation. Exports include every matching row." action={<Button onClick={download} disabled={loading}>Export filtered CSV</Button>} /><div className="flex flex-wrap gap-2">{[["payroll-timesheet", "Payroll timesheet"], ["organization-absenteeism", "Absenteeism"], ["overtime-by-department", "Overtime by department"], ["leave-balance-liability", "Leave liability"]].map(([value, label]) => <Button key={value} variant={preset === value ? "secondary" : "outline"} onClick={() => { setPreset(value); setPage(1); }}>{label}</Button>)}</div><FilterToolbar query={query} onQuery={(value) => { setQuery(value); setPage(1); }} filters={[{ label: "Status", value: status, onChange: (value) => { setStatus(value); setPage(1); }, options: [{ value: "all", label: "All employee statuses" }, { value: "active", label: "Active" }, { value: "inactive", label: "Inactive" }] }, { label: "Department", value: department, onChange: (value) => { setDepartment(value); setPage(1); }, options: [{ value: "all", label: "All departments" }, ...(tenant?.departments || []).map((item) => ({ value: item.department_id, label: item.name }))] }]} onClear={() => { setQuery(""); setStatus("all"); setDepartment("all"); setFrom(`${today.slice(0, 8)}01`); setTo(today); setPage(1); }}><div className="flex gap-2"><label className="text-sm font-semibold">From<input aria-label="Report from" type="date" value={from} onChange={(event) => { setFrom(event.target.value); setPage(1); }} className="mt-2 block h-11 rounded-lg border bg-white px-3" /></label><label className="text-sm font-semibold">To<input aria-label="Report to" type="date" value={to} onChange={(event) => { setTo(event.target.value); setPage(1); }} className="mt-2 block h-11 rounded-lg border bg-white px-3" /></label></div></FilterToolbar>{loading ? <Loading /> : error ? <ErrorState message={error} retry={load} /> : <><Card><CardContent className="space-y-2 pt-6"><p className="font-semibold">{report?.title}</p><p className="text-sm text-muted-foreground">{report?.basis}</p><p className="text-xs text-muted-foreground">{report?.total || 0} matching rows · generated {dateTime(report?.generated_at)} · {report?.tenant?.timezone}</p></CardContent></Card>{report?.items?.length ? <Card><CardContent className="overflow-x-auto p-0"><table className="w-full min-w-[900px] text-left text-sm"><thead><tr className="border-b">{columns.map(([, label]) => <th className="p-4" key={label}>{label}</th>)}</tr></thead><tbody>{report.items.map((row, index) => <tr className="border-b last:border-0" key={`${row.employee_id || row.department_id}-${index}`}>{columns.map(([key]) => <td className="p-4" key={key}>{key.includes("mins") ? `${row[key] || 0} min` : key.includes("days") || key.includes("units") || key === "remaining" || key === "estimated_value" ? row[key] ?? 0 : row[key] || "—"}</td>)}</tr>)}</tbody></table><Pagination page={report.page} pageCount={report.page_count} pageSize={report.page_size} total={report.total} onPage={setPage} onPageSize={(value) => { setPageSize(value); setPage(1); }} /></CardContent></Card> : <Empty title="No report rows" detail="Adjust the date range or filters." />}</>}</div>;
}

const REPORT_TABS = [
  { id: "payroll-timesheet", label: "Payroll timesheet" },
  { id: "organization-absenteeism", label: "Absenteeism" },
  { id: "overtime-by-department", label: "Overtime by department" },
  { id: "leave-taken", label: "Leave taken" },
  { id: "leave-balance-liability", label: "Leave liability" },
];

const NUMERIC_REPORT_KEYS = new Set([
  "worked_mins",
  "overtime_mins",
  "approved_overtime_mins",
  "limit_exception_mins",
  "paid_leave_units",
  "unpaid_leave_units",
  "absent_days",
  "leave_days",
  "incomplete_days",
  "recorded_days",
  "employee_count",
  "chargeable_amount",
  "remaining",
  "estimated_value",
]);

function OrganizationReports({ data, tenant }) {
  const today = localDateForTimeZone(tenant?.timezone || "UTC");
  const defaults = {
    preset: "payroll-timesheet",
    query: "",
    status: "all",
    department: "all",
    manager: "all",
    job: "all",
    location: "all",
    leaveType: "all",
    month: today.slice(0, 7),
    from: `${today.slice(0, 8)}01`,
    to: today,
    page: "1",
    pageSize: "25",
  };
  const [view, setView, resetView] = useDataViewState("organization-reports", defaults);
  const { preset, query, status, department, manager, job, location, leaveType, month, from, to } = view;
  const page = Number(view.page) || 1;
  const pageSize = Number(view.pageSize) || 25;
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [slideReverse, setSlideReverse] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [selectedRow, setSelectedRow] = useState(null);
  const tabRefs = useRef({});
  const reportCacheRef = useRef(new Map());
  const requestSeqRef = useRef(0);
  const selectedMonth = /^\d{4}-\d{2}$/.test(month || "") ? month : today.slice(0, 7);

  const load = useCallback(async () => {
    const reqId = ++requestSeqRef.current;
    const reportFrom = preset === "payroll-timesheet" ? `${selectedMonth}-01` : from;
    const reportTo =
      preset === "payroll-timesheet"
        ? new Date(Date.UTC(Number(selectedMonth.slice(0, 4)), Number(selectedMonth.slice(5, 7)), 0))
            .toISOString()
            .slice(0, 10)
        : to;
    const params = {
      q: query,
      status: status === "all" ? "" : status,
      department_id: department === "all" ? "" : department,
      manager_id: manager === "all" ? "" : manager,
      job_id: job === "all" ? "" : job,
      location_id: location === "all" ? "" : location,
      leave_type_id: leaveType === "all" ? "" : leaveType,
      from: reportFrom,
      to: reportTo,
      page,
      page_size: pageSize,
    };
    const cacheKey = `${preset}:${JSON.stringify(params)}`;
    const cached = reportCacheRef.current.get(cacheKey);
    if (cached) {
      setReport(cached);
    }
    setLoading(!cached);
    setError("");
    try {
      const fresh = await api.report(preset, params);
      if (requestSeqRef.current !== reqId) return;
      reportCacheRef.current.set(cacheKey, fresh);
      setReport(fresh);
    } catch (failure) {
      if (requestSeqRef.current !== reqId) return;
      setError(failure.message);
    } finally {
      if (requestSeqRef.current === reqId) setLoading(false);
    }
  }, [preset, query, status, department, manager, job, location, leaveType, selectedMonth, from, to, page, pageSize]);

  useEffect(() => {
    load();
  }, [load]);

  const download = async () => {
    try {
      const reportFrom = preset === "payroll-timesheet" ? `${selectedMonth}-01` : from;
      const reportTo =
        preset === "payroll-timesheet"
          ? new Date(Date.UTC(Number(selectedMonth.slice(0, 4)), Number(selectedMonth.slice(5, 7)), 0))
              .toISOString()
              .slice(0, 10)
          : to;
      const extension = preset === "payroll-timesheet" ? "xls" : "csv";
      const result = await api.downloadCsv(
        `/reports/${preset}.${extension}?${new URLSearchParams({
          q: query,
          status: status === "all" ? "" : status,
          department_id: department === "all" ? "" : department,
          manager_id: manager === "all" ? "" : manager,
          job_id: job === "all" ? "" : job,
          location_id: location === "all" ? "" : location,
          leave_type_id: leaveType === "all" ? "" : leaveType,
          ...(preset === "payroll-timesheet"
            ? { month: selectedMonth }
            : { from: reportFrom, to: reportTo }),
        })}`,
      );
      const link = document.createElement("a");
      link.href = URL.createObjectURL(result.blob);
      link.download = result.filename;
      link.click();
      URL.revokeObjectURL(link.href);
    } catch (failure) {
      setError(failure.message);
    }
  };

  const selectPreset = (nextPreset) => {
    const prevIdx = REPORT_TABS.findIndex((item) => item.id === preset);
    const nextIdx = REPORT_TABS.findIndex((item) => item.id === nextPreset);
    setSlideReverse(nextIdx < prevIdx);
    setView({ preset: nextPreset, page: "1" });
  };

  const handleTabKeyDown = (event) => {
    const currentIdx = Math.max(
      0,
      REPORT_TABS.findIndex((item) => item.id === preset),
    );
    let nextPreset = null;
    if (event.key === "ArrowRight") {
      nextPreset = REPORT_TABS[(currentIdx + 1) % REPORT_TABS.length].id;
    } else if (event.key === "ArrowLeft") {
      nextPreset =
        REPORT_TABS[(currentIdx - 1 + REPORT_TABS.length) % REPORT_TABS.length].id;
    } else if (event.key === "Home") {
      nextPreset = REPORT_TABS[0].id;
    } else if (event.key === "End") {
      nextPreset = REPORT_TABS[REPORT_TABS.length - 1].id;
    }
    if (!nextPreset) return;
    event.preventDefault();
    selectPreset(nextPreset);
    window.setTimeout(() => tabRefs.current[nextPreset]?.focus(), 0);
  };

  const activeReportPreset = report?.preset || preset;
  const columns =
    activeReportPreset === "payroll-timesheet"
      ? [
          ["name", "Employee"],
          ["department_name", "Department"],
          ["manager_name", "Manager"],
          ["worked_mins", "Worked minutes"],
          ["overtime_mins", "Attendance OT"],
          ["approved_overtime_mins", "Approved OT"],
          ["paid_leave_units", "Paid leave"],
          ["unpaid_leave_units", "Unpaid leave"],
        ]
      : activeReportPreset === "organization-absenteeism"
        ? [
            ["name", "Employee"],
            ["department_name", "Department"],
            ["absent_days", "Absent"],
            ["leave_days", "Approved leave"],
            ["incomplete_days", "Incomplete"],
            ["recorded_days", "Recorded days"],
          ]
        : activeReportPreset === "overtime-by-department"
          ? [
              ["department_name", "Department"],
              ["employee_count", "Employees"],
              ["overtime_mins", "Attendance OT"],
              ["approved_overtime_mins", "Approved OT"],
              ["limit_exception_mins", "Limit exceptions"],
            ]
          : activeReportPreset === "leave-taken"
            ? [
                ["name", "Employee"],
                ["company_name", "Company Name"],
                ["leave_type_name", "Leave type"],
                ["payment_type", "Pay"],
                ["start_date", "From"],
                ["end_date", "To"],
                ["duration", "Duration"],
                ["chargeable_amount", "Charged"],
                ["unit", "Unit"],
                ["approved_by", "Approved by"],
                ["reason", "Reason"],
              ]
            : [
                ["name", "Employee"],
                ["department_name", "Department"],
                ["leave_type_name", "Leave type"],
                ["remaining", "Balance"],
                ["unit", "Unit"],
                ["as_of", "As of"],
                ["estimated_value", "Estimated value"],
              ];
  columns.unshift([
    "employee_number",
    activeReportPreset === "overtime-by-department" ? "Employee numbers" : "Employee number",
  ]);

  const setFilter = (key, value) => setView({ [key]: value, page: "1" });
  const activeFilterCount =
    (status !== "all" ? 1 : 0) +
    (department !== "all" ? 1 : 0) +
    (manager !== "all" ? 1 : 0) +
    (job !== "all" ? 1 : 0) +
    (location !== "all" ? 1 : 0) +
    (preset === "leave-taken" && leaveType !== "all" ? 1 : 0);
  const hasFilters =
    Boolean(query.trim()) ||
    activeFilterCount > 0 ||
    (preset === "payroll-timesheet"
      ? selectedMonth !== defaults.month
      : from !== defaults.from || to !== defaults.to);

  const selectClass =
    "glass-select h-9 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-xs font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30 sm:h-10 sm:text-sm";
  const dateInputClass =
    "h-9 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-xs font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30 sm:h-10 sm:w-auto sm:text-sm";

  const formatCellValue = (key, row) => {
    if (key === "as_of" || key === "start_date" || key === "end_date") {
      return row[key] ? date(row[key]) : "—";
    }
    if (key.includes("mins")) return `${Number(row[key] || 0).toLocaleString()} min`;
    if (NUMERIC_REPORT_KEYS.has(key)) return row[key] ?? 0;
    return row[key] || "—";
  };

  const mobileRowSummary = (row) => {
    if (activeReportPreset === "organization-absenteeism") {
      return {
        primary: row.name || "—",
        secondary: [row.employee_number, row.department_name].filter(Boolean).join(" · ") || "—",
        metric: `${row.recorded_days ?? 0} recorded`,
        subMetric: `${row.absent_days ?? 0} absent · ${row.leave_days ?? 0} leave`,
      };
    }
    if (activeReportPreset === "overtime-by-department") {
      return {
        primary: row.department_name || "—",
        secondary: formatCount(row.employee_count ?? 0, "employee", "employees"),
        metric: `OT ${formatCellValue("overtime_mins", row)}`,
        subMetric: `Approved ${formatCellValue("approved_overtime_mins", row)}`,
      };
    }
    if (activeReportPreset === "leave-taken") {
      return {
        primary: row.name || "—",
        secondary: [row.leave_type_name, row.payment_type].filter(Boolean).join(" · ") || "—",
        metric: `${formatCellValue("chargeable_amount", row)} ${row.unit || ""}`.trim(),
        subMetric: row.start_date ? date(row.start_date) : "—",
      };
    }
    if (activeReportPreset === "leave-balance-liability") {
      return {
        primary: row.name || "—",
        secondary: [row.leave_type_name, row.department_name].filter(Boolean).join(" · ") || "—",
        metric: `${formatCellValue("remaining", row)} ${row.unit || ""}`.trim(),
        subMetric: `Est. ${formatCellValue("estimated_value", row)}`,
      };
    }
    return {
      primary: row.name || "—",
      secondary: [row.employee_number, row.department_name].filter(Boolean).join(" · ") || "—",
      metric: formatCellValue("worked_mins", row),
      subMetric:
        Number(row.approved_overtime_mins || 0) > 0
          ? `OT ${formatCellValue("approved_overtime_mins", row)}`
          : `Paid leave ${row.paid_leave_units ?? 0}`,
    };
  };

  return (
    <div className="space-y-6 pb-8 sm:pb-0">
      <Header
        title="Organization reports"
        detail="Tenant-wide reporting for HR and payroll preparation. Exports include every matching row."
        action={
          <Button
            onClick={download}
            disabled={loading}
            className="h-9 px-3.5 text-xs sm:h-10 sm:px-4 sm:text-sm"
          >
            {preset === "payroll-timesheet"
              ? "Export monthly time logs"
              : "Export all filtered rows"}
          </Button>
        }
      />

      <p className="text-sm text-[#A3A3A3] tabular-nums">
        {!report && loading
          ? "Loading report summary…"
          : `${formatCount(report?.total || 0, "matching row", "matching rows")} · ${
              preset === "payroll-timesheet"
                ? `Month ${selectedMonth}`
                : `${from} to ${to}`
            }`}
      </p>

      <div
        role="tablist"
        aria-label="Report presets"
        onKeyDown={handleTabKeyDown}
        className="flex flex-wrap items-center gap-2 border-b border-[#262626] pb-3 sm:flex-nowrap sm:gap-6 sm:overflow-x-auto sm:pb-0"
      >
        {REPORT_TABS.map((item) => {
          const selected = preset === item.id;
          return (
            <button
              key={item.id}
              ref={(node) => {
                tabRefs.current[item.id] = node;
              }}
              id={`report-tab-${item.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              tabIndex={selected ? 0 : -1}
              onClick={() => selectPreset(item.id)}
              className={`relative shrink-0 whitespace-nowrap rounded-[8px] border px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:-mb-px sm:rounded-none sm:border-0 sm:border-b-2 sm:bg-transparent sm:px-0 sm:py-0 sm:pb-3 sm:text-sm ${
                selected
                  ? "border-accent/50 bg-[#202020] text-accent sm:border-accent sm:bg-transparent sm:text-white"
                  : "border-[#262626] bg-[#141414] text-[#A3A3A3] hover:text-white sm:border-transparent sm:bg-transparent"
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" aria-labelledby={`report-tab-${preset}`} className="space-y-5">
        <div className="space-y-2.5 sm:space-y-3">
          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative w-full sm:w-96 lg:w-[28rem]">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A3A3A3]"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Search report rows"
                value={query}
                onChange={(event) => setFilter("query", event.target.value)}
                placeholder="Search name, ID, email, code, or keyword…"
                className="h-9 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] pl-9 pr-3 text-sm text-white placeholder:text-[#A3A3A3] outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30 sm:h-10"
              />
            </div>

            <div className="grid grid-cols-2 items-center gap-2.5 sm:flex sm:flex-wrap sm:gap-3 lg:justify-end">
              <button
                type="button"
                aria-expanded={mobileFiltersOpen}
                aria-controls="reports-mobile-filters"
                onClick={() => setMobileFiltersOpen((open) => !open)}
                className={`flex h-9 w-full items-center justify-between gap-2 rounded-[8px] border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:hidden ${
                  preset === "payroll-timesheet" ? "order-1" : "col-span-2 order-2"
                } ${
                  mobileFiltersOpen || activeFilterCount > 0
                    ? "border-[#4A4A4A] bg-[#202020] text-white"
                    : "border-[#2E2E2E] bg-[#161616] text-[#E5E5E5]"
                }`}
              >
                <span className="inline-flex min-w-0 items-center gap-2">
                  <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-[#A3A3A3]" aria-hidden="true" />
                  <span className="truncate">
                    Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
                  </span>
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 shrink-0 text-[#A3A3A3] transition-transform duration-150 ${
                    mobileFiltersOpen ? "rotate-180" : ""
                  }`}
                  aria-hidden="true"
                />
              </button>

              {preset === "payroll-timesheet" ? (
                <label className="order-2 flex items-center gap-2 text-xs font-medium text-[#A3A3A3] sm:order-1">
                  <span className="hidden sm:inline">Month</span>
                  <input
                    aria-label="Report month"
                    type="month"
                    value={month}
                    onChange={(event) => setFilter("month", event.target.value)}
                    className={dateInputClass}
                  />
                </label>
              ) : (
                <div className="col-span-2 order-1 grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:items-center">
                  <label className="flex flex-col gap-1 text-xs font-medium text-[#A3A3A3] sm:flex-row sm:items-center sm:gap-2">
                    <span>From</span>
                    <input
                      aria-label="Report from"
                      type="date"
                      value={from}
                      onChange={(event) => setFilter("from", event.target.value)}
                      className={dateInputClass}
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-medium text-[#A3A3A3] sm:flex-row sm:items-center sm:gap-2">
                    <span>To</span>
                    <input
                      aria-label="Report to"
                      type="date"
                      value={to}
                      min={from}
                      onChange={(event) => setFilter("to", event.target.value)}
                      className={dateInputClass}
                    />
                  </label>
                </div>
              )}
              {hasFilters ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="col-span-2 order-3 h-9 justify-self-end px-2.5 text-xs sm:order-2 sm:h-10 sm:px-3 sm:text-sm sm:shrink-0"
                  onClick={() => setView({ ...defaults, preset })}
                >
                  Clear filters
                </Button>
              ) : null}
            </div>
          </div>

          <div
            id="reports-mobile-filters"
            className={`${
              mobileFiltersOpen ? "grid grid-cols-2 gap-2.5" : "hidden"
            } sm:grid sm:grid-cols-2 sm:gap-2.5 md:grid-cols-3 ${
              preset === "leave-taken" ? "lg:grid-cols-6" : "lg:grid-cols-5"
            }`}
          >
            <select
              aria-label="Filter by status"
              value={status}
              onChange={(event) => setFilter("status", event.target.value)}
              className={selectClass}
            >
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>

            <select
              aria-label="Filter by department"
              value={department}
              onChange={(event) => setFilter("department", event.target.value)}
              className={selectClass}
            >
              <option value="all">All departments</option>
              {(tenant?.departments || []).map((item) => (
                <option value={item.department_id} key={item.department_id}>
                  {item.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by manager"
              value={manager}
              onChange={(event) => setFilter("manager", event.target.value)}
              className={selectClass}
            >
              <option value="all">All managers</option>
              {data.employees
                .filter((item) => item.status === "active")
                .map((item) => (
                  <option value={item.employee_id} key={item.employee_id}>
                    {item.name}
                  </option>
                ))}
            </select>

            <select
              aria-label="Filter by job"
              value={job}
              onChange={(event) => setFilter("job", event.target.value)}
              className={selectClass}
            >
              <option value="all">All jobs</option>
              {data["job-profiles"].map((item) => (
                <option value={item.job_id} key={item.job_id}>
                  {item.title}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by location"
              value={location}
              onChange={(event) => setFilter("location", event.target.value)}
              className={selectClass}
            >
              <option value="all">All locations</option>
              {data.locations.map((item) => (
                <option value={item.location_id} key={item.location_id}>
                  {item.name}
                </option>
              ))}
            </select>

            {preset === "leave-taken" ? (
              <select
                aria-label="Filter by leave type"
                value={leaveType}
                onChange={(event) => setFilter("leaveType", event.target.value)}
                className={selectClass}
              >
                <option value="all">All leave types</option>
                {data["leave-types"]
                  .filter((item) => item.status === "active")
                  .map((item) => (
                    <option value={item.leave_type_id} key={item.leave_type_id}>
                      {item.name}
                    </option>
                  ))}
              </select>
            ) : null}
          </div>
        </div>

        {loading && !report ? (
          <Loading />
        ) : error ? (
          <ErrorState message={error} retry={load} />
        ) : (
          <AnimatedContent
            key={activeReportPreset}
            direction="horizontal"
            distance={14}
            reverse={slideReverse}
            duration={0.22}
            ease="power3.out"
            initialOpacity={0}
            scrollTrigger={false}
            className={`space-y-5 transition-opacity duration-150 ${
              loading ? "opacity-65" : "opacity-100"
            }`}
          >
            <aside aria-label="Report note" className="space-y-1">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-sm font-semibold text-white">
                  {report?.title}
                </h2>
                <p className="text-xs text-[#8E8E8E] tabular-nums">
                  {formatCount(report?.total || 0, "matching row", "matching rows")} · Generated{" "}
                  {dateTime(report?.generated_at)} · {report?.tenant?.timezone}
                </p>
              </div>
              <p className="max-w-4xl text-xs italic leading-relaxed text-[#A3A3A3] sm:text-sm">
                Note: {report?.basis}
              </p>
            </aside>

            {report?.items?.length ? (
              <>
                <div
                  role="region"
                  aria-label={`${report?.title || "Report"} summary (mobile)`}
                  className="border-t border-[#262626] md:hidden"
                >
                  <div className="divide-y divide-[#1F1F1F]">
                    {report.items.map((row, index) => {
                      const summary = mobileRowSummary(row);
                      return (
                        <button
                          key={`${row.employee_id || row.department_id || "row"}-${index}`}
                          type="button"
                          onClick={() => setSelectedRow(row)}
                          className="flex w-full items-center justify-between gap-3 py-3.5 text-left transition-colors active:bg-white/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-white">
                              {summary.primary}
                            </p>
                            <p className="mt-0.5 truncate text-xs text-[#A3A3A3]">
                              {summary.secondary}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <div className="text-right">
                              <p className="text-xs font-medium tabular-nums text-[#E5E5E5]">
                                {summary.metric}
                              </p>
                              <p className="mt-0.5 text-[11px] tabular-nums text-[#A3A3A3]">
                                {summary.subMetric}
                              </p>
                            </div>
                            <ChevronRight className="h-4 w-4 shrink-0 text-[#666666]" aria-hidden="true" />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  <Pagination
                    cardlessOnMobile
                    page={report.page}
                    pageCount={report.page_count}
                    pageSize={report.page_size}
                    total={report.total}
                    onPage={(value) => setView({ page: String(value) })}
                    onPageSize={(value) => setView({ pageSize: String(value), page: "1" })}
                  />
                </div>

                <div
                  tabIndex={0}
                  role="region"
                  aria-label={report?.title || "Report table"}
                  className="hidden overflow-hidden rounded-[12px] border border-[#262626] bg-[#121212] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent md:block"
                >
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[900px] border-collapse text-left text-sm">
                      <thead>
                        <tr className="border-b border-[#242424] bg-[#171717] text-xs font-semibold text-[#B3B3B3]">
                          {columns.map(([key, label]) => (
                            <th
                              scope="col"
                              key={key}
                              className={`px-5 py-3.5 font-semibold whitespace-nowrap ${
                                NUMERIC_REPORT_KEYS.has(key) ? "text-right" : ""
                              }`}
                            >
                              {label}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#1F1F1F]">
                        {report.items.map((row, index) => (
                          <tr
                            key={`${row.employee_id || row.department_id || "row"}-${index}`}
                            className="transition-colors hover:bg-[#171717]"
                          >
                            {columns.map(([key]) => {
                              const numeric = NUMERIC_REPORT_KEYS.has(key);
                              const cellTone =
                                key === "employee_number"
                                  ? "font-mono text-xs text-[#D4D4D4] whitespace-nowrap"
                                  : key === "name" || key === "department_name"
                                    ? "font-semibold text-white whitespace-nowrap"
                                    : key === "as_of" || key === "start_date" || key === "end_date"
                                      ? "whitespace-nowrap tabular-nums text-[#D4D4D4]"
                                      : key === "reason"
                                        ? "max-w-[16rem] text-[#B3B3B3] leading-snug"
                                        : numeric
                                          ? "text-right tabular-nums text-[#E5E5E5] whitespace-nowrap"
                                          : "whitespace-nowrap text-[#D4D4D4]";
                              return (
                                <td className={`px-5 py-4 ${cellTone}`} key={key}>
                                  {formatCellValue(key, row)}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <Pagination
                    page={report.page}
                    pageCount={report.page_count}
                    pageSize={report.page_size}
                    total={report.total}
                    onPage={(value) => setView({ page: String(value) })}
                    onPageSize={(value) => setView({ pageSize: String(value), page: "1" })}
                  />
                </div>
              </>
            ) : (
              <Empty
                title="No report rows"
                detail="Adjust the date range or filters."
              />
            )}
          </AnimatedContent>
        )}
      </div>

      {selectedRow ? (
        <Modal
          title={selectedRow.name || selectedRow.department_name || "Report record"}
          subtitle={[selectedRow.employee_number, report?.title].filter(Boolean).join(" · ")}
          close={() => setSelectedRow(null)}
          maxWidth="max-w-md"
        >
          <div className="space-y-4">
            <DetailList
              items={columns
                .filter(([key]) => key !== "name" && key !== "employee_number")
                .map(([key, label]) => ({
                  label,
                  value: formatCellValue(key, selectedRow),
                  numeric: NUMERIC_REPORT_KEYS.has(key),
                  stack: key === "reason",
                }))}
            />
            <div className="border-t border-white/10 pt-4">
              <Button
                type="button"
                variant="secondary"
                className="h-10 w-full"
                onClick={() => setSelectedRow(null)}
              >
                Close
              </Button>
            </div>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

function Reports({ data, tenant }) {
  const [status, setStatus] = useState("all");
  const names = new Map(
    data.employees.map((item) => [item.employee_id, item.name]),
  );
  const rows = data["attendance-summaries"].filter(
    (item) => status === "all" || item.status === status,
  );
  const exportCsv = () => {
    const escape = (value) => {
      const text = String(value ?? "");
      const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
      return /[",\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
    };
    const csv = [
      [
        "employee",
        "date",
        "worked_mins",
        "scheduled_mins",
        "overtime_mins",
        "status",
      ],
      ...rows.map((item) => [
        names.get(item.employee_id),
        item.local_date,
        item.worked_mins,
        item.scheduled_mins,
        item.overtime_mins,
        item.status,
      ]),
    ]
      .map((row) => row.map(escape).join(","))
      .join("\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    link.download = `attendance-${tenant?.tenant_id}-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  };
  return (
    <div className="space-y-5">
      <Header
        title="Master reports"
        detail="Tenant attendance detail with stable, spreadsheet-safe CSV export."
        action={<Button onClick={exportCsv}>Export all filtered rows</Button>}
      />
      <div className="flex items-center justify-between rounded-xl border bg-white p-4">
        <label className="text-sm font-semibold">
          Attendance status
          <select
            aria-label="Report status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="ml-2 h-10 rounded-lg border bg-white px-3"
          >
            <option value="all">All</option>
            <option value="complete">Complete</option>
            <option value="below_standard">Below standard</option>
            <option value="absent">Absent</option>
          </select>
        </label>
        <p className="text-sm text-muted-foreground">
          {rows.length} rows · generated {dateTime(new Date().toISOString())}
        </p>
      </div>
      {rows.length ? (
        <Card>
          <CardContent className="overflow-x-auto pt-6">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead>
                <tr className="border-b">
                  {[
                    "Employee",
                    "Date",
                    "Worked",
                    "Scheduled",
                    "Overtime",
                    "Status",
                  ].map((label) => (
                    <th className="p-3" key={label}>
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((item) => (
                  <tr className="border-b" key={item.summary_id}>
                    <td className="p-3 font-semibold">
                      {names.get(item.employee_id)}
                    </td>
                    <td className="p-3">{date(item.local_date)}</td>
                    <td className="p-3">{item.worked_mins}</td>
                    <td className="p-3">{item.scheduled_mins}</td>
                    <td className="p-3">{item.overtime_mins}</td>
                    <td className="p-3">
                      <Status value={item.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      ) : (
        <Empty
          title="No report rows"
          detail="Reset the status filter to include more attendance records."
        />
      )}
    </div>
  );
}
function Policies({ data, refresh, notify }) {
  const [modal, setModal] = useState(null);
  const [selectedPolicy, setSelectedPolicy] = useState(null);
  const [editingPolicy, setEditingPolicy] = useState(null);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [sort, setSort] = useState("leave_type");
  const [leaveType, setLeaveType] = useState({
    name: "",
    code: "",
    unit: "days",
    is_paid: true,
    color: "#2563eb",
    description: "",
  });
  const [mapping, setMapping] = useState({
    job_ids: [],
    leave_type_id: "",
    annual_allotment: 20,
    carry_over_limit: 5,
    reset_frequency: "annually",
    allow_negative: false,
    allow_partial_day: true,
    effective_from: new Date().toISOString().slice(0, 10),
  });
  const type = useCallback(
    (id) => data["leave-types"].find((x) => x.leave_type_id === id)?.name || id,
    [data["leave-types"]],
  );
  const job = useCallback(
    (id) => data["job-profiles"].find((x) => x.job_id === id)?.title || id,
    [data["job-profiles"]],
  );
  const activeJobs = data["job-profiles"].filter((item) => item.status === "active");
  const groupedPolicies = useMemo(
    () => groupLeavePolicies(data["job-leave-policies"]),
    [data["job-leave-policies"]],
  );
  const activePoliciesCount = useMemo(
    () => groupedPolicies.filter((item) => item.status === "active").length,
    [groupedPolicies],
  );
  const visiblePolicies = useMemo(
    () =>
      groupedPolicies
        .filter(
          (item) =>
            (status === "all" || item.status === status) &&
            `${type(item.leave_type_id)} ${item.job_ids.map(job).join(" ")}`
              .toLowerCase()
              .includes(query.trim().toLowerCase()),
        )
        .sort((left, right) => {
          if (sort === "jobs") {
            return (
              right.job_ids.length - left.job_ids.length ||
              type(left.leave_type_id).localeCompare(type(right.leave_type_id))
            );
          }
          if (sort === "allowance") {
            return (
              Number(right.annual_allotment || 0) - Number(left.annual_allotment || 0) ||
              type(left.leave_type_id).localeCompare(type(right.leave_type_id))
            );
          }
          return type(left.leave_type_id).localeCompare(type(right.leave_type_id));
        }),
    [groupedPolicies, status, query, sort, type, job],
  );
  const hasFilters = Boolean(query.trim()) || status !== "all" || sort !== "leave_type";
  const clearFilters = () => {
    setQuery("");
    setStatus("all");
    setSort("leave_type");
  };

  useEffect(() => {
    setMapping((value) => ({
      ...value,
      leave_type_id:
        value.leave_type_id || data["leave-types"][0]?.leave_type_id || "",
    }));
  }, [data["leave-types"].length]);
  const createType = async (e) => {
    e.preventDefault();
    try {
      await api.create("leave-types", {
        ...leaveType,
        description: leaveType.description || null,
        status: "active",
      });
      notify("Leave type created.");
      setModal(null);
      await refresh();
    } catch (error) {
      notify(error.message, "error");
    }
  };
  const openCreateMapping = () => {
    setEditingPolicy(null);
    setMapping({
      job_ids: [],
      leave_type_id: data["leave-types"].find((item) => item.status === "active")?.leave_type_id || "",
      annual_allotment: 20,
      carry_over_limit: 5,
      reset_frequency: "annually",
      allow_negative: false,
      allow_partial_day: true,
      effective_from: new Date().toISOString().slice(0, 10),
    });
    setModal("mapping");
  };
  const openEditMapping = (policy) => {
    setEditingPolicy(policy);
    setMapping({
      job_ids: policy.job_ids,
      leave_type_id: policy.leave_type_id,
      annual_allotment: policy.annual_allotment,
      carry_over_limit: policy.carry_over_limit,
      reset_frequency: policy.accrual_rule?.reset_frequency || "annually",
      allow_negative: policy.allow_negative,
      allow_partial_day: policy.allow_partial_day,
      effective_from: policy.effective_from,
    });
    setModal("mapping");
  };
  const closeMapping = () => {
    setModal(null);
    setEditingPolicy(null);
  };
  const toggleJob = (jobId) => {
    if (editingPolicy?.job_ids.includes(jobId)) return;
    setMapping((current) => ({
      ...current,
      job_ids: current.job_ids.includes(jobId)
        ? current.job_ids.filter((id) => id !== jobId)
        : [...current.job_ids, jobId],
    }));
  };
  const jobHasAnotherPolicy = (jobId) =>
    data["job-leave-policies"].some(
      (policy) =>
        policy.status === "active" &&
        policy.job_id === jobId &&
        policy.leave_type_id === mapping.leave_type_id &&
        (!policy.effective_to || policy.effective_to >= mapping.effective_from) &&
        (!editingPolicy?.effective_to || policy.effective_from <= editingPolicy.effective_to) &&
        !editingPolicy?.policies.some((item) => item.policy_id === policy.policy_id),
    );
  const saveMapping = async (e) => {
    e.preventDefault();
    if (!mapping.job_ids.length) {
      notify("Assign at least one job to this policy.", "error");
      return;
    }
    try {
      const values = {
        ...mapping,
        annual_allotment: Number(mapping.annual_allotment),
        carry_over_limit: Number(mapping.carry_over_limit),
      };
      delete values.reset_frequency;
      delete values.job_ids;
      const accrualRule = {
        ...(editingPolicy?.accrual_rule || { type: "monthly" }),
        reset_frequency: mapping.reset_frequency,
      };
      // shortcut: assignments use existing per-job endpoints; add a transactional batch endpoint if partial network failures become a problem.
      if (editingPolicy) {
        await Promise.all(
          editingPolicy.policies.map((policy) =>
            api.update("job-leave-policies", policy.policy_id, {
              ...policy,
              ...values,
              job_id: policy.job_id,
              accrual_rule: accrualRule,
            }),
          ),
        );
        const existingJobs = new Set(editingPolicy.job_ids);
        await Promise.all(
          mapping.job_ids
            .filter((jobId) => !existingJobs.has(jobId))
            .map((jobId) =>
              api.create("job-leave-policies", {
                ...values,
                job_id: jobId,
                accrual_rule: accrualRule,
                counting_rule: editingPolicy.counting_rule,
                request_window: editingPolicy.request_window,
                documentation_rule: editingPolicy.documentation_rule,
                effective_to: editingPolicy.effective_to,
                status: editingPolicy.status,
              }),
            ),
        );
        notify("Leave policy updated.");
      } else {
        await Promise.all(
          mapping.job_ids.map((jobId) =>
            api.create("job-leave-policies", {
              ...values,
              job_id: jobId,
              accrual_rule: accrualRule,
              counting_rule: { weekends: false, holidays: false },
              request_window: { min_days: 1, max_days: 365 },
              documentation_rule: {},
              effective_to: null,
              status: "active",
            }),
          ),
        );
        notify("Leave policy created.");
      }
      closeMapping();
      await refresh();
    } catch (error) {
      notify(error.message, "error");
    }
  };
  return (
    <div className="space-y-6 pb-8 sm:pb-0">
      <Header
        title="Leave policies"
        detail="Create each policy once, then assign the jobs that use it."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              className="h-9 px-3.5 text-xs sm:h-10 sm:px-4 sm:text-sm"
              onClick={() => setModal("type")}
            >
              New leave type
            </Button>
            <Button
              className="h-9 px-3.5 text-xs sm:h-10 sm:px-4 sm:text-sm"
              onClick={openCreateMapping}
            >
              New policy
            </Button>
          </div>
        }
      />

      <p className="text-sm text-[#A3A3A3] tabular-nums">
        {groupedPolicies.length} leave{" "}
        {groupedPolicies.length === 1 ? "policy" : "policies"} · {activePoliciesCount} active ·{" "}
        {activeJobs.length} active {activeJobs.length === 1 ? "job" : "jobs"}
      </p>

      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative w-full sm:w-96 lg:w-[28rem]">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A3A3A3]"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Search leave policies"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search leave type or assigned job…"
            className="h-9 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] pl-9 pr-3 text-sm text-white placeholder:text-[#A3A3A3] outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30 sm:h-10"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 sm:justify-end sm:gap-3">
          <div className="grid w-full grid-cols-2 gap-2.5 sm:flex sm:w-auto sm:items-center sm:gap-3">
            <select
              aria-label="Policy status filter"
              value={status}
              onChange={(event) => setStatus(event.target.value)}
              className="glass-select h-9 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-xs font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30 sm:h-10 sm:w-40 sm:text-sm"
            >
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>

            <select
              aria-label="Sort leave policies"
              value={sort}
              onChange={(event) => setSort(event.target.value)}
              className="glass-select h-9 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-xs font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30 sm:h-10 sm:w-44 sm:text-sm"
            >
              <option value="leave_type">Sort: Leave type</option>
              <option value="jobs">Sort: Assigned jobs</option>
              <option value="allowance">Sort: Allowance</option>
            </select>
          </div>

          {hasFilters ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-9 px-2.5 text-xs sm:h-10 sm:px-3 sm:text-sm"
              onClick={clearFilters}
            >
              Clear filters
            </Button>
          ) : null}
        </div>
      </div>

      {visiblePolicies.length ? (
        <>
          <div
            role="region"
            aria-label="Leave policies summary cards (mobile)"
            className="space-y-2.5 md:hidden"
          >
            {visiblePolicies.map((item) => {
              const leaveTypeInfo = data["leave-types"].find(
                (entry) => entry.leave_type_id === item.leave_type_id,
              );
              const unitSuffix = leaveTypeInfo?.unit === "hours" ? "hrs/yr" : "days/yr";
              return (
                <button
                  key={item.policy_id}
                  type="button"
                  onClick={() => setSelectedPolicy(item)}
                  className="flex w-full items-center justify-between gap-3 rounded-[12px] border border-[#262626] bg-[#121212] px-4 py-3.5 text-left transition-colors hover:border-[#363636] active:bg-[#171717] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-white">
                      {type(item.leave_type_id)}
                    </p>
                    <p className="mt-0.5 truncate text-xs tabular-nums text-[#A3A3A3]">
                      {item.job_ids.length} {item.job_ids.length === 1 ? "job" : "jobs"} ·{" "}
                      {formatLeaveAmount(item.annual_allotment)} {unitSuffix}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Status value={item.status} minimal />
                    <ChevronRight className="h-4 w-4 shrink-0 text-[#666666]" aria-hidden="true" />
                  </div>
                </button>
              );
            })}
          </div>

          <div className="hidden grid-cols-2 gap-4 md:grid">
            {visiblePolicies.map((item) => {
              const leaveTypeInfo = data["leave-types"].find(
                (entry) => entry.leave_type_id === item.leave_type_id,
              );
              return (
                <Card
                  key={item.policy_id}
                  className="flex min-w-0 flex-col justify-between transition-colors hover:border-[#363636]"
                >
                  <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0 pb-4">
                    <div className="min-w-0">
                      <CardTitle className="truncate text-base font-semibold tracking-tight text-white">
                        {type(item.leave_type_id)}
                      </CardTitle>
                      <CardDescription className="mt-1 text-xs text-[#A3A3A3]">
                        Assigned to {item.job_ids.length}{" "}
                        {item.job_ids.length === 1 ? "job" : "jobs"}
                        {leaveTypeInfo?.unit ? ` · Unit: ${human(leaveTypeInfo.unit)}` : ""}
                        {item.effective_from ? ` · Effective ${date(item.effective_from)}` : ""}
                      </CardDescription>
                    </div>
                    <div className="shrink-0 pt-0.5">
                      <Status value={item.status} />
                    </div>
                  </CardHeader>
                  <CardContent className="flex flex-1 flex-col justify-between gap-4 pt-0 text-sm">
                    <div className="space-y-4">
                      <div>
                        <p className="mb-2 text-[11px] font-medium text-[#8E8E8E]">Assigned jobs</p>
                        <div className="flex flex-wrap gap-2">
                          {item.job_ids.map((jobId) => (
                            <span
                              className="rounded-[6px] border border-[#2E2E2E] bg-[#181818] px-2.5 py-1 text-xs font-medium text-[#E5E5E5]"
                              key={jobId}
                            >
                              {job(jobId)}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-x-4 gap-y-4 border-y border-[#1F1F1F] py-4 sm:grid-cols-4">
                        <div>
                          <p className="text-[11px] font-medium text-[#8E8E8E]">Annual allowance</p>
                          <p className="mt-1 text-sm font-semibold tabular-nums text-white">
                            {formatLeaveAmount(item.annual_allotment)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] font-medium text-[#8E8E8E]">Carry-over limit</p>
                          <p className="mt-1 text-sm font-semibold tabular-nums text-white">
                            {formatLeaveAmount(item.carry_over_limit)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] font-medium text-[#8E8E8E]">Accrual</p>
                          <p className="mt-1 text-sm font-semibold text-white">
                            {human(item.accrual_rule?.type || "monthly")}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] font-medium text-[#8E8E8E]">Balance resets</p>
                          <p className="mt-1 text-sm font-semibold text-white">
                            {human(item.accrual_rule?.reset_frequency || "annually")}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <p className="text-xs text-[#A3A3A3]">
                        Negative balance:{" "}
                        <span className="font-medium text-[#E5E5E5]">
                          {item.allow_negative ? "Allowed" : "Not allowed"}
                        </span>
                        {" · "}Partial day:{" "}
                        <span className="font-medium text-[#E5E5E5]">
                          {item.allow_partial_day ? "Allowed" : "Not allowed"}
                        </span>
                      </p>
                      <Button variant="outline" size="sm" onClick={() => openEditMapping(item)}>
                        Edit policy
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </>
      ) : (
        <Empty
          title="No policies"
          detail="No active leave policies are configured."
        />
      )}

      {selectedPolicy ? (
        <Modal
          title={type(selectedPolicy.leave_type_id)}
          subtitle={(() => {
            const leaveTypeInfo = data["leave-types"].find(
              (entry) => entry.leave_type_id === selectedPolicy.leave_type_id,
            );
            return [
              `${selectedPolicy.job_ids.length} ${selectedPolicy.job_ids.length === 1 ? "job" : "jobs"}`,
              leaveTypeInfo?.unit ? human(leaveTypeInfo.unit) : null,
              selectedPolicy.effective_from ? `Effective ${date(selectedPolicy.effective_from)}` : null,
            ]
              .filter(Boolean)
              .join(" · ");
          })()}
          close={() => setSelectedPolicy(null)}
          maxWidth="max-w-md"
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-medium text-[#A3A3A3]">Status</span>
              <Status value={selectedPolicy.status} minimal />
            </div>

            <div className="border-t border-white/10 pt-3">
              <p className="mb-2 text-xs font-medium text-[#A3A3A3]">Assigned jobs</p>
              <div className="flex flex-wrap gap-1.5">
                {selectedPolicy.job_ids.map((jobId) => (
                  <span
                    className="rounded-[6px] border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs font-medium text-[#E5E5E5]"
                    key={jobId}
                  >
                    {job(jobId)}
                  </span>
                ))}
              </div>
            </div>

            <DetailList
              items={[
                {
                  label: "Annual allowance",
                  value: formatLeaveAmount(selectedPolicy.annual_allotment),
                  numeric: true,
                },
                {
                  label: "Carry-over limit",
                  value: formatLeaveAmount(selectedPolicy.carry_over_limit),
                  numeric: true,
                },
                {
                  label: "Accrual",
                  value: human(selectedPolicy.accrual_rule?.type || "monthly"),
                },
                {
                  label: "Balance resets",
                  value: human(selectedPolicy.accrual_rule?.reset_frequency || "annually"),
                },
                {
                  label: "Negative balance",
                  value: selectedPolicy.allow_negative ? "Allowed" : "Not allowed",
                },
                {
                  label: "Partial day",
                  value: selectedPolicy.allow_partial_day ? "Allowed" : "Not allowed",
                },
              ]}
            />

            <div className="grid grid-cols-2 gap-2.5 border-t border-white/10 pt-4 sm:flex sm:justify-end">
              <Button
                type="button"
                variant="outline"
                className="h-10 w-full sm:w-auto"
                onClick={() => {
                  const target = selectedPolicy;
                  setSelectedPolicy(null);
                  openEditMapping(target);
                }}
              >
                Edit policy
              </Button>
              <Button
                type="button"
                variant="secondary"
                className="h-10 w-full sm:w-auto"
                onClick={() => setSelectedPolicy(null)}
              >
                Close
              </Button>
            </div>
          </div>
        </Modal>
      ) : null}
      {modal === "type" && (
        <Modal title="Create leave type" close={() => setModal(null)} maxWidth="max-w-lg">
          <form className="space-y-5" onSubmit={createType}>
            <div className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="Name"
                  placeholder="e.g. Wellness Leave"
                  value={leaveType.name}
                  required
                  autoFocus
                  onChange={(v) => setLeaveType({ ...leaveType, name: v })}
                />
                <Field
                  label="Code"
                  placeholder="e.g. WELLNESS"
                  value={leaveType.code}
                  required
                  onChange={(v) => setLeaveType({ ...leaveType, code: v })}
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-semibold text-white">
                  Unit
                  <select
                    aria-label="Leave unit"
                    value={leaveType.unit}
                    onChange={(e) =>
                      setLeaveType({ ...leaveType, unit: e.target.value })
                    }
                    className="glass-select mt-2 h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
                  >
                    <option value="days">Days</option>
                    <option value="hours">Hours</option>
                  </select>
                </label>
                <Field
                  label="Color"
                  type="color"
                  value={leaveType.color}
                  onChange={(v) => setLeaveType({ ...leaveType, color: v })}
                />
              </div>
              <Field
                label="Description"
                placeholder="Optional policy description"
                value={leaveType.description}
                onChange={(v) => setLeaveType({ ...leaveType, description: v })}
              />
              <label className="inline-flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-[#E5E5E5] transition-colors hover:border-[#454545]">
                <input
                  type="checkbox"
                  checked={leaveType.is_paid}
                  onChange={(e) =>
                    setLeaveType({ ...leaveType, is_paid: e.target.checked })
                  }
                  className="h-4 w-4 rounded border-[#454545] bg-[#121212] accent-[#FACC15]"
                />
                <span>Paid leave</span>
              </label>
            </div>
            <div className="flex items-center justify-end gap-3 border-t border-white/10 pt-5">
              <ModalCancelButton onClick={() => setModal(null)}>
                Cancel
              </ModalCancelButton>
              <Button type="submit">Create leave type</Button>
            </div>
          </form>
        </Modal>
      )}
      {modal === "mapping" && (
        <Modal
          title={editingPolicy ? "Edit leave policy" : "Create leave policy"}
          close={closeMapping}
          maxWidth="max-w-3xl"
        >
          <form className="space-y-5" onSubmit={saveMapping}>
            <div className="grid gap-4 sm:grid-cols-3">
              <label className="block text-sm font-semibold text-white">
                Leave type
                <select
                  aria-label="Policy leave type"
                  value={mapping.leave_type_id}
                  disabled={Boolean(editingPolicy)}
                  onChange={(e) =>
                    setMapping({ ...mapping, leave_type_id: e.target.value })
                  }
                  className="glass-select mt-2 h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
                >
                  {data["leave-types"]
                    .filter((item) => item.status === "active")
                    .map((item) => (
                      <option key={item.leave_type_id} value={item.leave_type_id}>
                        {item.name}
                      </option>
                    ))}
                </select>
              </label>

              <label className="block text-sm font-semibold text-white">
                Balance resets
                <select
                  aria-label="Balance reset frequency"
                  value={mapping.reset_frequency}
                  onChange={(e) =>
                    setMapping({ ...mapping, reset_frequency: e.target.value })
                  }
                  className="glass-select mt-2 h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
                >
                  <option value="annually">Annually</option>
                  <option
                    value="monthly"
                    disabled={Boolean(editingPolicy && editingPolicy.accrual_rule?.type !== "monthly")}
                  >
                    Monthly
                  </option>
                </select>
              </label>

              <Field
                label="Effective from"
                type="date"
                value={mapping.effective_from}
                required
                onChange={(v) => setMapping({ ...mapping, effective_from: v })}
              />
            </div>

            <div className="grid gap-5 md:grid-cols-12">
              <fieldset className="min-w-0 md:col-span-6">
                <legend className="text-sm font-semibold text-white">Assigned jobs</legend>
                <div className="dialog-scroll mt-2 max-h-48 divide-y divide-[#242424] overflow-y-auto rounded-[8px] border border-[#2E2E2E] bg-[#161616]">
                  {activeJobs.map((item) => {
                    const alreadyAssigned = Boolean(editingPolicy?.job_ids.includes(item.job_id));
                    const unavailable = jobHasAnotherPolicy(item.job_id);
                    return (
                      <label
                        className={`flex min-h-11 items-center gap-2.5 px-3 py-2 text-sm ${unavailable ? "text-[#737373]" : "text-[#E5E5E5]"}`}
                        key={item.job_id}
                      >
                        <input
                          type="checkbox"
                          aria-label={`Assign ${item.title}`}
                          checked={mapping.job_ids.includes(item.job_id)}
                          disabled={alreadyAssigned || unavailable}
                          onChange={() => toggleJob(item.job_id)}
                          className="h-4 w-4 shrink-0 rounded border-[#454545] bg-[#121212] accent-[#FACC15]"
                        />
                        <span className="min-w-0 flex-1 truncate font-medium">{item.title}</span>
                        {alreadyAssigned ? (
                          <span className="shrink-0 text-xs text-[#A3A3A3]">Assigned</span>
                        ) : unavailable ? (
                          <span className="shrink-0 text-xs text-[#8E8E8E]">In use</span>
                        ) : null}
                      </label>
                    );
                  })}
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[#A3A3A3]">
                  Existing assignments stay in place so current employee eligibility is preserved.
                </p>
              </fieldset>

              <div className="min-w-0 space-y-4 md:col-span-6">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field
                    label="Annual allowance"
                    type="number"
                    min="0"
                    step="0.01"
                    value={mapping.annual_allotment}
                    onChange={(v) =>
                      setMapping({ ...mapping, annual_allotment: v })
                    }
                  />
                  <Field
                    label="Carry-over limit"
                    type="number"
                    min="0"
                    step="0.01"
                    value={mapping.carry_over_limit}
                    disabled={mapping.reset_frequency === "monthly"}
                    helperText={
                      mapping.reset_frequency === "monthly"
                        ? "Disabled on monthly reset."
                        : "Max unused leave carried over."
                    }
                    onChange={(v) =>
                      setMapping({ ...mapping, carry_over_limit: v })
                    }
                  />
                </div>

                <div className="rounded-[8px] border border-[#262626] bg-[#161616] px-4 py-3 text-sm text-[#D4D4D4]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      {(editingPolicy?.accrual_rule?.type || "monthly") === "monthly" ? (
                        <>
                          Monthly credit:{" "}
                          <b className="tabular-nums text-white">
                            {formatLeaveAmount(Number(mapping.annual_allotment) / 12)}
                          </b>
                        </>
                      ) : (
                        <>
                          Accrual schedule: <b className="text-white">Annual</b>
                        </>
                      )}
                    </span>
                    <span className="text-xs text-[#8E8E8E]">
                      {mapping.reset_frequency === "monthly"
                        ? "Expires unused leave monthly"
                        : "Carries up to limit annually"}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-3">
                  <label className="inline-flex h-10 flex-1 cursor-pointer items-center gap-2 rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-xs font-medium text-[#E5E5E5] transition-colors hover:border-[#454545] whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={mapping.allow_negative}
                      onChange={(e) =>
                        setMapping({ ...mapping, allow_negative: e.target.checked })
                      }
                      className="h-4 w-4 shrink-0 rounded border-[#454545] bg-[#121212] accent-[#FACC15]"
                    />
                    <span>Allow negative balance</span>
                  </label>
                  <label className="inline-flex h-10 flex-1 cursor-pointer items-center gap-2 rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-xs font-medium text-[#E5E5E5] transition-colors hover:border-[#454545] whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={mapping.allow_partial_day}
                      onChange={(e) =>
                        setMapping({
                          ...mapping,
                          allow_partial_day: e.target.checked,
                        })
                      }
                      className="h-4 w-4 shrink-0 rounded border-[#454545] bg-[#121212] accent-[#FACC15]"
                    />
                    <span>Allow partial days</span>
                  </label>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 border-t border-white/10 pt-5">
              <ModalCancelButton onClick={closeMapping}>Cancel</ModalCancelButton>
              <Button type="submit">{editingPolicy ? "Save policy" : "Create policy"}</Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
function LegacyAuditTable({ data, notify }) {
  const [query, setQuery] = useState("");
  const [action, setAction] = useState("all");
  const [target, setTarget] = useState("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const actions = [...new Set(data["audit-events"].map((item) => item.action))].sort();
  const targets = [...new Set(data["audit-events"].map((item) => item.target_type))].sort();
  const rows = data["audit-events"].filter((item) => (action === "all" || item.action === action) && (target === "all" || item.target_type === target) && `${item.action} ${item.target_type} ${item.target_id} ${item.reason || ""}`.toLowerCase().includes(query.toLowerCase())).sort((a, b) => String(b.occurred_at).localeCompare(String(a.occurred_at)));
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const visible = rows.slice((page - 1) * pageSize, page * pageSize);
  const exportCsv = async () => { try { const result = await api.downloadCsv(`/audit-events/export.csv?${new URLSearchParams({ q: query, action: action === "all" ? "" : action, target_type: target === "all" ? "" : target })}`); const link = document.createElement("a"); link.href = URL.createObjectURL(result.blob); link.download = result.filename; link.click(); URL.revokeObjectURL(link.href); notify("Audit CSV exported."); } catch (error) { notify(error.message, "error"); } };
  return <div className="space-y-5"><Header title="Audit events" detail="Immutable tenant activity with filtered CSV export." action={<Button onClick={exportCsv}>Export CSV</Button>} /><FilterToolbar query={query} onQuery={(value) => { setQuery(value); setPage(1); }} filters={[{ label: "Action", value: action, onChange: (value) => { setAction(value); setPage(1); }, options: [{ value: "all", label: "All actions" }, ...actions.map((value) => ({ value, label: human(value) }))] }, { label: "Target", value: target, onChange: (value) => { setTarget(value); setPage(1); }, options: [{ value: "all", label: "All targets" }, ...targets.map((value) => ({ value, label: human(value) }))] }]} onClear={() => { setQuery(""); setAction("all"); setTarget("all"); setPage(1); }} />{visible.length ? <Card><CardContent className="overflow-x-auto p-0"><table className="w-full min-w-[800px] text-left text-sm"><thead><tr className="border-b">{["Time", "Action", "Target", "Reason"].map((label) => <th className="p-4" key={label}>{label}</th>)}</tr></thead><tbody>{visible.map((item) => <tr className="border-b last:border-0" key={item.event_id}><td className="p-4">{dateTime(item.occurred_at)}</td><td className="p-4 font-semibold">{human(item.action)}</td><td className="p-4">{item.target_type} · {item.target_id}</td><td className="p-4">{item.reason || "—"}</td></tr>)}</tbody></table><Pagination page={page} pageCount={pageCount} pageSize={pageSize} total={rows.length} onPage={setPage} onPageSize={(value) => { setPageSize(value); setPage(1); }} /></CardContent></Card> : <Empty title="No audit activity matches" detail="Clear the filters to see more tenant activity." />}</div>;
}

function Audit({ data, notify }) {
  const defaults = { query: "", action: "all", target: "all", actor: "all", from: "", to: "", sort: "newest", page: "1", pageSize: "25" };
  const [view, setView, resetView] = useDataViewState("audit", defaults);
  const { query, action, target, actor, from, to, sort } = view;
  const page = Number(view.page) || 1;
  const pageSize = Number(view.pageSize) || 25;
  const debouncedQuery = useDebouncedValue(query);
  const [result, setResult] = useState({ items: [], total: 0, page_count: 1, facets: { actions: [], targets: [], actors: [] } });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [dateModalOpen, setDateModalOpen] = useState(false);
  const [filterModalOpen, setFilterModalOpen] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [draftDates, setDraftDates] = useState({ from: "", to: "" });
  const [draftFilters, setDraftFilters] = useState({ action: "all", target: "all", actor: "all", sort: "newest" });

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    api
      .auditEvents({
        q: debouncedQuery,
        actor_user_id: actor === "all" ? "" : actor,
        action: action === "all" ? "" : action,
        target_type: target === "all" ? "" : target,
        from,
        to,
        direction: sort === "oldest" ? "asc" : "desc",
        page,
        page_size: pageSize,
      })
      .then((next) => {
        if (cancelled) return;
        setResult(next);
        if (next.total && page > next.page_count) setView({ page: String(next.page_count) });
      })
      .catch((failure) => {
        if (!cancelled) setError(failure.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [debouncedQuery, actor, action, target, from, to, sort, page, pageSize, retry]);

  const { items: visible, total, page_count: pageCount, facets } = result;
  const auditTime = (value) =>
    new Intl.DateTimeFormat("en", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: data.tenants[0]?.timezone || "UTC",
    }).format(new Date(value));
  const setFilter = (key, value) => setView({ [key]: value, page: "1" });
  const activeDropdownCount =
    (action !== "all" ? 1 : 0) +
    (target !== "all" ? 1 : 0) +
    (actor !== "all" ? 1 : 0) +
    (sort !== "newest" ? 1 : 0);
  const hasDateRange = Boolean(from || to);
  const hasFilters =
    Boolean(query.trim()) ||
    activeDropdownCount > 0 ||
    hasDateRange;

  const openDateModal = () => {
    setDraftDates({ from: from || "", to: to || "" });
    setDateModalOpen(true);
  };
  const applyDateModal = (event) => {
    event?.preventDefault();
    setView({ from: draftDates.from, to: draftDates.to, page: "1" });
    setDateModalOpen(false);
  };
  const openFilterModal = () => {
    setDraftFilters({ action, target, actor, sort });
    setFilterModalOpen(true);
  };
  const applyFilterModal = (event) => {
    event?.preventDefault();
    setView({ ...draftFilters, page: "1" });
    setFilterModalOpen(false);
  };

  const exportCsv = async () => {
    try {
      const exported = await api.downloadCsv(
        `/audit-events/export.csv?${new URLSearchParams({
          q: query,
          actor_user_id: actor === "all" ? "" : actor,
          action: action === "all" ? "" : action,
          target_type: target === "all" ? "" : target,
          from,
          to,
          direction: sort === "oldest" ? "asc" : "desc",
        })}`,
      );
      const link = document.createElement("a");
      link.href = URL.createObjectURL(exported.blob);
      link.download = exported.filename;
      link.click();
      URL.revokeObjectURL(link.href);
      notify("Audit CSV exported.");
    } catch (failure) {
      notify(failure.message, "error");
    }
  };

  const selectClass =
    "glass-select h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30";
  const dateInputClass =
    "h-10 rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30";

  return (
    <div className="space-y-6 pb-8 sm:pb-0">
      <Header
        title="Audit events"
        detail="Immutable tenant activity with filtered CSV export. Times use the organization timezone."
        action={
          <Button
            onClick={exportCsv}
            disabled={loading || Boolean(error) || query !== debouncedQuery}
            className="h-9 px-3.5 text-xs sm:h-10 sm:px-4 sm:text-sm"
          >
            Export all filtered events
          </Button>
        }
      />

      <p className="text-sm text-[#A3A3A3] tabular-nums">
        {loading
          ? "Loading audit events…"
          : `${formatCount(total, "matching event", "matching events")} · ${
              sort === "oldest" ? "Oldest first" : "Newest first"
            }${from || to ? ` · ${from || "Start"} to ${to || "Today"}` : ""}`}
      </p>

      <div className="space-y-2.5 sm:space-y-3">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative w-full sm:w-96 lg:w-[28rem]">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A3A3A3]"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Search audit events"
              value={query}
              onChange={(event) => setFilter("query", event.target.value)}
              placeholder="Search actor, action, target, or reason…"
              className="h-9 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] pl-9 pr-3 text-sm text-white placeholder:text-[#A3A3A3] outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30 sm:h-10"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:hidden">
            <button
              type="button"
              onClick={openDateModal}
              aria-label="Open date range filter"
              className={`flex h-9 w-full items-center justify-between gap-2 rounded-[8px] border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                hasDateRange
                  ? "border-accent/50 bg-[#202020] text-accent"
                  : "border-[#2E2E2E] bg-[#161616] text-[#E5E5E5]"
              }`}
            >
              <span className="inline-flex min-w-0 items-center gap-2">
                <CalendarDays className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {hasDateRange ? `${from || "Start"} – ${to || "Today"}` : "Date range"}
                </span>
              </span>
            </button>

            <button
              type="button"
              onClick={openFilterModal}
              aria-label="Open audit filters"
              className={`flex h-9 w-full items-center justify-between gap-2 rounded-[8px] border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                activeDropdownCount > 0
                  ? "border-accent/50 bg-[#202020] text-accent"
                  : "border-[#2E2E2E] bg-[#161616] text-[#E5E5E5]"
              }`}
            >
              <span className="inline-flex min-w-0 items-center gap-2">
                <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  Filters{activeDropdownCount > 0 ? ` (${activeDropdownCount})` : ""}
                </span>
              </span>
            </button>

            {hasFilters ? (
              <div className="col-span-2 flex justify-end">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-8 px-2.5 text-xs"
                  onClick={() => resetView()}
                >
                  Clear filters
                </Button>
              </div>
            ) : null}
          </div>

          <div className="hidden flex-wrap items-center gap-2.5 sm:flex lg:justify-end">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#A3A3A3]">
              <span>From</span>
              <input
                aria-label="Audit from"
                type="date"
                value={from}
                onChange={(event) => setFilter("from", event.target.value)}
                className={dateInputClass}
              />
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#A3A3A3]">
              <span>To</span>
              <input
                aria-label="Audit to"
                type="date"
                value={to}
                min={from || undefined}
                onChange={(event) => setFilter("to", event.target.value)}
                className={dateInputClass}
              />
            </label>
            {hasFilters ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-10 shrink-0"
                onClick={() => resetView()}
              >
                Clear filters
              </Button>
            ) : null}
          </div>
        </div>

        <div className="hidden grid-cols-2 gap-2.5 sm:grid lg:grid-cols-4">
          <select
            aria-label="Filter by audit action"
            value={action}
            onChange={(event) => setFilter("action", event.target.value)}
            className={selectClass}
          >
            <option value="all">All actions</option>
            {facets.actions.map((value) => (
              <option value={value} key={value}>
                {human(value)}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by audit target"
            value={target}
            onChange={(event) => setFilter("target", event.target.value)}
            className={selectClass}
          >
            <option value="all">All targets</option>
            {facets.targets.map((value) => (
              <option value={value} key={value}>
                {human(value)}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by audit actor"
            value={actor}
            onChange={(event) => setFilter("actor", event.target.value)}
            className={selectClass}
          >
            <option value="all">All actors</option>
            {facets.actors.map(([value, label]) => (
              <option value={value} key={value}>
                {label}
              </option>
            ))}
          </select>

          <select
            aria-label="Sort audit events"
            value={sort}
            onChange={(event) => setFilter("sort", event.target.value)}
            className={selectClass}
          >
            <option value="newest">Sort: Newest first</option>
            <option value="oldest">Sort: Oldest first</option>
          </select>
        </div>
      </div>

      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorState message={error} retry={() => setRetry((value) => value + 1)} />
      ) : visible.length ? (
        <>
          <div
            role="region"
            aria-label="Audit events summary (mobile)"
            className="border-t border-[#262626] md:hidden"
          >
            <div className="divide-y divide-[#1F1F1F]">
              {visible.map((item) => (
                <button
                  key={item.event_id}
                  type="button"
                  onClick={() => setSelectedEvent(item)}
                  className="flex w-full items-center justify-between gap-3 py-3.5 text-left transition-colors active:bg-white/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-white">
                      {human(item.action)}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-[#A3A3A3]">
                      {item.actor || "System"} · {human(item.target_type)}
                      {item.target_name ? ` · ${item.target_name}` : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <time className="whitespace-nowrap text-[11px] tabular-nums text-[#D4D4D4]">
                      {auditTime(item.occurred_at)}
                    </time>
                    <ChevronRight className="h-4 w-4 shrink-0 text-[#666666]" aria-hidden="true" />
                  </div>
                </button>
              ))}
            </div>
            <Pagination
              cardlessOnMobile
              page={page}
              pageCount={pageCount}
              pageSize={pageSize}
              total={total}
              onPage={(value) => setView({ page: String(value) })}
              onPageSize={(value) => setView({ pageSize: String(value), page: "1" })}
            />
          </div>

          <div
            tabIndex={0}
            role="region"
            aria-label="Audit events list"
            className="hidden overflow-hidden rounded-[12px] border border-[#262626] bg-[#121212] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent md:block"
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#242424] bg-[#171717] text-xs font-semibold text-[#B3B3B3]">
                    <th scope="col" className="px-5 py-3.5 font-semibold whitespace-nowrap">
                      Time
                    </th>
                    <th scope="col" className="px-5 py-3.5 font-semibold whitespace-nowrap">
                      Actor
                    </th>
                    <th scope="col" className="px-5 py-3.5 font-semibold whitespace-nowrap">
                      Action
                    </th>
                    <th scope="col" className="px-5 py-3.5 font-semibold whitespace-nowrap">
                      Target
                    </th>
                    <th scope="col" className="px-5 py-3.5 font-semibold whitespace-nowrap">
                      Reason
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1F1F1F]">
                  {visible.map((item) => (
                    <tr
                      key={item.event_id}
                      className="transition-colors hover:bg-[#171717]"
                    >
                      <td className="px-5 py-4 whitespace-nowrap tabular-nums text-[#D4D4D4]">
                        {auditTime(item.occurred_at)}
                      </td>
                      <td className="px-5 py-4 font-semibold text-white whitespace-nowrap">
                        {item.actor || "System"}
                      </td>
                      <td className="px-5 py-4 font-medium text-[#F5F5F5] whitespace-nowrap">
                        {human(item.action)}
                      </td>
                      <td className="px-5 py-4 whitespace-nowrap">
                        <span className="text-[#9E9E9E]">{human(item.target_type)}</span>
                        <span className="mx-1.5 text-[#666666]" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-[#E5E5E5]">{item.target_name || "—"}</span>
                      </td>
                      <td className="px-5 py-4 max-w-[22rem] leading-relaxed text-[#B3B3B3]">
                        {item.reason || "—"}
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
              total={total}
              onPage={(value) => setView({ page: String(value) })}
              onPageSize={(value) => setView({ pageSize: String(value), page: "1" })}
            />
          </div>
        </>
      ) : (
        <Empty
          title="No audit activity matches"
          detail="Clear a filter or broaden the date range."
        />
      )}

      {dateModalOpen ? (
        <Modal
          title="Date range"
          subtitle="Filter audit events by organization date"
          close={() => setDateModalOpen(false)}
          maxWidth="max-w-md"
        >
          <form onSubmit={applyDateModal} className="space-y-4">
            <Field
              label="From date"
              type="date"
              value={draftDates.from}
              onChange={(value) =>
                setDraftDates((current) => ({
                  from: value,
                  to: current.to && value && current.to < value ? value : current.to,
                }))
              }
            />
            <Field
              label="To date"
              type="date"
              min={draftDates.from || undefined}
              value={draftDates.to}
              onChange={(value) => setDraftDates((current) => ({ ...current, to: value }))}
            />
            <div className="flex flex-col gap-2.5 border-t border-white/10 pt-4 sm:flex-row sm:justify-end">
              <Button type="submit" className="h-10 w-full sm:w-auto">
                Apply
              </Button>
              <div className="grid grid-cols-2 gap-2.5 sm:flex">
                <Button
                  type="button"
                  variant="outline"
                  className="h-10 w-full sm:w-auto"
                  onClick={() => {
                    setDraftDates({ from: "", to: "" });
                    setView({ from: "", to: "", page: "1" });
                    setDateModalOpen(false);
                  }}
                >
                  Clear dates
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  className="h-10 w-full sm:w-auto"
                  onClick={() => setDateModalOpen(false)}
                >
                  Cancel
                </Button>
              </div>
            </div>
          </form>
        </Modal>
      ) : null}

      {filterModalOpen ? (
        <Modal
          title="Filter audit events"
          subtitle="Filter by action, target, actor, or sort order"
          close={() => setFilterModalOpen(false)}
          maxWidth="max-w-md"
        >
          <form onSubmit={applyFilterModal} className="space-y-4">
            <label className="block text-sm font-semibold text-white">
              Action
              <select
                aria-label="Modal audit action"
                value={draftFilters.action}
                onChange={(event) =>
                  setDraftFilters((current) => ({ ...current, action: event.target.value }))
                }
                className={`${selectClass} mt-2`}
              >
                <option value="all">All actions</option>
                {facets.actions.map((value) => (
                  <option value={value} key={value}>
                    {human(value)}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-sm font-semibold text-white">
              Target
              <select
                aria-label="Modal audit target"
                value={draftFilters.target}
                onChange={(event) =>
                  setDraftFilters((current) => ({ ...current, target: event.target.value }))
                }
                className={`${selectClass} mt-2`}
              >
                <option value="all">All targets</option>
                {facets.targets.map((value) => (
                  <option value={value} key={value}>
                    {human(value)}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-sm font-semibold text-white">
              Actor
              <select
                aria-label="Modal audit actor"
                value={draftFilters.actor}
                onChange={(event) =>
                  setDraftFilters((current) => ({ ...current, actor: event.target.value }))
                }
                className={`${selectClass} mt-2`}
              >
                <option value="all">All actors</option>
                {facets.actors.map(([value, label]) => (
                  <option value={value} key={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-sm font-semibold text-white">
              Sort order
              <select
                aria-label="Modal sort audit events"
                value={draftFilters.sort}
                onChange={(event) =>
                  setDraftFilters((current) => ({ ...current, sort: event.target.value }))
                }
                className={`${selectClass} mt-2`}
              >
                <option value="newest">Sort: Newest first</option>
                <option value="oldest">Sort: Oldest first</option>
              </select>
            </label>

            <div className="flex flex-col gap-2.5 border-t border-white/10 pt-4 sm:flex-row sm:justify-end">
              <Button type="submit" className="h-10 w-full sm:w-auto">
                Apply
              </Button>
              <div className="grid grid-cols-2 gap-2.5 sm:flex">
                <Button
                  type="button"
                  variant="outline"
                  className="h-10 w-full sm:w-auto"
                  onClick={() => {
                    const clean = { action: "all", target: "all", actor: "all", sort: "newest" };
                    setDraftFilters(clean);
                    setView({ ...clean, page: "1" });
                    setFilterModalOpen(false);
                  }}
                >
                  Reset
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  className="h-10 w-full sm:w-auto"
                  onClick={() => setFilterModalOpen(false)}
                >
                  Cancel
                </Button>
              </div>
            </div>
          </form>
        </Modal>
      ) : null}

      {selectedEvent ? (
        <Modal
          title={human(selectedEvent.action)}
          subtitle={auditTime(selectedEvent.occurred_at)}
          close={() => setSelectedEvent(null)}
          maxWidth="max-w-md"
        >
          <div className="space-y-4">
            <DetailList
              items={[
                { label: "Actor", value: selectedEvent.actor || "System" },
                { label: "Target type", value: human(selectedEvent.target_type) },
                { label: "Target", value: selectedEvent.target_name || "—" },
                { label: "Reason", value: selectedEvent.reason || "—", stack: true },
              ]}
            />

            <div className="border-t border-white/10 pt-4">
              <Button
                type="button"
                variant="secondary"
                className="h-10 w-full"
                onClick={() => setSelectedEvent(null)}
              >
                Close
              </Button>
            </div>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

function VeryLegacyAudit({ data }) {
  return (
    <div className="space-y-5">
      <Header
        title="Audit events"
        detail="Immutable administrative and workflow activity."
      />
      <Card>
        <CardContent className="pt-6">
          {data["audit-events"].length ? (
            <div className="divide-y">
              {data["audit-events"].map((item) => (
                <div className="py-4" key={item.event_id}>
                  <div className="flex justify-between gap-3">
                    <b>{human(item.action)}</b>
                    <time className="text-xs text-muted-foreground">
                      {dateTime(item.occurred_at)}
                    </time>
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {item.target_type} · {item.target_id}
                    {item.reason ? ` · ${item.reason}` : ""}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <Empty
              title="No audit activity"
              detail="Workflow and administrative changes will appear here."
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function OrganizationOverview({ data, onNavigate }) {
  const [auditState, setAuditState] = useState({ total: null, items: [], loading: true });
  const tenantId = data.tenants[0]?.tenant_id;
  const timeZone = data.tenants[0]?.timezone || "UTC";

  useEffect(() => {
    let active = true;
    setAuditState({ total: null, items: [], loading: true });
    api
      .auditEvents({ page_size: 5, direction: "desc" })
      .then((result) => {
        if (!active) return;
        setAuditState({
          total: result.total ?? (result.items || []).length,
          items: result.items || [],
          loading: false,
        });
      })
      .catch(() => {
        if (!active) return;
        setAuditState({ total: null, items: [], loading: false });
      });
    return () => {
      active = false;
    };
  }, [tenantId]);

  const activeEmployees = useMemo(
    () =>
      (data.employees || [])
        .filter((item) => item.status === "active")
        .sort((left, right) => String(left.name || "").localeCompare(String(right.name || ""))),
    [data.employees],
  );
  const departmentsById = useMemo(
    () => new Map((data.departments || []).map((item) => [item.department_id, item.name])),
    [data.departments],
  );
  const jobsById = useMemo(
    () => new Map((data["job-profiles"] || []).map((item) => [item.job_id, item])),
    [data["job-profiles"]],
  );
  const employeesById = useMemo(
    () => new Map((data.employees || []).map((item) => [item.employee_id, item])),
    [data.employees],
  );
  const leaveTypesById = useMemo(
    () => new Map((data["leave-types"] || []).map((item) => [item.leave_type_id, item.name])),
    [data["leave-types"]],
  );

  const headcountByJob = useMemo(() => {
    const counts = new Map();
    for (const emp of activeEmployees) {
      counts.set(emp.job_id, (counts.get(emp.job_id) || 0) + 1);
    }
    return counts;
  }, [activeEmployees]);

  const jobProfiles = useMemo(
    () =>
      [...(data["job-profiles"] || [])].sort(
        (left, right) =>
          (headcountByJob.get(right.job_id) || 0) - (headcountByJob.get(left.job_id) || 0) ||
          String(left.title || "").localeCompare(String(right.title || "")),
      ),
    [data["job-profiles"], headcountByJob],
  );

  const leaveRequests = useMemo(() => {
    const rank = { pending: 0, approved: 1, rejected: 2, cancelled: 3, withdrawn: 4, draft: 5 };
    return [...(data["leave-requests"] || [])].sort(
      (left, right) =>
        (rank[left.status] ?? 9) - (rank[right.status] ?? 9) ||
        String(right.start_date || "").localeCompare(String(left.start_date || "")),
    );
  }, [data["leave-requests"]]);

  const auditTimestamp = (value) => {
    if (!value) return "—";
    try {
      return new Intl.DateTimeFormat("en", {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
        timeZone,
      }).format(new Date(value));
    } catch {
      return date(value);
    }
  };

  return (
    <div className="space-y-6 pb-8 sm:pb-0">
      <Header
        title="Organization overview"
        detail="Tenant administration, workforce visibility, and policy health."
      />

      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
        <Metric value={activeEmployees.length} label="Active employees" />
        <Metric value={jobProfiles.length} label="Job profiles" />
        <Metric value={leaveRequests.length} label="Leave requests" />
        <Metric value={auditState.total ?? "—"} label="Audit events" />
      </div>

      <div className="grid items-stretch gap-6 lg:grid-cols-12">
        <section
          aria-labelledby="org-active-employees-title"
          className="flex h-full min-w-0 flex-col space-y-3 lg:col-span-7"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-baseline gap-2">
              <h2 id="org-active-employees-title" className="text-base font-semibold text-white">
                Active employees
              </h2>
              <span className="text-xs font-medium tabular-nums text-[#A3A3A3]">
                {activeEmployees.length}
              </span>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              aria-label="View all active employees"
              onClick={() => onNavigate("directory")}
            >
              View all
            </Button>
          </div>
          {activeEmployees.length ? (
            <div className="flex-1 divide-y divide-[#1F1F1F] border-t border-[#262626] md:rounded-[12px] md:border md:bg-[#121212]">
              {activeEmployees.slice(0, 5).map((emp) => {
                const departmentName = departmentsById.get(emp.department_id) || "Unassigned";
                const jobTitle = jobsById.get(emp.job_id)?.title || "Role unassigned";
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
                          {emp.employee_number} · {departmentName}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <span className="hidden text-xs text-[#D4D4D4] sm:inline">{jobTitle}</span>
                      <Status value={emp.status} minimal />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-1 items-center justify-center border-t border-[#262626] px-0 py-8 text-sm text-[#8E8E8E] md:rounded-[12px] md:border md:bg-[#121212] md:px-4 md:py-10">
              No active employees found.
            </div>
          )}
        </section>

        <section
          aria-labelledby="org-job-profiles-title"
          className="flex h-full min-w-0 flex-col space-y-3 lg:col-span-5"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-baseline gap-2">
              <h2 id="org-job-profiles-title" className="text-base font-semibold text-white">
                Job profiles
              </h2>
              <span className="text-xs font-medium tabular-nums text-[#A3A3A3]">
                {jobProfiles.length}
              </span>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              aria-label="View all job profiles"
              onClick={() => onNavigate("jobs")}
            >
              View all
            </Button>
          </div>
          {jobProfiles.length ? (
            <div className="flex-1 divide-y divide-[#1F1F1F] border-t border-[#262626] md:rounded-[12px] md:border md:bg-[#121212]">
              {jobProfiles.slice(0, 5).map((job) => {
                const departmentName = departmentsById.get(job.department_id) || "General";
                const weeklyHours = Math.round(Number(job.standard_weekly_mins || 0) / 60);
                const assignedCount = headcountByJob.get(job.job_id) || 0;
                return (
                  <div
                    key={job.job_id}
                    className="flex items-start justify-between gap-3 px-0 py-3.5 md:px-4 md:py-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-white">{job.title}</p>
                      <p className="mt-0.5 truncate text-xs text-[#A3A3A3] tabular-nums">
                        {departmentName} · {weeklyHours}h/wk ·{" "}
                        {job.is_ot_eligible ? "OT eligible" : "Standard"}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-3 pt-0.5">
                      <span className="text-xs tabular-nums text-[#D4D4D4]">
                        {assignedCount} {assignedCount === 1 ? "person" : "people"}
                      </span>
                      <Status value={job.status || "active"} minimal />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-1 items-center justify-center border-t border-[#262626] px-0 py-8 text-sm text-[#8E8E8E] md:rounded-[12px] md:border md:bg-[#121212] md:px-4 md:py-10">
              No job profiles configured.
            </div>
          )}
        </section>

        <section
          aria-labelledby="org-leave-requests-title"
          className="flex h-full min-w-0 flex-col space-y-3 lg:col-span-5"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-baseline gap-2">
              <h2 id="org-leave-requests-title" className="text-base font-semibold text-white">
                Leave requests
              </h2>
              <span className="text-xs font-medium tabular-nums text-[#A3A3A3]">
                {leaveRequests.length}
              </span>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              aria-label="View all leave requests"
              onClick={() => onNavigate("approvals")}
            >
              View all
            </Button>
          </div>
          {leaveRequests.length ? (
            <div className="flex-1 divide-y divide-[#1F1F1F] border-t border-[#262626] md:rounded-[12px] md:border md:bg-[#121212]">
              {leaveRequests.slice(0, 5).map((item) => {
                const employeeName =
                  employeesById.get(item.employee_id)?.name || item.name || "Employee";
                const leaveLabel = leaveTypesById.get(item.leave_type_id) || "Leave";
                const durationDays =
                  item.chargeable_amount ??
                  chargeableDays(item.start_date, item.end_date, data.holidays || []);
                return (
                  <div
                    key={item.request_id}
                    className="flex items-start justify-between gap-3 px-0 py-3.5 md:items-center md:px-4 md:py-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <p className="truncate text-sm font-semibold text-white">{employeeName}</p>
                        <span className="text-xs font-medium text-[#D4D4D4]">{leaveLabel}</span>
                      </div>
                      <p className="mt-1 truncate text-xs text-[#A3A3A3] tabular-nums">
                        {date(item.start_date)} – {date(item.end_date)} ·{" "}
                        {formatLeaveAmount(durationDays)}{" "}
                        {Number(durationDays) === 1 ? "day" : "days"}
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
            <div className="flex flex-1 items-center justify-center border-t border-[#262626] px-0 py-8 text-sm text-[#8E8E8E] md:rounded-[12px] md:border md:bg-[#121212] md:px-4 md:py-10">
              No leave requests recorded.
            </div>
          )}
        </section>

        <section
          aria-labelledby="org-audit-events-title"
          className="flex h-full min-w-0 flex-col space-y-3 lg:col-span-7"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-baseline gap-2">
              <h2 id="org-audit-events-title" className="text-base font-semibold text-white">
                Audit events
              </h2>
              <span className="text-xs font-medium tabular-nums text-[#A3A3A3]">
                {auditState.total ?? "—"}
              </span>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              aria-label="View all audit events"
              onClick={() => onNavigate("audit")}
            >
              View all
            </Button>
          </div>
          {auditState.loading ? (
            <div className="flex flex-1 items-center justify-center border-t border-[#262626] px-0 py-8 text-sm text-[#8E8E8E] md:rounded-[12px] md:border md:bg-[#121212] md:px-4 md:py-10">
              Loading recent audit events…
            </div>
          ) : auditState.items.length ? (
            <div className="flex-1 divide-y divide-[#1F1F1F] border-t border-[#262626] md:rounded-[12px] md:border md:bg-[#121212]">
              {auditState.items.map((item) => (
                <div
                  key={item.event_id}
                  className="flex items-start justify-between gap-3 px-0 py-3.5 md:items-center md:px-4 md:py-3"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <p className="truncate text-sm font-semibold text-white">
                        {human(item.action)}
                      </p>
                      <span className="text-xs text-[#D4D4D4]">
                        {item.target_name || item.target_type}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-xs text-[#A3A3A3]">
                      {item.actor || "System"} · {human(item.target_type)}
                      {item.reason ? ` · ${item.reason}` : ""}
                    </p>
                  </div>
                  <time className="shrink-0 pt-0.5 whitespace-nowrap text-xs tabular-nums text-[#A3A3A3] md:pt-0">
                    {auditTimestamp(item.occurred_at)}
                  </time>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex flex-1 items-center justify-center border-t border-[#262626] px-0 py-8 text-sm text-[#8E8E8E] md:rounded-[12px] md:border md:bg-[#121212] md:px-4 md:py-10">
              No audit activity recorded yet.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function Integrations({ notify, tenant }) {
  const [keys, setKeys] = useState([]);
  const [availableScopes, setAvailableScopes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [keyName, setKeyName] = useState("");
  const [selectedScopes, setSelectedScopes] = useState([
    "employees:read",
    "attendance:read",
    "attendance:clock",
    "leave:read",
  ]);
  const [expiresInDays, setExpiresInDays] = useState("");
  const [createdSecret, setCreatedSecret] = useState(null);
  const [copiedId, setCopiedId] = useState("");
  const [revokeTarget, setRevokeTarget] = useState(null);
  const [revoking, setRevoking] = useState(false);
  const [endpointTab, setEndpointTab] = useState("all");
  const endpointTabRefs = useRef({});

  const loadKeys = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await api.integrationApiKeys();
      setKeys(result.items || []);
      setAvailableScopes(result.available_scopes || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadKeys();
  }, [loadKeys]);

  const toggleScope = (scopeId) => {
    setSelectedScopes((current) =>
      current.includes(scopeId)
        ? current.filter((item) => item !== scopeId)
        : [...current, scopeId],
    );
  };

  const handleCreate = async (event) => {
    event.preventDefault();
    if (!keyName.trim() || !selectedScopes.length) return;
    setCreating(true);
    try {
      const result = await api.createIntegrationApiKey({
        name: keyName.trim(),
        scopes: selectedScopes,
        expires_in_days: expiresInDays ? Number(expiresInDays) : null,
      });
      setCreatedSecret(result);
      setCopiedId("");
      setCreateOpen(false);
      setKeyName("");
      setExpiresInDays("");
      setSelectedScopes([
        "employees:read",
        "attendance:read",
        "attendance:clock",
        "leave:read",
      ]);
      notify("Integration API key created.");
      await loadKeys();
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async () => {
    if (!revokeTarget) return;
    setRevoking(true);
    try {
      await api.revokeIntegrationApiKey(revokeTarget.api_key_id);
      notify(`Revoked API key "${revokeTarget.name}".`);
      setRevokeTarget(null);
      await loadKeys();
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setRevoking(false);
    }
  };

  const copyText = async (text, id, label) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      notify(`${label} copied to clipboard.`);
      setTimeout(() => {
        setCopiedId((current) => (current === id ? "" : current));
      }, 2500);
    } catch {
      notify("Select and copy the value manually.", "error");
    }
  };

  const baseOrigin =
    typeof window !== "undefined" ? window.location.origin : "https://your-tracker-domain";
  const integrationBase = `${baseOrigin}/api/v1/integrations/v1`;
  const selectClass =
    "glass-select mt-2 h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30";

  const endpointGroups = [
    {
      id: "clock",
      label: "Clock-In & Out",
      scope: "attendance:clock",
      summary: "Live punch status and idempotent server-time clock-in / clock-out.",
      items: [
        {
          method: "GET",
          path: "/attendance/status",
          title: "Live clock status",
          desc: "Check whether an employee is currently clocked in and inspect today's worked summary.",
          params: ["employee_id | employee_number | email (optional)"],
          formats: ["JSON"],
        },
        {
          method: "POST",
          path: "/attendance/clock-in",
          title: "Clock in employee",
          desc: "Start an open attendance session using authoritative server time (source: external_api).",
          params: ["Body: email | employee_number | employee_id", "Header: Idempotency-Key"],
          formats: ["JSON"],
        },
        {
          method: "POST",
          path: "/attendance/clock-out",
          title: "Clock out employee",
          desc: "Close the open session and recalculate the employee's daily attendance summary.",
          params: ["Body: email | employee_number | employee_id", "Header: Idempotency-Key"],
          formats: ["JSON"],
        },
      ],
    },
    {
      id: "attendance",
      label: "Attendance Sheets & Reports",
      scope: "attendance:read",
      summary: "Organization attendance sheets, raw punch logs, daily summaries, and payroll totals.",
      items: [
        {
          method: "GET",
          path: "/attendance/timesheet",
          title: "Monthly attendance sheet",
          desc: "Per-employee daily worked minutes matrix and monthly totals for an entire organization.",
          params: ["month=YYYY-MM", "department_id", "status=active"],
          formats: ["JSON", ".csv", ".xls"],
        },
        {
          method: "GET",
          path: "/attendance/sessions",
          title: "Raw punch logs",
          desc: "Individual clock-in and clock-out timestamps, durations, and punch sources.",
          params: ["from=YYYY-MM-DD", "to=YYYY-MM-DD", "status=open|closed"],
          formats: ["JSON"],
        },
        {
          method: "GET",
          path: "/attendance/summaries",
          title: "Daily timesheet summaries",
          desc: "Evaluated daily worked, scheduled, and overtime minutes with exception statuses.",
          params: ["from=YYYY-MM-DD", "to=YYYY-MM-DD", "department_id"],
          formats: ["JSON"],
        },
        {
          method: "GET",
          path: "/reports/payroll-timesheet",
          title: "Payroll preparation report",
          desc: "Period totals combining worked minutes, approved overtime, and paid/unpaid leave.",
          params: ["from=YYYY-MM-DD", "to=YYYY-MM-DD", "department_id"],
          formats: ["JSON", ".csv"],
        },
        {
          method: "GET",
          path: "/reports/organization-absenteeism",
          title: "Organization absenteeism report",
          desc: "Counts of absent days, leave days, and incomplete punches per employee.",
          params: ["from=YYYY-MM-DD", "to=YYYY-MM-DD"],
          formats: ["JSON", ".csv"],
        },
        {
          method: "GET",
          path: "/reports/overtime-by-department",
          title: "Overtime by department",
          desc: "Department-level overtime, approved overtime requests, and limit exceptions.",
          params: ["from=YYYY-MM-DD", "to=YYYY-MM-DD"],
          formats: ["JSON", ".csv"],
        },
      ],
    },
    {
      id: "leave",
      label: "Leave Reports & Balances",
      scope: "leave:read",
      summary: "Approved leave reports, current leave balances, and leave schedules.",
      items: [
        {
          method: "GET",
          path: "/reports/leave-taken",
          title: "Approved leave report",
          desc: "Detailed approved leave records including paid/unpaid type, dates, duration, and approver.",
          params: ["from=YYYY-MM-DD", "to=YYYY-MM-DD", "leave_type_id"],
          formats: ["JSON", ".csv"],
        },
        {
          method: "GET",
          path: "/reports/leave-balance-liability",
          title: "Leave balance liability",
          desc: "Organization-wide remaining leave balances and valuation snapshot.",
          params: ["department_id", "employee_id"],
          formats: ["JSON", ".csv"],
        },
        {
          method: "GET",
          path: "/leave/balances",
          title: "Employee leave balances",
          desc: "Current accrued, used, pending, and available leave credits per employee.",
          params: ["employee_id | employee_number | email", "leave_type_id"],
          formats: ["JSON"],
        },
        {
          method: "GET",
          path: "/leave/requests",
          title: "Leave schedule feed",
          desc: "Filterable leave requests for syncing team calendars on external websites.",
          params: ["from=YYYY-MM-DD", "to=YYYY-MM-DD", "status=approved"],
          formats: ["JSON"],
        },
      ],
    },
    {
      id: "organization",
      label: "Organization & Employees",
      scope: "employees:read",
      summary: "Verify tenant metadata and resolve employees across external systems.",
      items: [
        {
          method: "GET",
          path: "/organization",
          title: "Organization metadata",
          desc: "Confirm connection, organization name, IANA timezone, currency, and local date.",
          params: [],
          formats: ["JSON"],
        },
        {
          method: "GET",
          path: "/employees",
          title: "Employee directory lookup",
          desc: "List active or inactive employees and match by ID, employee number, or email.",
          params: ["status=active", "employee_number", "email", "q"],
          formats: ["JSON"],
        },
      ],
    },
  ];

  const endpointTabs = [
    { id: "all", label: "All endpoints" },
    ...endpointGroups.map(({ id, label }) => ({ id, label })),
  ];

  const visibleEndpointGroups =
    endpointTab === "all"
      ? endpointGroups
      : endpointGroups.filter((group) => group.id === endpointTab);

  const handleEndpointTabKeyDown = (event) => {
    const keysOrder = endpointTabs.map((item) => item.id);
    const index = keysOrder.indexOf(endpointTab);
    if (index < 0) return;
    let nextIndex = null;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % keysOrder.length;
    else if (event.key === "ArrowLeft") nextIndex = (index - 1 + keysOrder.length) % keysOrder.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = keysOrder.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    const nextId = keysOrder[nextIndex];
    setEndpointTab(nextId);
    const target = endpointTabRefs.current[nextId];
    if (target) {
      target.focus();
      target.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  };

  return (
    <div className="space-y-6 pb-8 sm:pb-0">
      <Header
        title="API integrations"
        detail={`Manage server-to-server API keys for ${tenant?.name || "this organization"} to connect external portals, attendance sheets, clock punches, and leave reports.`}
        action={
          <Button type="button" onClick={() => setCreateOpen(true)} className="w-full sm:w-auto">
            <Plus className="h-4 w-4" aria-hidden="true" />
            Create API key
          </Button>
        }
      />

      <aside
        aria-label="Integration security guidance"
        className="rounded-[12px] border border-[#262626] bg-[#121212] p-4 sm:p-5"
      >
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl space-y-1">
            <p className="text-sm font-semibold text-white">Server-to-server authentication only</p>
            <p className="text-xs leading-relaxed text-[#A3A3A3]">
              Send requests from your external system&apos;s backend or edge function. Never expose API keys in browser JavaScript or public environment variables.
            </p>
          </div>
          <div className="grid gap-2 text-xs sm:grid-cols-2 lg:shrink-0">
            <div className="rounded-[8px] border border-[#262626] bg-[#161616] px-3 py-2">
              <p className="text-[11px] font-medium text-[#8E8E8E]">Auth Header</p>
              <code className="mt-0.5 block font-mono text-white">Authorization: Bearer &lt;key&gt;</code>
            </div>
            <div className="rounded-[8px] border border-[#262626] bg-[#161616] px-3 py-2">
              <p className="text-[11px] font-medium text-[#8E8E8E]">Safe Punch Retries</p>
              <code className="mt-0.5 block font-mono text-white">Idempotency-Key: &lt;uuid&gt;</code>
            </div>
          </div>
        </div>
      </aside>

      <section aria-labelledby="api-keys-heading" className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 id="api-keys-heading" className="text-base font-semibold text-white">
            Organization API keys
          </h2>
          <span className="text-xs text-[#A3A3A3] tabular-nums">
            {formatCount(keys.filter((item) => item.status === "active").length, "active key", "active keys")}
          </span>
        </div>

        {loading ? (
          <Loading />
        ) : error ? (
          <ErrorState message={error} retry={loadKeys} />
        ) : keys.length ? (
          <div className="divide-y divide-[#1F1F1F] rounded-[12px] border border-[#262626] bg-[#121212]">
            {keys.map((item) => (
              <div
                key={item.api_key_id}
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <KeyRound className="h-4 w-4 shrink-0 text-[#A3A3A3]" aria-hidden="true" />
                    <p className="truncate text-sm font-semibold text-white">{item.name}</p>
                    <code className="rounded border border-[#2E2E2E] bg-[#161616] px-2 py-0.5 font-mono text-xs text-[#D4D4D4]">
                      {item.key_prefix}…
                    </code>
                    <Status value={item.status} minimal />
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {item.scopes.map((scope) => (
                      <span
                        key={scope}
                        className="rounded-[6px] border border-[#262626] bg-[#161616] px-2 py-0.5 font-mono text-[11px] text-[#D4D4D4]"
                      >
                        {scope}
                      </span>
                    ))}
                  </div>
                  <p className="text-xs text-[#8E8E8E] tabular-nums">
                    Created {dateTime(item.created_at)}
                    {item.last_used_at ? ` · Last used ${dateTime(item.last_used_at)}` : " · Never used"}
                    {item.expires_at ? ` · Expires ${date(item.expires_at.slice(0, 10))}` : " · No expiration"}
                  </p>
                </div>
                {item.status === "active" ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setRevokeTarget(item)}
                    className="shrink-0 self-start sm:self-center"
                  >
                    Revoke
                  </Button>
                ) : null}
              </div>
            ))}
          </div>
        ) : (
          <Empty
            title="No integration API keys yet"
            detail="Create an API key to let your external system read attendance sheets, leave reports, and send clock-in/out punches."
          />
        )}
      </section>

      <section aria-labelledby="api-endpoints-heading" className="space-y-4">
        <div className="flex flex-col gap-3 rounded-[12px] border border-[#262626] bg-[#121212] p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-1">
            <h2 id="api-endpoints-heading" className="text-base font-semibold text-white">
              API endpoint reference
            </h2>
            <p className="break-all font-mono text-xs text-[#D4D4D4]">
              <span className="mr-1.5 font-sans font-medium text-[#8E8E8E]">Base URL:</span>
              {integrationBase}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label="Copy integration base URL"
            onClick={() => copyText(integrationBase, "base-url", "Base URL")}
            className="shrink-0 self-start sm:self-center"
          >
            {copiedId === "base-url" ? (
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {copiedId === "base-url" ? "Copied" : "Copy base URL"}
          </Button>
        </div>

        <div
          role="tablist"
          aria-label="Endpoint categories"
          onKeyDown={handleEndpointTabKeyDown}
          className="flex flex-nowrap items-center gap-4 overflow-x-auto border-b border-[#262626] sm:gap-6"
        >
          {endpointTabs.map((tabItem) => {
            const selected = endpointTab === tabItem.id;
            return (
              <button
                key={tabItem.id}
                ref={(node) => {
                  endpointTabRefs.current[tabItem.id] = node;
                }}
                id={`endpoint-tab-${tabItem.id}`}
                type="button"
                role="tab"
                aria-selected={selected}
                tabIndex={selected ? 0 : -1}
                onClick={() => {
                  setEndpointTab(tabItem.id);
                  endpointTabRefs.current[tabItem.id]?.scrollIntoView({
                    block: "nearest",
                    inline: "nearest",
                  });
                }}
                className={`relative -mb-px shrink-0 whitespace-nowrap border-b-2 px-0.5 pb-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                  selected
                    ? "border-accent text-white"
                    : "border-transparent text-[#A3A3A3] hover:text-white"
                }`}
              >
                {tabItem.label}
              </button>
            );
          })}
        </div>

        <div
          role="tabpanel"
          aria-labelledby={`endpoint-tab-${endpointTab}`}
          className="space-y-4"
        >
          {visibleEndpointGroups.map((group) => (
            <div
              key={group.id}
              className="overflow-hidden rounded-[12px] border border-[#262626] bg-[#121212]"
            >
              <div className="flex flex-col gap-2 border-b border-[#222222] bg-[#151515] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-white">{group.label}</h3>
                  <p className="mt-0.5 text-xs text-[#A3A3A3]">{group.summary}</p>
                </div>
                <span className="inline-flex shrink-0 self-start rounded-[6px] border border-[#2E2E2E] bg-[#1C1C1C] px-2.5 py-1 font-mono text-[11px] font-medium text-[#E5E5E5] sm:self-center">
                  Scope: {group.scope}
                </span>
              </div>

              <div className="divide-y divide-[#1F1F1F]">
                {group.items.map((endpoint) => {
                  const copyKey = `${endpoint.method}:${endpoint.path}`;
                  const fullEndpointUrl = `${integrationBase}${endpoint.path}`;
                  const isPost = endpoint.method === "POST";
                  return (
                    <div
                      key={copyKey}
                      className="flex flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-white/[0.015] sm:flex-row sm:items-start sm:justify-between"
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span
                            className={`inline-flex w-14 shrink-0 items-center justify-center rounded-[6px] border px-2 py-0.5 font-mono text-[11px] font-semibold tracking-wide ${
                              isPost
                                ? "border-[#3B5B8C] bg-[#142033] text-[#93C5FD]"
                                : "border-[#2D5A43] bg-[#10241A] text-[#86EFAC]"
                            }`}
                          >
                            {endpoint.method}
                          </span>
                          <code className="break-all font-mono text-xs font-semibold text-white sm:text-[13px]">
                            {endpoint.path}
                          </code>
                          <span className="text-xs font-medium text-[#A3A3A3]">
                            — {endpoint.title}
                          </span>
                        </div>

                        <p className="text-xs leading-relaxed text-[#A3A3A3] sm:pl-[4.125rem]">
                          {endpoint.desc}
                        </p>

                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5 sm:pl-[4.125rem]">
                          {endpoint.formats.map((fmt) => (
                            <span
                              key={fmt}
                              className="rounded-[5px] border border-[#2E2E2E] bg-[#181818] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#D4D4D4]"
                            >
                              {fmt}
                            </span>
                          ))}
                          {endpoint.params.map((param) => (
                            <span
                              key={param}
                              className="rounded-[5px] border border-[#242424] bg-[#141414] px-2 py-0.5 font-mono text-[11px] text-[#9E9E9E]"
                            >
                              {param}
                            </span>
                          ))}
                        </div>
                      </div>

                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={`Copy ${endpoint.method} ${endpoint.path} URL`}
                        onClick={() =>
                          copyText(
                            fullEndpointUrl,
                            copyKey,
                            `${endpoint.method} ${endpoint.path}`,
                          )
                        }
                        className="h-8 shrink-0 self-start text-xs text-[#A3A3A3] hover:text-white sm:self-center"
                      >
                        {copiedId === copyKey ? (
                          <Check className="h-3.5 w-3.5 text-[#86EFAC]" aria-hidden="true" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        {copiedId === copyKey ? "Copied" : "Copy URL"}
                      </Button>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>

      {createOpen ? (
        <Modal
          title="Create integration API key"
          subtitle="Generate a scoped Bearer token bound strictly to this organization."
          close={() => setCreateOpen(false)}
          maxWidth="max-w-2xl"
        >
          <form onSubmit={handleCreate} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <Field
                  label="Key label"
                  placeholder="e.g. Company Intranet & Payroll Sync"
                  required
                  autoFocus
                  compact
                  value={keyName}
                  onChange={setKeyName}
                />
              </div>

              <label className="block text-xs font-semibold text-white">
                Expiration
                <select
                  aria-label="API key expiration"
                  value={expiresInDays}
                  onChange={(event) => setExpiresInDays(event.target.value)}
                  className={`${selectClass} mt-1.5 h-10 text-xs sm:text-sm`}
                >
                  <option value="">No expiration</option>
                  <option value="30">30 days</option>
                  <option value="90">90 days</option>
                  <option value="180">180 days</option>
                  <option value="365">1 year</option>
                </select>
              </label>
            </div>

            <fieldset className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <legend className="text-xs font-semibold uppercase tracking-wide text-[#A3A3A3]">
                  Allowed scopes ({selectedScopes.length} selected)
                </legend>
                <div className="flex items-center gap-3 text-xs">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedScopes([
                        "employees:read",
                        "attendance:read",
                        "attendance:clock",
                        "leave:read",
                      ])
                    }
                    className="font-medium text-[#D4D4D4] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    Select all
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedScopes([])}
                    className="font-medium text-[#8E8E8E] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div className="divide-y divide-[#1F1F1F] border-y border-[#262626]">
                {(availableScopes.length
                  ? availableScopes
                  : [
                      {
                        id: "employees:read",
                        label: "Read employees & organization",
                        description: "Match employees and read organization metadata.",
                      },
                      {
                        id: "attendance:read",
                        label: "Read attendance sheets & reports",
                        description: "Read monthly sheets, sessions, summaries, and payroll reports.",
                      },
                      {
                        id: "attendance:clock",
                        label: "Clock in & clock out",
                        description: "Read live clock status and perform server-time punches.",
                      },
                      {
                        id: "leave:read",
                        label: "Read leave reports & balances",
                        description: "Read leave-taken reports, liability, and balances.",
                      },
                    ]
                ).map((scope) => {
                  const checked = selectedScopes.includes(scope.id);
                  return (
                    <label
                      key={scope.id}
                      className="flex cursor-pointer items-start gap-3 py-3 transition-colors hover:bg-white/[0.02]"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleScope(scope.id)}
                        className="mt-0.5 h-4 w-4 shrink-0 rounded border-[#454545] bg-[#0A0A0A] accent-white"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium text-white">
                            {scope.label}
                          </span>
                          <code className="rounded bg-[#181818] px-1.5 py-0.5 font-mono text-[11px] text-[#D4D4D4]">
                            {scope.id}
                          </code>
                        </span>
                        <span className="mt-0.5 block text-xs leading-relaxed text-[#A3A3A3]">
                          {scope.description}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <div className="flex flex-col-reverse gap-2.5 border-t border-white/10 pt-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-[#8E8E8E]">
                The secret token is shown once immediately after creation.
              </p>
              <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center">
                <ModalCancelButton onClick={() => setCreateOpen(false)} />
                <Button
                  type="submit"
                  disabled={creating || !keyName.trim() || !selectedScopes.length}
                  className="h-10 w-full sm:w-auto"
                >
                  {creating ? "Generating…" : "Generate API key"}
                </Button>
              </div>
            </div>
          </form>
        </Modal>
      ) : null}

      {createdSecret ? (
        <Modal
          title="Save your integration API key"
          subtitle="Copy and store this Bearer token on your external server now. It cannot be viewed again."
          close={() => setCreatedSecret(null)}
          maxWidth="max-w-2xl"
        >
          <div className="space-y-4">
            <div className="rounded-[10px] border border-[#2E2E2E] bg-[#161616] p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#8E8E8E]">
                    Secret Bearer Token
                  </p>
                  <p className="mt-1 break-all font-mono text-xs text-white select-all sm:text-[13px]">
                    {createdSecret.api_key}
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  aria-label="Copy secret API key"
                  onClick={() => copyText(createdSecret.api_key, "secret-token", "API key")}
                  className="h-9 shrink-0 self-start sm:self-center"
                >
                  {copiedId === "secret-token" ? (
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {copiedId === "secret-token" ? "Copied" : "Copy key"}
                </Button>
              </div>
            </div>

            <div className="grid gap-2.5 rounded-[10px] border border-[#262626] bg-[#121212] p-3.5 text-xs sm:grid-cols-3">
              <div>
                <p className="text-[#8E8E8E]">Label</p>
                <p className="mt-0.5 truncate font-semibold text-white">
                  {createdSecret.key?.name}
                </p>
              </div>
              <div>
                <p className="text-[#8E8E8E]">Expiration</p>
                <p className="mt-0.5 font-semibold text-white">
                  {createdSecret.key?.expires_at
                    ? date(createdSecret.key.expires_at.slice(0, 10))
                    : "No expiration"}
                </p>
              </div>
              <div>
                <p className="text-[#8E8E8E]">Scopes</p>
                <p className="mt-0.5 truncate font-mono text-[#D4D4D4]">
                  {(createdSecret.key?.scopes || []).join(", ")}
                </p>
              </div>
            </div>

            <div className="rounded-[10px] border border-[#262626] bg-[#121212] p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-white">Quick test (server-side)</p>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label="Copy curl test command"
                  onClick={() =>
                    copyText(
                      `curl -H "Authorization: Bearer ${createdSecret.api_key}" "${integrationBase}/attendance/timesheet?month=${new Date().toISOString().slice(0, 7)}"`,
                      "secret-curl",
                      "Test command",
                    )
                  }
                  className="h-7 px-2 text-xs text-[#A3A3A3] hover:text-white"
                >
                  {copiedId === "secret-curl" ? (
                    <Check className="h-3.5 w-3.5 text-[#86EFAC]" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {copiedId === "secret-curl" ? "Copied" : "Copy command"}
                </Button>
              </div>
              <pre className="mt-2 overflow-x-auto rounded bg-[#0D0D0D] p-3 font-mono text-[11px] leading-relaxed text-[#D4D4D4]">
{`curl -H "Authorization: Bearer ${createdSecret.api_key}" \\
  "${integrationBase}/attendance/timesheet?month=${new Date().toISOString().slice(0, 7)}"`}
              </pre>
            </div>

            <div className="flex justify-end border-t border-white/10 pt-4">
              <Button
                type="button"
                variant="secondary"
                className="h-10 w-full sm:w-auto sm:min-w-[120px]"
                onClick={() => setCreatedSecret(null)}
              >
                Done
              </Button>
            </div>
          </div>
        </Modal>
      ) : null}

      {revokeTarget ? (
        <Modal
          title="Revoke API key?"
          subtitle={`Any external system using "${revokeTarget.name}" will immediately receive 401 Unauthorized.`}
          close={() => setRevokeTarget(null)}
          maxWidth="max-w-md"
        >
          <div className="space-y-4">
            <DetailList
              items={[
                { label: "Key label", value: revokeTarget.name },
                { label: "Prefix", value: `${revokeTarget.key_prefix}…` },
                { label: "Scopes", value: (revokeTarget.scopes || []).join(", "), stack: true },
              ]}
            />
            <div className="flex flex-col-reverse gap-2.5 border-t border-white/10 pt-4 sm:flex-row sm:justify-end">
              <ModalCancelButton onClick={() => setRevokeTarget(null)} />
              <Button
                type="button"
                variant="destructive"
                disabled={revoking}
                onClick={handleRevoke}
                className="h-10 w-full sm:w-auto"
              >
                {revoking ? "Revoking…" : "Revoke key"}
              </Button>
            </div>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

export {
  Overrides,
  OrganizationReports,
  Reports,
  Policies,
  Audit,
  OrganizationOverview,
  Integrations,
};
