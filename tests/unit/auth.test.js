import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import {
  hashPassword,
  verifyPassword,
  issueSession,
  verifySession,
  issueCsrf,
  signCsrf,
  verifyCsrf,
  sessionExpiresIn,
  sessionMaxAgeMs,
} from "../../src/server/services/auth-service.js";
import { requireAuth, requireCapability } from "../../src/server/middleware/index.js";
import {
  clearLoginRateLimit,
  loginRateLimit,
} from "../../src/server/middleware/login-rate-limit.js";
import { registrationRateLimit } from "../../src/server/middleware/registration-rate-limit.js";

test("password hashing, JWT sessions, and CSRF signatures reject invalid values", async () => {
  process.env.BCRYPT_ROUNDS = "4";
  process.env.JWT_SECRET = "unit-jwt-secret-that-is-long-enough";
  process.env.CSRF_SECRET = "unit-csrf-secret-that-is-long-enough";
  const hash = await hashPassword("correct horse battery staple");
  assert.notEqual(hash, "correct horse battery staple");
  assert.equal(
    await verifyPassword("correct horse battery staple", hash),
    true,
  );
  assert.equal(await verifyPassword("incorrect", hash), false);
  const token = issueSession({ user_id: "usr-1", tenant_id: "tenant-1" });
  assert.deepEqual(
    {
      sub: verifySession(token).sub,
      tenant_id: verifySession(token).tenant_id,
    },
    { sub: "usr-1", tenant_id: "tenant-1" },
  );
  const csrf = issueCsrf();
  assert.equal(verifyCsrf(signCsrf(csrf), csrf), true);
  assert.equal(verifyCsrf(signCsrf(csrf), `${csrf}x`), false);
});

test("capability middleware fails closed", () => {
  const middleware = requireCapability("leave:approve");
  let failure;
  middleware({ actor: { capabilities: ["leave:write"] } }, {}, (error) => {
    failure = error;
  });
  assert.equal(failure.status, 403);
  failure = undefined;
  middleware({ actor: { capabilities: ["leave:approve"] } }, {}, (error) => {
    failure = error;
  });
  assert.equal(failure, undefined);
});

test("login rate limiter returns 429 after the configured threshold", () => {
  process.env.LOGIN_RATE_MAX = "2";
  const req = { ip: "unit-rate-limit" };
  const res = { set() {} };
  const errors = [];
  loginRateLimit(req, res, (error) => errors.push(error));
  loginRateLimit(req, res, (error) => errors.push(error));
  loginRateLimit(req, res, (error) => errors.push(error));
  assert.equal(errors[0], undefined);
  assert.equal(errors[1], undefined);
  assert.equal(errors[2].status, 429);
  clearLoginRateLimit(req);
  delete process.env.LOGIN_RATE_MAX;
});

test("tenant registration rate limiter keys attempts by IP and email", () => {
  process.env.REGISTRATION_RATE_MAX = "2";
  const req = { ip: "unit-registration-rate-limit", body: { admin: { email: "register@example.com" } } };
  const res = { set() {} };
  const errors = [];
  registrationRateLimit(req, res, (error) => errors.push(error));
  registrationRateLimit(req, res, (error) => errors.push(error));
  registrationRateLimit(req, res, (error) => errors.push(error));
  assert.equal(errors[0], undefined);
  assert.equal(errors[1], undefined);
  assert.equal(errors[2].status, 429);
  delete process.env.REGISTRATION_RATE_MAX;
});

test("session and CSRF defaults persist at least 3 weeks (30 days)", () => {
  const prevJwtExp = process.env.JWT_EXPIRES_IN;
  const prevCookieMax = process.env.COOKIE_MAX_AGE_MS;
  const prevCsrfExp = process.env.CSRF_EXPIRES_IN;
  const prevJwtSecret = process.env.JWT_SECRET;
  const prevCsrfSecret = process.env.CSRF_SECRET;
  try {
    delete process.env.JWT_EXPIRES_IN;
    delete process.env.COOKIE_MAX_AGE_MS;
    delete process.env.CSRF_EXPIRES_IN;
    process.env.JWT_SECRET = "unit-jwt-secret-that-is-long-enough";
    process.env.CSRF_SECRET = "unit-csrf-secret-that-is-long-enough";

    const threeWeeksSeconds = 21 * 24 * 60 * 60;
    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
    assert.equal(sessionExpiresIn(), "30d");
    assert.equal(sessionMaxAgeMs(), thirtyDaysMs);

    const sessionPayload = verifySession(
      issueSession({ user_id: "usr-1", tenant_id: "tenant-1" }),
    );
    assert.ok(
      sessionPayload.exp - sessionPayload.iat >= threeWeeksSeconds,
      "session JWT must remain valid for at least 3 weeks",
    );

    const csrfToken = issueCsrf();
    const csrfJwt = jwt.verify(signCsrf(csrfToken), process.env.CSRF_SECRET);
    assert.equal(csrfJwt.csrf, csrfToken);
    assert.ok(
      csrfJwt.exp - csrfJwt.iat >= threeWeeksSeconds,
      "CSRF signature JWT must remain valid for at least 3 weeks",
    );
  } finally {
    if (prevJwtExp !== undefined) process.env.JWT_EXPIRES_IN = prevJwtExp;
    else delete process.env.JWT_EXPIRES_IN;
    if (prevCookieMax !== undefined) process.env.COOKIE_MAX_AGE_MS = prevCookieMax;
    else delete process.env.COOKIE_MAX_AGE_MS;
    if (prevCsrfExp !== undefined) process.env.CSRF_EXPIRES_IN = prevCsrfExp;
    else delete process.env.CSRF_EXPIRES_IN;
    if (prevJwtSecret !== undefined) process.env.JWT_SECRET = prevJwtSecret;
    else delete process.env.JWT_SECRET;
    if (prevCsrfSecret !== undefined) process.env.CSRF_SECRET = prevCsrfSecret;
    else delete process.env.CSRF_SECRET;
  }
});

test("requireAuth returns 401 only when token is missing or invalid", async () => {
  const prevDb = process.env.DATABASE_URL;
  process.env.DATABASE_URL = "postgres://tracker:tracker@127.0.0.1:59999/tracker";
  try {
    let err;
    await requireAuth({ cookies: {}, signedCookies: {} }, {}, (e) => {
      err = e;
    });
    assert.equal(err?.status, 401);

    err = undefined;
    await requireAuth(
      { cookies: { tlt_session: "not-a-valid-jwt" }, signedCookies: {} },
      {},
      (e) => {
        err = e;
      },
    );
    assert.equal(err?.status, 401);
  } finally {
    if (prevDb !== undefined) process.env.DATABASE_URL = prevDb;
    else delete process.env.DATABASE_URL;
  }
});
