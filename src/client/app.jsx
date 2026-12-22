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
import { employeePresence, weeklyCompletedSeconds } from "./lib/attendance";
import {
  formatLeaveAmount,
  hasLeavePeriodEnded,
  partialLeaveCharge,
} from "./lib/leave";
import { groupLeavePolicies } from "./lib/leave-policy-groups";
import { normalizeSearchQuery } from "../shared/search";
import { Button } from "./components/ui/button";
import { AnimatedContent } from "./components/ui/animated-content";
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

const human = (value = "") =>
  value
    .replaceAll("-", " ")
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
const date = (value) =>
  value
    ? new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(
        new Date(`${value.slice(0, 10)}T00:00:00`),
      )
    : "—";
const dateTime = (value) =>
  value
    ? new Intl.DateTimeFormat("en", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(value))
    : "—";
const formatDuration = (totalSeconds = 0) => {
  const seconds = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;
  return [hours, minutes, remainder]
    .map((value) => String(value).padStart(2, "0"))
    .join(":");
};
const sessionSeconds = (session, end = Date.now()) => {
  if (!session?.clock_in_at) return 0;
  const start = new Date(session.clock_in_at).getTime();
  const finish = session.clock_out_at
    ? new Date(session.clock_out_at).getTime()
    : end;
  if (!Number.isFinite(start) || !Number.isFinite(finish)) return 0;
  return Math.max(0, Math.floor((finish - start) / 1000));
};
const roleFor = (user) =>
  user?.roles?.includes("Platform Administrator")
    ? "Platform Administrator"
    : user?.roles?.includes("HR Manager")
      ? "HR Manager"
      : user?.roles?.includes("Reporting Manager")
        ? "Reporting Manager"
        : user?.capabilities?.length
          ? "Employee"
          : "Read only";
const initials = (name = "") =>
  name
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
const chargeableDays = (from, to, holidays = []) => {
  if (!from || !to || to < from) return 0;
  const excluded = new Set(
    holidays
      .filter((item) => item.status === "active")
      .map((item) => item.local_date),
  );
  let total = 0;
  for (
    let cursor = new Date(`${from}T00:00:00Z`);
    cursor <= new Date(`${to}T00:00:00Z`);
    cursor.setUTCDate(cursor.getUTCDate() + 1)
  ) {
    const day = cursor.getUTCDay();
    if (
      day !== 0 &&
      day !== 6 &&
      !excluded.has(cursor.toISOString().slice(0, 10))
    )
      total += 1;
  }
  return total;
};
const timeIntervalMinutes = (start, end) => {
  if (!/^\d{2}:\d{2}$/.test(start || "") || !/^\d{2}:\d{2}$/.test(end || "")) return 0;
  const [startHour, startMinute] = start.split(":").map(Number);
  const [endHour, endMinute] = end.split(":").map(Number);
  return endHour * 60 + endMinute - (startHour * 60 + startMinute);
};

const routePageFromHash = () => {
  const hash = window.location.hash || "";
  if (!hash.startsWith("#/app/")) return "dashboard";
  return hash.slice("#/app/".length).split("/")[0]?.split("?")[0] || "dashboard";
};

const readViewState = (defaults) => {
  const query = window.location.hash.split("?")[1] || "";
  const params = new URLSearchParams(query);
  return Object.fromEntries(
    Object.entries(defaults).map(([key, fallback]) => [
      key,
      params.has(key) ? params.get(key) : fallback,
    ]),
  );
};

const writeViewState = (state) => {
  const hash = window.location.hash || "#/app/dashboard";
  const path = hash.split("?")[0];
  const params = new URLSearchParams();
  Object.entries(state).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "")
      params.set(key, String(value));
  });
  const next = params.toString() ? `${path}?${params}` : path;
  window.history.replaceState(null, "", next);
};

function useDataViewState(viewKey, defaults) {
  const [state, setState] = useState(() => readViewState(defaults));
  useEffect(() => {
    writeViewState(state);
  }, [state, viewKey]);
  const update = useCallback((patch) => {
    setState((current) => ({
      ...current,
      ...(typeof patch === "function" ? patch(current) : patch),
    }));
  }, []);
  const reset = useCallback(() => setState(defaults), [defaults]);
  return [state, update, reset];
}

function useDebouncedValue(value, delay = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timeout = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timeout);
  }, [delay, value]);
  return debounced;
}

const AUTH_LABEL_CLASS = "block text-sm font-medium text-[#E5E5E5]";
const AUTH_INPUT_CLASS =
  "mt-2 h-11 w-full rounded-[8px] border !bg-[#1C1C1C] px-3.5 text-sm text-white placeholder:text-[#8C8C8C] outline-none transition-colors hover:border-[#454545] focus:border-accent focus:outline focus:outline-2 focus:outline-accent focus:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50";
const AUTH_LINK_CLASS =
  "rounded-[4px] font-medium text-accent no-underline transition-colors hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2";

function AuthErrorBanner({ message }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="flex items-start gap-2.5 rounded-[8px] border border-[#5C2323] bg-[#241214] p-3 text-sm text-[#FCA5A5]"
    >
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </div>
  );
}

const AuthShellContext = createContext(null);

function AuthShell({ maxWidth = "max-w-[420px]", label, routeKey, children }) {
  const [belowHost, setBelowHost] = useState(null);
  const [contentHeight, setContentHeight] = useState(null);
  const measureRef = useRef(null);
  const initialRouteRef = useRef(routeKey);
  const hasNavigatedRef = useRef(false);
  if (routeKey !== initialRouteRef.current) {
    hasNavigatedRef.current = true;
  }
  useEffect(() => {
    const node = measureRef.current;
    if (!node) return undefined;
    const syncHeight = () => {
      const nextHeight = node.offsetHeight;
      if (nextHeight > 0) setContentHeight(nextHeight);
    };
    syncHeight();
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(syncHeight);
    observer.observe(node);
    return () => observer.disconnect();
  }, [routeKey]);
  useEffect(() => {
    if (!hasNavigatedRef.current) return;
    const heading = document.querySelector("[data-auth-heading]");
    if (heading instanceof HTMLElement) {
      heading.focus({ preventScroll: true });
    }
  }, [routeKey]);

  const innerContent = hasNavigatedRef.current ? (
    <AnimatedContent
      key={routeKey}
      distance={6}
      direction="vertical"
      scale={0.985}
      initialOpacity={0.2}
      duration={0.24}
      ease="power2.out"
      scrollTrigger={false}
    >
      {children}
    </AnimatedContent>
  ) : (
    children
  );

  return (
    <AuthShellContext.Provider value={{ belowHost, routeKey, animate: hasNavigatedRef.current }}>
      <main className="workspace-dark relative flex min-h-screen flex-col items-center justify-center bg-[#0A0A0A] bg-[linear-gradient(160deg,#1F1F1F_0%,#111111_46%,#060606_100%)] px-4 pt-8 pb-16 text-white sm:px-6 sm:pt-12 sm:pb-24">
        <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_75%_50%_at_50%_18%,rgba(255,255,255,0.13),rgba(255,255,255,0.035)_45%,transparent_72%)]" />
        <section
          aria-label={label}
          className={`auth-card-shell auth-glass-surface relative w-full ${maxWidth} rounded-[20px] border p-8 sm:p-10`}
        >
          <div className="flex items-center gap-3">
            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-[8px] border border-[#2E2E2E] bg-[#1A1A1A] text-sm font-bold text-white">
              TL
            </div>
            <span className="text-sm font-semibold text-white">OPG Workforce</span>
          </div>
          <div
            className="auth-height-morph -mx-2 -my-2 overflow-hidden"
            style={contentHeight ? { height: `${contentHeight}px` } : undefined}
          >
            <div ref={measureRef} className="px-2 py-2">
              {innerContent}
            </div>
          </div>
        </section>
        <div ref={setBelowHost} className={`auth-card-shell relative mt-5 w-full ${maxWidth} empty:hidden`} />
      </main>
    </AuthShellContext.Provider>
  );
}

function AuthLayout({ maxWidth = "max-w-[420px]", label, children, below = null }) {
  const shell = useContext(AuthShellContext);
  if (shell) {
    const portalBelow = below
      ? shell.animate
        ? (
          <AnimatedContent
            key={`${shell.routeKey}-below`}
            distance={4}
            direction="vertical"
            initialOpacity={0.25}
            duration={0.2}
            ease="power2.out"
            scrollTrigger={false}
          >
            {below}
          </AnimatedContent>
        )
        : below
      : null;
    return (
      <>
        {children}
        {portalBelow && shell.belowHost ? createPortal(portalBelow, shell.belowHost) : null}
      </>
    );
  }
  return (
    <main className="workspace-dark relative flex min-h-screen flex-col items-center justify-center bg-[#0A0A0A] bg-[linear-gradient(160deg,#1F1F1F_0%,#111111_46%,#060606_100%)] px-4 pt-8 pb-16 text-white sm:px-6 sm:pt-12 sm:pb-24">
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_75%_50%_at_50%_18%,rgba(255,255,255,0.13),rgba(255,255,255,0.035)_45%,transparent_72%)]" />
      <section
        aria-label={label}
        className={`auth-glass-surface relative w-full ${maxWidth} rounded-[20px] border p-8 sm:p-10`}
      >
        <div className="flex w-fit items-center gap-3">
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-[8px] border border-[#2E2E2E] bg-[#1A1A1A] text-sm font-bold text-white">
            TL
          </div>
          <span className="text-sm font-semibold text-white">OPG Workforce</span>
        </div>
        {children}
      </section>
      {below ? <div className={`relative mt-5 w-full ${maxWidth}`}>{below}</div> : null}
    </main>
  );
}

function Login({ onLogin }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const devQuickSignIn = async (devEmail) => {
    setBusy(true);
    setError("");
    setFieldErrors({});
    try {
      const account = await api.devLogin(devEmail);
      localStorage.setItem("tlt_has_session", "1");
      onLogin(account);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };
  const emailRef = useRef(null);
  const passwordRef = useRef(null);
  const submit = async (event) => {
    event.preventDefault();
    const nextErrors = {};
    const normalizedEmail = email.trim();
    if (!normalizedEmail) nextErrors.email = "Enter your email address.";
    else if (!/^\S+@\S+\.\S+$/.test(normalizedEmail))
      nextErrors.email = "Enter an email address in the format name@example.com.";
    if (!password) nextErrors.password = "Enter your password.";
    if (Object.keys(nextErrors).length) {
      setFieldErrors(nextErrors);
      setError("");
      window.setTimeout(() => {
        if (nextErrors.email) emailRef.current?.focus();
        else passwordRef.current?.focus();
      }, 0);
      return;
    }
    setBusy(true);
    setError("");
    setFieldErrors({});
    try {
      const account = await api.login(normalizedEmail, password);
      localStorage.setItem("tlt_has_session", "1");
      onLogin(account);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };
  const devControls = import.meta.env.DEV ? (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-xs text-[#9E9E9E]">
      <span>Dev: sign in as</span>
      {[
        ["Admin", "admin@dev.local"],
        ["HR", "hr@dev.local"],
        ["Manager", "manager@dev.local"],
        ["User", "user@dev.local"],
        ["Read-only", "readonly@dev.local"],
      ].map(([label, devEmail]) => (
        <button
          key={devEmail}
          type="button"
          disabled={busy}
          onClick={() => devQuickSignIn(devEmail)}
          className="rounded-[4px] font-medium text-[#D4D4D4] underline-offset-4 transition-colors hover:text-white hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {label}
        </button>
      ))}
    </div>
  ) : null;

  return (
    <AuthLayout maxWidth="max-w-[420px]" label="Sign in" below={devControls}>
      <h1 data-auth-heading tabIndex={-1} className="mt-6 text-2xl font-bold tracking-tight text-white outline-none">Sign in</h1>

      <form className="mt-6 space-y-5" onSubmit={submit} noValidate>
        <div>
          <label className={AUTH_LABEL_CLASS} htmlFor="login-email">
            Email
          </label>
          <input
            id="login-email"
            name="email"
            ref={emailRef}
            disabled={busy}
            aria-invalid={Boolean(fieldErrors.email)}
            aria-describedby={fieldErrors.email ? "login-email-error" : undefined}
            autoComplete="username"
            spellCheck={false}
            enterKeyHint="next"
            type="email"
            placeholder="name@company.com"
            required
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setFieldErrors((current) => ({ ...current, email: "" }));
              setError("");
            }}
            className={`${AUTH_INPUT_CLASS} ${
              fieldErrors.email ? "border-[#F87171]" : "border-[#2E2E2E]"
            }`}
          />
          {fieldErrors.email ? (
            <p id="login-email-error" role="alert" className="mt-1.5 text-xs font-medium text-[#FCA5A5]">
              {fieldErrors.email}
            </p>
          ) : null}
        </div>

        <div>
          <label className={AUTH_LABEL_CLASS} htmlFor="login-password">
            Password
          </label>
          <div className="relative mt-2">
            <input
              id="login-password"
              name="password"
              ref={passwordRef}
              disabled={busy}
              aria-invalid={Boolean(fieldErrors.password)}
              aria-describedby={fieldErrors.password ? "login-password-error" : undefined}
              autoComplete="current-password"
              enterKeyHint="done"
              type={showPassword ? "text" : "password"}
              placeholder="••••••••••••"
              required
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setFieldErrors((current) => ({ ...current, password: "" }));
                setError("");
              }}
              className={`h-11 w-full rounded-[8px] border !bg-[#1C1C1C] pl-3.5 pr-11 text-sm text-white placeholder:text-[#8C8C8C] outline-none transition-colors hover:border-[#454545] focus:border-accent focus:outline focus:outline-2 focus:outline-accent focus:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${
                fieldErrors.password ? "border-[#F87171]" : "border-[#2E2E2E]"
              }`}
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => setShowPassword((visible) => !visible)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
              className="absolute right-1.5 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-[6px] text-[#A3A3A3] transition-colors hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
            </button>
          </div>
          <div className="mt-2 flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              {fieldErrors.password ? (
                <p id="login-password-error" role="alert" className="text-xs font-medium text-[#FCA5A5]">
                  {fieldErrors.password}
                </p>
              ) : null}
            </div>
            <a href="#/forgot-password" className={`shrink-0 text-sm ${AUTH_LINK_CLASS}`}>
              Forgot password?
            </a>
          </div>
        </div>

        <AuthErrorBanner message={error} />

        <Button
          type="submit"
          disabled={busy}
          className="h-11 w-full rounded-[8px] bg-accent text-sm font-semibold text-[#0A0A0A] hover:bg-[#FFD038]"
        >
          {busy ? (
            <>
              <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Signing in…</span>
            </>
          ) : (
            "Sign in"
          )}
        </Button>

        <p className="text-center text-sm text-[#B3B3B3]">
          New organization?{" "}
          <a href="#/register" className={AUTH_LINK_CLASS}>
            Register
          </a>
        </p>
      </form>
    </AuthLayout>
  );
}

function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [submittedEmail, setSubmittedEmail] = useState("");
  const [fieldError, setFieldError] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const emailRef = useRef(null);
  const submit = async (event) => {
    event.preventDefault();
    const normalizedEmail = email.trim();
    if (!normalizedEmail) {
      setFieldError("Enter your email address.");
      emailRef.current?.focus();
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(normalizedEmail)) {
      setFieldError("Enter an email address in the format name@example.com.");
      emailRef.current?.focus();
      return;
    }
    setBusy(true);
    setError("");
    setFieldError("");
    try {
      const response = await api.forgotPassword(normalizedEmail);
      setSubmittedEmail(normalizedEmail);
      setResult(response);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };
  const devResetLink =
    import.meta.env.DEV && result?.dev_reset_url ? (
      <div className="text-center text-xs text-[#9E9E9E]">
        Dev:{" "}
        <a
          href={result.dev_reset_url.replace(/^https?:\/\/[^/]+/, "")}
          className="rounded-[4px] font-medium text-[#D4D4D4] underline-offset-4 transition-colors hover:text-white hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
        >
          open reset link
        </a>
      </div>
    ) : null;

  return (
    <AuthLayout maxWidth="max-w-[420px]" label="Reset your password" below={devResetLink}>
      {result ? (
        <div role="status" className="mt-6 space-y-5">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-white">Check your email</h1>
            <p className="mt-2 text-sm leading-relaxed text-[#B3B3B3]">
              If an account exists for{" "}
              <span className="font-medium text-white">{submittedEmail}</span>, a reset link is on its way.
            </p>
          </div>
          <p className="text-sm">
            <a href="#/login" className={AUTH_LINK_CLASS}>
              Back to sign in
            </a>
          </p>
        </div>
      ) : (
        <>
          <h1 data-auth-heading tabIndex={-1} className="mt-6 text-2xl font-bold tracking-tight text-white outline-none">
            Reset your password
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#B3B3B3]">
            Enter your work email and we’ll send a reset link that expires in 2 hours.
          </p>

          <form className="mt-6 space-y-5" onSubmit={submit} noValidate>
            <div>
              <label className={AUTH_LABEL_CLASS} htmlFor="forgot-email">
                Email
              </label>
              <input
                id="forgot-email"
                name="email"
                ref={emailRef}
                disabled={busy}
                aria-invalid={Boolean(fieldError)}
                aria-describedby={fieldError ? "forgot-email-error" : undefined}
                autoComplete="email"
                spellCheck={false}
                enterKeyHint="send"
                type="email"
                placeholder="name@company.com"
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setFieldError("");
                  setError("");
                }}
                className={`${AUTH_INPUT_CLASS} ${
                  fieldError ? "border-[#F87171]" : "border-[#2E2E2E]"
                }`}
              />
              {fieldError ? (
                <p id="forgot-email-error" role="alert" className="mt-1.5 text-xs font-medium text-[#FCA5A5]">
                  {fieldError}
                </p>
              ) : null}
            </div>

            <AuthErrorBanner message={error} />

            <Button
              type="submit"
              disabled={busy}
              className="h-11 w-full rounded-[8px] bg-accent text-sm font-semibold text-[#0A0A0A] hover:bg-[#FFD038]"
            >
              {busy ? (
                <>
                  <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Sending reset link…</span>
                </>
              ) : (
                "Send reset link"
              )}
            </Button>

            <p className="text-center text-sm">
              <a href="#/login" className={AUTH_LINK_CLASS}>
                Back to sign in
              </a>
            </p>
          </form>
        </>
      )}
    </AuthLayout>
  );
}

const registrationTenantSlug = (name) => {
  const slug = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48);
  return slug.length >= 2 ? slug : `org-${slug || "workspace"}`.slice(0, 48);
};

const REGISTRATION_TIMEZONES = [
  "Asia/Manila",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Asia/Hong_Kong",
  "Asia/Kolkata",
  "Australia/Sydney",
  "Australia/Melbourne",
  "Europe/London",
  "Europe/Berlin",
  "America/New_York",
  "America/Chicago",
  "America/Los_Angeles",
  "UTC",
];

const REGISTRATION_LOCALES = [
  "en-PH",
  "en-US",
  "en-AU",
  "en-GB",
  "en-SG",
  "en-CA",
  "ja-JP",
  "de-DE",
  "fr-FR",
];

const REGISTRATION_CURRENCIES = ["PHP", "USD", "AUD", "SGD", "EUR", "GBP", "JPY", "CAD"];

const AUTH_SELECT_CLASS =
  "glass-select mt-2 h-11 w-full rounded-[8px] border border-[#2E2E2E] !bg-[#1C1C1C] px-3.5 text-sm text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:outline focus:outline-2 focus:outline-accent focus:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50";

