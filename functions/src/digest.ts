/**
 * followUpDigest (scheduled): each weekday morning, email the alert
 * addresses a list of follow-ups due today or overdue. Sends nothing when
 * there are none. Closed inquiries (won, lost, archived) are skipped.
 */
import { onSchedule } from 'firebase-functions/scheduler';
import * as logger from 'firebase-functions/logger';
import { Timestamp } from 'firebase-admin/firestore';
import { ALERT_EMAILS, CONTACT_EMAIL, EMAIL_FROM, RESEND_API_KEY, SITE_URL } from './config.js';
import { sendMail } from './email.js';
import { digestEmail, renderHtml, renderText, type DigestItem } from './templates.js';
import { alertRecipients, inquiries } from './store.js';

export const TIME_ZONE = 'America/New_York';
const CLOSED = new Set(['won', 'lost', 'archived']);

/** The end of today in TIME_ZONE, as a Date. */
export function endOfToday(now = new Date(), timeZone = TIME_ZONE): Date {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  const elapsedToday = (Number(parts.hour) * 3600 + Number(parts.minute) * 60 + Number(parts.second)) * 1000 + now.getMilliseconds();
  return new Date(now.getTime() - elapsedToday + 24 * 3600 * 1000 - 1);
}

/** Start of today in TIME_ZONE (used to tell "overdue" from "due today"). */
const startOfToday = (now = new Date()) => new Date(endOfToday(now).getTime() + 1 - 24 * 3600 * 1000);

export async function dueFollowUps(now = new Date()): Promise<DigestItem[]> {
  const snap = await inquiries().where('followUpAt', '<=', Timestamp.fromDate(endOfToday(now))).get();
  const start = startOfToday(now);
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as { name?: string; company?: string; status?: string; followUpNote?: string; followUpAt?: Timestamp }) }))
    .filter((d) => d.followUpAt && !CLOSED.has(d.status ?? ''))
    .map((d) => {
      const due = d.followUpAt!.toDate();
      return { id: d.id, name: d.name ?? '', company: d.company ?? '', status: d.status ?? '', note: d.followUpNote ?? '', due, overdue: due < start };
    })
    .sort((a, b) => a.due.getTime() - b.due.getTime());
}

export const followUpDigest = onSchedule(
  { schedule: '0 8 * * 1-5', timeZone: TIME_ZONE, secrets: [RESEND_API_KEY], timeoutSeconds: 60 },
  async () => {
    const items = await dueFollowUps();
    if (!items.length) {
      logger.info('No follow-ups due');
      return;
    }
    const brand = { siteUrl: SITE_URL.value(), contactEmail: CONTACT_EMAIL.value() };
    const { subject, content } = digestEmail(items, brand, TIME_ZONE);
    const to = await alertRecipients(ALERT_EMAILS.value());
    const sent = await sendMail(RESEND_API_KEY.value().trim(), EMAIL_FROM.value(), { to, subject, text: renderText(content, brand), html: renderHtml(content, brand) });
    logger.info('Follow-up digest', { items: items.length, sent });
  },
);
