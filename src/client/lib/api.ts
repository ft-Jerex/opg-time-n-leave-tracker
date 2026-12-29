import type { AuditEvent, EntityMap, LeaveOption, User } from "../domain/types";

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail: string;
  instance: string;
  request_id: string;
}

export interface AuthContext extends User {
  csrf_token: string | null;
  actor_kind?: "tenant" | "platform";
  roles?: string[];
  memberships?: Array<Record<string, unknown>>;
  active_tenant_id?: string | null;
}

export interface PageResult<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
  page_count: number;
}

export interface AuditPageResult extends PageResult<AuditEvent & { actor: string; target_name: string }> {
  facets: { actions: string[]; targets: string[]; actors: Array<[string, string]> };
}

export class ApiError extends Error {
  status: number;
  problem: ProblemDetails | null;
  constructor(status: number, problem: ProblemDetails | null) {
    super(problem?.detail || "The request failed.");
    this.name = "ApiError";
    this.status = status;
    this.problem = problem;
  }
}

const readCsrf = () =>
  document.cookie
    .split("; ")
    .find((item) => item.startsWith("tlt_csrf="))
    ?.split("=")
    .slice(1)
    .join("=");

async function request<T>(
  path: string,
  options: {
    method?: string;
    headers?: Record<string, string>;
    body?: unknown;
  } = {},
): Promise<T> {
  const method = options.method || "GET";
  const headers: Record<string, string> = {
    "content-type": "application/json",
    ...(options.headers || {}),
  };
  if (!["GET", "HEAD", "OPTIONS"].includes(method))
    headers["x-csrf-token"] = decodeURIComponent(readCsrf() || "");
  const response = await fetch(`/api/v1${path}`, {
    credentials: "include",
    method,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  if (response.status === 204) return null as T;
  const payload = (await response.json().catch(() => null)) as
    T | ProblemDetails | null;
  if (!response.ok) {
    if (response.status === 401)
      window.dispatchEvent(new Event("tlt:unauthorized"));
    throw new ApiError(response.status, payload as ProblemDetails | null);
  }
  return payload as T;
}

async function download(path: string): Promise<{ blob: Blob; filename: string }> {
  const response = await fetch(`/api/v1${path}`, { credentials: "include" });
  if (!response.ok) {
    if (response.status === 401)
      window.dispatchEvent(new Event("tlt:unauthorized"));
    const payload = (await response.json().catch(() => null)) as ProblemDetails | null;
    throw new ApiError(response.status, payload);
  }
  const disposition = response.headers.get("content-disposition") || "";
  const filename = disposition.match(/filename=([^;]+)/i)?.[1] || "export.csv";
  return { blob: await response.blob(), filename: filename.replaceAll('"', "") };
}

export const api = {
  login: (email: string, password: string) =>
    request<AuthContext>("/auth/login", {
      method: "POST",
      body: { email, password },
    }),
  devLogin: (email: string) =>
    request<AuthContext>("/auth/dev-login", {
      method: "POST",
      body: { email },
    }),
  forgotPassword: (email: string) =>
    request<{ ok: boolean; message: string; dev_reset_url?: string; dev_not_found?: boolean }>(
      "/auth/forgot-password",
      {
        method: "POST",
        body: { email },
      },
    ),
  registerTenant: (body: Record<string, unknown>) =>
    request<AuthContext>("/auth/register-tenant", {
      method: "POST",
      body,
    }),
  me: () => request<AuthContext>("/auth/me"),
  context: (tenant_id: string | null) =>
    request<AuthContext>("/auth/context", {
      method: "POST",
      body: { tenant_id },
    }),
  acceptInvitation: (token: string, password: string) =>
    request<AuthContext>("/auth/invitations/accept", {
      method: "POST",
      body: { token, password },
    }),
  changePassword: (current_password: string, new_password: string) =>
    request<null>("/auth/password", {
      method: "POST",
      body: { current_password, new_password },
    }),
  platformTenants: () => request<Array<Record<string, unknown>>>('/platform/tenants'),
  createPlatformTenant: (body: Record<string, unknown>) =>
    request<Record<string, unknown>>('/platform/tenants', { method: 'POST', body }),
  updatePlatformTenant: (tenant_id: string, body: Record<string, unknown>) =>
    request<Record<string, unknown>>(`/platform/tenants/${tenant_id}`, { method: 'PUT', body }),
  resendPlatformInvitation: (tenant_id: string, reason?: string) =>
    request<Record<string, unknown>>(`/platform/tenants/${tenant_id}/invitation/resend`, {
      method: 'POST',
      body: { reason },
    }),
  generatePlatformInvitationLink: (tenant_id: string) =>
    request<Record<string, unknown>>(`/platform/tenants/${tenant_id}/invitation/link`, {
      method: 'POST',
      body: {},
    }),
  platformAccess: () => request<Array<Record<string, unknown>>>('/platform/access'),
  platformAudit: () => request<Array<Record<string, unknown>>>('/platform/audit-events'),
  auditEvents: (query: Record<string, string | number> = {}) =>
    request<AuditPageResult>(`/audit-events?${new URLSearchParams(Object.entries(query).map(([key, value]) => [key, String(value)]))}`),
  platformSettings: () => request<Array<Record<string, unknown>>>('/platform/settings'),
  updatePlatformSettings: (tenant_id: string, settings: Record<string, unknown>, reason?: string) =>
    request<Record<string, unknown>>('/platform/settings', {
      method: 'PUT',
      body: { tenant_id, settings, reason },
    }),
  teamDashboard: () => request<Record<string, unknown>>('/team/dashboard'),
  teamCalendar: (query: Record<string, string | number> = {}) => request<Array<Record<string, unknown>>>(`/team/calendar?${new URLSearchParams(Object.entries(query).map(([key, value]) => [key, String(value)]))}`),
  teamTimesheets: (query: Record<string, string | number> = {}) => request<PageResult<Record<string, unknown>>>(`/team/timesheets?${new URLSearchParams(Object.entries(query).map(([key, value]) => [key, String(value)]))}`),
  teamAlerts: () => request<Array<Record<string, unknown>>>('/team/alerts'),
  updatePlatformTenantStatus: (tenant_id: string, status: string, reason: string) =>
    request<Record<string, unknown>>(`/platform/tenants/${tenant_id}/status`, {
      method: 'PUT',
      body: { status, reason },
    }),
  createDirectoryEntry: (body: Record<string, unknown>) =>
    request<Record<string, unknown>>("/hr/directory", { method: "POST", body }),
  updateDirectoryEntry: (employee_id: string, body: Record<string, unknown>) =>
    request<Record<string, unknown>>(`/hr/directory/${employee_id}`, { method: "PUT", body }),
  resetDirectoryPassword: (employee_id: string) =>
    request<Record<string, unknown>>(`/hr/directory/${employee_id}/reset-password`, { method: "POST", body: {} }),
  generateDirectoryInvitationLink: (employee_id: string) =>
    request<Record<string, unknown>>(`/hr/directory/${employee_id}/invitation/link`, { method: "POST", body: {} }),
  createAttendanceOverride: (body: Record<string, unknown>) =>
    request<Record<string, unknown>>("/hr/attendance-overrides", { method: "POST", body }),
  clockOutEmployee: (body: Record<string, unknown>) =>
    request<Record<string, unknown>>("/hr/attendance-sessions/clock-out", { method: "POST", body }),
  createLeaveOverride: (body: Record<string, unknown>) =>
    request<Record<string, unknown>>("/hr/leave-overrides", { method: "POST", body }),
  reclassifyLeave: (requestId: string, body: Record<string, unknown>, version: number) =>
    request<Record<string, unknown>>(`/hr/leave-requests/${requestId}/reclassify`, {
      method: "POST", body, headers: { "if-match": String(version) },
    }),
  integrationApiKeys: () =>
    request<{
      items: Array<{
        api_key_id: string;
        tenant_id: string;
        name: string;
        key_prefix: string;
        scopes: string[];
        created_by_user_id: string;
        created_by_name: string | null;
        expires_at: string | null;
        revoked_at: string | null;
        last_used_at: string | null;
        created_at: string;
        status: "active" | "revoked" | "expired";
      }>;
      available_scopes: Array<{ id: string; label: string; description: string }>;
    }>("/hr/integrations/api-keys"),
  createIntegrationApiKey: (body: { name: string; scopes: string[]; expires_in_days?: number | null }) =>
    request<{
      api_key: string;
      key: {
        api_key_id: string;
        tenant_id: string;
        name: string;
        key_prefix: string;
        scopes: string[];
        expires_at: string | null;
        created_at: string;
        status: string;
      };
    }>("/hr/integrations/api-keys", { method: "POST", body }),
  revokeIntegrationApiKey: (apiKeyId: string) =>
    request<Record<string, unknown>>(`/hr/integrations/api-keys/${apiKeyId}/revoke`, {
      method: "POST",
      body: {},
    }),
  myJobProfile: () => request<Record<string, unknown>>("/hr/my-job-profile"),
  myLeaveOptions: () => request<LeaveOption[]>("/hr/my-leave-options"),
  report: (preset: string, query: Record<string, string | number> = {}) =>
    request<Record<string, unknown>>(`/reports/${preset}?${new URLSearchParams(Object.entries(query).map(([key, value]) => [key, String(value)]))}`),
  downloadCsv: (path: string) => download(path),
  logout: () => request<null>("/auth/logout", { method: "POST" }),
  list: <K extends keyof EntityMap>(
    resource: K,
    query: Record<string, string | number> = {},
  ) =>
    request<EntityMap[K][]>(
      `/${resource}?${new URLSearchParams(Object.entries(query).map(([key, value]) => [key, String(value)]))}`,
    ),
  listAll: async <K extends keyof EntityMap>(
    resource: K,
    query: Record<string, string | number> = {},
  ): Promise<EntityMap[K][]> => {
    const pageSize = 500;
    const baseEntries = Object.entries(query).map(([key, value]) => [key, String(value)]);
    const fetchPage = async (offset: number) => {
      const params = new URLSearchParams([
        ...baseEntries,
        ["limit", String(pageSize)],
        ["offset", String(offset)],
      ]);
      const response = await fetch(`/api/v1/${resource}?${params}`, {
        credentials: "include",
        headers: { "content-type": "application/json" },
      });
      const payload = (await response.json().catch(() => null)) as
        | EntityMap[K][]
        | ProblemDetails
        | null;
      if (!response.ok) {
        if (response.status === 401) window.dispatchEvent(new Event("tlt:unauthorized"));
        throw new ApiError(response.status, payload as ProblemDetails | null);
      }
      const total = Number(response.headers.get("X-Total-Count") || 0);
      return { items: (payload as EntityMap[K][]) || [], total };
    };
    const first = await fetchPage(0);
    if (first.total <= first.items.length || first.items.length < pageSize) {
      return first.items;
    }
    const maxPages = 20;
    const offsets: number[] = [];
    for (let offset = pageSize; offset < Math.min(first.total, pageSize * maxPages); offset += pageSize) {
      offsets.push(offset);
    }
    const rest = await Promise.all(offsets.map(fetchPage));
    return [first.items, ...rest.map((page) => page.items)].flat();
  },
  listPage: <K extends keyof EntityMap>(resource: K, query: Record<string, string | number> = {}) =>
    request<PageResult<EntityMap[K]>>(`/${resource}?${new URLSearchParams(Object.entries({ ...query, page: query.page || 1, page_size: query.page_size || 25 }).map(([key, value]) => [key, String(value)]))}`),
  create: <K extends keyof EntityMap>(
    resource: K,
    body: Omit<EntityMap[K], "tenant_id"> | Record<string, unknown>,
  ) => request<EntityMap[K]>(`/${resource}`, { method: "POST", body }),
  update: <K extends keyof EntityMap>(
    resource: K,
    id: string,
    body: Omit<EntityMap[K], "tenant_id"> | Record<string, unknown>,
    version?: number,
  ) =>
    request<EntityMap[K]>(`/${resource}/${id}`, {
      method: "PUT",
      headers: version === undefined ? {} : { "if-match": String(version) },
      body,
    }),
  remove: <K extends keyof EntityMap>(resource: K, id: string, version?: number) =>
    request<null>(`/${resource}/${id}`, {
      method: "DELETE",
      headers: version === undefined ? {} : { "if-match": String(version) },
    }),
  transition: <T>(
    path: string,
    body: Record<string, unknown> = {},
    version?: number,
  ) =>
    request<T>(path, {
      method: "POST",
      headers: version === undefined ? {} : { "if-match": String(version) },
      body,
    }),
};
