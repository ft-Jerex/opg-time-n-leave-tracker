# External System Integration API Guide

This application exposes a **tenant-scoped, server-to-server Integration API** at `/api/v1/integrations/v1/*` so external websites, intranets, payroll tools, and attendance portals can read attendance sheets, execute clock-in/clock-out punches, and pull leave reports for a specific organization.

## 1. Security Model & Setup

1. Sign in as an **HR Manager** (or Platform Administrator inside the target organization) and open **Organization -> Integrations**.
2. Click **Create API key**, choose a descriptive name, select only the scopes your external system needs, and store the generated `tlt_live_...` token in your external server's secret manager / environment variables.
3. **Never** put an API key in browser/client JavaScript (`VITE_*`, `NEXT_PUBLIC_*`). Always call `/api/v1/integrations/v1/*` from your external system's backend, API routes, or edge functions after verifying the user's session in your external system.
4. Each key is strictly bound to one `tenant_id`. Passing a mismatched `x-tenant-id` header or `tenant_id` query parameter returns `403 Forbidden`. Suspended organizations also return `403`.

### Available Scopes

| Scope | Grants Access To |
| :--- | :--- |
| `employees:read` | `GET /organization`, `GET /employees` |
| `attendance:read` | `GET /attendance/status`, `GET /attendance/timesheet(.csv/.xls)`, `GET /attendance/sessions`, `GET /attendance/summaries`, `GET /reports/payroll-timesheet(.csv)`, `GET /reports/organization-absenteeism(.csv)`, `GET /reports/overtime-by-department(.csv)` |
| `attendance:clock` | `GET /attendance/status`, `POST /attendance/clock-in`, `POST /attendance/clock-out` |
| `leave:read` | `GET /leave/balances`, `GET /leave/requests`, `GET /reports/leave-taken(.csv)`, `GET /reports/leave-balance-liability(.csv)` |

## 2. Employee Matching

Clock-in/out endpoints and employee-filtered queries accept **any** of:
- `employee_id`
- `employee_number` (case-insensitive)
- `email` (case-insensitive match against the employee's portal email)

If multiple identifiers are passed in one request, they must resolve to the same employee or the API returns `422 Conflicting Employee Identifiers`.

## 3. Endpoints Reference

All endpoints require:
```http
Authorization: Bearer tlt_live_<secret>
```

### Organization & Employees (`employees:read`)
- `GET /api/v1/integrations/v1/organization`
- `GET /api/v1/integrations/v1/employees?status=active&department_id=&q=&employee_number=&email=&page=1&page_size=25`

### Clock-In & Clock-Out (`attendance:clock`)
- `GET /api/v1/integrations/v1/attendance/status?employee_number=NS-0002` (omit employee params for paginated organization-wide live status)
- `POST /api/v1/integrations/v1/attendance/clock-in`
  - Optional header: `Idempotency-Key: <unique-request-id>` (safe retry window: 24 hours)
  - Body: `{ "email": "user@company.com", "external_reference": "portal-session-123" }`
  - Returns `201 Created` with `{ session, employee, timezone, local_date }`. If already clocked in, returns `409 Conflict` Problem JSON including `open_session`.
- `POST /api/v1/integrations/v1/attendance/clock-out`
  - Optional header: `Idempotency-Key: <unique-request-id>`
  - Body: `{ "email": "user@company.com", "external_reference": "portal-session-123" }`
  - Returns `200 OK` with `{ session, daily_summary, employee, timezone, local_date }`.

### Attendance Sheets & Reports (`attendance:read`)
- `GET /api/v1/integrations/v1/attendance/timesheet?month=YYYY-MM&department_id=&status=active&page=1&page_size=25`
- `GET /api/v1/integrations/v1/attendance/timesheet.csv?month=YYYY-MM`
- `GET /api/v1/integrations/v1/attendance/timesheet.xls?month=YYYY-MM`
- `GET /api/v1/integrations/v1/attendance/sessions?from=YYYY-MM-DD&to=YYYY-MM-DD&status=closed`
- `GET /api/v1/integrations/v1/attendance/summaries?from=YYYY-MM-DD&to=YYYY-MM-DD`
- `GET /api/v1/integrations/v1/reports/payroll-timesheet?from=YYYY-MM-DD&to=YYYY-MM-DD` (`.csv` also supported)
- `GET /api/v1/integrations/v1/reports/organization-absenteeism?from=YYYY-MM-DD&to=YYYY-MM-DD` (`.csv` also supported)
- `GET /api/v1/integrations/v1/reports/overtime-by-department?from=YYYY-MM-DD&to=YYYY-MM-DD` (`.csv` also supported)

### Leave Reports & Balances (`leave:read`)
- `GET /api/v1/integrations/v1/reports/leave-taken?from=YYYY-MM-DD&to=YYYY-MM-DD` (`.csv` also supported)
- `GET /api/v1/integrations/v1/reports/leave-balance-liability` (`.csv` also supported)
- `GET /api/v1/integrations/v1/leave/balances?employee_number=NS-0002`
- `GET /api/v1/integrations/v1/leave/requests?from=YYYY-MM-DD&to=YYYY-MM-DD&status=approved`

## 4. Server-to-Server Client Example (Node / Next.js / Edge Function)

```js
const TRACKER_BASE = process.env.TRACKER_BASE_URL; // e.g. https://tracker.example.com/api/v1/integrations/v1
const TRACKER_KEY = process.env.TRACKER_API_KEY;   // tlt_live_...

export async function clockInEmployee(email, requestId) {
  const response = await fetch(`${TRACKER_BASE}/attendance/clock-in`, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${TRACKER_KEY}`,
      "Content-Type": "application/json",
      "Idempotency-Key": requestId,
    },
    body: JSON.stringify({ email, external_reference: requestId }),
  });
  const payload = await response.json();
  if (response.status === 409 && payload?.open_session) {
    return { alreadyClockedIn: true, session: payload.open_session };
  }
  if (!response.ok) throw new Error(payload.detail || "Clock-in failed");
  return payload;
}

