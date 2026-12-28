import { HttpError } from "../views/problem-view.js";
import {
  authenticateApiKey,
  parseBearerToken,
} from "../services/integration-key-service.js";

const rateBuckets = new Map();
const windowMs = () =>
  Math.max(1000, Number(process.env.INTEGRATION_RATE_WINDOW_MS || 60 * 1000));
const maximumRequests = () =>
  Math.max(1, Number(process.env.INTEGRATION_RATE_MAX || 120));

export const createIntegrationAuth = ({
  authenticate = authenticateApiKey,
} = {}) => async (req, res, next) => {
  try {
    res.set("Cache-Control", "no-store");
    if (!process.env.DATABASE_URL && authenticate === authenticateApiKey) {
      return next(
        new HttpError(
          503,
          "Integration Auth Unavailable",
          "A database connection is required for integration authentication.",
        ),
      );
    }
    const token = parseBearerToken(req.get("authorization"));
    if (!token) {
      return next(
        new HttpError(
          401,
          "Unauthorized",
          "A valid integration Bearer token is required.",
        ),
      );
    }
    const { tenant, integrationKey } = await authenticate(token);
    const requestedTenant =
      req.get("x-tenant-id") ||
      (typeof req.query?.tenant_id === "string" ? req.query.tenant_id : null);
    if (requestedTenant && requestedTenant !== tenant.tenant_id) {
      return next(
        new HttpError(403, "Forbidden", "Cross-tenant access is denied."),
      );
    }
    req.tenantId = tenant.tenant_id;
    req.tenant = tenant;
    req.integrationKey = integrationKey;
    return next();
  } catch (error) {
    return next(
      error?.status
        ? error
        : new HttpError(
            503,
            "Service Unavailable",
            "Unable to verify integration credentials right now.",
          ),
    );
  }
};

export const requireIntegrationAuth = createIntegrationAuth();

export const requireIntegrationScope =
  (...scopes) =>
  (req, _res, next) => {
    if (
      !scopes.length ||
      scopes.some((scope) => req.integrationKey?.scopes?.includes(scope))
    ) {
      return next();
    }
    return next(
      new HttpError(
        403,
        "Forbidden",
        "The integration API key lacks the required scope.",
      ),
    );
  };

export const integrationRateLimit = (req, res, next) => {
  const key = req.integrationKey?.api_key_id || req.ip || "unknown";
  const now = Date.now();
  const limit = maximumRequests();
  const window = windowMs();
  const existing = rateBuckets.get(key);
  const record =
    !existing || existing.resetAt <= now
      ? { count: 0, resetAt: now + window }
      : existing;
  record.count += 1;
  rateBuckets.set(key, record);
  res.set("RateLimit-Limit", String(limit));
  res.set("RateLimit-Remaining", String(Math.max(0, limit - record.count)));
  res.set("RateLimit-Reset", String(Math.ceil(record.resetAt / 1000)));
  if (record.count > limit) {
    res.set(
      "Retry-After",
      String(Math.max(1, Math.ceil((record.resetAt - now) / 1000))),
    );
    return next(
      new HttpError(
        429,
        "Too Many Requests",
        "Integration API rate limit exceeded. Retry later.",
      ),
    );
  }
  return next();
};

export const clearIntegrationRateLimits = () => {
  rateBuckets.clear();
};
