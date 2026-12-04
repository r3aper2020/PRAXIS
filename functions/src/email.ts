/**
 * Email through Resend's REST API (no SDK). Without an API key (locally, or
 * before Resend is set up) emails are logged instead of sent, so nothing
 * leaves the machine during tests.
 */
import * as logger from 'firebase-functions/logger';

export interface Mail {
  to: string | string[];
  bcc?: string | string[];
  subject: string;
  text: string;
  html: string;
  replyTo?: string;
  /** Extra headers, e.g. In-Reply-To and References to thread a reply. */
  headers?: Record<string, string>;
}

/** Placeholder stored before a real key exists, so deploys work without Resend. */
export const NO_KEY = 'unset';

export async function sendMail(apiKey: string, from: string, mail: Mail): Promise<boolean> {
  const to = Array.isArray(mail.to) ? mail.to : [mail.to];
  if (!to.length) return false;
  if (!apiKey || apiKey === NO_KEY) {
    logger.info('[email:skipped] no RESEND_API_KEY', { subject: mail.subject, recipients: to.length });
    return false;
  }
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to, bcc: mail.bcc, subject: mail.subject, text: mail.text, html: mail.html, reply_to: mail.replyTo, headers: mail.headers }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      logger.error('Resend rejected an email', { status: res.status, body: (await res.text()).slice(0, 500), subject: mail.subject });
      return false;
    }
    return true;
  } catch (err) {
    logger.error('Could not reach Resend', { err: String(err), subject: mail.subject });
    return false;
  }
}
