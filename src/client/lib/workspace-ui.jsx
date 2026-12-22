import React, { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Filter,
  RefreshCw,
  Save,
  Search,
  X,
} from "lucide-react";
import { Button } from "../components/ui/button";
import { AnimatedContent } from "../components/ui/animated-content";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../components/ui/card";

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

function Modal({ title, subtitle, close, children, maxWidth = "max-w-lg", closeDisabled = false }) {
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
      className={`mobile-sheet glass-surface max-h-[90dvh] w-full ${maxWidth} overflow-hidden rounded-t-[20px] border p-0 text-white open:flex open:flex-col sm:!m-auto sm:w-[calc(100%-2rem)] sm:rounded-[20px]`}
    >
      <div className="mx-auto mt-2.5 h-1 w-9 shrink-0 rounded-full bg-white/20 sm:hidden" aria-hidden="true" />
      <div className="flex shrink-0 items-start justify-between gap-4 border-b border-white/10 px-5 pb-4 pt-3 sm:items-center sm:px-8 sm:py-5">
        <div className="min-w-0">
          <h1 id={titleId} className="text-lg font-semibold tracking-tight text-white">
            {title}
          </h1>
          {subtitle ? (
            <p className="mt-0.5 text-xs font-medium text-[#A3A3A3]">{subtitle}</p>
          ) : null}
        </div>
        <Button
          aria-label="Close dialog"
          type="button"
          variant="ghost"
          size="icon"
          disabled={closeDisabled}
          onClick={() => requestClose()}
          className="-mr-2 h-11 w-11 shrink-0 text-[#D4D4D4] hover:bg-white/10 hover:text-white sm:mr-0 sm:h-8 sm:w-8"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
      <ModalCloseContext.Provider value={requestClose}>
        <div className="dialog-scroll min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-8 sm:py-7">
          {children}
        </div>
      </ModalCloseContext.Provider>
    </dialog>
  );
}

function DetailList({ items }) {
  return (
    <dl className="divide-y divide-white/[0.07] border-t border-white/10 text-sm">
      {items.filter(Boolean).map((item) => (
        <div
          key={item.label}
          className={`flex gap-4 py-2.5 ${
            item.stack ? "flex-col items-start gap-1" : "items-baseline justify-between"
          }`}
        >
          <dt className="shrink-0 text-xs font-medium text-[#A3A3A3]">{item.label}</dt>
          <dd
            className={`min-w-0 break-words font-medium text-white ${
              item.stack ? "text-left text-sm leading-relaxed text-[#E5E5E5]" : "text-right"
            } ${item.numeric ? "tabular-nums" : ""} ${item.mono ? "font-mono" : ""}`}
          >
            {item.value}
          </dd>
        </div>
      ))}
    </dl>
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

const formatCount = (count, singular, many) => `${count} ${count === 1 ? singular : many}`;

function Metric({ value, label }) {
  return (
    <div className="monochrome-stat rounded-[12px] border p-3.5 sm:p-5">
      <p className="text-2xl font-bold tracking-tight tabular-nums text-white sm:text-3xl">
        {value}
      </p>
      <p className="mt-1 text-xs leading-snug text-[#B3B3B3] sm:mt-1.5 sm:text-sm">
        {label}
      </p>
    </div>
  );
}

function Pagination({
  page,
  pageCount,
  pageSize,
  onPage,
  onPageSize,
  total,
  cardlessOnMobile = false,
}) {
  if (!total) return null;
  return (
    <div
      className={`flex flex-col gap-3 border-t border-[#242424] text-sm sm:flex-row sm:items-center sm:justify-between ${
        cardlessOnMobile
          ? "bg-transparent px-0 pb-1 pt-4 md:bg-[#141414] md:px-5 md:py-3.5"
          : "bg-[#141414] px-4 py-3.5 sm:px-5"
      }`}
    >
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
            className="glass-select h-11 rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-2.5 text-xs font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30 sm:h-9"
          >
            <option value="10">10</option>
            <option value="25">25</option>
            <option value="50">50</option>
          </select>
        </label>
        <Button className="min-h-[44px] sm:min-h-0" variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(1)}>
          First
        </Button>
        <Button className="min-h-[44px] sm:min-h-0" variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          Previous
        </Button>
        <Button
          className="min-h-[44px] sm:min-h-0"
          variant="outline"
          size="sm"
          disabled={page >= pageCount}
          onClick={() => onPage(page + 1)}
        >
          Next
        </Button>
        <Button
          className="min-h-[44px] sm:min-h-0"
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

function Header({ title, detail, action }) {
  return (
    <div className="flex flex-col gap-3.5 sm:flex-row sm:items-end sm:justify-between sm:gap-4">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">{title}</h1>
        {detail ? (
          <p className="mt-1.5 text-sm leading-snug text-[#B3B3B3] sm:mt-2">{detail}</p>
        ) : null}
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

export {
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
};
