import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Globe,
  Mail,
  MoreHorizontal,
  PauseCircle,
  Pencil,
  PlayCircle,
  RefreshCw,
  Search,
  ShieldCheck,
} from "lucide-react";
import { api } from "../lib/api";
import { Button } from "../components/ui/button";
import { CardMoreMenu, ResponsiveDataTable } from "../components/ui/responsive-table";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../components/ui/card";
import {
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
  date,
  dateTime,
  formatCount,
  human,
  initials,
  roleFor,
  useAnimatedPresence,
  useDataViewState,
  useDebouncedValue,
} from "../lib/workspace-ui.jsx";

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
    <div className="space-y-6 pb-8 sm:pb-0">
      <Header
        title="Platform overview"
        detail="Manage organizations and who can access them."
        action={
          <Button className="h-9 px-3.5 text-xs sm:h-10 sm:px-4 sm:text-sm" onClick={openCreate}>
            Create organization
          </Button>
        }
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
              className="h-11 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] pl-9 pr-3 text-base text-white placeholder:text-[#A3A3A3] outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30 sm:h-10 sm:text-sm"
            />
          </div>
          <div className="w-full sm:w-44">
            <select
              id="platform-org-status"
              aria-label="Organization status"
              value={status}
              onChange={(event) => setStatus(event.target.value)}
              className="glass-select h-11 w-full rounded-[8px] border border-[#2E2E2E] bg-[#161616] px-3 text-base font-medium text-white outline-none transition-colors hover:border-[#454545] focus:border-accent focus:ring-2 focus:ring-accent/30 sm:h-10 sm:text-sm"
            >
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
            </select>
          </div>
        </div>

        {rows.length ? (
          <ResponsiveDataTable
            ariaLabel="Organizations"
            rows={rows}
            tableMinWidthClass="xl:min-w-[780px]"
            getRowKey={(tenant) => tenant.tenant_id}
            getRowLabel={(tenant) => tenant.name}
            getMobileActions={(tenant) => [
              { label: "Enter organization", icon: ArrowRight, onSelect: () => onEnter(tenant.tenant_id) },
              { label: "Edit", icon: Pencil, onSelect: () => openEdit(tenant) },
              {
                label: tenant.status === "active" ? "Suspend" : "Reactivate",
                icon: tenant.status === "active" ? PauseCircle : PlayCircle,
                onSelect: () => changeStatus(tenant),
              },
              tenant.invitation?.status !== "accepted"
                ? { label: "Resend invite", icon: Mail, onSelect: () => resend(tenant) }
                : null,
            ]}
            columns={[
              {
                key: "organization",
                label: "Organization",
                isPrimary: true,
                render: (tenant) => (
                  <div className="wrap-anywhere min-w-0">
                    <div className="font-semibold text-white">{tenant.name}</div>
                    <div className="mt-1 font-mono text-xs text-[#A3A3A3]">
                      {tenant.tenant_id}
                    </div>
                  </div>
                ),
              },
              {
                key: "status",
                label: "Status",
                isStatus: true,
                cellClassName: "whitespace-nowrap",
                render: (tenant) => <Status value={tenant.status} />,
              },
              {
                key: "active_employees",
                label: "Active employees",
                align: "right",
                priority: "high",
                cellClassName: "whitespace-nowrap tabular-nums text-[#E5E5E5]",
                render: (tenant) =>
                  formatCount(tenant.active_employees, "employee", "employees"),
              },
              {
                key: "pending_requests",
                label: "Pending requests",
                align: "right",
                priority: "low",
                cellClassName: "whitespace-nowrap tabular-nums text-[#E5E5E5]",
                render: (tenant) =>
                  formatCount(
                    tenant.pending_requests,
                    "pending request",
                    "pending requests",
                  ),
              },
              {
                key: "invitation",
                label: "HR invitation",
                priority: "low",
                cellClassName: "text-[#D4D4D4]",
                render: (tenant) =>
                  tenant.invitation?.status
                    ? `${human(tenant.invitation.status)}${tenant.invitation.email ? ` · ${tenant.invitation.email}` : ""}`
                    : "Not created",
              },
              {
                key: "actions",
                label: "Actions",
                align: "right",
                isActions: true,
                cellClassName: "whitespace-nowrap",
                render: (tenant) => (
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
                ),
              },
            ]}
          />
        ) : (
          <Empty
            title="No organizations match"
            detail="Clear or adjust the search or status filter."
            action={
              hasFilters ? (
                <Button
                  variant="secondary"
                  size="sm"
                  className="min-h-[44px] sm:min-h-0"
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
    <div className="space-y-6 pb-8 sm:pb-0">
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
    <div className="space-y-6 pb-8 sm:pb-0">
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

export {
  PlatformOverview,
  PlatformAccess,
  PlatformAudit,
  PlatformSettings,
};