export async function fetchMonthlyAttendanceSheet(month) {
  const response = await fetch(
    `${TRACKER_BASE}/attendance/timesheet?month=${encodeURIComponent(month)}&page_size=100`,
    { headers: { "Authorization": `Bearer ${TRACKER_KEY}` } },
  );
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.detail || "Could not load attendance sheet");
  return payload;
}
```

## 5. Conflict-Prevention & Error-Handling Rules

1. **Always verify identity on your own backend first:** Derive `email` or `employee_number` from your own authenticated user session before calling `/attendance/clock-in` or `/attendance/clock-out`.
2. **Always send `Idempotency-Key` on clock punches:** Generate a unique ID per user action (e.g., `crypto.randomUUID()`), reuse it only when retrying that exact action after a timeout, and never reuse it with a different body (`422 Idempotency Key Conflict`).
3. **Sync state cleanly on `409 Conflict`:** `POST /attendance/clock-in` returns `409` with `open_session` when an employee is already clocked in; `POST /attendance/clock-out` returns `409` when no open session exists. Refresh UI state from the response rather than failing with a generic 500 error.
4. **Parse RFC 7807 `application/problem+json`:** All errors return `{ type, title, status, detail, instance, request_id }`. Log `request_id` for support/debugging and handle `429 Too Many Requests` (`Retry-After` seconds).
5. **Never duplicate payroll/timesheet math:** Treat Time & Leave Tracker as the source of truth for worked minutes, non-overtime caps, timezone boundaries, and approved leave deductions.

## 6. Deployment & Rollback Checklist

1. Apply database migration `016_tenant_integration_api.sql` against the target database before deploying (`npm run db:migrate` using `MIGRATION_DATABASE_URL`).
2. Deploy the application (Vercel Preview/Staging first, then Production).
3. Sign in as HR Manager -> **Organization -> Integrations**, create a scoped API key, and store it in the external system's server-side secrets.
4. To disable external access immediately without redeploying, click **Revoke** on the key in **Organization -> Integrations**. To roll back application code, promote the previous Vercel deployment (do not edit or delete applied migration history).

## 7. Ready-to-Use Prompt for the External System's Agent

Copy and paste the block below into the AI coding assistant working on your other website/system:

````markdown
Integrate our external **Time & Leave Tracker** API into this project's **backend** (BFF / server routes / edge functions) for:
1. Organization monthly attendance sheets & attendance reports (JSON, CSV, XLS)
2. Employee clock-in, clock-out, and live attendance status
3. Approved leave reports, leave balances, and leave schedules

### 1. Environment Variables (Server-Side Only)
Add and read these server-only environment variables (NEVER expose them to client/browser bundles such as `VITE_*` or `NEXT_PUBLIC_*`):
- `TRACKER_BASE_URL` — e.g. `https://<tracker-domain>/api/v1/integrations/v1` (or `http://127.0.0.1:3000/api/v1/integrations/v1` for local dev)
- `TRACKER_API_KEY` — the `tlt_live_...` Bearer token issued for this organization

