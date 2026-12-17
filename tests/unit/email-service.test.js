import test from "node:test";
import assert from "node:assert/strict";
import {
  isEmailDeliveryConfigured,
  isResendConfigured,
  sendPasswordResetEmail,
  sendResendEmail,
  sendTenantInvitationEmail,
} from "../../src/server/services/email-service.js";

const restoreEnv = (snapshot) => {
  for (const key of ["RESEND_API_KEY", "RESEND_FROM_EMAIL", "INVITATION_DELIVERY_URL"]) {
    if (snapshot[key] === undefined) delete process.env[key];
    else process.env[key] = snapshot[key];
  }
};

test("email configuration helpers detect Resend and webhook env vars", () => {
  const snapshot = {
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    RESEND_FROM_EMAIL: process.env.RESEND_FROM_EMAIL,
    INVITATION_DELIVERY_URL: process.env.INVITATION_DELIVERY_URL,
  };
  try {
    delete process.env.RESEND_API_KEY;
    delete process.env.INVITATION_DELIVERY_URL;
    assert.equal(isResendConfigured(), false);
    assert.equal(isEmailDeliveryConfigured(), false);

    process.env.INVITATION_DELIVERY_URL = "https://hooks.example.com/invite";
    assert.equal(isResendConfigured(), false);
    assert.equal(isEmailDeliveryConfigured(), true);

    delete process.env.INVITATION_DELIVERY_URL;
    process.env.RESEND_API_KEY = "re_test_123";
    assert.equal(isResendConfigured(), true);
    assert.equal(isEmailDeliveryConfigured(), true);
  } finally {
    restoreEnv(snapshot);
  }
});

test("sendResendEmail returns not_configured when RESEND_API_KEY is absent", async () => {
  const snapshot = {
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    RESEND_FROM_EMAIL: process.env.RESEND_FROM_EMAIL,
    INVITATION_DELIVERY_URL: process.env.INVITATION_DELIVERY_URL,
  };
  try {
    delete process.env.RESEND_API_KEY;
    const result = await sendResendEmail({
      to: "user@example.com",
      subject: "Test",
      html: "<p>Hello</p>",
      text: "Hello",
    });
    assert.deepEqual(result, { status: "not_configured" });
  } finally {
    restoreEnv(snapshot);
  }
});

test("sendPasswordResetEmail and sendTenantInvitationEmail call Resend API with escaped HTML", async () => {
  const snapshot = {
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    RESEND_FROM_EMAIL: process.env.RESEND_FROM_EMAIL,
    INVITATION_DELIVERY_URL: process.env.INVITATION_DELIVERY_URL,
  };
  try {
    process.env.RESEND_API_KEY = "re_test_key";
    process.env.RESEND_FROM_EMAIL = "OPG Workforce <noreply@opg.example>";
    const calls = [];
    const fakeFetch = async (url, init) => {
      calls.push({ url, init: { ...init, body: JSON.parse(init.body) } });
      return {
        ok: true,
        status: 200,
        json: async () => ({ id: "email_123" }),
      };
    };

    const resetResult = await sendPasswordResetEmail(
      {
        to: "employee@opg.example",
        resetUrl: "https://app.opg.example/#/reset-password?token=abc&x=<1>",
        expiresAt: "2026-12-16T06:00:00.000Z",
      },
      fakeFetch,
    );
    assert.deepEqual(resetResult, { status: "sent", provider: "resend", id: "email_123" });
    assert.equal(calls[0].url, "https://api.resend.com/emails");
    assert.equal(calls[0].init.headers.Authorization, "Bearer re_test_key");
    assert.equal(calls[0].init.body.from, "OPG Workforce <noreply@opg.example>");
    assert.deepEqual(calls[0].init.body.to, ["employee@opg.example"]);
    assert.match(calls[0].init.body.html, /&lt;1&gt;/);
    assert.match(calls[0].init.body.html, /border-radius:9999px/);
    assert.match(calls[0].init.body.html, />password reset page</);
    assert.doesNotMatch(calls[0].init.body.html, /copy and paste this link/i);

    await sendTenantInvitationEmail(
      {
        to: "hr@opg.example",
        organizationName: "OPG <Core>",
        inviteUrl: "https://app.opg.example/#/accept-invitation?token=xyz",
        expiresAt: "2026-12-19T06:00:00.000Z",
      },
      fakeFetch,
    );
    assert.match(calls[1].init.body.html, /OPG &lt;Core&gt;/);
  } finally {
    restoreEnv(snapshot);
  }
});

test("sendResendEmail throws 502 when Resend rejects the request", async () => {
  const snapshot = {
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    RESEND_FROM_EMAIL: process.env.RESEND_FROM_EMAIL,
    INVITATION_DELIVERY_URL: process.env.INVITATION_DELIVERY_URL,
  };
  try {
    process.env.RESEND_API_KEY = "re_bad_key";
    await assert.rejects(
      () =>
        sendResendEmail(
          { to: "user@example.com", subject: "Test", html: "<p>Hi</p>", text: "Hi" },
          async () => ({ ok: false, status: 403 }),
        ),
      (err) => err.status === 502,
    );
  } finally {
    restoreEnv(snapshot);
  }
});
