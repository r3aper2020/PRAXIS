/**
 * Branded email templates. Pure functions (no Firebase), so they can be
 * previewed and tested locally: `npm run build && node lib/preview.js`.
 *
 * Built for email clients, not browsers: table layout, inline styles, a
 * hosted PNG logo (no SVG or WebP), system fonts, and a plain-text twin for
 * every message. Nothing here may claim more than the site does (no phone
 * numbers, addresses or response-time promises that do not exist).
 */

export interface Brand {
  /** The public site, e.g. https://praxis-rpt.web.app (no trailing slash). */
  siteUrl: string;
  /** The address people can write to, e.g. contact@praxis-rpt.com. */
  contactEmail: string;
}

export interface EmailContent {
  /** Hidden preview text shown next to the subject in the inbox list. */
  preheader: string;
  /** Small uppercase label above the heading, e.g. "Idea received". */
  eyebrow?: string;
  heading: string;
  paragraphs: string[];
  /** Numbered "what happens next" steps. */
  steps?: { title: string; steps: string[] };
  /** Label/value rows (empty values are skipped). */
  rows?: [string, string][];
  /** A quoted block, e.g. the message they sent. */
  quote?: { label: string; text: string };
  button?: { label: string; href: string };
  /** A secondary text link under the button. */
  link?: { label: string; href: string };
  /** Why this email was sent, shown in the footer. */
  reason: string;
}

const NAVY = '#05080e';
const ACCENT = '#2c6bf0';
const INK = '#0f172a';
const MUTED = '#5b6676';
const LINE = '#e4e8ef';
const PAPER = '#f3f5f9';
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const TAGLINE = 'Try your idea before you build it.';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const host = (url: string) => url.replace(/^https?:\/\//, '').replace(/\/+$/, '');

export function renderHtml(c: EmailContent, b: Brand): string {
  const site = b.siteUrl.replace(/\/+$/, '');
  const p = c.paragraphs
    .map((t) => `<p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:${INK}">${esc(t)}</p>`)
    .join('');

  const steps = c.steps
    ? `<p style="margin:8px 0 12px;font-size:13px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:${MUTED}">${esc(c.steps.title)}</p>
       <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 0 20px">${c.steps.steps
         .map(
           (s, i) => `<tr>
             <td valign="top" width="34" style="padding:0 0 12px"><div style="width:24px;height:24px;border-radius:12px;background:${ACCENT};color:#ffffff;font-size:13px;font-weight:600;line-height:24px;text-align:center">${i + 1}</div></td>
             <td valign="top" style="padding:2px 0 12px;font-size:15px;line-height:1.55;color:${INK}">${esc(s)}</td>
           </tr>`,
         )
         .join('')}</table>`
    : '';

  const rows = (c.rows ?? []).filter(([, v]) => v);
  const rowsHtml = rows.length
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:4px 0 20px;border-top:1px solid ${LINE}">${rows
        .map(
          ([k, v]) => `<tr>
            <td valign="top" width="140" style="padding:10px 12px 10px 0;border-bottom:1px solid ${LINE};font-size:14px;color:${MUTED}">${esc(k)}</td>
            <td valign="top" style="padding:10px 0;border-bottom:1px solid ${LINE};font-size:14px;color:${INK};word-break:break-word">${esc(v)}</td>
          </tr>`,
        )
        .join('')}</table>`
    : '';

  const quote = c.quote
    ? `<p style="margin:8px 0 8px;font-size:13px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:${MUTED}">${esc(c.quote.label)}</p>
       <div style="margin:0 0 24px;padding:14px 18px;border-left:3px solid ${ACCENT};background:${PAPER};border-radius:0 6px 6px 0;font-size:15px;line-height:1.6;color:${INK};white-space:pre-wrap">${esc(c.quote.text)}</div>`
    : '';

  const button = c.button
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 ${c.link ? '12px' : '8px'}"><tr><td style="border-radius:8px;background:${ACCENT}">
         <a href="${esc(c.button.href)}" style="display:inline-block;padding:13px 24px;font-family:${FONT};font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:8px">${esc(c.button.label)}</a>
       </td></tr></table>`
    : '';
  const link = c.link
    ? `<p style="margin:0 0 8px;font-size:14px"><a href="${esc(c.link.href)}" style="color:${ACCENT};text-decoration:none">${esc(c.link.label)} &rarr;</a></p>`
    : '';
  const eyebrow = c.eyebrow
    ? `<p style="margin:0 0 10px;font-size:12px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:${ACCENT}">${esc(c.eyebrow)}</p>`
    : '';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light">
<title>${esc(c.heading)}</title>
</head>
<body style="margin:0;padding:0;background:${PAPER};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${PAPER}">${esc(c.preheader)}&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;</div>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:${PAPER}">
<tr><td align="center" style="padding:32px 16px">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:600px;font-family:${FONT}">
    <tr><td style="background:${NAVY};border-radius:12px 12px 0 0;padding:26px 32px">
      <a href="${esc(site)}" style="text-decoration:none"><img src="${esc(site)}/email/logo-440.png" width="220" height="52" alt="Praxis RPT" style="display:block;border:0;width:220px;height:auto;color:#ffffff;font-size:20px;font-weight:600"></a>
    </td></tr>
    <tr><td style="background:#ffffff;padding:36px 32px 28px;border-left:1px solid ${LINE};border-right:1px solid ${LINE}">
      ${eyebrow}
      <h1 style="margin:0 0 18px;font-size:24px;line-height:1.3;font-weight:600;color:${INK}">${esc(c.heading)}</h1>
      ${p}${steps}${rowsHtml}${quote}${button}${link}
    </td></tr>
    <tr><td style="background:#ffffff;border:1px solid ${LINE};border-top:0;border-radius:0 0 12px 12px;padding:0 32px">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr><td style="border-top:1px solid ${LINE};padding:22px 0 26px">
        <p style="margin:0 0 4px;font-size:15px;font-weight:600;color:${INK}">Praxis RPT</p>
        <p style="margin:0 0 12px;font-size:14px;color:${MUTED}">${esc(TAGLINE)}</p>
        <p style="margin:0;font-size:14px;line-height:1.7">
          <a href="${esc(site)}" style="color:${ACCENT};text-decoration:none">${esc(host(site))}</a>
          <span style="color:${LINE}">&nbsp;|&nbsp;</span>
          <a href="mailto:${esc(b.contactEmail)}" style="color:${ACCENT};text-decoration:none">${esc(b.contactEmail)}</a>
        </p>
      </td></tr></table>
    </td></tr>
    <tr><td style="padding:18px 32px 0;font-size:12px;line-height:1.6;color:${MUTED};text-align:center">
      ${esc(c.reason)}<br>
      <a href="${esc(site)}/privacy" style="color:${MUTED};text-decoration:underline">Privacy policy</a>
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;
}