Every server-side request to `TRACKER_BASE_URL` MUST send:
- `Authorization: Bearer ${process.env.TRACKER_API_KEY}`
- Do NOT pass `x-tenant-id` headers or `tenant_id` query parameters (the API key is already strictly bound to one organization; mismatched tenant params return `403`).

### 2. Required Backend Client Wrapper (`trackerClient`)
Create a single server-side service/client module that:
- Sets `Cache-Control: no-store` on responses proxied to our UI.
- Parses RFC 7807 `application/problem+json` errors (`{ title, status, detail, request_id, open_session? }`) cleanly and preserves HTTP status codes and `request_id` in server logs.
- Respects `429 Too Many Requests` (`Retry-After` header) and never exposes `TRACKER_API_KEY` in logs or client responses.
- Supports `Idempotency-Key` on `POST` punch endpoints.

### 3. Employee Identity Resolution & Conflict Prevention
- Derive the acting employee from **our system's authenticated server session** (prefer `email` or `employee_number`), NEVER from untrusted browser request bodies.
- Identify employees by any one of `email`, `employee_number`, or `employee_id`:
  - `GET /attendance/status?email=<userEmail>` (or omit employee params for paginated org-wide live status `?page=1&page_size=25&department_id=`)
  - `POST /attendance/clock-in` with JSON body `{ "email": "<userEmail>", "external_reference": "<our-action-or-session-id>" }` and header `Idempotency-Key: <unique-per-click-uuid>`
    - Returns `201`: `{ session, employee, timezone, local_date }`
    - If `409 Conflict` ("Already Clocked In"): inspect `problem.open_session` and sync our UI state to clocked-in instead of crashing.
  - `POST /attendance/clock-out` with JSON body `{ "email": "<userEmail>", "external_reference": "<our-action-or-session-id>" }` and header `Idempotency-Key: <unique-per-click-uuid>`
    - Returns `200`: `{ session, daily_summary, employee, timezone, local_date }`
    - If `409 Conflict` ("Not Clocked In"): sync our UI state to clocked-out cleanly.

### 4. Endpoints to Integrate
- Organization & Employees (`employees:read`):
  - `GET /organization`
  - `GET /employees?status=active&department_id=&q=&employee_number=&email=&page=1&page_size=25`
- Attendance Sheets & Reports (`attendance:read`):
  - `GET /attendance/timesheet?month=YYYY-MM&department_id=&status=active&page=1&page_size=25`
  - `GET /attendance/timesheet.csv?month=YYYY-MM`
  - `GET /attendance/timesheet.xls?month=YYYY-MM`
  - `GET /attendance/sessions?from=YYYY-MM-DD&to=YYYY-MM-DD&employee_number=&department_id=&status=open|closed|voided&page=1&page_size=25`
  - `GET /attendance/summaries?from=YYYY-MM-DD&to=YYYY-MM-DD&employee_number=&department_id=&status=&page=1&page_size=25`
  - `GET /reports/payroll-timesheet?from=YYYY-MM-DD&to=YYYY-MM-DD&department_id=&page=1&page_size=25` (also `.csv`)
  - `GET /reports/organization-absenteeism?from=YYYY-MM-DD&to=YYYY-MM-DD&department_id=&page=1&page_size=25` (also `.csv`)
  - `GET /reports/overtime-by-department?from=YYYY-MM-DD&to=YYYY-MM-DD&department_id=&page=1&page_size=25` (also `.csv`)
- Leave Reports & Balances (`leave:read`):
  - `GET /reports/leave-taken?from=YYYY-MM-DD&to=YYYY-MM-DD&leave_type_id=&department_id=&employee_number=&page=1&page_size=25` (also `.csv`)
  - `GET /reports/leave-balance-liability?department_id=&employee_number=&page=1&page_size=25` (also `.csv`)
  - `GET /leave/balances?employee_number=&leave_type_id=&department_id=&page=1&page_size=25`
  - `GET /leave/requests?from=YYYY-MM-DD&to=YYYY-MM-DD&status=approved&department_id=&employee_number=&page=1&page_size=25`

### 5. Verification Requirements
Before finishing:
1. Verify existing routes/auth/DB behavior in this repo are untouched.
2. Add tests for the `trackerClient` wrapper (Bearer auth injection, `Idempotency-Key` forwarding, `409` `open_session` handling, `401`/`403`/`422`/`429` Problem JSON handling, and `.xls`/`.csv` binary/text forwarding).
3. Verify `TRACKER_API_KEY` is never referenced in any frontend/client code.
````