function AuthField({
  id,
  name,
  inputRef,
  label,
  required = false,
  disabled = false,
  type = "text",
  value,
  onChange,
  error,
  helperText,
  helperActsAsError = false,
  placeholder,
  autoComplete,
  spellCheck,
  enterKeyHint,
  minLength,
  rightSlot = null,
}) {
  const generatedId = useId();
  const fieldId = id || generatedId;
  const errorId = `${fieldId}-error`;
  const helpId = `${fieldId}-help`;
  const hasCombinedHelperError = Boolean(helperActsAsError && helperText);
  const describedBy =
    [error && !hasCombinedHelperError ? errorId : "", helperText ? helpId : ""]
      .filter(Boolean)
      .join(" ") || undefined;

  return (
    <div>
      <label className={AUTH_LABEL_CLASS} htmlFor={fieldId}>
        {label}
      </label>
      <div className="relative mt-2">
        <input
          id={fieldId}
          name={name}
          ref={inputRef}
          type={type}
          required={required}
          disabled={disabled}
          value={value}
          placeholder={placeholder}
          autoComplete={autoComplete}
          spellCheck={spellCheck}
          enterKeyHint={enterKeyHint}
          minLength={minLength}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
          onChange={(event) => onChange(event.target.value)}
          className={`h-11 w-full rounded-[8px] border !bg-[#1C1C1C] pl-3.5 text-sm text-white placeholder:text-[#8C8C8C] outline-none transition-colors hover:border-[#454545] focus:border-accent focus:outline focus:outline-2 focus:outline-accent focus:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${
            rightSlot ? "pr-11" : "pr-3.5"
          } ${error ? "border-[#F87171]" : "border-[#2E2E2E]"}`}
        />
        {rightSlot}
      </div>
      {hasCombinedHelperError ? (
        <p
          id={helpId}
          role={error ? "alert" : undefined}
          className={`mt-1.5 text-xs ${error ? "font-medium text-[#FCA5A5]" : "text-[#A3A3A3]"}`}
        >
          {helperText}
        </p>
      ) : (
        <>
          {helperText ? (
            <p id={helpId} className="mt-1.5 text-xs text-[#A3A3A3]">
              {helperText}
            </p>
          ) : null}
          {error ? (
            <p id={errorId} role="alert" className="mt-1.5 text-xs font-medium text-[#FCA5A5]">
              {error}
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}

function TenantRegistration({ onLogin }) {
  const [step, setStep] = useState(1);
  const [tenantIdEdited, setTenantIdEdited] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [form, setForm] = useState({
    tenant_id: "",
    name: "",
    timezone: "Asia/Manila",
    locale: "en-PH",
    currency: "PHP",
    week_start: "1",
    support_email: "",
    adminName: "",
    adminEmail: "",
    password: "",
    confirmPassword: "",
  });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const orgNameRef = useRef(null);
  const orgIdRef = useRef(null);
  const timezoneRef = useRef(null);
  const localeRef = useRef(null);
  const currencyRef = useRef(null);
  const supportEmailRef = useRef(null);
  const adminNameRef = useRef(null);
  const adminEmailRef = useRef(null);
  const passwordRef = useRef(null);
  const confirmPasswordRef = useRef(null);

  const update = (key, value) => {
    setForm((current) => {
      const next = { ...current, [key]: value };
      if (key === "name" && !tenantIdEdited) {
        next.tenant_id = value.trim() ? registrationTenantSlug(value) : "";
      }
      return next;
    });
    setErrors((current) => (current[key] ? { ...current, [key]: "" } : current));
    if (key === "name" && !tenantIdEdited) {
      setErrors((current) => (current.tenant_id ? { ...current, tenant_id: "" } : current));
    }
    setError("");
  };

  const focusFirstError = (nextErrors, orderedRefs) => {
    window.setTimeout(() => {
      for (const [key, ref] of orderedRefs) {
        if (nextErrors[key] && ref.current) {
          ref.current.focus();
          break;
        }
      }
    }, 0);
  };

  const validateOrganizationStep = () => {
    const next = {};
    const orgName = form.name.trim();
    const tenantId = (form.tenant_id.trim() || (orgName ? registrationTenantSlug(orgName) : "")).toLowerCase();
    if (!orgName) next.name = "Enter your organization name.";
    if (!/^[a-z0-9][a-z0-9-]{1,47}$/.test(tenantId)) {
      next.tenant_id = "2–48 lowercase letters, numbers, or hyphens.";
    }
    if (!form.timezone.trim()) {
      next.timezone = "Select a valid timezone.";
    } else {
      try {
        new Intl.DateTimeFormat("en", { timeZone: form.timezone.trim() }).format();
      } catch {
        next.timezone = "Select a valid timezone.";
      }
    }
    if (!form.locale.trim()) next.locale = "Select a locale.";
    if (!form.currency.trim()) next.currency = "Select a currency.";
    if (form.support_email.trim() && !/^\S+@\S+\.\S+$/.test(form.support_email.trim())) {
      next.support_email = "Enter an email address in the format hr@company.com.";
    }
    if (Object.keys(next).length) {
      setErrors(next);
      setError("");
      focusFirstError(next, [
        ["name", orgNameRef],
        ["tenant_id", orgIdRef],
        ["timezone", timezoneRef],
        ["locale", localeRef],
        ["currency", currencyRef],
        ["support_email", supportEmailRef],
      ]);
      return false;
    }
    if (!form.tenant_id.trim() && tenantId) {
      setForm((current) => ({ ...current, tenant_id: tenantId }));
    }
    setErrors({});
    setError("");
    return true;
  };

  const submitRegistration = async () => {
    const next = {};
    if (!form.adminName.trim()) next.adminName = "Enter the HR administrator's full name.";
    if (!/^\S+@\S+\.\S+$/.test(form.adminEmail.trim())) {
      next.adminEmail = "Enter an email address in the format admin@company.com.";
    }
    if (form.password.length < 12) next.password = "Minimum 12 characters required.";
    if (form.password !== form.confirmPassword) next.confirmPassword = "Passwords do not match.";
    if (Object.keys(next).length) {
      setErrors(next);
      setError("");
      focusFirstError(next, [
        ["adminName", adminNameRef],
        ["adminEmail", adminEmailRef],
        ["password", passwordRef],
        ["confirmPassword", confirmPasswordRef],
      ]);
      return;
    }
    setBusy(true);
    setErrors({});
    setError("");
    try {
      const tenantId = (form.tenant_id.trim() || registrationTenantSlug(form.name)).toLowerCase();
      const account = await api.registerTenant({
        tenant_id: tenantId,
        name: form.name.trim(),
        timezone: form.timezone.trim(),
        locale: form.locale.trim(),
        currency: form.currency.trim().toUpperCase(),
        week_start: Number(form.week_start),
        support_email: form.support_email.trim() || undefined,
        admin: {
          display_name: form.adminName.trim(),
          email: form.adminEmail.trim(),
          password: form.password,
        },
      });
      localStorage.setItem("tlt_has_session", "1");
      onLogin(account);
      window.location.hash = "/app/dashboard";
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (busy) return;
    if (step === 1) {
      if (!validateOrganizationStep()) return;
      setStep(2);
      window.setTimeout(() => {
        adminNameRef.current?.focus();
      }, 0);
      return;
    }
    await submitRegistration();
  };

  const handleBack = () => {
    if (step > 1 && !busy) {
      setStep(1);
      setError("");
      window.setTimeout(() => {
        orgNameRef.current?.focus();
      }, 0);
    }
  };

  return (
    <AuthLayout maxWidth="max-w-[640px]" label="Register your organization">
      <p className="mt-6 text-xs font-medium text-[#A3A3A3]" aria-current="step">
        {step === 1 ? "Step 1 of 2 · Organization" : "Step 2 of 2 · HR Admin"}
      </p>
      <h1 data-auth-heading tabIndex={-1} className="mt-1.5 text-2xl font-bold tracking-tight text-white outline-none">
        Register your organization
      </h1>

      <form className="mt-6" onSubmit={handleSubmit} noValidate>
        {step === 1 ? (
          <div className="space-y-6">
            <section aria-labelledby="reg-section-org">
              <h2 id="reg-section-org" className="text-xs font-medium text-[#A3A3A3]">
                Organization
              </h2>
              <div className="mt-3 grid gap-4 sm:grid-cols-2">
                <AuthField
                  id="reg-org-name"
                  name="name"
                  inputRef={orgNameRef}
                  label="Organization name"
                  required
                  disabled={busy}
                  placeholder="OPG Operations"
                  autoComplete="organization"
                  enterKeyHint="next"
                  value={form.name}
                  error={errors.name}
                  onChange={(value) => update("name", value)}
                />
                <AuthField
                  id="reg-org-id"
                  name="tenant_id"
                  inputRef={orgIdRef}
                  label="Organization ID"
                  required
                  disabled={busy}
                  placeholder="opg-operations"
                  spellCheck={false}
                  enterKeyHint="next"
                  value={form.tenant_id}
                  error={errors.tenant_id}
                  helperText="2–48 lowercase letters, numbers, or hyphens."
                  helperActsAsError
                  onChange={(value) => {
                    setTenantIdEdited(Boolean(value.trim()));
                    update("tenant_id", value.toLowerCase());
                  }}
                />
              </div>
            </section>

            <section aria-labelledby="reg-section-regional">
              <h2 id="reg-section-regional" className="text-xs font-medium text-[#A3A3A3]">
                Regional settings
              </h2>
              <div className="mt-3 grid gap-4 sm:grid-cols-3">
                <div>
                  <label className={AUTH_LABEL_CLASS} htmlFor="reg-timezone">
                    Timezone
                  </label>
                  <select
                    id="reg-timezone"
                    name="timezone"
                    ref={timezoneRef}
                    disabled={busy}
                    value={form.timezone}
                    aria-invalid={Boolean(errors.timezone)}
                    aria-describedby={errors.timezone ? "reg-timezone-error" : undefined}
                    onChange={(event) => update("timezone", event.target.value)}
                    className={`${AUTH_SELECT_CLASS} ${errors.timezone ? "border-[#F87171]" : ""}`}
                  >
                    {REGISTRATION_TIMEZONES.map((tz) => (
                      <option key={tz} value={tz}>
                        {tz}
                      </option>
                    ))}
                  </select>
                  {errors.timezone ? (
                    <p id="reg-timezone-error" role="alert" className="mt-1.5 text-xs font-medium text-[#FCA5A5]">
                      {errors.timezone}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label className={AUTH_LABEL_CLASS} htmlFor="reg-locale">
                    Locale
                  </label>
                  <select
                    id="reg-locale"
                    name="locale"
                    ref={localeRef}
                    disabled={busy}
                    value={form.locale}
                    aria-invalid={Boolean(errors.locale)}
                    aria-describedby={errors.locale ? "reg-locale-error" : undefined}
                    onChange={(event) => update("locale", event.target.value)}
                    className={`${AUTH_SELECT_CLASS} ${errors.locale ? "border-[#F87171]" : ""}`}
                  >
                    {REGISTRATION_LOCALES.map((loc) => (
                      <option key={loc} value={loc}>
                        {loc}
                      </option>
                    ))}
                  </select>
                  {errors.locale ? (
                    <p id="reg-locale-error" role="alert" className="mt-1.5 text-xs font-medium text-[#FCA5A5]">
                      {errors.locale}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label className={AUTH_LABEL_CLASS} htmlFor="reg-currency">
                    Currency
                  </label>
                  <select
                    id="reg-currency"
                    name="currency"
                    ref={currencyRef}
                    disabled={busy}
                    value={form.currency}
                    aria-invalid={Boolean(errors.currency)}
                    aria-describedby={errors.currency ? "reg-currency-error" : undefined}
                    onChange={(event) => update("currency", event.target.value)}
                    className={`${AUTH_SELECT_CLASS} ${errors.currency ? "border-[#F87171]" : ""}`}
                  >
                    {REGISTRATION_CURRENCIES.map((cur) => (
                      <option key={cur} value={cur}>
                        {cur}
                      </option>
                    ))}
                  </select>
                  {errors.currency ? (
                    <p id="reg-currency-error" role="alert" className="mt-1.5 text-xs font-medium text-[#FCA5A5]">
                      {errors.currency}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <label className={AUTH_LABEL_CLASS} htmlFor="reg-week-start">
                    Week starts
                  </label>
                  <select
                    id="reg-week-start"
                    name="week_start"
                    disabled={busy}
                    value={form.week_start}
                    onChange={(event) => update("week_start", event.target.value)}
                    className={AUTH_SELECT_CLASS}
                  >
                    <option value="0">Sunday</option>
                    <option value="1">Monday</option>
                    <option value="6">Saturday</option>
                  </select>
                </div>

                <AuthField
                  id="reg-support-email"
                  name="support_email"
                  inputRef={supportEmailRef}
                  label="Support email (optional)"
                  type="email"
                  disabled={busy}
                  placeholder="hr@company.com"
                  autoComplete="email"
                  spellCheck={false}
                  enterKeyHint="done"
                  value={form.support_email}
                  error={errors.support_email}
                  onChange={(value) => update("support_email", value)}
                />
              </div>
            </section>
          </div>
        ) : (
          <div className="space-y-6">
            <section aria-labelledby="reg-section-admin">
              <h2 id="reg-section-admin" className="text-xs font-medium text-[#A3A3A3]">
                HR administrator
              </h2>
              <div className="mt-3 grid gap-4 sm:grid-cols-2">
                <AuthField
                  id="reg-admin-name"
                  name="adminName"
                  inputRef={adminNameRef}
                  label="Full name"
                  required
                  disabled={busy}
                  placeholder="Alex Reyes"
                  autoComplete="name"
                  enterKeyHint="next"
                  value={form.adminName}
                  error={errors.adminName}
                  onChange={(value) => update("adminName", value)}
                />
                <AuthField
                  id="reg-admin-email"
                  name="adminEmail"
                  inputRef={adminEmailRef}
                  label="Email"
                  type="email"
                  required
                  disabled={busy}
                  placeholder="admin@company.com"
                  autoComplete="username"
                  spellCheck={false}
                  enterKeyHint="next"
                  value={form.adminEmail}
                  error={errors.adminEmail}
                  onChange={(value) => update("adminEmail", value)}
                />
              </div>

              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <AuthField
                  id="reg-password"
                  name="password"
                  inputRef={passwordRef}
                  label="Password"
                  type={showPassword ? "text" : "password"}
                  required
                  disabled={busy}
                  minLength={12}
                  placeholder="••••••••••••"
                  autoComplete="new-password"
                  enterKeyHint="next"
                  value={form.password}
                  error={errors.password}
                  helperText="Minimum 12 characters required."
                  helperActsAsError
                  onChange={(value) => update("password", value)}
                  rightSlot={
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setShowPassword((visible) => !visible)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      aria-pressed={showPassword}
                      className="absolute right-1.5 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-[6px] text-[#A3A3A3] transition-colors hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                    </button>
                  }
                />
                <AuthField
                  id="reg-confirm-password"
                  name="confirmPassword"
                  inputRef={confirmPasswordRef}
                  label="Confirm password"
                  type={showConfirm ? "text" : "password"}
                  required
                  disabled={busy}
                  minLength={12}
                  placeholder="••••••••••••"
                  autoComplete="new-password"
                  enterKeyHint="done"
                  value={form.confirmPassword}
                  error={errors.confirmPassword}
                  onChange={(value) => update("confirmPassword", value)}
                  rightSlot={
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setShowConfirm((visible) => !visible)}
                      aria-label={showConfirm ? "Hide confirm password" : "Show confirm password"}
                      aria-pressed={showConfirm}
                      className="absolute right-1.5 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-[6px] text-[#A3A3A3] transition-colors hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {showConfirm ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                    </button>
                  }
                />
              </div>
            </section>
          </div>
        )}

        <div className="mt-5">
          <AuthErrorBanner message={error} />
        </div>

        <div
          className={`mt-6 flex items-center gap-3 ${
            step > 1 ? "justify-between" : "justify-end"
          }`}
        >
          {step > 1 ? (
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={handleBack}
              className="h-11 rounded-[8px] border border-[#2E2E2E] bg-[#1C1C1C] px-5 text-sm font-semibold text-white hover:border-[#454545] hover:bg-[#242424]"
            >
              Back
            </Button>
          ) : null}

          <Button
            type="submit"
            disabled={busy}
            className={`h-11 rounded-[8px] bg-accent px-5 text-sm font-semibold text-[#0A0A0A] hover:bg-[#FFD038] ${
              step === 1 ? "min-w-[124px]" : "min-w-[188px]"
            }`}
          >
            {step === 1 ? (
              "Continue"
            ) : busy ? (
              <>
                <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Creating organization…</span>
              </>
            ) : (
              "Create organization"
            )}
          </Button>
        </div>

        <p className="mt-6 text-center text-sm text-[#B3B3B3]">
          Already have an account?{" "}
          <a href="#/login" className={AUTH_LINK_CLASS}>
            Sign in
          </a>
        </p>
      </form>
    </AuthLayout>
  );
}

function Loading() {
  return (
    <section aria-labelledby="workspace-loading" className="space-y-6">
      <h1 id="workspace-loading" className="sr-only">
        Loading workspace
      </h1>
      <div className="space-y-2">
        <div className="h-8 w-48 animate-pulse rounded-[8px] bg-[#1A1A1A]" />
        <div className="h-4 w-72 animate-pulse rounded-[8px] bg-[#171717]" />
      </div>
      <div className="h-64 animate-pulse rounded-[12px] border border-[#262626] bg-[#121212]" />
    </section>
  );
}
function ErrorState({ message, retry }) {
  return (
    <Card className="rounded-[12px] border-[#5C2323] !bg-[#1A1010]">
      <CardContent className="flex flex-col items-start gap-4 p-6 sm:flex-row sm:items-center">
        <AlertCircle className="h-5 w-5 shrink-0 text-[#FCA5A5]" aria-hidden="true" />
        <div className="flex-1">
          <h1 className="font-semibold text-[#FEE2E2]">
            We couldn’t load this workspace
          </h1>
          <p className="mt-1 text-sm text-[#FECACA]">{message}</p>
        </div>
        <Button variant="secondary" onClick={retry}>
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          Retry
        </Button>
      </CardContent>
    </Card>
  );
}
function Empty({ title, detail, action, className = "" }) {
  return (
    <div className={`rounded-[12px] border border-[#262626] bg-[#121212] px-6 py-12 text-center ${className}`}>
      <p className="text-base font-semibold text-white">{title}</p>
      <p className="mt-2 text-sm text-[#B3B3B3]">{detail}</p>
      {action ? <div className="mt-4 flex justify-center">{action}</div> : null}
    </div>
  );
}
function Status({ value }) {
  const normalized = String(value || "").toLowerCase();
  const isPositive =
    normalized === "active" ||
    normalized === "approved" ||
    normalized === "complete" ||
    normalized === "closed" ||
    normalized === "resolved" ||
    normalized === "accepted" ||
    normalized === "clocked_in";
  const isNegative =
    normalized === "suspended" ||
    normalized === "inactive" ||
    normalized === "rejected" ||
    normalized === "critical" ||
    normalized === "expired";
  const isLeave = normalized === "on_leave" || normalized === "leave";
  const isNeutral = normalized === "clocked_out" || normalized === "offline";

  const dotTone = isPositive
    ? "bg-[#34D399]"
    : isNegative
      ? "bg-[#F87171]"
      : isLeave
        ? "bg-[#38BDF8]"
        : isNeutral
          ? "bg-[#666666]"
          : "bg-[#FBBF24]";
  const textTone = isPositive
    ? "text-[#6EE7B7]"
    : isNegative
      ? "text-[#FCA5A5]"
      : isLeave
        ? "text-[#7DD3FC]"
        : isNeutral
          ? "text-[#A3A3A3]"
          : "text-[#FDE68A]";
  return (
    <span className={`inline-flex items-center gap-2 text-xs font-semibold ${textTone}`}>
      <span aria-hidden="true" className={`h-2 w-2 rounded-full ${dotTone}`} />
      {human(value)}
    </span>
  );
}
const ModalCloseContext = createContext(null);

function useAnimatedPresence(open, exitDuration = 145) {
  const [present, setPresent] = useState(open);
  const [shown, setShown] = useState(open);

  if (open && !present) {
    setPresent(true);
  }

  useEffect(() => {
    if (open) {
      let raf2 = 0;
      const raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => setShown(true));
      });
      return () => {
        window.cancelAnimationFrame(raf1);
        if (raf2) window.cancelAnimationFrame(raf2);
      };
    }
    setShown(false);
    if (!present) return undefined;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    const timer = window.setTimeout(() => setPresent(false), reduced ? 0 : exitDuration);
    return () => window.clearTimeout(timer);
  }, [open, present, exitDuration]);

  return [present, open && shown];
}

async function closeDialogWithAnimation(dialog, afterClose) {
  if (!dialog) {
    afterClose?.();
    return;
  }
  if (!dialog.open) {
    dialog.removeAttribute("data-closing");
    afterClose?.();
    return;
  }
  if (dialog.hasAttribute("data-closing")) return;
  dialog.setAttribute("data-closing", "");
  try {
    const animations = [
      ...(dialog.getAnimations?.({ subtree: true }) || []),
      ...(document.getAnimations?.().filter((anim) => anim.effect?.target === dialog) || []),
    ];
    if (animations.length > 0) {
      await Promise.race([
        Promise.allSettled(animations.map((anim) => anim.finished)),
        new Promise((resolve) => window.setTimeout(resolve, 220)),
      ]);
    } else {
      await new Promise((resolve) => window.setTimeout(resolve, 160));
    }
  } catch {
    // Proceed immediately if the animation API throws in a constrained browser environment.
  }
  if (!dialog.isConnected) return;
  dialog.removeAttribute("data-closing");
  afterClose?.();
}

function ModalCancelButton({ onClick, children = "Cancel", ...props }) {
  const requestModalClose = useContext(ModalCloseContext);
  const handleClick = (event) => {
    if (requestModalClose) {
      requestModalClose(() => onClick?.(event));
      return;
    }
    onClick?.(event);
  };
  return (
    <Button type="button" variant="secondary" {...props} onClick={handleClick}>
      {children}
    </Button>
  );
}

function Modal({ title, close, children, maxWidth = "max-w-lg", closeDisabled = false }) {
  const dialogRef = useRef(null);
  const titleId = useId();
  const closeRef = useRef(close);
  const closeDisabledRef = useRef(closeDisabled);
  const ignoreNextCloseRef = useRef(false);
  closeRef.current = close;
  closeDisabledRef.current = closeDisabled;

  const requestClose = useCallback((customAfterClose) => {
    if (closeDisabledRef.current) return;
    const dialog = dialogRef.current;
    closeDialogWithAnimation(dialog, () => {
      if (dialog?.open) {
        ignoreNextCloseRef.current = true;
        dialog.close();
      }
      if (typeof customAfterClose === "function") customAfterClose();
      else closeRef.current();
    });
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;
    ignoreNextCloseRef.current = false;
    dialog.removeAttribute("data-closing");
    if (!dialog.open) dialog.showModal();
    const handleCancel = (event) => {
      event.preventDefault();
      requestClose();
    };
    const handleClose = () => {
      if (ignoreNextCloseRef.current) {
        ignoreNextCloseRef.current = false;
        return;
      }
      if (!dialog.open) closeRef.current();
    };
    dialog.addEventListener("cancel", handleCancel);
    dialog.addEventListener("close", handleClose);
    let cleanupClosedBy = undefined;
    if (!("closedBy" in HTMLDialogElement.prototype)) {
      const isOutside = (event) => {
        const rect = dialog.getBoundingClientRect();
        return (
          event.clientX < rect.left ||
          event.clientX > rect.right ||
          event.clientY < rect.top ||
          event.clientY > rect.bottom
        );
      };
      let pressedOutside = false;
      const onPointerDown = (event) => {
        pressedOutside = isOutside(event);
      };
      const onPointerUp = (event) => {
        if (pressedOutside && isOutside(event)) requestClose();
        pressedOutside = false;
      };
      dialog.addEventListener("pointerdown", onPointerDown);
      dialog.addEventListener("pointerup", onPointerUp);
      cleanupClosedBy = () => {
        dialog.removeEventListener("pointerdown", onPointerDown);
        dialog.removeEventListener("pointerup", onPointerUp);
      };
    }
    return () => {
      dialog.removeEventListener("cancel", handleCancel);
      dialog.removeEventListener("close", handleClose);
      cleanupClosedBy?.();
      dialog.removeAttribute("data-closing");
      if (dialog.open) {
        ignoreNextCloseRef.current = true;
        dialog.close();
      }
    };
  }, [requestClose]);
  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      closedby="any"
      className={`glass-surface !m-auto max-h-[90dvh] w-[calc(100%-2rem)] ${maxWidth} overflow-hidden rounded-[20px] border p-0 text-white open:flex open:flex-col`}
    >
      <div className="flex shrink-0 items-center justify-between gap-4 border-b border-white/10 px-6 py-5 sm:px-8">
        <h1 id={titleId} className="text-lg font-semibold tracking-tight text-white">
          {title}
        </h1>
        <Button
          aria-label="Close dialog"
          type="button"
          variant="ghost"
          size="icon"
          disabled={closeDisabled}
          onClick={() => requestClose()}
          className="text-[#D4D4D4] hover:bg-white/10 hover:text-white"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
      <ModalCloseContext.Provider value={requestClose}>
        <div className="dialog-scroll min-h-0 flex-1 overflow-y-auto px-6 py-6 sm:px-8 sm:py-7">
          {children}
        </div>
      </ModalCloseContext.Provider>
    </dialog>
  );
}

function Toast({ toast }) {
  const ref = useRef(null);
  const supportsPopover =
    typeof HTMLElement !== "undefined" && "showPopover" in HTMLElement.prototype;
  useEffect(() => {
    const element = ref.current;
    if (!element || !toast || !supportsPopover) return undefined;
    try {
      element.showPopover();
    } catch {
      // Fall back to standard fixed z-index overlay if top-layer promotion is unavailable.
    }
    return () => {
      try {
        if (element.matches(":popover-open")) element.hidePopover();
      } catch {
        // Ignore teardown when element is already closed or detached.
      }
    };
  }, [toast, supportsPopover]);
  if (!toast) return null;
  return (
    <div
      ref={ref}
      {...(supportsPopover ? { popover: "manual" } : {})}
      role={toast.type === "error" ? "alert" : "status"}
      className={`fixed bottom-6 right-6 left-auto top-auto z-[60] m-0 max-w-sm rounded-[20px] border px-4 py-3 text-sm font-medium ${toast.type === "error" ? "border-[#7F1D1D] bg-[#2C1215] text-[#FEE2E2] shadow-xl" : "glass-surface text-white"}`}
    >
      {toast.message}
    </div>
  );
}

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
          className="glass-surface dropdown-panel absolute right-0 z-30 mt-2 w-[19rem] rounded-[20px] border p-4 text-white"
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

const formatHoursMins = (mins) => {
  const total = Math.max(0, Math.round(Number(mins) || 0));
  const hours = Math.floor(total / 60);
  const remaining = total % 60;
  return `${hours}h ${String(remaining).padStart(2, "0")}m`;
};

const formatClockValue = (value, timeZone = "UTC") => {
  if (!value) return "—";
  const match = String(value).match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (match) {
    const h = Number(match[1]);
    const m = match[2];
    const period = h >= 12 ? "PM" : "AM";
    const hour12 = h % 12 || 12;
    return `${hour12}:${m} ${period}`;
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? String(value)
    : new Intl.DateTimeFormat("en", { timeStyle: "short", timeZone }).format(parsed);
};

const leaveCadenceLabel = (option) => {
  const type = option?.accrual_rule?.reset_frequency || option?.accrual_rule?.type;
  if (type === "monthly") return "Balance per month";
  if (type === "annual" || type === "annually") return "Balance per year";
  return option?.period ? `Balance · ${option.period}` : "Balance per month";
};

function WeeklyRecordedHours({ data, employee, tenant }) {
  const timeZone = tenant?.timezone || "UTC";
  const [selectedDate, setSelectedDate] = useState(() =>
    localDateForTimeZone(timeZone),
  );
  const [weekResult, setWeekResult] = useState({ key: "", items: [] });
  const [loadingKey, setLoadingKey] = useState("");
  const [loadError, setLoadError] = useState("");
  const dates = useMemo(() => workWeekDates(selectedDate), [selectedDate]);
  const from = dates[0];
  const to = dates[4];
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
    api
      .list("attendance-summaries", {
        employee_id: employeeId,
        from,
        to,
        limit: 100,
        sort: "local_date",
        direction: "asc",
      })
      .then((items) => {
        if (!cancelled) setWeekResult({ key: weekKey, items });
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
    for (const session of data["attendance-sessions"] || []) {
      if (session.employee_id !== employeeId || !session.clock_in_at) continue;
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
  }, [data, employeeId, from, to, timeZone]);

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
      <div className="flex min-h-[32px] flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-2">
          <h2 id="recorded-hours-title" className="text-base font-semibold text-white">
            Recorded hours
          </h2>
          <span className="text-xs text-[#A8A8A8] tabular-nums">
            · Weekly total{" "}
            <span className="font-mono font-semibold text-white">
              {formatDuration(weekly.totalSeconds)}
            </span>
            {loadingKey === weekKey ? " · Updating…" : ""}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="icon"
            aria-label="Previous week"
            onClick={() => setSelectedDate((current) => addLocalDays(current, -7))}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </Button>
          <WorkWeekDatePicker value={selectedDate} onChange={setSelectedDate} />
          <Button
            type="button"
            variant="secondary"
            size="icon"
            aria-label="Next week"
            onClick={() => setSelectedDate((current) => addLocalDays(current, 7))}
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {recordedDays.length ? (
        <div className="overflow-y-auto rounded-[12px] border border-[#262626] bg-[#121212] lg:h-[272px]">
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
          className="flex flex-col items-center justify-center lg:h-[272px]"
          title="No timed-in days this week"
          detail={`Clock in to start logging hours for ${workWeekLabel(selectedDate)}.`}
        />
      )}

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
    <div className="space-y-6">
      <div className="monochrome-hero rounded-[12px] border p-6 text-white">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-white">Make your time count.</h1>
            <p className="mt-2 text-sm text-[#B8B8B8]">
              Clock your work, review exceptions, and keep leave plans moving.
            </p>
            <div
              className="mt-4 flex flex-wrap items-center gap-4"
              aria-live="polite"
            >
              <div
                className="rounded-[8px] border border-[#2F2F2F] bg-[#0E0E0E]/90 px-4 py-2"
                aria-label={`Live work timer ${formatDuration(elapsedSeconds)}`}
              >
                <p className="text-xs font-medium text-[#A8A8A8]">Live timer</p>
                <p className="mt-1 font-mono text-2xl font-bold tracking-tight tabular-nums text-white">
                  {formatDuration(elapsedSeconds)}
                </p>
              </div>
              <p className="text-sm font-medium text-[#D4D4D4] tabular-nums">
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
              className="shrink-0"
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

      <div className="grid gap-4 sm:grid-cols-3">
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
            <CardContent className="p-6">
              <p className="text-3xl font-bold tabular-nums text-white">{value}</p>
              <p className="mt-2 text-sm text-[#B8B8B8]">{label}</p>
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
            <div className="grid flex-1 gap-3 sm:grid-cols-2 lg:h-[272px] lg:grid-cols-1 lg:auto-rows-fr">
              {leaveOptions.map((option) => (
                <button
                  key={option.policy_id}
                  type="button"
                  onClick={() => onNavigate("leave")}
                  className="monochrome-stat-interactive flex w-full flex-col justify-between rounded-[12px] border p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-white">{option.name}</p>
                      <span className="text-xs font-medium text-[#A8A8A8]">
                        {leaveCadenceLabel(option)}
                      </span>
                    </div>
                    <p className="mt-2 flex items-baseline gap-2">
                      <span className="text-2xl font-bold tracking-tight tabular-nums text-white">
                        {formatLeaveAmount(option.remaining)}
                      </span>
                      <span className="text-xs text-[#B3B3B3]">
                        {option.unit} remaining
                      </span>
                    </p>
                  </div>
                  <p className="mt-2 border-t border-[#222222] pt-2 text-xs text-[#A8A8A8] tabular-nums">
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
          <div
            tabIndex={0}
            role="region"
            aria-label="Recent attendance"
            className="overflow-x-auto rounded-[12px] border border-[#262626] bg-[#121212] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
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

  return (
    <div className="overflow-hidden rounded-[12px] border border-[#262626] bg-[#121212]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#242424] bg-[#171717] px-4 py-3">
        <div className="flex flex-wrap items-center gap-4">
          <h3 className="text-base font-semibold tracking-tight text-white tabular-nums">
            {monthLabel}
          </h3>
          {legend.length ? (
            <div className="hidden items-center gap-4 sm:flex">
              {legend.map(([label, dotClass]) => (
                <span key={label} className="inline-flex items-center gap-2 text-xs text-[#A8A8A8]">
                  <span aria-hidden="true" className={`h-2 w-2 rounded-full ${dotClass}`} />
                  {label}
                </span>
              ))}
            </div>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="icon"
            aria-label="Previous month"
            onClick={onPrevMonth}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={monthOffset === 0}
            onClick={onToday}
          >
            Today
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="icon"
            aria-label="Next month"
            onClick={onNextMonth}
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </div>

      <div
        role="region"
        aria-label={ariaLabel || `${monthLabel} calendar`}
        className="overflow-x-auto"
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
  const [formErrors, setFormErrors] = useState({});
  const formRef = useRef(null);
  const timeZone = tenant?.timezone || "UTC";
  const todayKey = localDateForTimeZone(timeZone);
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
      await refresh({ background: true });
    } catch (error) {
      notify(error.message, "error");
    }
  };
  const summaries = data["attendance-summaries"]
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
    for (const session of data["attendance-sessions"] || []) {
      if (session.employee_id !== employee?.employee_id || !session.clock_in_at) continue;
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
  }, [data, employee?.employee_id, timeZone]);

  const holidayByDate = useMemo(() => {
    const map = new Map();
    for (const item of data.holidays || []) {
      if (item.status === "active") map.set(item.local_date, item);
    }
    return map;
  }, [data.holidays]);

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
    <div className="space-y-6">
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

      <div className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-full sm:w-96 lg:w-[28rem]">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A3A3A3]"
                aria-hidden="true"
              />
              <input
                aria-label="Search attendance"
                type="search"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(1);
                }}
                placeholder="Search date or status…"
                className="h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] pl-9 pr-3 text-sm text-white placeholder:text-[#A3A3A3] outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
              />
            </div>
            <div className="w-full sm:w-44">
              <select
                aria-label="Attendance status filter"
                value={statusFilter}
                onChange={(event) => {
                  setStatusFilter(event.target.value);
                  setPage(1);
                }}
                className="glass-select h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
              >
                <option value="all">All statuses</option>
                {["complete", "below_standard", "missing_punch", "absent", "leave", "holiday"].map(
                  (value) => (
                    <option key={value} value={value}>
                      {human(value)}
                    </option>
                  ),
                )}
              </select>
            </div>
            {hasFilters ? (
              <Button variant="ghost" size="sm" className="h-10" onClick={resetFilters}>
                Clear filters
              </Button>
            ) : null}
          </div>

          <div
            role="group"
            aria-label="Attendance view"
            className="inline-flex h-10 shrink-0 items-center gap-1 self-start rounded-[8px] border border-[#2E2E2E] bg-[#161616] p-1 sm:self-auto"
          >
            <button
              type="button"
              onClick={() => setView("calendar")}
              className={`h-8 rounded-[6px] px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                view === "calendar"
                  ? "bg-[#2A2A2A] text-white"
                  : "text-[#A3A3A3] hover:text-white"
              }`}
            >
              Month
            </button>
            <button
              type="button"
              onClick={() => setView("table")}
              className={`h-8 rounded-[6px] px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                view === "table"
                  ? "bg-[#2A2A2A] text-white"
                  : "text-[#A3A3A3] hover:text-white"
              }`}
            >
              Table
            </button>
          </div>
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
            <div
              tabIndex={0}
              role="region"
              aria-label="Attendance records"
              className="overflow-x-auto rounded-[12px] border border-[#262626] bg-[#121212] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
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

      <section aria-labelledby="correction-requests-title" className="space-y-3">
        <h2 id="correction-requests-title" className="text-base font-semibold text-white">
          Correction requests
        </h2>
        {personalAdjustments.length ? (
          <div className="rounded-[12px] border border-[#262626] bg-[#121212]">
            <div className="divide-y divide-[#1F1F1F]">
              {personalAdjustments.map((item) => (
                <div
                  className="flex flex-col justify-between gap-3 px-4 py-3 sm:flex-row sm:items-center"
                  key={item.adjustment_id}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <p className="text-sm font-semibold text-white">{date(item.local_date)}</p>
                      {(item.proposed?.clock_in || item.proposed?.clock_out) && (
                        <span className="text-xs font-medium tabular-nums text-[#D4D4D4]">
                          {formatClockValue(item.proposed?.clock_in || item.original?.clock_in)} –{" "}
                          {formatClockValue(item.proposed?.clock_out || item.original?.clock_out)}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-[#A3A3A3]">{item.reason}</p>
                    {item.decision_note ? (
                      <p className="mt-1 text-xs text-[#8E8E8E]">Note: {item.decision_note}</p>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <Status value={item.status} minimal />
                    {canWrite && item.status === "pending" && (
                      <Button variant="secondary" size="sm" onClick={() => withdraw(item)}>
                        Withdraw
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <Empty
            title="No correction requests"
            detail="Your submitted adjustments will appear here."
          />
        )}
      </section>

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
  const resetFilters = () => {
    setQuery("");
    setStatusFilter("all");
    setPage(1);
  };
  const hasFilters = Boolean(query.trim()) || statusFilter !== "all";

  return (
    <div className="space-y-6">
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

      <div className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-full sm:w-96 lg:w-[28rem]">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A3A3A3]"
                aria-hidden="true"
              />
              <input
                aria-label="Search leave"
                type="search"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(1);
                }}
                placeholder="Search leave type or reason…"
                className="h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] pl-9 pr-3 text-sm text-white placeholder:text-[#A3A3A3] outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
              />
            </div>
            <div className="w-full sm:w-44">
              <select
                aria-label="Leave status filter"
                value={statusFilter}
                onChange={(event) => {
                  setStatusFilter(event.target.value);
                  setPage(1);
                }}
                className="glass-select h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
              >
                <option value="all">All statuses</option>
                {["draft", "pending", "approved", "rejected", "withdrawn", "cancelled"].map(
                  (value) => (
                    <option key={value} value={value}>
                      {human(value)}
                    </option>
                  ),
                )}
              </select>
            </div>
            {hasFilters ? (
              <Button variant="ghost" size="sm" className="h-10" onClick={resetFilters}>
                Clear filters
              </Button>
            ) : null}
          </div>

          <div
            role="group"
            aria-label="Leave view"
            className="inline-flex h-10 shrink-0 items-center gap-1 self-start rounded-[8px] border border-[#2E2E2E] bg-[#161616] p-1 sm:self-auto"
          >
            <button
              type="button"
              onClick={() => setView("calendar")}
              className={`h-8 rounded-[6px] px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                view === "calendar"
                  ? "bg-[#2A2A2A] text-white"
                  : "text-[#A3A3A3] hover:text-white"
              }`}
            >
              Month
            </button>
            <button
              type="button"
              onClick={() => setView("table")}
              className={`h-8 rounded-[6px] px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                view === "table"
                  ? "bg-[#2A2A2A] text-white"
                  : "text-[#A3A3A3] hover:text-white"
              }`}
            >
              List
            </button>
          </div>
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
            <div
              tabIndex={0}
              role="region"
              aria-label="Leave requests"
              className="overflow-x-auto rounded-[12px] border border-[#262626] bg-[#121212] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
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
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {leaveOptions.map((item) => (
              <div
                key={item.policy_id}
                className="monochrome-stat rounded-[12px] border p-4"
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
          <div className="rounded-[12px] border border-[#262626] bg-[#121212]">
            <div className="divide-y divide-[#1F1F1F]">
              {visibleLeaveRows.map((item) => (
                <div
                  className="flex flex-col justify-between gap-3 px-4 py-3 sm:flex-row sm:items-center"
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
                  <div className="flex shrink-0 items-center gap-3">
                    <Status value={item.status} minimal />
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
              ))}
            </div>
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
    <div className="space-y-6">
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
                <Button variant="secondary" onClick={() => setOvertimeModal(true)}>
                  Request overtime
                </Button>
              ) : null}
              {canWriteAttendance ? (
                <Button onClick={() => setCorrectionModal(true)}>Request correction</Button>
              ) : null}
            </div>
          ) : tab === "leave" ? (
            canWriteLeave ? (
              <Button onClick={() => setLeaveModal(true)}>Request leave</Button>
            ) : null
          ) : canManageHolidays ? (
            <Button onClick={() => setHolidayModal(true)}>Add holiday</Button>
          ) : null
        }
      />

      <div
        role="tablist"
        aria-label="Calendar sections"
        onKeyDown={handleTabKeyDown}
        className="tab-underline-list flex items-center gap-6 border-b border-[#262626]"
      >
        <button
          ref={attendanceTabRef}
          id="calendar-tab-attendance"
          type="button"
          role="tab"
          aria-selected={tab === "attendance"}
          tabIndex={tab === "attendance" ? 0 : -1}
          onClick={() => selectTab("attendance")}
          className={`tab-underline-item relative pb-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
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
          className={`tab-underline-item relative pb-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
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
          className={`tab-underline-item relative pb-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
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

  const holidayTable = filteredHolidays.length ? (
    <div
      tabIndex={0}
      role="region"
      aria-label="Holiday schedule"
      className="overflow-x-auto rounded-[12px] border border-[#262626] bg-[#121212] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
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
    <div className="space-y-6">
      {!embedded ? (
        <Header
          title="Holiday calendar"
          detail="Public, company, and optional holidays for your location."
          action={
            canManage ? <Button onClick={() => setModal(true)}>Add holiday</Button> : null
          }
        />
      ) : null}

      <div className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-full sm:w-96 lg:w-[28rem]">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A3A3A3]"
                aria-hidden="true"
              />
              <input
                aria-label="Search holidays"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search holiday, date, or description…"
                className="h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] pl-9 pr-3 text-sm text-white placeholder:text-[#A3A3A3] outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
              />
            </div>
            <div className="w-full sm:w-44">
              <select
                aria-label="Holiday type filter"
                value={typeFilter}
                onChange={(event) => setTypeFilter(event.target.value)}
                className="glass-select h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
              >
                <option value="all">All types</option>
                <option value="public">Public</option>
                <option value="company">Company</option>
                <option value="optional">Optional</option>
              </select>
            </div>
            {hasFilters ? (
              <Button variant="ghost" size="sm" className="h-10" onClick={resetFilters}>
                Clear filters
              </Button>
            ) : null}
          </div>

          <div
            role="group"
            aria-label="Holiday view"
            className="inline-flex h-10 shrink-0 items-center gap-1 self-start rounded-[8px] border border-[#2E2E2E] bg-[#161616] p-1 sm:self-auto"
          >
            <button
              type="button"
              onClick={() => setView("calendar")}
              className={`h-8 rounded-[6px] px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                view === "calendar"
                  ? "bg-[#2A2A2A] text-white"
                  : "text-[#A3A3A3] hover:text-white"
              }`}
            >
              Month
            </button>
            <button
              type="button"
              onClick={() => setView("table")}
              className={`h-8 rounded-[6px] px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                view === "table"
                  ? "bg-[#2A2A2A] text-white"
                  : "text-[#A3A3A3] hover:text-white"
              }`}
            >
              Table
            </button>
          </div>
        </div>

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
    <div className="space-y-8">
      <Header
        title="Profile settings"
        detail="Manage your workspace account details, employment assignment, and password."
      />

      <section
        aria-labelledby="profile-account-title"
        className="grid gap-6 border-t border-[#222222] pt-8 lg:grid-cols-[260px_1fr] lg:gap-12"
      >
        <div>
          <h2 id="profile-account-title" className="text-base font-semibold text-white">
            Account &amp; assignment
          </h2>
          <p className="mt-1 text-sm text-[#A3A3A3]">
            Your verified identity and organizational placement.
          </p>
        </div>

        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-4">
            <div className="grid h-14 w-14 shrink-0 place-items-center rounded-[12px] border border-[#2E2E2E] bg-[#161616] text-lg font-bold text-white">
              {initials(employee?.name || user.display_name)}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-3">
                <h3 className="text-lg font-bold tracking-tight text-white">
                  {employee?.name || user.display_name}
                </h3>
                <Status value={employee?.status || user.status} minimal />
              </div>
              <p className="mt-0.5 truncate text-sm text-[#A3A3A3]">{user.email}</p>
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-x-8 gap-y-5 border-t border-[#1D1D1D] pt-6 sm:grid-cols-4">
            <div>
              <dt className="text-xs font-medium text-[#A3A3A3]">Employee number</dt>
              <dd className="mt-1 text-sm font-semibold tabular-nums text-white">
                {employee?.employee_number || "Platform account"}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-[#A3A3A3]">Start date</dt>
              <dd className="mt-1 text-sm font-semibold tabular-nums text-white">
                {employee?.start_date ? date(employee.start_date) : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-[#A3A3A3]">Organization</dt>
              <dd className="mt-1 text-sm font-semibold text-white">
                {tenant?.name || "Platform global"}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-[#A3A3A3]">Access</dt>
              <dd className="mt-1 text-sm font-semibold text-white">{roleFor(user)}</dd>
            </div>
          </dl>
        </div>
      </section>

      <section
        aria-labelledby="profile-password-title"
        className="grid gap-6 border-t border-[#222222] pt-8 lg:grid-cols-[260px_1fr] lg:gap-12"
      >
        <div>
          <h2 id="profile-password-title" className="text-base font-semibold text-white">
            Password &amp; security
          </h2>
          <p className="mt-1 text-sm text-[#A3A3A3]">
            Use at least 12 characters with a unique combination of words or symbols.
          </p>
        </div>

        <form className="max-w-2xl space-y-5" onSubmit={submitPassword} noValidate>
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
          <div className="flex items-center justify-end sm:justify-start">
            <Button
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
    <div className="space-y-6">
      <Header
        title="Approvals"
        detail="Review pending requests in your authorized team scope."
      />

      {pending.length ? (
        <div className="space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:w-96 lg:w-[28rem]">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A3A3A3]"
                aria-hidden="true"
              />
              <input
                aria-label="Search approvals"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search employee, reason, type, or date…"
                className="h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] pl-9 pr-3 text-sm text-white placeholder:text-[#A3A3A3] outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3 sm:justify-end">
              {hasFilters ? (
                <Button variant="ghost" size="sm" className="h-10" onClick={resetFilters}>
                  Clear filters
                </Button>
              ) : null}
              <div className="w-full sm:w-48">
                <select
                  aria-label="Approval request type"
                  value={kindFilter}
                  onChange={(event) => setKindFilter(event.target.value)}
                  className="glass-select h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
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
        <div className="divide-y divide-[#1F1F1F] rounded-[12px] border border-[#262626] bg-[#121212]">
          {visiblePending.map((item) => (
            <div
              key={itemKey(item)}
              className="flex flex-col justify-between gap-4 px-5 py-4 transition-colors hover:bg-[#171717] md:flex-row md:items-center"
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
                  onClick={() => openDecision(item, "reject")}
                >
                  Reject
                </Button>
                <Button
                  size="sm"
                  className="bg-[#F5F5F5] text-[#0A0A0A] hover:bg-[#E5E5E5]"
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
    <div className="space-y-6">
      <Header
        title="Team dashboard"
        detail="Live direct-report coverage, timesheets, approvals, and overtime requests."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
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
            <div className="flex-1 divide-y divide-[#1F1F1F] rounded-[12px] border border-[#262626] bg-[#121212]">
              {reportList.slice(0, 6).map((emp) => {
                const badge = presenceBadge(emp.presence);
                return (
                  <div
                    key={emp.employee_id}
                    className="flex items-center justify-between gap-3 px-4 py-3"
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
            <div className="flex flex-1 items-center justify-center rounded-[12px] border border-[#262626] bg-[#121212] px-4 py-10 text-sm text-[#8E8E8E]">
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
            <div className="flex-1 divide-y divide-[#1F1F1F] rounded-[12px] border border-[#262626] bg-[#121212]">
              {pendingApprovals.slice(0, 5).map((item) => (
                <div
                  key={item.key}
                  className="flex flex-col justify-between gap-2 px-4 py-3 sm:flex-row sm:items-center"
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
                  <div className="shrink-0">
                    <Status value="pending" minimal />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex flex-1 items-center justify-center rounded-[12px] border border-[#262626] bg-[#121212] px-4 py-10 text-sm text-[#8E8E8E]">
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
            <div className="flex-1 divide-y divide-[#1F1F1F] rounded-[12px] border border-[#262626] bg-[#121212]">
              {overtimeList.slice(0, 5).map((item) => (
                <div
                  key={item.overtime_request_id}
                  className="flex items-center justify-between gap-3 px-4 py-3"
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
                  <div className="shrink-0">
                    <Status value={item.status} minimal />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex flex-1 items-center justify-center rounded-[12px] border border-[#262626] bg-[#121212] px-4 py-10 text-sm text-[#8E8E8E]">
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

function Metric({ value, label }) {
  return (
    <div className="monochrome-stat rounded-[12px] border p-5">
      <p className="text-3xl font-bold tracking-tight tabular-nums text-white">{value}</p>
      <p className="mt-1.5 text-sm text-[#B3B3B3]">{label}</p>
    </div>
  );
}

function Pagination({ page, pageCount, pageSize, onPage, onPageSize, total }) {
  if (!total) return null;
  return (
    <div className="flex flex-col gap-3 border-t border-[#242424] bg-[#141414] px-5 py-3.5 text-sm sm:flex-row sm:items-center sm:justify-between">
      <p className="text-xs text-[#A3A3A3] tabular-nums">
        Page {page} of {pageCount} · {total} matching {total === 1 ? "record" : "records"}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-xs font-medium text-[#B3B3B3]">
          <span>Rows</span>
          <select
            aria-label="Rows per page"
            value={pageSize}
            onChange={(event) => onPageSize(Number(event.target.value))}
            className="glass-select h-9 rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-2.5 text-xs font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
          >
            <option value="10">10</option>
            <option value="25">25</option>
            <option value="50">50</option>
          </select>
        </label>
        <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(1)}>
          First
        </Button>
        <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          Previous
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={page >= pageCount}
          onClick={() => onPage(page + 1)}
        >
          Next
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={page >= pageCount}
          onClick={() => onPage(pageCount)}
        >
          Last
        </Button>
      </div>
    </div>
  );
}

function WhosIn({ data, user, tenant }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [view, setView] = useState("table");
  const timeZone = tenant?.timezone || "UTC";
  const today = localDateForTimeZone(timeZone);
  const [selectedDate, setSelectedDate] = useState(today);
  const [monthOffset, setMonthOffset] = useState(0);
  const datePickerRef = useRef(null);

  const departmentsById = useMemo(
    () => new Map((data.departments || []).map((item) => [item.department_id, item.name])),
    [data.departments],
  );

  const scopedEmployees = useMemo(
    () =>
      (data.employees || []).filter(
        (item) => item.employee_id !== user.employee_id && item.status === "active",
      ),
    [data.employees, user.employee_id],
  );

  const scopedEmployeeIds = useMemo(
    () => new Set(scopedEmployees.map((item) => item.employee_id)),
    [scopedEmployees],
  );

  // Index closed/open sessions by employee and tenant-local date for daily team history.
  const sessionsByEmpDate = useMemo(() => {
    const map = new Map();
    for (const session of data["attendance-sessions"] || []) {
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
  }, [data, scopedEmployeeIds, timeZone]);

  const summariesByEmpDate = useMemo(() => {
    const map = new Map();
    for (const summary of data["attendance-summaries"] || []) {
      if (!scopedEmployeeIds.has(summary.employee_id)) continue;
      map.set(`${summary.employee_id}|${summary.local_date}`, summary);
    }
    return map;
  }, [data, scopedEmployeeIds]);

  // Aggregate per-date team counts so the Calendar view highlights active days.
  const teamStatsByDate = useMemo(() => {
    const map = new Map();
    for (const emp of scopedEmployees) {
      for (const summary of data["attendance-summaries"] || []) {
        if (summary.employee_id !== emp.employee_id) continue;
        const entry = map.get(summary.local_date) || { recorded: new Set(), openCount: 0 };
        entry.recorded.add(emp.employee_id);
        map.set(summary.local_date, entry);
      }
      for (const session of data["attendance-sessions"] || []) {
        if (session.employee_id !== emp.employee_id || !session.clock_in_at) continue;
        const d = localDateForTimeZone(timeZone, new Date(session.clock_in_at));
        const entry = map.get(d) || { recorded: new Set(), openCount: 0 };
        entry.recorded.add(emp.employee_id);
        if (session.status === "open") entry.openCount += 1;
        map.set(d, entry);
      }
    }
    return map;
  }, [data, scopedEmployees, timeZone]);

  const rows = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    const order = { clocked_in: 0, on_leave: 1, clocked_out: 2 };
    return scopedEmployees
      .map((item) => {
        const key = `${item.employee_id}|${selectedDate}`;
        const daySession = sessionsByEmpDate.get(key) || null;
        const daySummary = summariesByEmpDate.get(key) || null;
        const onLeave = (data["leave-requests"] || []).some(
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
                sessions: data["attendance-sessions"],
                leaveRequests: data["leave-requests"],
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
    data,
    departmentsById,
    filter,
    query,
    scopedEmployees,
    selectedDate,
    sessionsByEmpDate,
    summariesByEmpDate,
    today,
  ]);

  const calendarDate = monthDateForTimeZone(timeZone, monthOffset);
  const monthLabel = calendarDate.toLocaleDateString("en", { month: "long", year: "numeric" });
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

  const rosterTable = rows.length ? (
    <div
      tabIndex={0}
      role="region"
      aria-label={`Team presence for ${date(selectedDate)}`}
      className="overflow-x-auto rounded-[12px] border border-[#262626] bg-[#121212] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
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
            <tr key={item.employee_id} className="transition-colors hover:bg-[#171717]">
              <td className="px-4 py-3">
                <div className="flex items-center gap-3">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[8px] border border-[#2E2E2E] bg-[#1A1A1A] text-xs font-semibold text-white">
                    {initials(item.name)}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-white">{item.name}</p>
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
    <div className="space-y-6">
      <Header
        title="Who’s in"
        detail="Daily team presence and time-in / time-out history."
      />

      <div className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:w-96 lg:w-[28rem]">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A3A3A3]"
              aria-hidden="true"
            />
            <input
              aria-label="Search team"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search employee, ID, or department…"
              className="h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] pl-9 pr-3 text-sm text-white placeholder:text-[#A3A3A3] outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3 sm:justify-end">
            {hasFilters ? (
              <Button variant="ghost" size="sm" className="h-10" onClick={resetFilters}>
                Clear filters
              </Button>
            ) : null}
            <div className="w-full sm:w-44">
              <select
                aria-label="Presence status"
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
                className="glass-select h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
              >
                <option value="all">All statuses</option>
                <option value="clocked_in">Clocked in</option>
                <option value="clocked_out">Clocked out</option>
                <option value="on_leave">On leave</option>
              </select>
            </div>
            <div
              role="group"
              aria-label="Team presence view"
              className="inline-flex h-10 shrink-0 items-center gap-1 rounded-[8px] border border-[#2E2E2E] bg-[#161616] p-1"
            >
              <button
                type="button"
                onClick={() => setView("table")}
                className={`h-8 rounded-[6px] px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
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
                className={`h-8 rounded-[6px] px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                  view === "calendar"
                    ? "bg-[#2A2A2A] text-white"
                    : "text-[#A3A3A3] hover:text-white"
                }`}
              >
                Calendar
              </button>
            </div>
          </div>
        </div>

        <p className="text-xs tabular-nums text-[#A3A3A3]">
          {rows.length} {rows.length === 1 ? "member" : "members"} · {clockedInCount} clocked
          in · {recordedCount} recorded · {onLeaveCount} on leave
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
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-base font-semibold text-white">
                    Team logs · {date(selectedDate)}
                  </h2>
                  <div className="flex items-center gap-1.5">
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
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-base font-semibold text-white">
                  Team attendance · {date(selectedDate)}
                </h2>
                <div className="flex items-center gap-1.5">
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
    <div className="space-y-6">
      <Header
        title="Team leave calendar"
        detail="Upcoming approved team leave, pending coverage, and company holidays."
      />

      <p className="text-sm text-[#A3A3A3] tabular-nums">
        {summary.approved} approved · {summary.pending} pending · {summary.awayToday} away today
      </p>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative w-full sm:w-96 lg:w-[28rem]">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A3A3A3]"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Search team leave"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search employee, leave type, or reason…"
            className="h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] pl-9 pr-3 text-sm text-white placeholder:text-[#A3A3A3] outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3 lg:justify-end">
          <label className="inline-flex h-10 cursor-pointer items-center gap-2.5 rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-[#E5E5E5] transition-colors hover:border-[#454545]">
            <input
              type="checkbox"
              checked={includePending}
              onChange={(event) => setIncludePending(event.target.checked)}
              className="h-4 w-4 rounded border-[#454545] bg-[#121212] accent-[#FACC15]"
            />
            <span>Include pending</span>
          </label>
          {hasFilters ? (
            <Button type="button" variant="ghost" size="sm" className="h-10" onClick={resetFilters}>
              Clear filters
            </Button>
          ) : null}
          <div
            role="group"
            aria-label="Team leave view"
            className="inline-flex h-10 shrink-0 items-center gap-1 rounded-[8px] border border-[#2E2E2E] bg-[#161616] p-1"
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
                  className={`rounded-[6px] px-3 py-1 text-xs font-semibold transition-colors ${
                    active ? "bg-[#262626] text-white" : "text-[#A3A3A3] hover:text-white"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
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
          <div className="space-y-4">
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
              legend={[
                ["Approved", "bg-[#34D399]"],
                ["Pending", "bg-[#FBBF24]"],
                ["Overlap", "bg-[#F87171]"],
                ["Holiday", "bg-[#A78BFA]"],
              ]}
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
                        const leaveLabel = leaveTypes.get(item.leave_type_id) || "Leave";
                        const isPending = item.status === "pending";
                        return (
                          <div
                            key={item.request_id}
                            title={`${employeeName} · ${leaveLabel}${isPending ? " (Pending)" : ""}`}
                            className={`truncate rounded-[6px] border-l-2 px-2 py-1 text-[11px] font-medium ${
                              repeatedEmployee
                                ? "border-[#F87171] bg-[#2D1215]/90 text-[#FCA5A5]"
                                : isPending
                                  ? "border-[#FBBF24] bg-[#29200A]/80 text-[#FDE68A]"
                                  : "border-[#34D399] bg-[#0E291C]/80 text-[#6EE7B7]"
                            }`}
                          >
                            {employeeName}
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
              className="rounded-[12px] border border-[#262626] bg-[#121212] p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#242424] pb-3">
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
                <div className="mt-3 divide-y divide-[#222222]">
                  {selectedDayDetails.details.map((item) => {
                    const employeeName = names.get(item.employee_id) || item.name || "Team member";
                    const leaveLabel = leaveTypes.get(item.leave_type_id) || "Leave";
                    const durationDays =
                      item.chargeable_amount ??
                      chargeableDays(item.start_date, item.end_date, holidays);
                    return (
                      <div
                        key={item.request_id}
                        className="flex flex-col justify-between gap-2 py-3 first:pt-1 last:pb-0 sm:flex-row sm:items-center"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-white">
                            {employeeName}
                          </p>
                          <p className="mt-0.5 text-xs text-[#A3A3A3] tabular-nums">
                            {leaveLabel} · {date(item.start_date)} – {date(item.end_date)} ·{" "}
                            {formatLeaveAmount(durationDays)}{" "}
                            {Number(durationDays) === 1 ? "day" : "days"}
                            {item.reason ? ` · ${item.reason}` : ""}
                          </p>
                        </div>
                        <div className="shrink-0">
                          <Status value={item.status} minimal />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="pt-3 text-sm text-[#A3A3A3]">
                  No team leave recorded for this day.
                </p>
              )}
            </section>
          </div>
        ) : visibleRows.length ? (
          <div
            tabIndex={0}
            role="region"
            aria-label="Team leave timeline"
            className="overflow-x-auto rounded-[12px] border border-[#262626] bg-[#121212] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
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
                {visibleRows.map((item) => (
                  <tr key={item.request_id} className="transition-colors hover:bg-[#171717]">
                    <td className="px-4 py-3 font-semibold text-white">
                      {names.get(item.employee_id) || item.name || "Team member"}
                    </td>
                    <td className="px-4 py-3 text-[#E5E5E5]">
                      {leaveTypes.get(item.leave_type_id) || "Leave"}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-[#E5E5E5]">
                      {date(item.start_date)} – {date(item.end_date)}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-[#D4D4D4]">
                      {(() => {
                        const durationDays =
                          item.chargeable_amount ??
                          chargeableDays(item.start_date, item.end_date, holidays);
                        return `${formatLeaveAmount(durationDays)} ${
                          Number(durationDays) === 1 ? "day" : "days"
                        }`;
                      })()}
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
                ))}
              </tbody>
            </table>
          </div>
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

function LegacyFilterToolbar({ query, onQuery, filters = [], onClear, children }) {
  const active = filters.filter((filter) => filter.value && filter.value !== "all").length;
  return (
    <Card>
      <CardContent className="space-y-3 pt-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
          <div className="min-w-0 flex-1"><Field label="Search" value={query} onChange={onQuery} /></div>
          {filters.map((filter) => (
            <label className="min-w-36 text-sm font-semibold" key={filter.label}>
              {filter.label}
              <select aria-label={filter.label} value={filter.value} onChange={(event) => filter.onChange(event.target.value)} className="mt-2 h-11 w-full rounded-lg border bg-white px-3">
                {filter.options.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}
              </select>
            </label>
          ))}
          {children}
          <Button variant="ghost" onClick={onClear} disabled={!query && !active}>Clear all</Button>
        </div>
        {active ? <div className="flex flex-wrap gap-2 text-xs">{filters.filter((filter) => filter.value && filter.value !== "all").map((filter) => <button className="rounded-[6px] border border-[#2E2E2E] bg-[#181818] px-2.5 py-1 font-medium text-[#E5E5E5] transition-colors hover:border-[#454545]" key={filter.label} onClick={() => filter.onChange("all")}>{filter.label}: {filter.options.find((option) => option.value === filter.value)?.label} ×</button>)}</div> : null}
      </CardContent>
    </Card>
  );
}

function FilterToolbar({
  viewKey = "default",
  viewState,
  onApplyState,
  query,
  onQuery,
  filters = [],
  sort,
  onSort,
  sortOptions = [],
  onClear,
  resultCount,
  children,
}) {
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);
  const [filterMenuOpen, setFilterMenuOpen] = useState(false);
  const [savePanelOpen, setSavePanelOpen] = useState(false);
  const [savePanelPresent, savePanelShown] = useAnimatedPresence(savePanelOpen);
  const [filterMenuPresent, filterMenuShown] = useAnimatedPresence(filterMenuOpen);
  const [viewName, setViewName] = useState("");
  const [savedViews, setSavedViews] = useState([]);
  const [enabledFilterIds, setEnabledFilterIds] = useState(() =>
    filters.slice(0, 2).map((filter) => filter.id || filter.label),
  );
  const activeFilters = filters.filter(
    (filter) => filter.value && filter.value !== "all",
  );
  const active = activeFilters.length + (query ? 1 : 0);
  const storageKey = `tlt_saved_views_${viewKey}`;
  const snapshot = viewState || {
    query,
    ...Object.fromEntries(
      filters.map((filter) => [filter.id || filter.label, filter.value]),
    ),
    ...(sort ? { sort } : {}),
  };
  const filterId = (filter) => filter.id || filter.label;
  const visibleFilters = filterPanelOpen
    ? filters
    : filters.filter(
        (filter) =>
          enabledFilterIds.includes(filterId(filter)) ||
          (filter.value && filter.value !== "all"),
      );
  const optionalFilters = filters.filter(
    (filter) => !enabledFilterIds.includes(filterId(filter)),
  );

  useEffect(() => {
    setEnabledFilterIds((current) =>
      Array.from(
        new Set([
          ...current.filter((id) => filters.some((filter) => filterId(filter) === id)),
          ...filters.slice(0, 2).map(filterId),
        ]),
      ),
    );
  }, [filters.length]);

  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(storageKey) || "[]");
      setSavedViews(Array.isArray(stored) ? stored : []);
    } catch {
      setSavedViews([]);
    }
  }, [storageKey]);

  const saveView = () => {
    const name = viewName.trim();
    if (!name) return;
    const next = [
      { id: globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`, name, state: snapshot },
      ...savedViews.filter(
        (item) => item.name.toLowerCase() !== name.toLowerCase(),
      ),
    ].slice(0, 12);
    setSavedViews(next);
    localStorage.setItem(storageKey, JSON.stringify(next));
    setViewName("");
    setSavePanelOpen(false);
  };

  const applyView = (event) => {
    const selected = savedViews.find((item) => item.id === event.target.value);
    if (!selected) return;
    if (onApplyState) onApplyState(selected.state);
    else {
      onQuery(selected.state.query || "");
      filters.forEach((filter) => {
        const key = filter.id || filter.label;
        if (selected.state[key] !== undefined)
          filter.onChange(selected.state[key]);
      });
      if (onSort && selected.state.sort) onSort(selected.state.sort);
    }
    setFilterPanelOpen(false);
  };

  return (
    <Card>
      <CardContent className="space-y-3 pt-5">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-end">
          <div className="min-w-0 flex-1">
            <Field
              label="Search this view"
              placeholder="Name, ID, email, code, or keyword"
              value={query}
              onChange={onQuery}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="min-w-44 text-sm font-semibold">
              Saved view
              <select
                aria-label="Saved view"
                defaultValue=""
                onChange={applyView}
                className="mt-2 h-11 w-full rounded-lg border bg-white px-3"
              >
                <option value="">Current filters</option>
                {savedViews.map((item) => (
                  <option value={item.id} key={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <Button
              type="button"
              variant="outline"
              onClick={() => setSavePanelOpen((value) => !value)}
              aria-expanded={savePanelOpen}
            >
              <Save className="h-4 w-4" /> Save view
            </Button>
            <Button
              type="button"
              variant="outline"
              className="lg:hidden"
              onClick={() => setFilterPanelOpen((value) => !value)}
              aria-expanded={filterPanelOpen}
            >
              <Filter className="h-4 w-4" /> Filters{active ? ` (${active})` : ""}
            </Button>
            {optionalFilters.length ? (
              <Button
                type="button"
                variant="outline"
                className="hidden lg:inline-flex"
                onClick={() => setFilterMenuOpen((value) => !value)}
                aria-expanded={filterMenuOpen}
              >
                <Filter className="h-4 w-4" /> Add filter
              </Button>
            ) : null}
            {onSort && sortOptions.length ? (
              <label className="min-w-36 text-sm font-semibold">
                Sort
                <select
                  aria-label="Sort"
                  value={sort}
                  onChange={(event) => onSort(event.target.value)}
                  className="mt-2 h-11 w-full rounded-lg border bg-white px-3"
                >
                  {sortOptions.map((option) => (
                    <option value={option.value} key={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <Button type="button" variant="ghost" onClick={onClear} disabled={!active}>
              Clear all
            </Button>
          </div>
        </div>
        {savePanelPresent ? (
          <div
            data-direction="down"
            data-open={savePanelShown ? "true" : "false"}
            inert={!savePanelOpen}
            className="dropdown-panel flex flex-col gap-2 rounded-xl border bg-muted/30 p-3 sm:flex-row sm:items-end"
          >
            <div className="min-w-0 flex-1">
              <Field
                label="View name"
                placeholder="e.g. Active employees without login"
                value={viewName}
                onChange={setViewName}
              />
            </div>
            <Button type="button" onClick={saveView} disabled={!viewName.trim()}>
              Save current view
            </Button>
          </div>
        ) : null}
        {filterMenuPresent ? (
          <div
            data-direction="down"
            data-open={filterMenuShown ? "true" : "false"}
            inert={!filterMenuOpen}
            className="dropdown-panel hidden flex-wrap gap-2 rounded-xl border bg-muted/30 p-3 lg:flex"
          >
            <span className="w-full text-xs font-semibold uppercase tracking-wider text-muted-foreground">Add a field to this view</span>
            {optionalFilters.map((filter) => (
              <button
                type="button"
                className="rounded-lg border bg-white px-3 py-2 text-sm font-semibold hover:border-primary"
                key={filterId(filter)}
                onClick={() => setEnabledFilterIds((current) => [...current, filterId(filter)])}
              >
                + {filter.label}
              </button>
            ))}
          </div>
        ) : null}
        <div
          className={`${filterPanelOpen ? "flex" : "hidden lg:flex"} flex-wrap items-end gap-3 rounded-xl lg:rounded-none`}
        >
          {visibleFilters.map((filter) => (
            <label className="min-w-44 flex-1 text-sm font-semibold" key={filterId(filter)}>
              {filter.label}
              <select
                aria-label={filter.label}
                value={filter.value}
                onChange={(event) => filter.onChange(event.target.value)}
                className="mt-2 h-11 w-full rounded-lg border bg-white px-3"
              >
                {filter.options.map((option) => (
                  <option value={option.value} key={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          ))}
          {children}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>
            {resultCount === undefined
              ? ""
              : `${resultCount.toLocaleString()} result${resultCount === 1 ? "" : "s"}`}
          </span>
          <span>
            {active
              ? `${active} active filter${active === 1 ? "" : "s"}`
              : "No filters applied"}
          </span>
        </div>
        {active ? (
          <div className="flex flex-wrap gap-2 text-xs">
            {query ? (
              <button
                type="button"
                className="rounded-[6px] border border-[#2E2E2E] bg-[#181818] px-2.5 py-1 font-medium text-[#E5E5E5] transition-colors hover:border-[#454545]"
                onClick={() => onQuery("")}
              >
                Search: {query} ×
              </button>
            ) : null}
            {activeFilters.map((filter) => (
              <button
                type="button"
                className="rounded-[6px] border border-[#2E2E2E] bg-[#181818] px-2.5 py-1 font-medium text-[#E5E5E5] transition-colors hover:border-[#454545]"
                key={filter.id || filter.label}
                onClick={() => filter.onChange("all")}
              >
                {filter.label}: {filter.options.find((option) => option.value === filter.value)?.label} ×
              </button>
            ))}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

function Departments({ data, refresh, notify }) {
  const defaults = { query: "", status: "all", sort: "name", page: "1", pageSize: "10" };
  const [view, setView] = useDataViewState("departments", defaults);
  const query = view.query;
  const status = view.status;
  const sort = view.sort;
  const page = Number(view.page) || 1;
  const pageSize = Number(view.pageSize) || 10;
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({ name: "", code: "", status: "active" });

  const employeesByDepartment = (id) =>
    data.employees.filter((item) => item.department_id === id);
  const jobsByDepartment = (id) =>
    data["job-profiles"].filter((item) => item.department_id === id);

  const rows = useMemo(
    () =>
      data.departments
        .filter(
          (item) =>
            (status === "all" || item.status === status) &&
            `${item.name} ${item.code}`.toLowerCase().includes(query.trim().toLowerCase()),
        )
        .sort((left, right) => {
          const leftValue = String(left[sort] || left.name).toLowerCase();
          const rightValue = String(right[sort] || right.name).toLowerCase();
          return leftValue.localeCompare(rightValue);
        }),
    [data.departments, status, query, sort],
  );

  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const visible = rows.slice((page - 1) * pageSize, page * pageSize);

  const activeCount = useMemo(
    () => data.departments.filter((item) => item.status === "active").length,
    [data.departments],
  );
  const assignedEmployeesCount = useMemo(
    () => data.employees.filter((item) => Boolean(item.department_id)).length,
    [data.employees],
  );

  const hasFilters = Boolean(query.trim()) || status !== "all" || sort !== "name";
  const clearFilters = () => setView({ ...defaults });

  const submit = async (event) => {
    event.preventDefault();
    try {
      if (modal === "create") await api.create("departments", form);
      else await api.update("departments", modal.department_id, { ...modal, ...form });
      notify(modal === "create" ? "Department created." : "Department updated.");
      setModal(null);
      await refresh();
    } catch (error) {
      notify(error.message, "error");
    }
  };

  const toggle = async (item) => {
    const employeeCount = employeesByDepartment(item.department_id).length;
    const jobCount = jobsByDepartment(item.department_id).length;
    const next = item.status === "active" ? "inactive" : "active";
    if (
      !window.confirm(
        `${next === "inactive" ? "Deactivate" : "Activate"} ${item.name}? ${employeeCount} employees and ${jobCount} jobs reference this department.`,
      )
    )
      return;
    try {
      await api.update("departments", item.department_id, { ...item, status: next });
      notify(`Department ${next}.`);
      await refresh();
    } catch (error) {
      notify(error.message, "error");
    }
  };

  return (
    <div className="space-y-6">
      <Header
        title="Departments"
        detail="Maintain tenant departments while preserving historical assignments."
        action={
          <Button
            onClick={() => {
              setForm({ name: "", code: "", status: "active" });
              setModal("create");
            }}
          >
            Add department
          </Button>
        }
      />

      <p className="text-sm text-[#A3A3A3] tabular-nums">
        {data.departments.length}{" "}
        {data.departments.length === 1 ? "department" : "departments"} · {activeCount} active ·{" "}
        {assignedEmployeesCount} assigned{" "}
        {assignedEmployeesCount === 1 ? "employee" : "employees"}
      </p>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative w-full sm:w-96 lg:w-[28rem]">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A3A3A3]"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Search departments"
            value={query}
            onChange={(event) => setView({ query: event.target.value, page: "1" })}
            placeholder="Search department name or code…"
            className="h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] pl-9 pr-3 text-sm text-white placeholder:text-[#A3A3A3] outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3 lg:justify-end">
          <div className="w-full sm:w-40">
            <select
              aria-label="Department status filter"
              value={status}
              onChange={(event) => setView({ status: event.target.value, page: "1" })}
              className="glass-select h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
            >
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>

          <div className="w-full sm:w-40">
            <select
              aria-label="Sort departments"
              value={sort}
              onChange={(event) => setView({ sort: event.target.value, page: "1" })}
              className="glass-select h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
            >
              <option value="name">Sort: Name</option>
              <option value="code">Sort: Code</option>
              <option value="status">Sort: Status</option>
            </select>
          </div>

          {hasFilters ? (
            <Button type="button" variant="ghost" size="sm" className="h-10" onClick={clearFilters}>
              Clear filters
            </Button>
          ) : null}
        </div>
      </div>

      {visible.length ? (
        <div
          tabIndex={0}
          role="region"
          aria-label="Departments list"
          className="overflow-hidden rounded-[12px] border border-[#262626] bg-[#121212] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#242424] bg-[#171717] text-xs font-semibold text-[#B3B3B3]">
                  <th scope="col" className="px-5 py-3.5 font-semibold">
                    Department
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-semibold">
                    Code
                  </th>
                  <th scope="col" className="px-5 py-3.5 text-right font-semibold">
                    Employees
                  </th>
                  <th scope="col" className="px-5 py-3.5 text-right font-semibold">
                    Jobs
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-semibold">
                    Status
                  </th>
                  <th scope="col" className="px-5 py-3.5 text-right font-semibold">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1F1F1F]">
                {visible.map((item) => (
                  <tr
                    key={item.department_id}
                    className="transition-colors hover:bg-[#171717]"
                  >
                    <td className="px-5 py-4 font-semibold text-white">{item.name}</td>
                    <td className="px-5 py-4 font-mono text-xs uppercase tracking-wide text-[#D4D4D4]">
                      {item.code}
                    </td>
                    <td className="px-5 py-4 text-right tabular-nums text-[#E5E5E5]">
                      {employeesByDepartment(item.department_id).length}
                    </td>
                    <td className="px-5 py-4 text-right tabular-nums text-[#E5E5E5]">
                      {jobsByDepartment(item.department_id).length}
                    </td>
                    <td className="px-5 py-4 whitespace-nowrap">
                      <Status value={item.status} />
                    </td>
                    <td className="px-5 py-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-2">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setForm({ name: item.name, code: item.code, status: item.status });
                            setModal(item);
                          }}
                        >
                          Edit
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => toggle(item)}>
                          {item.status === "active" ? "Deactivate" : "Activate"}
                        </Button>
                      </div>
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
            total={rows.length}
            onPage={(value) => setView({ page: String(value) })}
            onPageSize={(value) => setView({ pageSize: String(value), page: "1" })}
          />
        </div>
      ) : (
        <Empty title="No departments match" detail="Clear the filters or add a department." />
      )}

      {modal ? (
        <Modal
          title={modal === "create" ? "Add department" : "Edit department"}
          close={() => setModal(null)}
          maxWidth="max-w-lg"
        >
          <form className="space-y-5" onSubmit={submit}>
            <p className="text-sm leading-relaxed text-[#A3A3A3]">
              Departments group job profiles and employee reporting records across your organization.
            </p>
            <div className="space-y-5">
              <Field
                label="Department name"
                placeholder="e.g. People Experience"
                value={form.name}
                required
                autoFocus
                onChange={(value) => setForm({ ...form, name: value })}
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="Code"
                  placeholder="e.g. PEOPLE"
                  value={form.code}
                  required
                  onChange={(value) => setForm({ ...form, code: value.toUpperCase() })}
                />
                <label className="block text-sm font-semibold text-white">
                  Status
                  <select
                    aria-label="Department status"
                    value={form.status}
                    onChange={(event) => setForm({ ...form, status: event.target.value })}
                    className="glass-select mt-2 h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </label>
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 border-t border-white/10 pt-5">
              <ModalCancelButton onClick={() => setModal(null)}>
                Cancel
              </ModalCancelButton>
              <Button type="submit">Save department</Button>
            </div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}

function Directory({ data, refresh, notify, user, onUserChange }) {
  const viewDefaults = {
    query: "",
    status: "all",
    department: "all",
    job: "all",
    location: "all",
    sort: "name",
    page: "1",
    pageSize: "10",
  };
  const [view, setView] = useDataViewState("directory", viewDefaults);
  const query = view.query;
  const status = view.status;
  const department = view.department;
  const job = view.job;
  const location = view.location;
  const sort = view.sort;
  const page = Number(view.page) || 1;
  const pageSize = Number(view.pageSize) || 10;
  const [modal, setModal] = useState(null);
  const [detailItem, setDetailItem] = useState(null);
  const [form, setForm] = useState({});
  const [busy, setBusy] = useState(false);

  const jobs = useMemo(
    () => new Map(data["job-profiles"].map((item) => [item.job_id, item.title])),
    [data["job-profiles"]],
  );
  const activeJobs = useMemo(
    () => data["job-profiles"].filter((item) => item.status === "active"),
    [data["job-profiles"]],
  );
  const departments = useMemo(
    () => new Map(data.departments.map((item) => [item.department_id, item.name])),
    [data.departments],
  );
  const locations = useMemo(
    () => new Map(data.locations.map((item) => [item.location_id, item.name])),
    [data.locations],
  );
  const holidayCalendars = useMemo(
    () =>
      new Map(
        (data["holiday-calendars"] || []).map((item) => [item.holiday_calendar_id, item.name]),
      ),
    [data["holiday-calendars"]],
  );
  const schedules = useMemo(
    () => new Map((data["work-schedules"] || []).map((item) => [item.schedule_id, item.name])),
    [data["work-schedules"]],
  );
  const managers = useMemo(
    () => new Map(data.employees.map((item) => [item.employee_id, item.name])),
    [data.employees],
  );
  const userByEmployee = useMemo(
    () => new Map(data.users.map((item) => [item.employee_id, item])),
    [data.users],
  );

  const defaults = () => {
    const employee_id = `employee-${crypto.randomUUID()}`;
    return {
      employee_id,
      employee_number: `${user.tenant_id.toUpperCase()}-${employee_id.slice(-8).toUpperCase()}`,
      name: "",
      job_id: activeJobs[0]?.job_id || "",
      manager_id: "",
      department_id: data.departments[0]?.department_id || "",
      location_id: data.locations[0]?.location_id || "",
      holiday_calendar_id: data["holiday-calendars"][0]?.holiday_calendar_id || "",
      schedule_id: data["work-schedules"][0]?.schedule_id || "",
      start_date: new Date().toISOString().slice(0, 10),
      status: "active",
      account_enabled: false,
      account_exists: false,
      email: "",
      password: "",
      roles: ["Employee"],
    };
  };

  const rows = useMemo(
    () =>
      data.employees
        .filter(
          (item) =>
            (status === "all" || item.status === status) &&
            (department === "all" || item.department_id === department) &&
            (job === "all" || item.job_id === job) &&
            (location === "all" || item.location_id === location) &&
            `${item.name} ${item.employee_number}`
              .toLowerCase()
              .includes(query.trim().toLowerCase()),
        )
        .sort((a, b) => {
          const left = String(
            sort === "department"
              ? departments.get(a.department_id)
              : sort === "job"
                ? jobs.get(a.job_id)
                : sort === "location"
                  ? locations.get(a.location_id)
                  : a.name,
          ).toLowerCase();
          const right = String(
            sort === "department"
              ? departments.get(b.department_id)
              : sort === "job"
                ? jobs.get(b.job_id)
                : sort === "location"
                  ? locations.get(b.location_id)
                  : b.name,
          ).toLowerCase();
          return left.localeCompare(right);
        }),
    [data.employees, status, department, job, location, query, sort, departments, jobs, locations],
  );

  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const visible = rows.slice((page - 1) * pageSize, page * pageSize);
  const activeCount = useMemo(
    () => data.employees.filter((item) => item.status === "active").length,
    [data.employees],
  );
  const provisionedCount = useMemo(
    () => data.employees.filter((item) => userByEmployee.has(item.employee_id)).length,
    [data.employees, userByEmployee],
  );
  const hasFilters =
    Boolean(query.trim()) ||
    status !== "all" ||
    department !== "all" ||
    job !== "all" ||
    location !== "all" ||
    sort !== "name";
  const clearFilters = () => setView({ ...viewDefaults, status: "all" });

  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const openCreate = () => {
    setForm(defaults());
    setModal("create");
  };
  const accountRole = (account) =>
    account?.capabilities?.includes("users:write")
      ? "HR Manager"
      : account?.capabilities?.includes("leave:approve")
        ? "Reporting Manager"
        : "Employee";
  const openEdit = (item) => {
    const account = userByEmployee.get(item.employee_id);
    const roles = [accountRole(account)];
    setForm({
      ...defaults(),
      ...item,
      manager_id: item.manager_id || "",
      schedule_id: item.work_schedule?.schedule_id || "",
      account_enabled: false,
      account_exists: Boolean(account),
      email: account?.email || "",
      roles,
      initial_roles: roles,
      password: "",
    });
    setModal(item);
  };
  const copyInvitationLink = async (url) => {
    if (!url) return false;
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url);
      return true;
    }
    window.prompt("Copy this one-time invitation link:", url);
    return false;
  };
  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    const body = {
      ...(modal === "create" ? { employee_id: form.employee_id } : {}),
      employee_number: form.employee_number,
      name: form.name,
      job_id: form.job_id,
      manager_id: form.manager_id || null,
      department_id: form.department_id,
      location_id: form.location_id,
      holiday_calendar_id: form.holiday_calendar_id,
      work_schedule: { schedule_id: form.schedule_id },
      start_date: form.start_date,
      status: form.status,
    };
    try {
      if ((modal === "create" || !form.account_exists) && form.account_enabled)
        body.account = { enabled: true, email: form.email, invite: true, roles: form.roles };
      else if (form.account_exists && form.roles[0] !== form.initial_roles[0])
        body.account = { roles: form.roles };
      const result =
        modal === "create"
          ? await api.createDirectoryEntry(body)
          : await api.updateDirectoryEntry(modal.employee_id, body);
      const copied = result?.account?.invite_url
        ? await copyInvitationLink(result.account.invite_url)
        : false;
      notify(
        result?.account?.invite_url
          ? `${modal === "create" ? "Employee added" : "Employee updated"}. ${copied ? "The one-time invitation link was copied." : "Copy the one-time invitation link from the prompt."}`
          : modal === "create"
            ? "Employee added to the directory."
            : result?.account?.changed
              ? "Employee assignment and portal role updated."
              : body.account?.enabled
                ? "Employee updated and portal login created."
                : "Employee assignment updated.",
      );
      setModal(null);
      if (modal?.employee_id === user?.employee_id && result?.account?.changed)
        onUserChange(await api.me());
      else await refresh();
    } catch (error) {
      notify(error.message, "error");
    } finally {
      setBusy(false);
    }
  };
  const resetPassword = async (item) => {
    if (
      !window.confirm(
        `Generate a password reset link for ${item.name}? Their current password remains active until they use the link.`,
      )
    )
      return;
    if (busy) return;
    setBusy(true);
    try {
      const result = await api.resetDirectoryPassword(item.employee_id);
      const copied = await copyInvitationLink(result.invite_url);
      notify(
        copied
          ? "Password reset link copied. Share it securely with the employee."
          : "Copy the password reset link from the prompt.",
      );
    } catch (error) {
      notify(error.message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <Header
        title="Employee directory"
        detail="Tenant-scoped employees, reporting assignments, and portal access."
        action={<Button onClick={openCreate}>Add employee</Button>}
      />

      <p className="text-sm text-[#A3A3A3] tabular-nums">
        {data.employees.length}{" "}
        {data.employees.length === 1 ? "employee" : "employees"} · {activeCount} active ·{" "}
        {provisionedCount} with login
      </p>

      <div className="flex flex-col gap-3 2xl:flex-row 2xl:items-center 2xl:justify-between">
        <div className="relative w-full sm:w-96 lg:w-[28rem] 2xl:w-80">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A3A3A3]"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Search employees"
            value={query}
            onChange={(event) => setView({ query: event.target.value, page: "1" })}
            placeholder="Search employee name or number…"
            className="h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] pl-9 pr-3 text-sm text-white placeholder:text-[#A3A3A3] outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5 2xl:justify-end">
          <div className="w-full sm:w-36">
            <select
              aria-label="Employee status filter"
              value={status}
              onChange={(event) => setView({ status: event.target.value, page: "1" })}
              className="glass-select h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
            >
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>

          <div className="w-full sm:w-44">
            <select
              aria-label="Department filter"
              value={department}
              onChange={(event) => setView({ department: event.target.value, page: "1" })}
              className="glass-select h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
            >
              <option value="all">All departments</option>
              {data.departments.map((item) => (
                <option value={item.department_id} key={item.department_id}>
                  {item.name}
                </option>
              ))}
            </select>
          </div>

          <div className="w-full sm:w-44">
            <select
              aria-label="Job filter"
              value={job}
              onChange={(event) => setView({ job: event.target.value, page: "1" })}
              className="glass-select h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
            >
              <option value="all">All jobs</option>
              {data["job-profiles"].map((item) => (
                <option value={item.job_id} key={item.job_id}>
                  {item.title}
                </option>
              ))}
            </select>
          </div>

          <div className="w-full sm:w-40">
            <select
              aria-label="Location filter"
              value={location}
              onChange={(event) => setView({ location: event.target.value, page: "1" })}
              className="glass-select h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
            >
              <option value="all">All locations</option>
              {data.locations.map((item) => (
                <option value={item.location_id} key={item.location_id}>
                  {item.name}
                </option>
              ))}
            </select>
          </div>

          <div className="w-full sm:w-40">
            <select
              aria-label="Sort employees"
              value={sort}
              onChange={(event) => setView({ sort: event.target.value, page: "1" })}
              className="glass-select h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
            >
              <option value="name">Sort: Name</option>
              <option value="department">Sort: Department</option>
              <option value="job">Sort: Job</option>
              <option value="location">Sort: Location</option>
            </select>
          </div>

          {hasFilters ? (
            <Button type="button" variant="ghost" size="sm" className="h-10" onClick={clearFilters}>
              Clear filters
            </Button>
          ) : null}
        </div>
      </div>

      {visible.length ? (
        <div
          tabIndex={0}
          role="region"
          aria-label="Employee directory"
          className="overflow-hidden rounded-[12px] border border-[#262626] bg-[#121212] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#242424] bg-[#171717] text-xs font-semibold text-[#B3B3B3]">
                  <th scope="col" className="px-5 py-3.5 font-semibold">
                    Employee
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-semibold">
                    Job
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-semibold">
                    Department
                  </th>
                  <th scope="col" className="px-5 py-3.5 font-semibold">
                    Status
                  </th>
                  <th scope="col" className="px-5 py-3.5 text-right font-semibold">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1F1F1F]">
                {visible.map((item) => (
                  <tr
                    key={item.employee_id}
                    onClick={(event) => {
                      if (event.target.closest("button, a, input, select")) return;
                      setDetailItem(item);
                    }}
                    className="group cursor-pointer transition-colors hover:bg-[#171717]"
                  >
                    <td className="px-5 py-4 align-middle">
                      <button
                        type="button"
                        onClick={() => setDetailItem(item)}
                        className="flex w-full items-center gap-3 rounded-[8px] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                      >
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[8px] border border-[#2E2E2E] bg-[#1A1A1A] text-xs font-semibold text-white">
                          {initials(item.name)}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate font-semibold text-white transition-colors group-hover:text-accent">
                            {item.name}
                          </span>
                          <span className="mt-0.5 block truncate text-xs tabular-nums text-[#A3A3A3]">
                            {item.employee_number}
                          </span>
                        </span>
                      </button>
                    </td>
                    <td className="px-5 py-4 align-middle text-[#E5E5E5]">
                      {jobs.get(item.job_id) || "—"}
                    </td>
                    <td className="px-5 py-4 align-middle text-[#D4D4D4]">
                      {departments.get(item.department_id) || "—"}
                    </td>
                    <td className="px-5 py-4 align-middle whitespace-nowrap">
                      <Status value={item.status} />
                    </td>
                    <td className="px-5 py-4 align-middle text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-2">
                        <Button size="sm" variant="secondary" onClick={() => openEdit(item)}>
                          Edit
                        </Button>
                        {userByEmployee.has(item.employee_id) ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => resetPassword(item)}
                          >
                            Reset password
                          </Button>
                        ) : null}
                      </div>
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
            total={rows.length}
            onPage={(value) => setView({ page: String(value) })}
            onPageSize={(value) => setView({ pageSize: String(value), page: "1" })}
          />
        </div>
      ) : (
        <Empty title="No employees match" detail="Clear the filters or add an employee." />
      )}

      {detailItem ? (
        <Modal
          title="Employee details"
          closeDisabled={busy}
          close={() => setDetailItem(null)}
          maxWidth="max-w-xl"
        >
          {(() => {
            const account = userByEmployee.get(detailItem.employee_id);
            const scheduleId = detailItem.work_schedule?.schedule_id;
            return (
              <div className="space-y-5">
                <div className="flex items-center justify-between gap-4 rounded-[12px] border border-[#262626] bg-[#161616] p-4">
                  <div className="flex min-w-0 items-center gap-3.5">
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[10px] border border-[#2E2E2E] bg-[#1F1F1F] text-sm font-semibold text-white">
                      {initials(detailItem.name)}
                    </span>
                    <div className="min-w-0">
                      <h2 className="truncate text-base font-semibold text-white">
                        {detailItem.name}
                      </h2>
                      <p className="mt-0.5 truncate text-xs tabular-nums text-[#A3A3A3]">
                        {detailItem.employee_number}
                      </p>
                    </div>
                  </div>
                  <div className="shrink-0">
                    <Status value={detailItem.status} />
                  </div>
                </div>

                <dl className="grid gap-4 rounded-[12px] border border-[#262626] bg-[#141414] p-5 sm:grid-cols-2">
                  <div>
                    <dt className="text-[11px] font-medium uppercase tracking-wider text-[#8E8E8E]">
                      Job
                    </dt>
                    <dd className="mt-1 text-sm font-medium text-white">
                      {jobs.get(detailItem.job_id) || "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-medium uppercase tracking-wider text-[#8E8E8E]">
                      Department
                    </dt>
                    <dd className="mt-1 text-sm font-medium text-white">
                      {departments.get(detailItem.department_id) || "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-medium uppercase tracking-wider text-[#8E8E8E]">
                      Reporting manager
                    </dt>
                    <dd className="mt-1 text-sm font-medium text-[#E5E5E5]">
                      {managers.get(detailItem.manager_id) || "None"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-medium uppercase tracking-wider text-[#8E8E8E]">
                      Location
                    </dt>
                    <dd className="mt-1 text-sm font-medium text-[#E5E5E5]">
                      {locations.get(detailItem.location_id) || "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-medium uppercase tracking-wider text-[#8E8E8E]">
                      Start date
                    </dt>
                    <dd className="mt-1 text-sm font-medium tabular-nums text-[#E5E5E5]">
                      {date(detailItem.start_date)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-medium uppercase tracking-wider text-[#8E8E8E]">
                      Work schedule
                    </dt>
                    <dd className="mt-1 text-sm font-medium text-[#E5E5E5]">
                      {schedules.get(scheduleId) || "Default schedule"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-medium uppercase tracking-wider text-[#8E8E8E]">
                      Holiday calendar
                    </dt>
                    <dd className="mt-1 text-sm font-medium text-[#E5E5E5]">
                      {holidayCalendars.get(detailItem.holiday_calendar_id) || "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-medium uppercase tracking-wider text-[#8E8E8E]">
                      Portal login
                    </dt>
                    <dd className="mt-1 break-words text-sm font-medium text-[#E5E5E5]">
                      {account ? `${accountRole(account)} · ${account.email}` : "Not provisioned"}
                    </dd>
                  </div>
                </dl>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-5">
                  <div>
                    {account ? (
                      <Button
                        type="button"
                        variant="outline"
                        disabled={busy}
                        onClick={() => resetPassword(detailItem)}
                      >
                        Reset password
                      </Button>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-3">
                    <ModalCancelButton disabled={busy} onClick={() => setDetailItem(null)}>
                      Close
                    </ModalCancelButton>
                    <ModalCancelButton
                      variant="default"
                      disabled={busy}
                      onClick={() => {
                        const target = detailItem;
                        setDetailItem(null);
                        openEdit(target);
                      }}
                    >
                      Edit employee
                    </ModalCancelButton>
                  </div>
                </div>
              </div>
            );
          })()}
        </Modal>
      ) : null}

      {modal ? (
        <Modal
          title={modal === "create" ? "Add employee" : `Edit ${modal.name}`}
          closeDisabled={busy}
          close={() => setModal(null)}
          maxWidth="max-w-2xl"
        >
          <form className="space-y-5" onSubmit={submit}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Employee number"
                value={form.employee_number}
                required
                onChange={(value) => update("employee_number", value)}
              />
              <Field
                label="Full name"
                value={form.name}
                required
                onChange={(value) => update("name", value)}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-semibold text-white">
                Job
                <select
                  aria-label="Employee job"
                  required
                  value={form.job_id}
                  onChange={(event) => update("job_id", event.target.value)}
                  className="glass-select mt-2 h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
                >
                  {activeJobs.map((item) => (
                    <option value={item.job_id} key={item.job_id}>
                      {item.title}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-semibold text-white">
                Department
                <select
                  aria-label="Employee department"
                  required
                  value={form.department_id}
                  onChange={(event) => update("department_id", event.target.value)}
                  className="glass-select mt-2 h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
                >
                  {data.departments.map((item) => (
                    <option value={item.department_id} key={item.department_id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-semibold text-white">
                Reporting manager
                <select
                  aria-label="Reporting manager"
                  value={form.manager_id}
                  onChange={(event) => update("manager_id", event.target.value)}
                  className="glass-select mt-2 h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
                >
                  <option value="">No manager</option>
                  {data.employees
                    .filter((item) => item.employee_id !== modal?.employee_id && item.status === "active")
                    .map((item) => (
                      <option value={item.employee_id} key={item.employee_id}>
                        {item.name}
                      </option>
                    ))}
                </select>
              </label>
              <label className="text-sm font-semibold text-white">
                Location
                <select
                  aria-label="Employee location"
                  required
                  value={form.location_id}
                  onChange={(event) => update("location_id", event.target.value)}
                  className="glass-select mt-2 h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
                >
                  {data.locations.map((item) => (
                    <option value={item.location_id} key={item.location_id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-semibold text-white">
                Holiday calendar
                <select
                  aria-label="Employee holiday calendar"
                  required
                  value={form.holiday_calendar_id}
                  onChange={(event) => update("holiday_calendar_id", event.target.value)}
                  className="glass-select mt-2 h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
                >
                  {data["holiday-calendars"].map((item) => (
                    <option value={item.holiday_calendar_id} key={item.holiday_calendar_id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-semibold text-white">
                Work schedule
                <select
                  aria-label="Work schedule"
                  required
                  value={form.schedule_id}
                  onChange={(event) => update("schedule_id", event.target.value)}
                  className="glass-select mt-2 h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
                >
                  {data["work-schedules"].map((item) => (
                    <option value={item.schedule_id} key={item.schedule_id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Start date"
                type="date"
                required
                value={form.start_date}
                onChange={(value) => update("start_date", value)}
              />
              <label className="text-sm font-semibold text-white">
                Status
                <select
                  aria-label="Employee status"
                  value={form.status}
                  onChange={(event) => update("status", event.target.value)}
                  className="glass-select mt-2 h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </label>
            </div>
            {modal === "create" || !form.account_exists ? (
              <div className="space-y-3 rounded-[12px] border border-[#262626] bg-[#161616] p-4">
                <p className="text-sm font-semibold text-white">Portal access</p>
                <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-[#E5E5E5]">
                  <input
                    type="checkbox"
                    checked={form.account_enabled}
                    onChange={(event) => update("account_enabled", event.target.checked)}
                    className="h-4 w-4 rounded border-[#454545] bg-[#121212] accent-[#FACC15]"
                  />
                  Create portal login and invitation link
                </label>
                {form.account_enabled ? (
                  <div className="grid gap-4 pt-1 sm:grid-cols-2">
                    <Field
                      label="Login email"
                      type="email"
                      required
                      value={form.email}
                      onChange={(value) => update("email", value)}
                    />
                    <label className="text-sm font-semibold text-white">
                      Role
                      <select
                        aria-label="Portal role"
                        value={form.roles[0]}
                        onChange={(event) => update("roles", [event.target.value])}
                        className="glass-select mt-2 h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
                      >
                        <option>Employee</option>
                        <option>Reporting Manager</option>
                        <option>HR Manager</option>
                      </select>
                    </label>
                    <p className="text-xs text-[#A3A3A3] sm:col-span-2">
                      Saving creates a one-time invitation link. No email is sent and no password is
                      requested here.
                    </p>
                  </div>
                ) : null}
              </div>
            ) : form.account_exists ? (
              <div className="space-y-3 rounded-[12px] border border-[#262626] bg-[#161616] p-4">
                <p className="text-sm font-semibold text-white">Portal access</p>
                <label className="block text-sm font-semibold text-white">
                  Role
                  <select
                    aria-label="Portal role"
                    value={form.roles[0]}
                    onChange={(event) => update("roles", [event.target.value])}
                    className="glass-select mt-2 h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
                  >
                    <option>Employee</option>
                    <option>Reporting Manager</option>
                    <option>HR Manager</option>
                  </select>
                </label>
                <p className="text-xs text-[#A3A3A3]">
                  Role changes take effect on the account&apos;s next request and are recorded in the
                  audit log.
                </p>
              </div>
            ) : null}
            <div className="flex items-center justify-end gap-3 border-t border-white/10 pt-5">
              <ModalCancelButton disabled={busy} onClick={() => setModal(null)}>
                Cancel
              </ModalCancelButton>
              <Button type="submit" disabled={busy}>
                {busy ? "Saving employee…" : "Save employee"}
              </Button>
            </div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}

function LegacyDirectory({ data }) {
  const [query, setQuery] = useState("");
  const [includeInactive, setIncludeInactive] = useState(false);
  const jobs = new Map(
    data["job-profiles"].map((item) => [item.job_id, item.title]),
  );
  const departments = new Map(
    data.departments.map((item) => [item.department_id, item.name]),
  );
  const locations = new Map(
    data.locations.map((item) => [item.location_id, item.name]),
  );
  const managers = new Map(
    data.employees.map((item) => [item.employee_id, item.name]),
  );
  const rows = data.employees
    .filter(
      (item) =>
        (includeInactive || item.status === "active") &&
        `${item.name} ${item.employee_number}`
          .toLowerCase()
          .includes(query.toLowerCase()),
    )
    .sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="space-y-5">
      <Header
        title="Employee directory"
        detail="Tenant-scoped employees and assignments."
      />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex-1">
          <Field label="Search employees" value={query} onChange={setQuery} />
        </div>
        <label className="flex h-11 items-center gap-2 text-sm font-semibold">
          <input
            type="checkbox"
            checked={includeInactive}
            onChange={(e) => setIncludeInactive(e.target.checked)}
          />
          Include inactive
        </label>
      </div>
      {rows.length ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((item) => (
            <Card key={item.employee_id}>
              <CardContent className="flex items-center gap-4 pt-6">
                <div className="grid h-12 w-12 place-items-center rounded-xl bg-secondary font-extrabold">
                  {initials(item.name)}
                </div>
                <div>
                  <h2>{item.name}</h2>
                  <p className="text-sm text-muted-foreground">
                    {item.employee_number} ·{" "}
                    {jobs.get(item.job_id) || item.job_id}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {departments.get(item.department_id)} ·{" "}
                    {locations.get(item.location_id)}
                  </p>
                  <p className="mb-2 text-xs text-muted-foreground">
                    Manager: {managers.get(item.manager_id) || "None"} · Started{" "}
                    {date(item.start_date)}
                  </p>
                  <Status value={item.status} />
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <Empty
          title="No employees match"
          detail="Clear the search or include inactive employees."
        />
      )}
    </div>
  );
}
function Jobs({ data, refresh, notify }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [sort, setSort] = useState("title");
  const [modal, setModal] = useState(false);
  const [busy, setBusy] = useState(false);
  const departments = data.departments;
  const [form, setForm] = useState({
    title: "",
    department_id: "",
    standard_daily_mins: 480,
    standard_weekly_mins: 2400,
    is_ot_eligible: false,
    max_daily_mins: "",
    effective_from: new Date().toISOString().slice(0, 10),
  });

  useEffect(() => {
    if (departments[0] && !form.department_id)
      setForm((value) => ({
        ...value,
        department_id: departments[0].department_id,
      }));
  }, [departments, form.department_id]);

  const departmentsById = useMemo(
    () => new Map((data.departments || []).map((item) => [item.department_id, item.name])),
    [data.departments],
  );

  const assignedCountByJob = useMemo(() => {
    const counts = new Map();
    for (const emp of data.employees || []) {
      if (emp.status === "active" && emp.job_id) {
        counts.set(emp.job_id, (counts.get(emp.job_id) || 0) + 1);
      }
    }
    return counts;
  }, [data.employees]);

  const rows = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return (data["job-profiles"] || [])
      .filter((item) => {
        if (status !== "all" && item.status !== status) return false;
        if (!normalized) return true;
        const departmentName = departmentsById.get(item.department_id) || "";
        return `${item.title} ${departmentName}`.toLowerCase().includes(normalized);
      })
      .sort((left, right) => {
        if (sort === "employees") {
          return (
            (assignedCountByJob.get(right.job_id) || 0) -
              (assignedCountByJob.get(left.job_id) || 0) ||
            String(left.title || "").localeCompare(String(right.title || ""))
          );
        }
        if (sort === "department") {
          const leftDept = departmentsById.get(left.department_id) || "";
          const rightDept = departmentsById.get(right.department_id) || "";
          return (
            leftDept.localeCompare(rightDept) ||
            String(left.title || "").localeCompare(String(right.title || ""))
          );
        }
        return String(left.title || "").localeCompare(String(right.title || ""));
      });
  }, [data, status, query, sort, departmentsById, assignedCountByJob]);

  const allJobs = data["job-profiles"] || [];
  const activeCount = useMemo(
    () => allJobs.filter((item) => item.status === "active").length,
    [allJobs],
  );
  const otCount = useMemo(
    () => allJobs.filter((item) => item.status === "active" && item.is_ot_eligible).length,
    [allJobs],
  );
  const hasFilters = Boolean(query.trim()) || status !== "all" || sort !== "title";
  const clearFilters = () => {
    setQuery("");
    setStatus("all");
    setSort("title");
  };

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await api.create("job-profiles", {
        ...form,
        standard_daily_mins: Number(form.standard_daily_mins),
        standard_weekly_mins: Number(form.standard_weekly_mins),
        max_daily_mins:
          form.max_daily_mins === "" ? null : Number(form.max_daily_mins),
        effective_to: null,
        status: "active",
      });
      setModal(false);
      notify("Job profile created.");
      await refresh();
    } catch (error) {
      notify(error.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const deactivate = async (item) => {
    if (
      !window.confirm(
        `Deactivate ${item.title}? Assigned employees keep their historical job reference.`,
      )
    )
      return;
    try {
      await api.update("job-profiles", item.job_id, {
        ...item,
        status: "inactive",
      });
      notify("Job profile deactivated.");
      await refresh();
    } catch (error) {
      notify(error.message, "error");
    }
  };

  return (
    <div className="space-y-6">
      <Header
        title="Jobs and policies"
        detail="Effective-dated tenant job profiles and work limits."
        action={<Button onClick={() => setModal(true)}>Create job</Button>}
      />

      <p className="text-sm text-[#A3A3A3] tabular-nums">
        {allJobs.length} job {allJobs.length === 1 ? "profile" : "profiles"} · {activeCount} active
        {" · "}
        {otCount} overtime eligible
      </p>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative w-full sm:w-96 lg:w-[28rem]">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A3A3A3]"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Search job profiles"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search job title or department…"
            className="h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] pl-9 pr-3 text-sm text-white placeholder:text-[#A3A3A3] outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3 lg:justify-end">
          <div className="w-full sm:w-40">
            <select
              aria-label="Job profile status filter"
              value={status}
              onChange={(event) => setStatus(event.target.value)}
              className="glass-select h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
            >
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>

          <div className="w-full sm:w-44">
            <select
              aria-label="Sort job profiles"
              value={sort}
              onChange={(event) => setSort(event.target.value)}
              className="glass-select h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
            >
              <option value="title">Sort: Title</option>
              <option value="department">Sort: Department</option>
              <option value="employees">Sort: Assigned</option>
            </select>
          </div>

          {hasFilters ? (
            <Button type="button" variant="ghost" size="sm" className="h-10" onClick={clearFilters}>
              Clear filters
            </Button>
          ) : null}
        </div>
      </div>

      {rows.length ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {rows.map((item) => {
            const departmentName = departmentsById.get(item.department_id) || "Unassigned";
            const assignedCount = assignedCountByJob.get(item.job_id) || 0;
            return (
              <article
                key={item.job_id}
                className="flex min-w-0 flex-col justify-between rounded-[12px] border border-[#262626] bg-[#121212] p-5 transition-colors hover:border-[#363636]"
              >
                <div>
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <h2 className="truncate text-base font-semibold tracking-tight text-white">
                        {item.title}
                      </h2>
                      <p className="mt-1 truncate text-xs text-[#A3A3A3]">
                        {departmentName}
                        {item.effective_from ? ` · Effective ${date(item.effective_from)}` : ""}
                      </p>
                    </div>
                    <div className="shrink-0 pt-0.5">
                      <Status value={item.status} />
                    </div>
                  </div>

                  <div className="mt-5 grid grid-cols-3 gap-4 border-y border-[#1F1F1F] py-4">
                    <div>
                      <p className="text-[11px] font-medium text-[#8E8E8E]">Daily schedule</p>
                      <p className="mt-1 text-sm font-semibold tabular-nums text-white">
                        {formatHoursMins(item.standard_daily_mins)}
                      </p>
                      <p className="mt-0.5 text-[11px] tabular-nums text-[#8E8E8E]">
                        {item.standard_daily_mins} min
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-medium text-[#8E8E8E]">Weekly schedule</p>
                      <p className="mt-1 text-sm font-semibold tabular-nums text-white">
                        {formatHoursMins(item.standard_weekly_mins)}
                      </p>
                      <p className="mt-0.5 text-[11px] tabular-nums text-[#8E8E8E]">
                        {item.standard_weekly_mins} min
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-medium text-[#8E8E8E]">Assigned</p>
                      <p className="mt-1 text-sm font-semibold tabular-nums text-white">
                        {assignedCount} {assignedCount === 1 ? "person" : "people"}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#8E8E8E]">Active roster</p>
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs font-medium text-[#B3B3B3]">
                    {item.is_ot_eligible
                      ? "Overtime eligible"
                      : "Standard schedule · limit exceptions only"}
                    {item.max_daily_mins ? ` · Max ${formatHoursMins(item.max_daily_mins)}/day` : ""}
                  </p>
                  {item.status === "active" ? (
                    <Button size="sm" variant="outline" onClick={() => deactivate(item)}>
                      Deactivate
                    </Button>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <Empty
          title="No jobs match"
          detail="Clear the search or create a job profile."
        />
      )}

      {modal && (
        <Modal
          title="Create job profile"
          closeDisabled={busy}
          close={() => setModal(false)}
          maxWidth="max-w-lg"
        >
          <form className="space-y-5" onSubmit={submit}>
            <p className="text-sm leading-relaxed text-[#A3A3A3]">
              Configure working hour targets, overtime rules, and effective dates for a role.
            </p>
            <div className="space-y-5">
              <Field
                label="Title"
                placeholder="e.g. Operations Coordinator"
                value={form.title}
                required
                autoFocus
                onChange={(v) => setForm({ ...form, title: v })}
              />
              <label className="block text-sm font-semibold text-white">
                Department
                <select
                  aria-label="Department"
                  required
                  value={form.department_id}
                  onChange={(e) =>
                    setForm({ ...form, department_id: e.target.value })
                  }
                  className="glass-select mt-2 h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
                >
                  {departments.map((item) => (
                    <option key={item.department_id} value={item.department_id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="Daily minutes"
                  type="number"
                  min="0"
                  value={form.standard_daily_mins}
                  onChange={(v) => setForm({ ...form, standard_daily_mins: v })}
                />
                <Field
                  label="Weekly minutes"
                  type="number"
                  min="0"
                  value={form.standard_weekly_mins}
                  onChange={(v) => setForm({ ...form, standard_weekly_mins: v })}
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="Maximum daily minutes"
                  type="number"
                  min={form.standard_daily_mins}
                  placeholder="Optional"
                  value={form.max_daily_mins}
                  onChange={(v) => setForm({ ...form, max_daily_mins: v })}
                />
                <Field
                  label="Effective from"
                  type="date"
                  value={form.effective_from}
                  required
                  onChange={(v) => setForm({ ...form, effective_from: v })}
                />
              </div>
              <label className="inline-flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-[#E5E5E5] transition-colors hover:border-[#454545]">
                <input
                  type="checkbox"
                  checked={form.is_ot_eligible}
                  onChange={(e) =>
                    setForm({ ...form, is_ot_eligible: e.target.checked })
                  }
                  className="h-4 w-4 rounded border-[#454545] bg-[#121212] accent-[#FACC15]"
                />
                <span>Overtime eligible</span>
              </label>
            </div>
            <div className="flex items-center justify-end gap-3 border-t border-white/10 pt-5">
              <ModalCancelButton disabled={busy} onClick={() => setModal(false)}>
                Cancel
              </ModalCancelButton>
              <Button type="submit" disabled={busy}>
                {busy ? "Creating job…" : "Create job"}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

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
    <div className="space-y-6">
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
        className="tab-underline-list flex items-center gap-6 overflow-x-auto whitespace-nowrap border-b border-[#262626]"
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
              className={`tab-underline-item relative shrink-0 pb-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                selected ? "text-white" : "text-[#A3A3A3] hover:text-white"
              }`}
            >
              <span>{item.label}</span>
              {item.id === "clock-out" && openSessionCount !== null ? (
                <span className="ml-1.5 text-xs font-medium text-[#8C8C8C] tabular-nums">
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
  const hasFilters =
    Boolean(query.trim()) ||
    status !== "all" ||
    department !== "all" ||
    manager !== "all" ||
    job !== "all" ||
    location !== "all" ||
    leaveType !== "all" ||
    (preset === "payroll-timesheet"
      ? selectedMonth !== defaults.month
      : from !== defaults.from || to !== defaults.to);

  const selectClass =
    "glass-select h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30";
  const dateInputClass =
    "h-10 rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30";

  const formatCellValue = (key, row) => {
    if (key === "as_of" || key === "start_date" || key === "end_date") {
      return row[key] ? date(row[key]) : "—";
    }
    if (key.includes("mins")) return `${Number(row[key] || 0).toLocaleString()} min`;
    if (NUMERIC_REPORT_KEYS.has(key)) return row[key] ?? 0;
    return row[key] || "—";
  };

  return (
    <div className="space-y-6">
      <Header
        title="Organization reports"
        detail="Tenant-wide reporting for HR and payroll preparation. Exports include every matching row."
        action={
          <Button onClick={download} disabled={loading}>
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
        className="tab-underline-list flex items-center gap-6 overflow-x-auto whitespace-nowrap border-b border-[#262626]"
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
              className={`tab-underline-item relative shrink-0 pb-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                selected ? "text-white" : "text-[#A3A3A3] hover:text-white"
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" aria-labelledby={`report-tab-${preset}`} className="space-y-5">
        <div className="space-y-3">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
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
                className="h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] pl-9 pr-3 text-sm text-white placeholder:text-[#A3A3A3] outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3 lg:justify-end">
              {preset === "payroll-timesheet" ? (
                <label className="inline-flex items-center gap-2 text-xs font-medium text-[#A3A3A3]">
                  <span>Month</span>
                  <input
                    aria-label="Report month"
                    type="month"
                    value={month}
                    onChange={(event) => setFilter("month", event.target.value)}
                    className={dateInputClass}
                  />
                </label>
              ) : (
                <div className="flex flex-wrap items-center gap-2.5">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-[#A3A3A3]">
                    <span>From</span>
                    <input
                      aria-label="Report from"
                      type="date"
                      value={from}
                      onChange={(event) => setFilter("from", event.target.value)}
                      className={dateInputClass}
                    />
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-[#A3A3A3]">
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
                  className="h-10 shrink-0"
                  onClick={() => setView({ ...defaults, preset })}
                >
                  Clear filters
                </Button>
              ) : null}
            </div>
          </div>

          <div
            className={`grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3 ${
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
            <aside
              aria-label="Report note"
              className="rounded-[10px] border border-[#262626] bg-[#121212] px-5 py-4"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-sm font-semibold text-white">
                  {report?.title}
                </h2>
                <p className="text-xs text-[#9E9E9E] tabular-nums">
                  {formatCount(report?.total || 0, "matching row", "matching rows")} · Generated{" "}
                  {dateTime(report?.generated_at)} · {report?.tenant?.timezone}
                </p>
              </div>
              <p className="mt-2 max-w-4xl text-sm leading-relaxed text-[#B8B8B8]">
                {report?.basis}
              </p>
            </aside>

            {report?.items?.length ? (
              <div
                tabIndex={0}
                role="region"
                aria-label={report?.title || "Report table"}
                className="overflow-hidden rounded-[12px] border border-[#262626] bg-[#121212] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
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
            ) : (
              <Empty
                title="No report rows"
                detail="Adjust the date range or filters."
              />
            )}
          </AnimatedContent>
        )}
      </div>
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
    <div className="space-y-6">
      <Header
        title="Leave policies"
        detail="Create each policy once, then assign the jobs that use it."
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => setModal("type")}>
              New leave type
            </Button>
            <Button onClick={openCreateMapping}>New policy</Button>
          </div>
        }
      />

      <p className="text-sm text-[#A3A3A3] tabular-nums">
        {groupedPolicies.length} leave{" "}
        {groupedPolicies.length === 1 ? "policy" : "policies"} · {activePoliciesCount} active ·{" "}
        {activeJobs.length} active {activeJobs.length === 1 ? "job" : "jobs"}
      </p>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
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
            className="h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] pl-9 pr-3 text-sm text-white placeholder:text-[#A3A3A3] outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3 lg:justify-end">
          <div className="w-full sm:w-40">
            <select
              aria-label="Policy status filter"
              value={status}
              onChange={(event) => setStatus(event.target.value)}
              className="glass-select h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
            >
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>

          <div className="w-full sm:w-44">
            <select
              aria-label="Sort leave policies"
              value={sort}
              onChange={(event) => setSort(event.target.value)}
              className="glass-select h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
            >
              <option value="leave_type">Sort: Leave type</option>
              <option value="jobs">Sort: Assigned jobs</option>
              <option value="allowance">Sort: Allowance</option>
            </select>
          </div>

          {hasFilters ? (
            <Button type="button" variant="ghost" size="sm" className="h-10" onClick={clearFilters}>
              Clear filters
            </Button>
          ) : null}
        </div>
      </div>

      {visiblePolicies.length ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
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
      ) : (
        <Empty
          title="No policies"
          detail="No active leave policies are configured."
        />
      )}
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
  const hasFilters =
    Boolean(query.trim()) ||
    action !== "all" ||
    target !== "all" ||
    actor !== "all" ||
    Boolean(from) ||
    Boolean(to) ||
    sort !== "newest";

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
    <div className="space-y-6">
      <Header
        title="Audit events"
        detail="Immutable tenant activity with filtered CSV export. Times use the organization timezone."
        action={
          <Button
            onClick={exportCsv}
            disabled={loading || Boolean(error) || query !== debouncedQuery}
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

      <div className="space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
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
              className="h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] pl-9 pr-3 text-sm text-white placeholder:text-[#A3A3A3] outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5 lg:justify-end">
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

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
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
        <div
          tabIndex={0}
          role="region"
          aria-label="Audit events list"
          className="overflow-hidden rounded-[12px] border border-[#262626] bg-[#121212] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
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
      ) : (
        <Empty
          title="No audit activity matches"
          detail="Clear a filter or broaden the date range."
        />
      )}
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

function Header({ title, detail, action }) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">{title}</h1>
        {detail ? <p className="mt-2 text-sm text-[#B3B3B3]">{detail}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

function LocalDateTime() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const formatted = new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(now);
  return <time className="tabular-nums" dateTime={now.toISOString()}>{formatted}</time>;
}

function Field({ label, onChange, error, helperText, id, className, shape = "default", compact = false, required = false, ...props }) {
  const generatedId = useId();
  const inputId = id || `field-${generatedId.replace(/:/g, "")}`;
  if (label === "Organization ID" && window.location.hash.startsWith("#/register")) return null;
  const invitePassword = label === "Temporary password";
  const contextualHelperText = helperText || (invitePassword ? "Optional: leave blank to generate a unique one-time invitation link to copy and paste." : label === "Organization name" && window.location.hash.startsWith("#/register") ? "Your workspace identifier is generated automatically." : "");
  const helperId = contextualHelperText ? `${inputId}-help` : "";
  const errorId = error ? `${inputId}-error` : "";
  const {
    ["aria-describedby"]: externalDescribedBy,
    name: explicitName,
    ...inputProps
  } = props;
  const inputName = explicitName || {
    "Organization ID": "tenant_id",
    "Organization name": "name",
    Timezone: "timezone",
    Locale: "locale",
    Currency: "currency",
    "Support email": "support_email",
    "Full name": "full_name",
    "Employee number": "employee_number",
    Email: "email",
  }[label];
  const describedBy = [externalDescribedBy, helperId, errorId].filter(Boolean).join(" ") || undefined;
  const sizeSpacing = compact ? "mt-2 h-10" : "mt-2 h-10";
  const shapeClasses = shape === "pill" ? "rounded-full px-4" : "rounded-[8px] px-3";
  return (
    <label className="block text-sm font-semibold" htmlFor={inputId}>
      {label}{required && !invitePassword ? <span aria-hidden="true" className="ml-1 text-red-700">*</span> : null}
      <input
        id={inputId}
        aria-label={label}
        name={inputName}
        aria-invalid={Boolean(error)}
        aria-describedby={describedBy}
        required={required && !invitePassword}
        onChange={(e) => onChange(e.target.value)}
        className={`${sizeSpacing} w-full ${shapeClasses} border bg-white text-sm outline-none transition hover:border-[#454545] focus:border-accent focus:ring-2 disabled:cursor-not-allowed ${error ? "border-red-500 focus:ring-red-500" : "focus:ring-accent/30"} ${className || ""}`}
        {...inputProps}
      />
      {contextualHelperText ? <p id={helperId} className="mt-1 text-xs font-normal text-muted-foreground">{contextualHelperText}</p> : null}
      {error ? <p id={errorId} role="alert" className="mt-1 text-sm font-normal text-red-700">{error}</p> : null}
    </label>
  );
}

function Row({ label, value }) {
  return (
    <div>
      <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
        {label}
      </p>
      <p className="mt-1 font-semibold">{value ?? "—"}</p>
    </div>
  );
}

function PlatformOverviewLegacy({ onEnter, notify }) {
  const [tenants, setTenants] = useState([]);
  const [access, setAccess] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [tenantRows, accessRows] = await Promise.all([
        api.platformTenants(),
        api.platformAccess(),
      ]);
      setTenants(tenantRows);
      setAccess(accessRows);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  const rows = tenants.filter(
    (tenant) =>
      (status === "all" || tenant.status === status) &&
      `${tenant.name} ${tenant.tenant_id}`.toLowerCase().includes(query.toLowerCase()),
  );
  if (loading) return <Loading />;
  if (error) return <ErrorState message={error} retry={load} />;
  return (
    <div className="space-y-5">
      <Header title="Platform overview" detail="Global organization and access control plane." />
      <div className="grid gap-4 sm:grid-cols-3">
        <Metric value={tenants.length} label="Organizations" />
        <Metric value={tenants.filter((item) => item.status === "active").length} label="Active organizations" />
        <Metric value={access.length} label="Tenant access assignments" />
      </div>
      <Card>
        <CardHeader><CardTitle>Organizations</CardTitle><CardDescription>Enter an organization to operate its HR workspace.</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row">
            <Field label="Search organizations" value={query} onChange={setQuery} />
            <label className="text-sm font-semibold">Status<select aria-label="Organization status" value={status} onChange={(event) => setStatus(event.target.value)} className="mt-2 h-11 rounded-lg border bg-white px-3"><option value="all">All statuses</option><option value="active">Active</option><option value="suspended">Suspended</option></select></label>
          </div>
          {rows.length ? rows.map((tenant) => (
            <div key={tenant.tenant_id} className="flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between">
              <div><h2>{tenant.name}</h2><p className="text-sm text-muted-foreground">{tenant.tenant_id} · {tenant.active_employees} active employees · {tenant.pending_requests} pending requests</p></div>
              <div className="flex flex-wrap gap-2"><Status value={tenant.status} /><Button onClick={() => onEnter(tenant.tenant_id)}>Enter organization</Button></div>
            </div>
          )) : <Empty title="No organizations match" detail="Clear the search or status filter." />}
        </CardContent>
      </Card>
      <p className="text-sm text-muted-foreground">Platform actions are audited separately from tenant HR activity.</p>
    </div>
  );
}

const formatCount = (count, singular, many) => `${count} ${count === 1 ? singular : many}`;

function OrganizationActionsMenu({ tenant, onEdit, onChangeStatus, onResend }) {
  const [open, setOpen] = useState(false);
  const [menuPresent, menuShown] = useAnimatedPresence(open);
  const [menuPos, setMenuPos] = useState({ top: 0, bottom: 0, right: 24, openUp: false });
  const containerRef = useRef(null);
  const triggerRef = useRef(null);

  const toggleMenu = () => {
    if (!open && triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      const menuHeight = 140;
      const openUp = rect.bottom + menuHeight > window.innerHeight - 16;
      setMenuPos({
        top: rect.bottom + 8,
        bottom: Math.max(16, window.innerHeight - rect.top + 8),
        right: Math.max(16, window.innerWidth - rect.right),
        openUp,
      });
    }
    setOpen((current) => !current);
  };

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event) => {
      if (!containerRef.current?.contains(event.target)) setOpen(false);
    };
    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const onViewportChange = () => setOpen(false);
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", onViewportChange, true);
    window.addEventListener("resize", onViewportChange);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", onViewportChange, true);
      window.removeEventListener("resize", onViewportChange);
    };
  }, [open]);

  const runAction = (callback) => {
    setOpen(false);
    callback();
  };

  return (
    <div ref={containerRef} className="inline-block">
      <Button
        ref={triggerRef}
        type="button"
        variant="secondary"
        size="icon"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`More actions for ${tenant.name}`}
        onClick={toggleMenu}
        className={open ? "border-[#4A4A4A] bg-[#242424] text-white" : ""}
      >
        <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
      </Button>
      {menuPresent ? (
        <div
          role="menu"
          aria-label={`Actions for ${tenant.name}`}
          data-direction={menuPos.openUp ? "right-up" : "right-down"}
          data-open={menuShown ? "true" : "false"}
          inert={!open}
          style={
            menuPos.openUp
              ? {
                  position: "fixed",
                  bottom: `${menuPos.bottom}px`,
                  right: `${menuPos.right}px`,
                }
              : {
                  position: "fixed",
                  top: `${menuPos.top}px`,
                  right: `${menuPos.right}px`,
                }
          }
          className="glass-surface dropdown-panel z-50 w-48 rounded-[20px] border p-2 text-left text-white"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => runAction(onEdit)}
            className="flex w-full items-center gap-2 rounded-[8px] px-3 py-2 text-left text-sm font-medium text-[#F5F5F5] transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <Pencil className="h-4 w-4 text-[#B3B3B3]" aria-hidden="true" />
            <span>Edit</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => runAction(onChangeStatus)}
            className="flex w-full items-center gap-2 rounded-[8px] px-3 py-2 text-left text-sm font-medium text-[#F5F5F5] transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {tenant.status === "active" ? (
              <PauseCircle className="h-4 w-4 text-[#B3B3B3]" aria-hidden="true" />
            ) : (
              <PlayCircle className="h-4 w-4 text-[#B3B3B3]" aria-hidden="true" />
            )}
            <span>{tenant.status === "active" ? "Suspend" : "Reactivate"}</span>
          </button>
          {tenant.invitation?.status !== "accepted" ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => runAction(onResend)}
              className="flex w-full items-center gap-2 rounded-[8px] px-3 py-2 text-left text-sm font-medium text-[#F5F5F5] transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <Mail className="h-4 w-4 text-[#B3B3B3]" aria-hidden="true" />
              <span>Resend invite</span>
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function PlatformOverview({ onEnter, notify }) {
  const [tenants, setTenants] = useState([]);
  const [access, setAccess] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState("");
  const defaults = () => ({ tenant_id: "", name: "", timezone: "Asia/Manila", locale: "en-PH", week_start: "1", currency: "PHP", support_email: "", initial_admin: { display_name: "", email: "" } });
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [tenantRows, accessRows] = await Promise.all([api.platformTenants(), api.platformAccess()]);
      setTenants(tenantRows);
      setAccess(accessRows);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);
  const rows = tenants.filter((tenant) => (status === "all" || tenant.status === status) && `${tenant.name} ${tenant.tenant_id}`.toLowerCase().includes(query.toLowerCase()));
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const close = () => { setModal(null); setForm(null); setModalError(""); };
  const openCreate = () => { setModalError(""); setForm(defaults()); setModal("create"); };
  const openEdit = (tenant) => { setModalError(""); setForm({ ...defaults(), ...tenant, support_email: tenant.settings?.support_email || "" }); setModal("edit"); };
  const copyInvitationUrl = async (url) => {
    if (!url) return false;
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(url);
    else window.prompt("Copy this one-time invitation link:", url);
    return true;
  };
  const save = async (event) => {
    event.preventDefault();
    // Browser autofill can update the visible input value without firing a
    // React change event. Read named controls at submit time so the API gets
    // the values the user can actually see.
    const nativeForm = new FormData(event.currentTarget);
    const nativeValue = (name, fallback = "") => {
      const value = nativeForm.get(name);
      return value === null ? fallback : String(value).trim();
    };
    const submitted = {
      ...form,
      tenant_id: nativeValue("tenant_id", form.tenant_id).toLowerCase(),
      name: nativeValue("name", form.name),
      timezone: nativeValue("timezone", form.timezone),
      locale: nativeValue("locale", form.locale),
      currency: nativeValue("currency", form.currency).toUpperCase(),
      week_start: nativeValue("week_start", String(form.week_start)),
      support_email: nativeValue("support_email", form.support_email),
      initial_admin: {
        ...form.initial_admin,
        display_name: nativeValue("full_name", form.initial_admin?.display_name),
        email: nativeValue("email", form.initial_admin?.email),
      },
    };
    setBusy(true);
    setModalError("");
    try {
      if (modal === "create") {
        const created = await api.createPlatformTenant({ ...submitted, week_start: Number(submitted.week_start), support_email: submitted.support_email || undefined });
        const copied = await copyInvitationUrl(created.invite_url);
        notify(copied ? "Organization created. Invitation link copied." : created.invitation_delivery === "sent" ? "Organization created and invitation sent." : created.invitation_delivery === "failed" ? "Organization created, but the invitation could not be delivered. Use Resend invite after checking delivery configuration." : "Organization created. Invitation delivery is not configured.");
      } else {
        await api.updatePlatformTenant(submitted.tenant_id, { name: submitted.name, timezone: submitted.timezone, locale: submitted.locale, week_start: Number(submitted.week_start), currency: submitted.currency, support_email: submitted.support_email || undefined });
        notify("Organization details updated.");
      }
      close();
      await load();
    } catch (failure) {
      setModalError(failure.message);
      notify(failure.message, "error");
    } finally {
      setBusy(false);
    }
  };
  const changeStatus = async (tenant) => {
    const next = tenant.status === "active" ? "suspended" : "active";
    if (!window.confirm(`${next === "suspended" ? "Suspend" : "Reactivate"} ${tenant.name}?`)) return;
    try {
      await api.updatePlatformTenantStatus(tenant.tenant_id, next, `Platform administrator changed organization status to ${next}`);
      notify(`${tenant.name} is now ${next}.`);
      await load();
    } catch (failure) { notify(failure.message, "error"); }
  };
  const resend = async (tenant) => {
    try {
      const result = await api.resendPlatformInvitation(tenant.tenant_id, "Platform administrator resent the HR invitation");
      const copied = await copyInvitationUrl(result.invite_url);
      notify(copied ? "Invitation refreshed. The one-time link was copied." : result.invitation_delivery === "sent" ? "Invitation resent." : result.invitation_delivery === "failed" ? "Invitation refreshed, but delivery failed." : "Invitation refreshed; delivery is not configured.");
      await load();
    } catch (failure) { notify(failure.message, "error"); }
  };
  const copyInviteLink = async (tenant) => {
    try {
      const result = await api.generatePlatformInvitationLink(tenant.tenant_id);
      const copied = await copyInvitationUrl(result.invite_url);
      notify(copied ? "Invitation link generated and copied. Share it securely with the HR administrator." : "Invitation link generated.");
      await load();
    } catch (failure) { notify(failure.message, "error"); }
  };
  if (loading) return <Loading />;
  if (error) return <ErrorState message={error} retry={load} />;
  const activeCount = tenants.filter((item) => item.status === "active").length;
  const hasFilters = Boolean(query.trim()) || status !== "all";
  return (
    <div className="space-y-6">
      <Header
        title="Platform overview"
        detail="Manage organizations and who can access them."
        action={<Button onClick={openCreate}>Create organization</Button>}
      />

      <p className="text-sm text-[#B3B3B3] tabular-nums">
        {formatCount(tenants.length, "organization", "organizations")},{" "}
        {activeCount} active,{" "}
        {formatCount(access.length, "tenant access assignment", "tenant access assignments")}
      </p>

      <section aria-labelledby="platform-orgs-title" className="space-y-3">
        <h2 id="platform-orgs-title" className="sr-only">
          Organizations
        </h2>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:w-80">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A3A3A3]"
              aria-hidden="true"
            />
            <input
              id="platform-org-search"
              aria-label="Search organizations"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search by name or ID…"
              className="h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] pl-9 pr-3 text-sm text-white placeholder:text-[#A3A3A3] outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
            />
          </div>
          <div className="w-full sm:w-44">
            <select
              id="platform-org-status"
              aria-label="Organization status"
              value={status}
              onChange={(event) => setStatus(event.target.value)}
              className="glass-select h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
            >
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
            </select>
          </div>
        </div>

        {rows.length ? (
          <div
            tabIndex={0}
            role="region"
            aria-label="Organizations"
            className="overflow-x-auto rounded-[12px] border border-[#262626] bg-[#121212] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <table className="w-full min-w-[780px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#242424] bg-[#171717] text-xs font-semibold text-[#B3B3B3]">
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Organization
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">
                    Active employees
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">
                    Pending requests
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    HR invitation
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1F1F1F]">
                {rows.map((tenant) => {
                  const invitationLabel = tenant.invitation?.status
                    ? `${human(tenant.invitation.status)}${tenant.invitation.email ? ` · ${tenant.invitation.email}` : ""}`
                    : "Not created";
                  return (
                    <tr
                      key={tenant.tenant_id}
                      className="transition-colors hover:bg-[#171717]"
                    >
                      <td className="px-4 py-3">
                        <div className="font-semibold text-white">{tenant.name}</div>
                        <div className="mt-1 font-mono text-xs text-[#A3A3A3]">
                          {tenant.tenant_id}
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <Status value={tenant.status} />
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap tabular-nums text-[#E5E5E5]">
                        {formatCount(tenant.active_employees, "employee", "employees")}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap tabular-nums text-[#E5E5E5]">
                        {formatCount(
                          tenant.pending_requests,
                          "pending request",
                          "pending requests",
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-[#D4D4D4]">
                        {invitationLabel}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => onEnter(tenant.tenant_id)}
                          >
                            Enter organization
                          </Button>
                          <OrganizationActionsMenu
                            tenant={tenant}
                            onEdit={() => openEdit(tenant)}
                            onChangeStatus={() => changeStatus(tenant)}
                            onResend={() => resend(tenant)}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            title="No organizations match"
            detail="Clear or adjust the search or status filter."
            action={
              hasFilters ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setQuery("");
                    setStatus("all");
                  }}
                >
                  Reset filters
                </Button>
              ) : null
            }
          />
        )}
      </section>
      {modal ? (
        <Modal
          title={modal === "create" ? "Create organization" : `Edit ${form.name}`}
          close={close}
          maxWidth="max-w-3xl"
        >
          <form className="space-y-6" onSubmit={save}>
            {modalError ? (
              <p
                role="alert"
                className="rounded-[8px] border border-[#5C2323] bg-[#1A1010] px-4 py-3 text-sm text-[#FECACA]"
              >
                {modalError}
              </p>
            ) : null}
            <div className="grid gap-4 sm:grid-cols-3">
              {modal === "create" ? (
                <Field
                  label="Organization ID"
                  required
                  autoFocus
                  compact
                  pattern="[a-z0-9][a-z0-9\-]{1,47}"
                  placeholder="e.g. opg-ops"
                  value={form.tenant_id}
                  onChange={(value) => update("tenant_id", value.toLowerCase())}
                />
              ) : (
                <Field
                  label="Organization ID"
                  compact
                  value={form.tenant_id}
                  disabled
                  onChange={() => {}}
                />
              )}
              <Field
                label="Organization name"
                required
                autoFocus={modal !== "create"}
                compact
                placeholder="e.g. OPG Operations"
                value={form.name}
                onChange={(value) => update("name", value)}
              />
              <Field
                label="Support email"
                type="email"
                compact
                placeholder="hr@company.com"
                value={form.support_email}
                onChange={(value) => update("support_email", value)}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-4">
              <Field
                label="Timezone"
                required
                compact
                value={form.timezone}
                onChange={(value) => update("timezone", value)}
              />
              <Field
                label="Locale"
                required
                compact
                value={form.locale}
                onChange={(value) => update("locale", value)}
              />
              <Field
                label="Currency"
                required
                compact
                value={form.currency}
                onChange={(value) => update("currency", value.toUpperCase())}
              />
              <label className="block text-sm font-semibold">
                Week starts
                <select
                  aria-label="Week starts"
                  value={form.week_start}
                  onChange={(event) => update("week_start", event.target.value)}
                  className="glass-select mt-2 h-10 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-sm text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30"
                >
                  <option value="0">Sunday</option>
                  <option value="1">Monday</option>
                  <option value="6">Saturday</option>
                </select>
              </label>
            </div>
            {modal === "create" ? (
              <div className="space-y-4 rounded-[12px] border border-[#292929] bg-[#161616] p-6">
                <div>
                  <p className="text-sm font-semibold text-white">Initial HR administrator</p>
                  <p className="mt-1 text-xs text-[#A3A3A3]">
                    Receives a one-time invitation link (no password shown here).
                  </p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field
                    label="Full name"
                    required
                    compact
                    placeholder="Alex Morgan"
                    value={form.initial_admin.display_name}
                    onChange={(value) =>
                      setForm((current) => ({
                        ...current,
                        initial_admin: { ...current.initial_admin, display_name: value },
                      }))
                    }
                  />
                  <Field
                    label="Email"
                    type="email"
                    required
                    compact
                    placeholder="alex@company.com"
                    value={form.initial_admin.email}
                    onChange={(value) =>
                      setForm((current) => ({
                        ...current,
                        initial_admin: { ...current.initial_admin, email: value },
                      }))
                    }
                  />
                </div>
              </div>
            ) : null}
            <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-end">
              <ModalCancelButton onClick={close}>
                Cancel
              </ModalCancelButton>
              <Button disabled={busy}>
                {busy ? "Saving…" : "Save organization"}
              </Button>
            </div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}

function PlatformAccess() {
  const [rows, setRows] = useState([]);
  const [error, setError] = useState("");
  useEffect(() => {
    api.platformAccess().then(setRows).catch((failure) => setError(failure.message));
  }, []);
  return (
    <div className="space-y-6">
      <Header
        title="Access and roles"
        detail="Platform assignments and tenant workspaces."
        action={
          !error ? (
            <span className="inline-flex items-center gap-2 text-xs font-medium tabular-nums text-neutral-300">
              <span className="h-2 w-2 rounded-full bg-accent" aria-hidden="true" />
              {rows.length} assignment{rows.length === 1 ? "" : "s"}
            </span>
          ) : null
        }
      />
      {error ? (
        <ErrorState message={error} retry={() => window.location.reload()} />
      ) : (
        <section aria-labelledby="platform-access-table-title" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="platform-access-table-title" className="text-base font-bold tracking-tight text-white">
              Administrator workspace access
            </h2>
            <p className="text-xs text-neutral-400">
              Global platform roles mapped per tenant
            </p>
          </div>
          <div
            tabIndex={0}
            role="region"
            aria-labelledby="platform-access-table-title"
            className="overflow-x-auto rounded-3xl border border-white/20 bg-white/[0.08] shadow-[0_24px_60px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.22)] backdrop-blur-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <table className="w-full min-w-[640px] border-separate border-spacing-0 text-left text-sm">
              <thead>
                <tr className="bg-white/[0.07] text-[11px] font-bold uppercase tracking-[0.14em] text-neutral-300">
                  {["Administrator", "Email", "Organization", "Tenant role", "Status"].map((label) => (
                    <th key={label} scope="col" className="border-b border-white/15 px-5 py-4">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {rows.length ? (
                  rows.map((row) => (
                    <tr
                      key={`${row.platform_user_id}-${row.tenant_id}`}
                      className="transition-colors hover:bg-white/[0.06]"
                    >
                      <th scope="row" className="border-b border-white/10 px-5 py-4 font-semibold text-white">
                        {row.display_name}
                      </th>
                      <td className="border-b border-white/10 px-5 py-4 text-neutral-300">
                        {row.email}
                      </td>
                      <td className="border-b border-white/10 px-5 py-4 font-mono text-xs text-neutral-200">
                        {row.tenant_id}
                      </td>
                      <td className="border-b border-white/10 px-5 py-4 text-neutral-200">
                        {row.roles?.join(", ")}
                      </td>
                      <td className="border-b border-white/10 px-5 py-4">
                        <span className="inline-flex items-center gap-2 text-xs font-semibold text-white">
                          <span
                            aria-hidden="true"
                            className={`h-2 w-2 rounded-full ${row.status === "active" ? "bg-emerald-400" : "bg-red-400"}`}
                          />
                          {human(row.status)}
                        </span>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={5} className="px-5 py-10 text-center text-sm text-neutral-300">
                      No platform access assignments found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

function PlatformAudit() {
  const [rows, setRows] = useState([]);
  const [query, setQuery] = useState("");
  useEffect(() => {
    api.platformAudit().then(setRows).catch(() => setRows([]));
  }, []);
  const filtered = rows.filter((row) =>
    `${row.action} ${row.target_type} ${row.target_id}`.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <div className="space-y-6">
      <Header
        title="Platform audit log"
        detail="Global organization and access changes. Platform actions are audited separately from tenant HR activity."
      />
      <div className="w-full max-w-md">
        <label htmlFor="platform-audit-search" className="block text-sm font-semibold text-neutral-100">
          Search platform audit
        </label>
        <div className="relative mt-1.5">
          <Search
            className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400"
            aria-hidden="true"
          />
          <input
            id="platform-audit-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search by action, target, or ID…"
            className="h-11 w-full rounded-full border border-white/20 bg-white/[0.08] pl-10 pr-5 text-sm text-white placeholder:text-neutral-400 shadow-sm outline-none backdrop-blur-md transition focus:border-accent focus:bg-white/[0.12] focus:ring-2 focus:ring-accent/40"
          />
        </div>
      </div>
      {filtered.length ? (
        <div className="overflow-hidden rounded-3xl border border-white/15 bg-white/[0.07] shadow-[0_20px_50px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.16)] backdrop-blur-2xl">
          <div className="divide-y divide-white/10">
            {filtered.map((row) => (
              <div className="px-6 py-4 transition-colors hover:bg-white/[0.04]" key={row.event_id}>
                <p className="font-semibold text-white">{human(row.action)}</p>
                <p className="mt-0.5 text-sm text-neutral-300">
                  {row.target_type}: {row.target_id} · {dateTime(row.occurred_at)}
                </p>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="py-16 text-center">
          <CheckCircle2 className="mx-auto mb-3 h-8 w-8 text-emerald-400/50" aria-hidden="true" />
          <p className="text-base font-semibold text-white/50">No platform activity</p>
          <p className="mt-1 text-sm text-white/35">Global platform events will appear here.</p>
        </div>
      )}
    </div>
  );
}

function PlatformSettings() {
  const [rows, setRows] = useState([]);
  const [tenantId, setTenantId] = useState("");
  const [coverage, setCoverage] = useState(0);
  const [warning, setWarning] = useState(80);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const load = useCallback(async () => {
    setError("");
    try {
      const result = await api.platformSettings();
      setRows(result);
      const first = result[0];
      if (first) {
        setTenantId(first.tenant_id);
        setCoverage(Number(first.settings?.minimum_coverage || 0));
        setWarning(Number(first.settings?.overtime_warning_percent || 80));
      }
    } catch (failure) { setError(failure.message); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const selectTenant = (value) => {
    const row = rows.find((item) => item.tenant_id === value);
    setTenantId(value);
    setCoverage(Number(row?.settings?.minimum_coverage || 0));
    setWarning(Number(row?.settings?.overtime_warning_percent || 80));
    setSaved("");
  };
  const save = async (event) => {
    event.preventDefault();
    setError("");
    try {
      await api.updatePlatformSettings(tenantId, { minimum_coverage: coverage, overtime_warning_percent: warning }, "Platform settings updated");
      setSaved("Settings saved and audited.");
      await load();
    } catch (failure) { setError(failure.message); }
  };
  if (error && !rows.length) return <ErrorState message={error} retry={load} />;
  if (!rows.length) return <Loading />;
  return (
    <div className="space-y-9">
      <Header
        title="Platform settings"
        detail="Tenant defaults and security boundaries."
      />

      <section
        aria-label="Platform boundaries"
        className="grid gap-6 border-b border-white/10 pb-8 sm:grid-cols-3 sm:gap-8"
      >
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-accent">
            Data boundary
          </p>
          <p className="mt-2 text-sm leading-relaxed text-neutral-300">
            Platform actions require an explicit tenant context for tenant data.
          </p>
        </div>
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-accent">
            Tenant lifecycle
          </p>
          <p className="mt-2 text-sm leading-relaxed text-neutral-300">
            Suspended organizations remain retained for historical reporting.
          </p>
        </div>
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-accent">
            Audit
          </p>
          <p className="mt-2 text-sm leading-relaxed text-neutral-300">
            Organization and settings changes are recorded in the platform audit log.
          </p>
        </div>
      </section>

      <section aria-labelledby="platform-org-defaults-title" className="space-y-6">
        <div>
          <h2
            id="platform-org-defaults-title"
            className="text-xl font-bold tracking-tight text-foreground"
          >
            Organization defaults
          </h2>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Choose an organization to adjust minimum coverage and overtime threshold warnings.
          </p>
        </div>

        <form className="grid gap-6 sm:grid-cols-3 sm:gap-8" onSubmit={save}>
          <label className="block text-sm font-semibold text-neutral-100">
            Organization
            <select
              aria-label="Settings organization"
              value={tenantId}
              onChange={(event) => selectTenant(event.target.value)}
              className="glass-select mt-2 h-10 w-full rounded-full border border-white/20 bg-white/[0.08] px-5 text-sm font-medium text-white outline-none transition hover:border-white/35 focus:border-accent focus:bg-white/[0.12] focus:ring-2 focus:ring-accent/40"
            >
              {rows.map((row) => (
                <option key={row.tenant_id} value={row.tenant_id}>
                  {row.name}
                </option>
              ))}
            </select>
          </label>
          <Field
            label="Minimum coverage"
            type="number"
            min="0"
            shape="pill"
            value={coverage}
            onChange={(value) => setCoverage(Number(value))}
            className="border-white/20 bg-white/[0.08] text-white backdrop-blur-md hover:border-white/35 focus:bg-white/[0.12] focus:ring-accent/40"
          />
          <Field
            label="Overtime warning %"
            type="number"
            min="1"
            max="100"
            shape="pill"
            value={warning}
            onChange={(value) => setWarning(Number(value))}
            className="border-white/20 bg-white/[0.08] text-white backdrop-blur-md hover:border-white/35 focus:bg-white/[0.12] focus:ring-accent/40"
          />
          <div className="flex flex-wrap items-center gap-4 pt-1 sm:col-span-3">
            <Button className="rounded-full px-6 font-bold">Save settings</Button>
            {saved ? (
              <span role="status" className="text-sm font-semibold text-emerald-400">
                {saved}
              </span>
            ) : null}
            {error ? (
              <span role="alert" className="text-sm font-medium text-red-400">
                {error}
              </span>
            ) : null}
          </div>
        </form>
      </section>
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
    <div className="space-y-6">
      <Header
        title="Organization overview"
        detail="Tenant administration, workforce visibility, and policy health."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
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
            <div className="flex-1 divide-y divide-[#1F1F1F] rounded-[12px] border border-[#262626] bg-[#121212]">
              {activeEmployees.slice(0, 5).map((emp) => {
                const departmentName = departmentsById.get(emp.department_id) || "Unassigned";
                const jobTitle = jobsById.get(emp.job_id)?.title || "Role unassigned";
                return (
                  <div
                    key={emp.employee_id}
                    className="flex items-center justify-between gap-3 px-4 py-3"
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
            <div className="flex flex-1 items-center justify-center rounded-[12px] border border-[#262626] bg-[#121212] px-4 py-10 text-sm text-[#8E8E8E]">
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
            <div className="flex-1 divide-y divide-[#1F1F1F] rounded-[12px] border border-[#262626] bg-[#121212]">
              {jobProfiles.slice(0, 5).map((job) => {
                const departmentName = departmentsById.get(job.department_id) || "General";
                const weeklyHours = Math.round(Number(job.standard_weekly_mins || 0) / 60);
                const assignedCount = headcountByJob.get(job.job_id) || 0;
                return (
                  <div
                    key={job.job_id}
                    className="flex items-start justify-between gap-3 px-4 py-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-white">{job.title}</p>
                      <p className="mt-0.5 text-xs text-[#A3A3A3] tabular-nums">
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
            <div className="flex flex-1 items-center justify-center rounded-[12px] border border-[#262626] bg-[#121212] px-4 py-10 text-sm text-[#8E8E8E]">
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
            <div className="flex-1 divide-y divide-[#1F1F1F] rounded-[12px] border border-[#262626] bg-[#121212]">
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
                    className="flex items-center justify-between gap-3 px-4 py-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <p className="truncate text-sm font-semibold text-white">{employeeName}</p>
                        <span className="text-xs font-medium text-[#D4D4D4]">{leaveLabel}</span>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-[#A3A3A3] tabular-nums">
                        {date(item.start_date)} – {date(item.end_date)} ·{" "}
                        {formatLeaveAmount(durationDays)}{" "}
                        {Number(durationDays) === 1 ? "day" : "days"}
                        {item.reason ? ` · ${item.reason}` : ""}
                      </p>
                    </div>
                    <div className="shrink-0">
                      <Status value={item.status} minimal />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-1 items-center justify-center rounded-[12px] border border-[#262626] bg-[#121212] px-4 py-10 text-sm text-[#8E8E8E]">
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
            <div className="flex flex-1 items-center justify-center rounded-[12px] border border-[#262626] bg-[#121212] px-4 py-10 text-sm text-[#8E8E8E]">
              Loading recent audit events…
            </div>
          ) : auditState.items.length ? (
            <div className="flex-1 divide-y divide-[#1F1F1F] rounded-[12px] border border-[#262626] bg-[#121212]">
              {auditState.items.map((item) => (
                <div
                  key={item.event_id}
                  className="flex items-center justify-between gap-3 px-4 py-3"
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
                    <p className="mt-0.5 truncate text-xs text-[#A3A3A3]">
                      {item.actor || "System"} · {human(item.target_type)}
                      {item.reason ? ` · ${item.reason}` : ""}
                    </p>
                  </div>
                  <time className="shrink-0 whitespace-nowrap text-xs tabular-nums text-[#A3A3A3]">
                    {auditTimestamp(item.occurred_at)}
                  </time>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex flex-1 items-center justify-center rounded-[12px] border border-[#262626] bg-[#121212] px-4 py-10 text-sm text-[#8E8E8E]">
              No audit activity recorded yet.
            </div>
          )}
        </section>
      </div>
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
        ...(isHr ? [{ id: "organization", label: "Organization", items: [["organization", "Overview", Building2], ["departments", "Departments", Network], ["jobs", "Jobs & policies", Briefcase], ["directory", "Directory", Users], ["policies", "Leave policies", FileCheck2], ["overrides", "Overrides", SlidersHorizontal], ["reports", "Reports", BarChart3], ["audit", "Audit", ShieldCheck]] }] : []),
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
  else if (page === "audit") content = <Audit data={data} notify={notify} />;
  else content = <Empty title="Page unavailable" detail="Choose a workspace page from the navigation." />;
  return (
    <div className="workspace-dark relative min-h-screen bg-[#0A0A0A] text-white">
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_75%_40%_at_55%_-10%,rgba(255,255,255,0.035),transparent)]" />
      <aside
        className={`glass-surface fixed inset-y-0 left-0 z-40 flex w-60 flex-col overflow-hidden rounded-r-[20px] border-r p-4 text-white transition-transform duration-200 ease-out lg:translate-x-0 lg:rounded-tr-none ${mobile ? "translate-x-0" : "-translate-x-full"}`}
      >
        <div className="relative flex items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-[8px] border border-[#2E2E2E] bg-[#1A1A1A] font-bold text-white">
              TL
            </div>
            <div>
              <b>Time & Leave</b>
              <p className="text-xs text-[#A8A8A8]">{role}</p>
            </div>
          </div>
          <button
            className="rounded-[8px] p-2 text-[#D4D4D4] transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent lg:hidden"
            onClick={() => setMobile(false)}
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        {user.actor_kind === "platform" && user.active_tenant_id ? (
          <div className="relative mt-4 flex items-center justify-between gap-2 rounded-[12px] border border-white/10 bg-white/[0.04] px-3 py-2">
            <span className="truncate text-xs font-semibold text-[#E5E5E5]">
              {tenant?.name || user.active_tenant_id}
            </span>
            <button
              type="button"
              onClick={exitTenant}
              className="shrink-0 rounded-[8px] border border-[#2E2E2E] bg-[#1C1C1C] px-2 py-1 text-xs font-semibold text-[#F5F5F5] transition-colors hover:border-[#404040] hover:bg-[#242424] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              Exit organization
            </button>
          </div>
        ) : null}
        <nav className="relative mt-6 min-h-0 flex-1 space-y-6 overflow-y-auto pr-1" aria-label="Primary navigation">
          {navGroups.map((group) => (
            <section key={group.id}>
              {group.id === "platform" ? (
                <p className="px-3 pb-2 text-xs font-medium text-[#A8A8A8]">
                  Platform
                </p>
              ) : (
                <button
                  type="button"
                  className="flex w-full items-center justify-between px-3 pb-2 text-left text-xs font-medium text-[#A8A8A8] transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-[8px]"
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
                        className={`group flex w-full min-w-0 items-center gap-3 rounded-[8px] px-3 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-[#141414] ${active ? "bg-white/[0.08] font-semibold text-white" : "font-medium text-[#B8B8B8] hover:bg-white/[0.05] hover:text-white"}`}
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
                className={`flex w-full items-center gap-2.5 rounded-[8px] px-3 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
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
                className="flex w-full items-center gap-2.5 rounded-[8px] px-3 py-2 text-left text-sm font-medium text-[#E5E5E5] transition-colors hover:bg-red-500/15 hover:text-red-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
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
              className={`flex min-w-0 flex-1 items-center gap-3 rounded-[10px] px-2 py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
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
              className={`grid h-8 w-8 shrink-0 place-items-center rounded-[8px] text-[#A3A3A3] transition-colors hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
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
          className="fixed inset-0 z-30 bg-black/60 lg:hidden"
          onClick={() => setMobile(false)}
          aria-label="Close navigation overlay"
        />
      )}
      <div className="relative lg:pl-60">
        {platformGlobal ? (
          <header className="glass-surface sticky top-0 z-20 flex h-12 items-center gap-3 border-b px-4 lg:hidden">
            <button
              className="grid h-8 w-8 shrink-0 place-items-center rounded-[8px] text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              onClick={() => setMobile(true)}
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <span className="text-sm font-semibold text-white">{human(page)}</span>
          </header>
        ) : (
          <header className="glass-surface sticky top-0 z-20 flex h-16 min-w-0 items-center justify-center border-b px-4 sm:px-8">
            <button
              className="absolute left-4 grid h-10 w-10 shrink-0 place-items-center rounded-[8px] text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent lg:hidden"
              onClick={() => setMobile(true)}
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <div
              className="text-center text-sm font-semibold text-[#D4D4D4]"
              aria-label="Current local date and time"
            >
              <LocalDateTime />
            </div>
          </header>
        )}
        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-8 sm:py-8 lg:px-12 lg:py-8">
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
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#0A0A0A] p-5 text-white sm:p-8">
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

function App() {
  const [user, setUser] = useState(null);
  const [hash, setHash] = useState(() => window.location.hash);
  const [checking, setChecking] = useState(true);
  const [data, setData] = useState(emptyData);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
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
      const values = await Promise.all([
        ...selectedResources.map((name) => api.list(name)),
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
  useEffect(() => {
    if (!localStorage.getItem("tlt_has_session")) {
      setChecking(false);
      return;
    }
    api
      .me()
      .then(setUser)
      .catch(() => {
        localStorage.removeItem("tlt_has_session");
        setUser(null);
      })
      .finally(() => setChecking(false));
  }, []);
  useEffect(() => {
    if (user) refresh();
  }, [user, refresh]);
  useEffect(() => {
    const expired = () => {
      localStorage.removeItem("tlt_has_session");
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
      setUser(null);
      setData(emptyData);
      window.location.hash = "/login";
    }
  };
  if (checking)
    return (
      <main className="grid min-h-screen place-items-center bg-background">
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
