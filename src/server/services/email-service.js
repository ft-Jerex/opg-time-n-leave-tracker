const RESEND_ENDPOINT = "https://api.resend.com/emails";
const DEFAULT_FROM = "OPG Workforce <onboarding@resend.dev>";

const escapeHtml = (value) =>
  String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

export const isResendConfigured = () => Boolean(process.env.RESEND_API_KEY?.trim());

export const isEmailDeliveryConfigured = () =>
  isResendConfigured() || Boolean(process.env.INVITATION_DELIVERY_URL?.trim());

export const sendResendEmail = async ({ to, subject, html, text }, fetchImpl = fetch) => {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) return { status: "not_configured" };
  const from = process.env.RESEND_FROM_EMAIL?.trim() || DEFAULT_FROM;
  const response = await fetchImpl(RESEND_ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: Array.isArray(to) ? to : [to],
      subject,
      html,
      text,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    const error = new Error(`Resend email delivery failed with status ${response.status}.`);
    error.status = 502;
    throw error;
  }
  const payload = await response.json().catch(() => ({}));
  return { status: "sent", provider: "resend", id: payload?.id || null };
};

const renderBrandedEmail = ({
  preheader,
  eyebrow,
  title,
  intro,
  actionLabel,
  actionUrl,
  fallbackText,
  fallbackLinkLabel,
  footerNote,
}) => {
  const safePreheader = escapeHtml(preheader);
  const safeEyebrow = escapeHtml(eyebrow);
  const safeTitle = escapeHtml(title);
  const safeIntro = escapeHtml(intro);
  const safeActionLabel = escapeHtml(actionLabel);
  const safeActionUrl = escapeHtml(actionUrl);
  const safeFallbackText = escapeHtml(fallbackText);
  const safeFallbackLinkLabel = escapeHtml(fallbackLinkLabel);
  const safeFooter = escapeHtml(footerNote);
  return `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:0;background:#f5f5f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0a0a0a;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${safePreheader}</div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f5f5f5;padding:40px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#ffffff;border:1px solid #e5e5e5;border-radius:20px;overflow:hidden;text-align:left;">
            <tr>
              <td style="background:#0a0a0a;padding:24px 32px;border-bottom:3px solid #ffbf00;">
                <table role="presentation" cellspacing="0" cellpadding="0">
                  <tr>
                    <td style="background:#ffbf00;color:#0a0a0a;font-weight:800;font-size:13px;line-height:1;padding:9px 10px;border-radius:8px;letter-spacing:-0.02em;">TL</td>
                    <td style="padding-left:12px;">
                      <div style="color:#ffffff;font-size:15px;font-weight:700;line-height:1.2;">OPG Workforce</div>
                      <div style="color:#a3a3a3;font-size:11px;font-weight:500;line-height:1.3;">Time &amp; Leave Tracker</div>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:34px 32px 30px;">
                <p style="margin:0 0 10px;font-size:11px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:#4d4d4d;">
                  <span style="display:inline-block;width:7px;height:7px;border-radius:9999px;background:#ffbf00;margin-right:7px;vertical-align:middle;"></span>${safeEyebrow}
                </p>
                <h1 style="margin:0 0 14px;font-size:24px;font-weight:700;line-height:1.25;letter-spacing:-0.02em;color:#0a0a0a;">${safeTitle}</h1>
                <p style="margin:0 0 26px;font-size:15px;line-height:1.65;color:#4d4d4d;">${safeIntro}</p>
                <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 26px;">
                  <tr>
                    <td align="center" style="background:#ffbf00;border-radius:9999px;">
                      <a href="${safeActionUrl}" style="display:inline-block;background:#ffbf00;color:#0a0a0a;font-weight:700;font-size:14px;line-height:1;text-decoration:none;padding:14px 28px;border-radius:9999px;">${safeActionLabel} &rarr;</a>
                    </td>
                  </tr>
                </table>
                <p style="margin:0;font-size:13px;line-height:1.6;color:#4d4d4d;">
                  ${safeFallbackText}
                  <a href="${safeActionUrl}" style="color:#0a0a0a;font-weight:600;text-decoration:underline;text-decoration-color:#ffbf00;text-underline-offset:3px;">${safeFallbackLinkLabel}</a>.
                </p>
              </td>
            </tr>
            <tr>
              <td style="background:#fafafa;border-top:1px solid #ebebeb;padding:20px 32px;">
                <p style="margin:0 0 8px;font-size:12px;line-height:1.6;color:#4d4d4d;">${safeFooter}</p>
                <p style="margin:0;font-size:11px;color:#737373;">OPG Workforce Portal &middot; Secure automated message</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
};

export const sendPasswordResetEmail = async ({ to, resetUrl, expiresAt }, fetchImpl = fetch) => {
  const expiryText = new Date(expiresAt).toUTCString();
  return sendResendEmail(
    {
      to,
      subject: "Reset your OPG Workforce password",
      html: renderBrandedEmail({
        preheader: "Use this one-time link to set a new password for your OPG Workforce account.",
        eyebrow: "Account Security",
        title: "Reset your password",
        intro: "We received a request to reset the password for your OPG Workforce account. Select the button below to choose a new password.",
        actionLabel: "Reset password",
        actionUrl: resetUrl,
        fallbackText: "Having trouble with the button? Open the",
        fallbackLinkLabel: "password reset page",
        footerNote: `This one-time link expires at ${expiryText}. If you did not request a password reset, you can safely ignore this email.`,
      }),
      text: `Reset your OPG Workforce password\n\nOpen this one-time link to set a new password:\n${resetUrl}\n\nThis link expires at ${expiryText}. If you did not request this, ignore this email.`,
    },
    fetchImpl,
  );
};

export const sendTenantInvitationEmail = async (
  { to, organizationName, inviteUrl, expiresAt },
  fetchImpl = fetch,
) => {
  const expiryText = new Date(expiresAt).toUTCString();
  return sendResendEmail(
    {
      to,
      subject: `You're invited to ${organizationName} on OPG Workforce`,
      html: renderBrandedEmail({
        preheader: `Activate your ${organizationName} workspace on OPG Workforce.`,
        eyebrow: "Workspace Invitation",
        title: `Activate your ${organizationName} workspace`,
        intro: `Your organization "${organizationName}" has been provisioned on OPG Workforce. Select the button below to set your password and sign in.`,
        actionLabel: "Accept invitation",
        actionUrl: inviteUrl,
        fallbackText: "Having trouble with the button? Open the",
        fallbackLinkLabel: "account activation page",
        footerNote: `This one-time invitation link expires at ${expiryText}.`,
      }),
      text: `Activate your ${organizationName} workspace on OPG Workforce\n\nOpen this one-time link to set your password:\n${inviteUrl}\n\nThis link expires at ${expiryText}.`,
    },
    fetchImpl,
  );
};