/** The plain-text twin: same content, same footer. */
export function renderText(c: EmailContent, b: Brand): string {
  const site = b.siteUrl.replace(/\/+$/, '');
  const out: string[] = [c.heading, ''];
  for (const t of c.paragraphs) out.push(t, '');
  if (c.steps) {
    out.push(c.steps.title.toUpperCase());
    c.steps.steps.forEach((s, i) => out.push(`${i + 1}. ${s}`));
    out.push('');
  }
  const rows = (c.rows ?? []).filter(([, v]) => v);
  if (rows.length) out.push(...rows.map(([k, v]) => `${k}: ${v}`), '');
  if (c.quote) out.push(c.quote.label.toUpperCase(), c.quote.text, '');
  if (c.button) out.push(`${c.button.label}: ${c.button.href}`);
  if (c.link) out.push(`${c.link.label}: ${c.link.href}`);
  if (c.button || c.link) out.push('');
  out.push('--', 'Praxis RPT', TAGLINE, `${host(site)} | ${b.contactEmail}`, '', c.reason, `Privacy policy: ${site}/privacy`);
  return out.join('\n');
}

/* ------------------------------------------------------------ The emails */

export interface InquiryEmailInput {
  id: string;
  intent: 'idea' | 'call';
  name: string;
  email: string;
  company: string;
  message: string;
  firstName: string;
  sourceRows: [string, string][];
}

/** The confirmation the visitor receives. */
export function visitorEmail(v: InquiryEmailInput, b: Brand): { subject: string; content: EmailContent } {
  const site = b.siteUrl.replace(/\/+$/, '');
  const reason = `You are receiving this because you contacted Praxis RPT through ${host(site)}.`;
  if (v.intent === 'call') {
    return {
      subject: 'Your discovery call request with Praxis RPT',
      content: {
        preheader: 'We have your request for a free 30-minute discovery call.',
        eyebrow: 'Discovery call',
        heading: `Thanks, ${v.firstName}. Your request is in.`,
        paragraphs: [
          'We have your request for a free 30-minute discovery call with one of our engineers. There is no commitment to buy anything.',
          'If you picked a time on our calendar, the invite with the link to join comes separately from Cal.com. If you did not get to pick one, just reply to this email and we will find a time together.',
        ],
        quote: v.message ? { label: 'What you would like to discuss', text: v.message } : undefined,
        button: { label: 'Explore our work', href: `${site}/showcase` },
        link: { label: 'How a Prototype Sprint works', href: `${site}/how-it-works` },
        reason,
      },
    };
  }
  return {
    subject: 'We have your idea — Praxis RPT',
    content: {
      preheader: 'An engineer will read it and reply by email.',
      eyebrow: 'Idea received',
      heading: `Thanks for your idea, ${v.firstName}.`,
      paragraphs: ['It has reached our engineers. You can reply to this email at any time to add details.'],
      steps: {
        title: 'What happens next',
        steps: [
          'An engineer reads your idea and replies by email, often with a question or two.',
          'If a prototype is the right next step, you receive a short written scope to review.',
          'Nothing is built or charged until you approve it.',
        ],
      },
      quote: v.message ? { label: 'What you sent', text: v.message } : undefined,
      button: { label: 'Explore our work', href: `${site}/showcase` },
      link: { label: 'Prefer to talk it through? Book a free call', href: `${site}/contact?intent=call` },
      reason,
    },
  };
}

/** The alert the Praxis team receives. Reply-To is the visitor. */
export function alertEmail(v: InquiryEmailInput, b: Brand): { subject: string; content: EmailContent } {
  const site = b.siteUrl.replace(/\/+$/, '');
  const who = v.company ? `${v.name} (${v.company})` : v.name;
  const isCall = v.intent === 'call';
  return {
    subject: isCall ? `Discovery call request: ${who}` : `New idea: ${who}`,
    content: {
      preheader: v.message ? v.message.slice(0, 120) : `${who} sent ${isCall ? 'a discovery call request' : 'an idea'}.`,
      eyebrow: isCall ? 'New discovery call request' : 'New idea',
      heading: who,
      paragraphs: [`Hit Reply to answer ${v.firstName} directly.`],
      rows: [['Name', v.name], ['Email', v.email], ['Company', v.company], ...v.sourceRows],
      quote: { label: isCall ? 'What they want to discuss' : 'Their idea', text: v.message || 'Nothing added.' },
      button: { label: 'Open in admin', href: `${site}/admin?i=${encodeURIComponent(v.id)}` },
      reason: `Sent by the contact form on ${host(site)}.`,
    },
  };
}
