import { pool } from "../config/database.js";
import {
  authenticate,
  authenticateDevUser,
  acceptInvitation as acceptInvitationService,
  changePassword as changePasswordService,
  requestPasswordReset,
  issueSession,
  issueCsrf,
  signCsrf,
  verifyCsrf,
  sessionMaxAgeMs,
} from "../services/auth-service.js";
import { HttpError } from "../views/problem-view.js";
import { clearLoginRateLimit } from "../middleware/login-rate-limit.js";
import { registerTenant } from "../services/registration-service.js";
import { effectiveCapabilities } from "../domain/role-capabilities.js";

const maxAge = () => sessionMaxAgeMs();
const baseCookieOptions = () => ({
  sameSite: process.env.COOKIE_SAME_SITE || "lax",
  secure: process.env.COOKIE_SECURE === "true",
  path: "/",
});
const cookieOptions = () => ({
  ...baseCookieOptions(),
  httpOnly: true,
  maxAge: maxAge(),
});
const csrfOptions = () => ({
  ...baseCookieOptions(),
  httpOnly: false,
  maxAge: maxAge(),
});

const existingValidCsrf = (req) => {
  const cookie = req.cookies?.tlt_csrf;
  const signature = req.signedCookies?.tlt_csrf_signature;
  return typeof cookie === "string" && cookie && verifyCsrf(signature, cookie)
    ? cookie
    : null;
};

const sessionActor = (actor) =>
  actor?.actor_kind === "platform"
    ? {
        ...actor,
        user_id: actor.platform_user_id || actor.user_id,
        active_tenant_id: actor.active_tenant_id ?? actor.tenant_id ?? null,
      }
    : actor;

const setAuthCookies = (res, actor, existingCsrf = null) => {
  const csrf = existingCsrf || issueCsrf();
  res.cookie("tlt_session", issueSession(sessionActor(actor)), cookieOptions());
  res.cookie("tlt_csrf", csrf, csrfOptions());
  res.cookie("tlt_csrf_signature", signCsrf(csrf), {
    ...cookieOptions(),
    httpOnly: true,
    signed: true,
  });
  return csrf;
};

const authPayload = (actor, csrf) => ({
  user_id: actor.user_id,
  tenant_id: actor.tenant_id,
  employee_id: actor.employee_id,
  display_name: actor.display_name,
  email: actor.email,
  capabilities: actor.capabilities,
  actor_kind: actor.actor_kind,
  roles: actor.roles,
  memberships: actor.memberships,
  active_tenant_id: actor.active_tenant_id,
  status: actor.status,
  csrf_token: csrf,
});

export const login = async (req, res) => {
  if (
    typeof req.body?.email !== "string" ||
    typeof req.body?.password !== "string"
  )
    throw new HttpError(
      422,
      "Invalid Request",
      "Email and password are required.",
    );
  const actor = await authenticate(
    pool,
    req.body.email.trim(),
    req.body.password,
  );
  clearLoginRateLimit(req);
  return authPayload(actor, setAuthCookies(res, actor));
};

export const register = async (req, res) => {
  const created = await registerTenant(req.body || {});
  const actor = await authenticate(pool, created.email, req.body.admin.password);
  return authPayload(actor, setAuthCookies(res, actor));
};

export const acceptInvitation = async (req, res) => {
  if (typeof req.body?.token !== "string" || typeof req.body?.password !== "string")
    throw new HttpError(422, "Invalid Request", "Invitation token and password are required.");
  const accepted = await acceptInvitationService(req.body.token, req.body.password);
  const actor = await authenticate(pool, accepted.email, req.body.password);
  return authPayload(actor, setAuthCookies(res, actor));
};

export const changePassword = async (req) => {
  await changePasswordService(
    req.actor,
    req.body?.current_password,
    req.body?.new_password,
  );
};

export const forgotPassword = async (req) => {
  const origin = req.get("origin");
  const isLocalDevOrigin =
    process.env.NODE_ENV !== "production" &&
    typeof origin === "string" &&
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
  const baseUrl =
    process.env.INVITATION_BASE_URL?.trim() ||
    (isLocalDevOrigin ? origin : `${req.protocol}://${req.get("host")}`);
  return requestPasswordReset(req.body?.email, baseUrl);
};

export const devLogin = async (req, res) => {
  if (process.env.NODE_ENV !== "development")
    throw new HttpError(404, "Not Found", "Not found.");
  const actor = await authenticateDevUser(pool, req.body?.email);
  clearLoginRateLimit(req);
  return authPayload(actor, setAuthCookies(res, actor));
};

