/** Types, labels and helpers shared by the admin views. */
import { collection, doc, serverTimestamp, writeBatch, type Timestamp } from 'firebase/firestore';
import { firebase } from '../lib/firebase';

export const STATUSES = [
  { id: 'new', label: 'New', tone: 'bg-accent-strong text-white' },
  { id: 'contacted', label: 'Contacted', tone: 'bg-sky-400/15 text-sky-200' },
  { id: 'call-booked', label: 'Call booked', tone: 'bg-violet-400/15 text-violet-200' },
  { id: 'scoping', label: 'Scoping', tone: 'bg-amber-400/15 text-amber-200' },
  { id: 'won', label: 'Won', tone: 'bg-emerald-400/15 text-emerald-200' },
  { id: 'lost', label: 'Lost', tone: 'bg-white/10 text-muted' },
  { id: 'archived', label: 'Archived', tone: 'bg-white/5 text-muted-2' },
] as const;
export type StatusId = (typeof STATUSES)[number]['id'];
export const statusOf = (id: string) => STATUSES.find((s) => s.id === id) ?? STATUSES[0];
export const OPEN: StatusId[] = ['new', 'contacted', 'call-booked', 'scoping'];
export const isClosed = (s: string) => s === 'won' || s === 'lost' || s === 'archived';

export const INTERESTS: Record<string, string> = {
  sprint: 'Prototype Sprint',
  partner: 'Innovation Partner',
  lab: 'Innovation Lab',
  embedded: 'Embedded Innovation',
  walkthrough: 'A prototype walkthrough',
};

export interface Booking {
  uid: string;
  status: 'booked' | 'cancelled';
  startTime: Timestamp | null;
  endTime: Timestamp | null;
  timeZone: string | null;
  meetingUrl: string | null;
}
export interface Inquiry {
  id: string;
  intent: 'idea' | 'call';
  name: string;
  email: string;
  company: string;
  message: string;
  source: { channel?: string; project?: string; useCase?: string; interest?: string };
  status: StatusId;
  booking: Booking | null;
  createdAt: Timestamp | null;
  followUpAt?: Timestamp | null;
  followUpNote?: string;
  lastEmailAt?: Timestamp | null;
  emails?: { confirmation?: boolean; alert?: boolean };
}
export interface Activity {
  id: string;
  type: 'created' | 'status' | 'booking' | 'note' | 'email' | 'followup';
  text: string;
  by: string;
  at: Timestamp | null;
  startTime?: Timestamp | null;
  reason?: string;
  subject?: string;
  to?: string;
}
export interface AdminProfile {
  email: string;
  notify: boolean;
  displayName: string;
}

/* ------------------------------------------------------------ Dates */

export const dateTime = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
export const dayLabel = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
export const timeLabel = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
export const shortDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
export const fmt = (t: Timestamp | null | undefined) => (t ? dateTime.format(t.toDate()) : '');

export function ago(t: Timestamp | null | undefined): string {
  if (!t) return 'just now';
  const mins = Math.round((Date.now() - t.toMillis()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return days < 7 ? `${days}d ago` : shortDate.format(t.toDate());
}

/** Local calendar day key, e.g. "2026-12-04". */
export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** Whether an inquiry's follow-up is overdue, due today or later (closed inquiries have none). */
export function followUpState(i: Inquiry, now = new Date()): 'overdue' | 'today' | 'later' | null {
  if (!i.followUpAt || isClosed(i.status)) return null;
  const due = startOfDay(i.followUpAt.toDate()).getTime();
  const today = startOfDay(now).getTime();
  return due < today ? 'overdue' : due === today ? 'today' : 'later';
}
export const isDue = (i: Inquiry) => {
  const s = followUpState(i);
  return s === 'overdue' || s === 'today';
};

/* ------------------------------------------------------------ Writes */

/** Changes an inquiry's status and logs it on the timeline, in one write. */
export async function setStatus(inquiryId: string, status: StatusId, by: string) {
  const { db } = firebase();
  const ref = doc(db, 'inquiries', inquiryId);
  const batch = writeBatch(db);
  batch.update(ref, { status, updatedAt: serverTimestamp() });
  batch.set(doc(collection(ref, 'activity')), { type: 'status', text: `Status changed to ${statusOf(status).label}`, by, at: serverTimestamp(), status });
  await batch.commit();
}
