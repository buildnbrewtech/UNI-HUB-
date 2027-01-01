import { env } from '../../config/env.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function resolveActionUrl(link = '') {
  if (!link) return env.appBaseUrl;
  if (/^https?:\/\//i.test(link)) return link;
  const clean = link.startsWith('/') ? link : `/${link}`;
  return `${env.appBaseUrl.replace(/\/+$/, '')}${clean}`;
}

function renderBaseLayout({
  preheader = '',
  eyebrow = 'UniiHub Transactional Notice',
  heading,
  recipientName = 'there',
  introHtml,
  highlightBoxHtml = '',
  details = [],
  ctaLabel = '',
  ctaUrl = '',
  footerNote = 'This is a transactional email related to your UniiHub account or activity.',
}) {
  const safeName = escapeHtml(recipientName || 'there');
  const safeHeading = escapeHtml(heading);
  const safeEyebrow = escapeHtml(eyebrow);
  const safePreheader = escapeHtml(preheader || heading);

  const detailRows = details
    .filter((d) => d && d.label && d.value !== undefined && d.value !== null && d.value !== '')
    .map(
      (d) => `
      <tr>
        <td style="padding:8px 12px;border-bottom:1px solid #EFE6D5;color:#726A5F;font-size:13px;width:38%;vertical-align:top;">${escapeHtml(d.label)}</td>
        <td style="padding:8px 12px;border-bottom:1px solid #EFE6D5;color:#181916;font-size:13px;font-weight:600;vertical-align:top;">${escapeHtml(d.value)}</td>
      </tr>`,
    )
    .join('');

  const detailsBlock = detailRows
    ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:18px 0;border:1px solid #EFE6D5;border-radius:8px;background:#FAF7EE;border-collapse:collapse;">
        ${detailRows}
      </table>`
    : '';

  const ctaBlock =
    ctaLabel && ctaUrl
      ? `<div style="margin:24px 0 8px;">
          <a href="${escapeHtml(resolveActionUrl(ctaUrl))}" style="display:inline-block;background:#AD721F;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:8px;">
            ${escapeHtml(ctaLabel)}
          </a>
        </div>`
      : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeHeading}</title>
</head>
<body style="margin:0;padding:0;background:#FAF7EE;font-family:'Plus Jakarta Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#181916;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${safePreheader}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#FAF7EE;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#FFFFFF;border:1px solid #E5DEC9;border-radius:14px;overflow:hidden;">
          <tr>
            <td style="background:#181916;padding:18px 24px;border-bottom:3px solid #AD721F;">
              <div style="font-size:20px;font-weight:800;color:#EFDAB6;letter-spacing:0.3px;">UniiHub</div>
              <div style="font-size:11px;color:#D8C7A8;margin-top:2px;">Verified Properties &amp; Plot Maps</div>
            </td>
          </tr>
          <tr>
            <td style="padding:26px 24px 20px;">
              <div style="font-size:11px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#AD721F;margin-bottom:6px;">${safeEyebrow}</div>
              <h1 style="margin:0 0 14px;font-size:21px;line-height:1.3;color:#181916;">${safeHeading}</h1>
              <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#181916;">Hi ${safeName},</p>
              <div style="font-size:14px;line-height:1.65;color:#3E3A33;">${introHtml}</div>
              ${highlightBoxHtml}
              ${detailsBlock}
              ${ctaBlock}
            </td>
          </tr>
          <tr>
            <td style="background:#EFDAB6;padding:14px 24px;border-top:1px solid #E5DEC9;">
              <p style="margin:0 0 4px;font-size:12px;color:#181916;font-weight:600;">UniiHub Transactional Notification</p>
              <p style="margin:0;font-size:11px;color:#5A5349;line-height:1.5;">${escapeHtml(footerNote)}</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export const EMAIL_TEMPLATES = {
  auth_otp(vars = {}) {
    const modeLabel =
      vars.isResend
        ? 'Resent Verification OTP'
        : vars.purpose === 'login'
          ? 'Login Verification OTP'
          : vars.purpose === 'reset_password'
            ? 'Password Reset OTP'
            : 'Registration Verification OTP';
    const expiryMinutes = Math.max(1, Math.round((Number(vars.expiresInSeconds) || 300) / 60));
    const subject = `${modeLabel} — UniiHub`;

    const highlightBoxHtml = `
      <div style="margin:18px 0;padding:16px;background:#FAF7EE;border:1.5px dashed #AD721F;border-radius:10px;text-align:center;">
        <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.08em;color:#726A5F;margin-bottom:6px;">One-Time Verification Code</div>
        <div style="font-size:28px;font-weight:800;letter-spacing:6px;color:#181916;">${escapeHtml(vars.otp)}</div>
        <div style="font-size:12px;color:#726A5F;margin-top:6px;">Valid for ${expiryMinutes} minute(s). Do not share this code with anyone.</div>
      </div>`;

    return {
      subject,
      html: renderBaseLayout({
        eyebrow: 'Account Security',
        heading: modeLabel,
        recipientName: vars.name || 'User',
        introHtml: `<p style="margin:0;">Use the one-time verification code below to complete your ${escapeHtml(vars.purposeLabel || 'account verification')} on UniiHub.</p>`,
        highlightBoxHtml,
        details: [
          { label: 'Purpose', value: vars.purposeLabel || vars.purpose || 'Verification' },
          { label: 'Expires In', value: `${expiryMinutes} minute(s)` },
        ],
        footerNote: 'If you did not request this OTP, you can safely ignore this email.',
      }),
    };
  },

  auth_verified_security(vars = {}) {
    const subject = vars.subject || 'Account Security Update — UniiHub';
    return {
      subject,
      html: renderBaseLayout({
        eyebrow: 'Account & Security',
        heading: vars.heading || 'Security Confirmation',
        recipientName: vars.name || 'User',
        introHtml: `<p style="margin:0;">${escapeHtml(vars.message || 'Your UniiHub account security status has been updated.')}</p>`,
        details: vars.details || [],
        ctaLabel: vars.ctaLabel || 'Open Dashboard',
        ctaUrl: vars.ctaUrl || '/dashboard',
      }),
    };
  },

  verification_status(vars = {}) {
    const subject = vars.subject || 'Seller Verification Update — UniiHub';
    return {
      subject,
      html: renderBaseLayout({
        eyebrow: 'Owner & Broker Verification',
        heading: vars.heading || 'Verification Status Updated',
        recipientName: vars.name || 'Partner',
        introHtml: `<p style="margin:0;">${escapeHtml(vars.message || 'There is an update on your UniiHub verification.')}</p>`,
        details: vars.details || [],
        ctaLabel: vars.ctaLabel || 'View Verification Status',
        ctaUrl: vars.ctaUrl || '/dashboard/profile',
      }),
    };
  },

  property_status(vars = {}) {
    const subject = vars.subject || 'Property Listing Update — UniiHub';
    return {
      subject,
      html: renderBaseLayout({
        eyebrow: 'Property Listing',
        heading: vars.heading || 'Listing Status Update',
        recipientName: vars.name || 'Seller',
        introHtml: `<p style="margin:0;">${escapeHtml(vars.message || 'Your property listing status has been updated.')}</p>`,
        details: vars.details || [],
        ctaLabel: vars.ctaLabel || 'View Listing',
        ctaUrl: vars.ctaUrl || '/dashboard',
      }),
    };
  },

  property_enquiry(vars = {}) {
    const subject = vars.subject || 'New Property Enquiry — UniiHub';
    return {
      subject,
      html: renderBaseLayout({
        eyebrow: 'New Lead Notification',
        heading: vars.heading || 'You received a new property enquiry',
        recipientName: vars.name || 'Seller',
        introHtml: `<p style="margin:0;">${escapeHtml(vars.message || 'A prospective buyer or tenant has sent an enquiry on your listing.')}</p>`,
        details: vars.details || [],
        ctaLabel: vars.ctaLabel || 'Open CRM & Leads',
        ctaUrl: vars.ctaUrl || '/dashboard',
        footerNote:
          'Contact numbers remain protected until a paid unlock with mutual consent is completed.',
      }),
    };
  },

  payment_status(vars = {}) {
    const subject = vars.subject || 'Payment & Subscription Update — UniiHub';
    return {
      subject,
      html: renderBaseLayout({
        eyebrow: 'Payments & Subscriptions',
        heading: vars.heading || 'Payment Update',
        recipientName: vars.name || 'Customer',
        introHtml: `<p style="margin:0;">${escapeHtml(vars.message || 'Your UniiHub payment status has been updated.')}</p>`,
        details: vars.details || [],
        ctaLabel: vars.ctaLabel || 'View Payment History',
        ctaUrl: vars.ctaUrl || '/dashboard',
      }),
    };
  },
};

export function renderEmailTemplate(templateName, vars = {}) {
  const renderer = EMAIL_TEMPLATES[templateName];
  if (!renderer) {
    throw new Error(`Unknown email template: ${templateName}`);
  }
  return renderer(vars);
}