export const me = async (req, res) => {
  if (req.actor.actor_kind === "platform") {
    const result = await pool.query(
      `SELECT p.platform_user_id AS user_id, p.display_name, p.email, p.capabilities,
              p.status, COALESCE(json_agg(json_build_object(
                'tenant_id', m.tenant_id,
                'tenant_user_id', m.tenant_user_id,
                'roles', m.roles,
                'status', m.status
              ) ORDER BY m.tenant_id) FILTER (WHERE m.tenant_id IS NOT NULL), '[]') AS memberships
         FROM platform_users p
         LEFT JOIN platform_memberships m ON m.platform_user_id = p.platform_user_id
        WHERE p.platform_user_id = $1
        GROUP BY p.platform_user_id, p.display_name, p.email, p.capabilities, p.status`,
      [req.actor.platform_user_id || req.actor.user_id],
    );
    if (!result.rowCount || result.rows[0].status !== "active")
      throw new HttpError(401, "Unauthenticated", "The session user no longer exists.");
    const refreshedActor = {
      ...result.rows[0],
      capabilities: req.actor.capabilities,
      actor_kind: "platform",
      roles: req.actor.roles || ["Platform Administrator"],
      active_tenant_id: req.actor.tenant_id,
      tenant_id: req.actor.tenant_id,
      employee_id: req.actor.employee_id,
      platform_user_id: result.rows[0].user_id,
    };
    const csrf = res ? setAuthCookies(res, refreshedActor, existingValidCsrf(req)) : req.cookies?.tlt_csrf || null;
    return {
      ...refreshedActor,
      csrf_token: csrf,
    };
  }
  const result = await pool.query(
    "SELECT user_id, tenant_id, employee_id, display_name, email, capabilities, status FROM users WHERE tenant_id = $1 AND user_id = $2",
    [req.actor.tenant_id, req.actor.user_id],
  );
  if (!result.rowCount || result.rows[0].status !== "active")
    throw new HttpError(
      401,
      "Unauthenticated",
      "The session user no longer exists.",
    );
  const csrf = res ? setAuthCookies(res, result.rows[0], existingValidCsrf(req)) : req.cookies?.tlt_csrf || null;
  return {
    ...result.rows[0],
    capabilities: effectiveCapabilities(result.rows[0].capabilities),
    actor_kind: req.actor.actor_kind,
    roles: req.actor.roles,
    memberships: req.actor.memberships,
    active_tenant_id: req.actor.tenant_id,
    csrf_token: csrf,
  };
};

export const context = async (req, res) => {
  if (req.actor.actor_kind !== "platform")
    throw new HttpError(403, "Forbidden", "Only platform administrators can change tenant context.");
  const tenantId = req.body?.tenant_id ?? null;
  const result = await pool.query(
    `SELECT m.tenant_id, m.tenant_user_id, m.roles, m.status,
            u.employee_id, u.display_name, u.email, u.capabilities
       FROM platform_memberships m
       LEFT JOIN users u ON u.tenant_id = m.tenant_id AND u.user_id = m.tenant_user_id
      WHERE m.platform_user_id = $1 AND ($2::text IS NULL OR m.tenant_id = $2)
        AND m.status = 'active' AND (m.tenant_user_id IS NULL OR u.user_id IS NOT NULL)`,
    [req.actor.platform_user_id || req.actor.user_id, tenantId],
  );
  if (tenantId !== null && !result.rowCount)
    throw new HttpError(403, "Forbidden", "The organization is not available to this platform administrator.");
  // A null tenant_id means the platform administrator is exiting the active
  // organization. Keep the membership list for the platform overview, but do
  // not select the first membership as a new active tenant.
  const membership = tenantId === null ? null : result.rows[0] || null;
  const actor = {
    user_id: req.actor.platform_user_id || req.actor.user_id,
    tenant_id: membership?.tenant_id || null,
    active_tenant_id: membership?.tenant_id || null,
    actor_kind: "platform",
    display_name: req.actor.display_name,
    email: req.actor.email,
    employee_id: membership?.employee_id || null,
    capabilities: effectiveCapabilities([
      ...(req.actor.platform_capabilities || req.actor.capabilities),
      ...(membership?.capabilities || []),
    ]),
  };
  const csrf = setAuthCookies(res, actor, existingValidCsrf(req));
  return {
    ...actor,
    roles: membership
      ? [...new Set(["Platform Administrator", ...(membership.roles || []), "HR Manager"])]
      : ["Platform Administrator"],
    memberships: result.rows,
    csrf_token: csrf,
  };
};

export const logout = async (_req, res) => {
  const opts = baseCookieOptions();
  res.clearCookie("tlt_session", { ...opts, httpOnly: true });
  res.clearCookie("tlt_csrf", { ...opts, httpOnly: false });
  res.clearCookie("tlt_csrf_signature", { ...opts, httpOnly: true });
  return null;
};
