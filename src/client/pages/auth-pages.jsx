import React, { createContext, useContext, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertCircle,
  ChevronDown,
  Eye,
  EyeOff,
  RefreshCw,
} from "lucide-react";
import { api } from "../lib/api";
import { Button } from "../components/ui/button";
import { AnimatedContent } from "../components/ui/animated-content";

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
      <main className="workspace-dark relative flex min-h-dvh flex-col items-center justify-center bg-[#0A0A0A] bg-[linear-gradient(160deg,#1F1F1F_0%,#111111_46%,#060606_100%)] px-4 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(4rem,env(safe-area-inset-bottom))] text-white sm:px-6 sm:pt-12 sm:pb-24">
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
    <main className="workspace-dark relative flex min-h-dvh flex-col items-center justify-center bg-[#0A0A0A] bg-[linear-gradient(160deg,#1F1F1F_0%,#111111_46%,#060606_100%)] px-4 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(4rem,env(safe-area-inset-bottom))] text-white sm:px-6 sm:pt-12 sm:pb-24">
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

export {
  AuthShell,
  AuthLayout,
  Login,
  ForgotPassword,
  TenantRegistration,
};
