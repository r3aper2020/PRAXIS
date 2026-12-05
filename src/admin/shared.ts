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
  discovery?: Discovery;
  /** The statement of work Claude drafts for the client to sign off (functions/src/plan.ts). */
  plan?: PrototypePlan;
  /** The build plan, written once the statement of work is signed off (functions/src/build.ts). Internal only. */
  build?: BuildBrief;
  /** The client's questions link (functions/src/questionnaire.ts), once created. */
  questionnaire?: { token: string; createdAt?: Timestamp | null; expiresAt?: Timestamp | null; sentAt?: Timestamp | null; submittedAt?: Timestamp | null; answers?: number };
}

/** Discovery questions drafted by Claude (functions/src/discovery.ts). */
export type Priority = 'critical' | 'important' | 'optional';
export type Readiness = 'needs-discovery' | 'needs-clarification' | 'ready';
export const READINESS_LABEL: Record<Readiness, string> = {
  'needs-discovery': 'Needs discovery',
  'needs-clarification': 'Needs minor clarification',
  ready: 'Ready for scoping',
};

export interface DiscoveryQuestion {
  id: string;
  priority?: Priority;
  /** 'idea': a suggestion to raise on the call that could make the prototype stronger. */
  kind?: 'need' | 'idea';
  topic: string;
  question: string;
  why: string;
  timing: 'before' | 'call';
  answered: boolean;
  answer: string;
  /** 'you' for questions an admin added. */
  source?: 'claude' | 'you';
  /** An admin changed Claude's wording or timing (kept when Claude drafts again). */
  edited?: boolean;
  /** Where the answer came from: typed by an admin, the client's questions link, or matched from their email. */
  answeredBy?: 'admin' | 'client' | 'email';
}
export interface Discovery {
  status: 'drafting' | 'ready' | 'failed';
  summary?: string;
  /** Reasonable decisions the engineer could make without more input (not confirmed). */
  assumptions?: string[];
  /** Scope risks, competing priorities and things to simplify. */
  scope?: string[];
  readiness?: { status: Readiness; reason: string };
  /** Older analyses only. */
  sketch?: string[];
  flags?: string[];
  questions?: DiscoveryQuestion[];
  model?: string;
  generatedAt?: Timestamp | null;
  error?: string;
}
export interface PrototypePlan {
  status: 'drafting' | 'ready' | 'failed';
  // What the client reads and approves (Claude's draft).
  title?: string;
  overview?: string;
  objective?: string;
  evaluate?: string[];
  experience?: { name: string; text: string }[];
  scope?: { area: string; items: string[] }[];
  sampleData?: string;
  exclusions?: string[];
  assumptions?: string[];
  // Set by the engineer, never by Claude.
  /** Whole US dollars. */
  price?: number | null;
  /** Delivery wording when it differs from the standard Sprint. */
  delivery?: string | null;
  // Internal; never sent to the client.
  sizing?: { fit: 'sprint' | 'larger'; note: string };
  openQuestions?: string[];
  teamNotes?: string[];
  // Earlier drafts only.
  goals?: string[];
  roles?: { name: string; canDo: string }[];
  areas?: { name: string; description: string; canDo: string[] }[];
  notIncluded?: string[];
  model?: string;
  generatedAt?: Timestamp | null;
  /** The discovery analysis it was drafted from. */
  basedOn?: Timestamp | null;
  sentAt?: Timestamp | null;
  /** Marked by an admin when the client approves the statement of work. */
  approvedAt?: Timestamp | null;
  error?: string;
}

/**
 * The commercial terms of every Prototype Sprint, worded from the site's terms
 * (src/pages/terms.astro). Kept here, not written by Claude, so they are always accurate.
 */
export const SPRINT_TERMS = {
  deliverables: [
    'An interactive prototype you can click through, at a private link for 30 days',
    'A guided walkthrough of the prototype with our engineer',
    'One round of changes within the approved scope',
    'The prototype and its source code, which are yours once paid in full',
  ],
  delivery: 'Within 3 to 5 business days of approval and payment',
  payment: 'Due when you approve this statement of work',
  changes: 'New functionality beyond this scope is a change of scope. We will estimate it separately, and nothing is added without your approval.',
  approval: [
    'Reply to approve this statement of work, or tell us what should change. Work begins once it is approved and paid.',
    'Our terms of service apply: https://praxis-rpt.com/terms',
  ],
};

export const usd = (n: number) => `$${n.toLocaleString('en-US')}`;

/** One section of the statement of work as the client reads it. */
export type SowSection =
  | { title: string; kind: 'list' | 'text'; items: string[] }
  | { title: string; kind: 'people'; items: { name: string; text: string }[] }
  | { title: string; kind: 'terms'; items: { name: string; text: string }[] }
  | { title: string; kind: 'parts'; items: { name: string; bullets: string[] }[] };

/** The statement of work as the client reads it: one source for the page and the email. */
export function sowSections(p: PrototypePlan): SowSection[] {
  const scope = p.scope ?? (p.areas ?? []).map((a) => ({ area: a.name, items: a.canDo ?? [] }));
  const people = p.experience ?? (p.roles ?? []).map((r) => ({ name: r.name, text: r.canDo }));
  const sections: SowSection[] = [
    { title: 'Project overview', kind: 'text', items: (p.overview ?? '').split(/\n\s*\n/).filter(Boolean) },
    { title: 'Prototype objective', kind: 'text', items: p.objective ? [p.objective] : [] },
    { title: 'It will help you evaluate', kind: 'list', items: p.evaluate ?? p.goals ?? [] },
    { title: 'Proposed experience', kind: 'people', items: people.map((r) => ({ name: r.name, text: r.text })) },
    { title: 'Included functionality', kind: 'parts', items: scope.map((a) => ({ name: a.area, bullets: a.items })) },
    { title: 'Deliverables', kind: 'list', items: [...(p.sampleData ? [p.sampleData] : []), ...SPRINT_TERMS.deliverables] },
    { title: 'Not included', kind: 'list', items: p.exclusions ?? p.notIncluded ?? [] },
    { title: 'Assumptions to confirm', kind: 'list', items: p.assumptions ?? [] },
    {
      title: 'Investment and delivery',
      kind: 'terms',
      items: [
        { name: 'Price', text: p.price ? usd(p.price) : 'To be confirmed' },
        { name: 'Payment', text: SPRINT_TERMS.payment },
        { name: 'Delivery', text: p.delivery || SPRINT_TERMS.delivery },
        { name: 'Changes', text: SPRINT_TERMS.changes },
      ],
    },
    { title: 'Approval', kind: 'text', items: SPRINT_TERMS.approval },
  ];
  return sections.filter((sec) => sec.items.length);
}

/** What still stands between the draft and sending it for approval. */
export function sowBlockers(p: PrototypePlan): string[] {
  const out: string[] = [];
  if (!p.price) out.push('Set the price.');
  if (!p.objective) out.push('There is no objective yet. Ask the client what decision the prototype should help them make, then revise.');
  return out;
}

export interface BuildBrief {
  status: 'drafting' | 'ready' | 'failed';
  overview?: string;
  approach?: string;
  dataModel?: { entity: string; fields: string[]; notes: string }[];
  seedData?: string[];
  screens?: { name: string; build: string[]; acceptance: string[] }[];
  buildOrder?: { step: string; hours: number; details: string }[];
  simulate?: string[];
  doNotBuild?: string[];
  demoScript?: string[];
  acceptance?: string[];
  risks?: string[];
  generatedAt?: Timestamp | null;
  /** The plan version it was written from. */
  basedOn?: Timestamp | null;
  error?: string;
}

export const buildHours = (b: BuildBrief) => Math.round((b.buildOrder ?? []).reduce((t, s) => t + (Number(s.hours) || 0), 0) * 4) / 4;

/** The build plan as Markdown, for an engineer or a coding agent. */
export function buildToMarkdown(b: BuildBrief, i: Pick<Inquiry, 'name' | 'company' | 'plan'>): string {
  const out: string[] = [];
  const list = (items?: string[]) => (items ?? []).map((t) => `- ${t}`);
  const checks = (items?: string[]) => (items ?? []).map((t) => `- [ ] ${t}`);
  const section = (title: string, lines: string[]) => {
    if (lines.length) out.push('', `## ${title}`, '', ...lines);
  };
  out.push(`# Build plan: ${i.plan?.title ?? 'Prototype'}`, '');
  out.push(`Client: ${i.name}${i.company ? `, ${i.company}` : ''}${i.plan?.approvedAt ? ` · Statement of work signed off ${dayLabel.format(i.plan.approvedAt.toDate())}` : ''}`);
  section('Overview', b.overview ? [b.overview] : []);
  section('Approach', b.approach ? [b.approach] : []);
  section(`Build order (about ${buildHours(b)} hours)`, (b.buildOrder ?? []).map((s, n) => `${n + 1}. **${s.step}** (${s.hours}h): ${s.details}`));
  if (b.screens?.length) {
    out.push('', '## Screens');
    for (const s of b.screens) out.push('', `### ${s.name}`, '', ...list(s.build), '', 'Done when:', ...checks(s.acceptance));
  }
  section('Data model', (b.dataModel ?? []).map((e) => `- **${e.entity}**: ${e.fields.join(', ')}${e.notes ? `. ${e.notes}` : ''}`));
  section('Seed data', list(b.seedData));
  section('Simulate', list(b.simulate));
  section('Do not build', list(b.doNotBuild));
  section('Demo script', (b.demoScript ?? []).map((s, n) => `${n + 1}. ${s}`));
  section('Acceptance checklist', checks(b.acceptance));
  section('Risks and decisions to confirm', list(b.risks));
  return out.join('\n').trim() + '\n';
}

/** The statement of work as plain text (internal notes left out), for an email or the clipboard. */
export function planToText(p: PrototypePlan, client?: string): string {
  const out: string[] = [`STATEMENT OF WORK: ${p.title ?? 'Your prototype'}`];
  if (client) out.push(`Client: ${client}`);
  out.push('Engagement: Prototype Sprint');
  for (const sec of sowSections(p)) {
    out.push('', sec.title.toUpperCase());
    if (sec.kind === 'text') out.push(sec.items.join('\n\n'));
    else if (sec.kind === 'people' || sec.kind === 'terms') out.push(...sec.items.map((r) => `- ${r.name}: ${r.text}`));
    else if (sec.kind === 'parts') sec.items.forEach((a, n) => out.push(...(n ? [''] : []), a.name, ...a.bullets.map((b) => `- ${b}`)));
    else out.push(...sec.items.map((t) => `- ${t}`));
  }
  return out.join('\n').trim();
}

export interface Activity {
  id: string;
  type: 'created' | 'status' | 'booking' | 'note' | 'email' | 'followup' | 'discovery' | 'answers';
  text: string;
  by: string;
  at: Timestamp | null;
  startTime?: Timestamp | null;
  reason?: string;
  subject?: string;
  to?: string;
  /** When a note was last edited. */
  editedAt?: Timestamp | null;
  /** An automatic email (the confirmation sent when they reached out). */
  auto?: boolean;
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

/* ------------------------------------------------------------ People */

/** Everyone who has reached out, grouped by email address. Derived from inquiries; nothing extra is stored. */
export interface Person {
  /** Lowercase email: the grouping key. */
  key: string;
  name: string;
  email: string;
  company: string;
  /** Their inquiries, newest first. */
  inquiries: Inquiry[];
  /** A client once any of their inquiries is Won. */
  isClient: boolean;
  firstContact: Date | null;
  /** Latest of: an inquiry sent, an email from us, or a call that has happened. */
  lastContact: Date | null;
  nextCall: { at: Date; inquiryId: string; meetingUrl: string | null } | null;
  dueFollowUps: number;
  openInquiries: number;
}

export function groupPeople(items: Inquiry[], now = new Date()): Person[] {
  const map = new Map<string, Inquiry[]>();
  for (const i of items) {
    const key = (i.email || '').trim().toLowerCase();
    if (!key) continue;
    map.set(key, [...(map.get(key) ?? []), i]);
  }
  const people: Person[] = [];
  for (const [key, list] of map) {
    const inquiries = [...list].sort((a, b) => (b.createdAt?.toMillis() ?? Date.now()) - (a.createdAt?.toMillis() ?? Date.now()));
    const latest = inquiries[0];
    const times: number[] = [];
    let first: number | null = null;
    let nextCall: Person['nextCall'] = null;
    for (const i of inquiries) {
      const created = i.createdAt?.toMillis() ?? now.getTime();
      times.push(created);
      first = first === null ? created : Math.min(first, created);
      if (i.lastEmailAt) times.push(i.lastEmailAt.toMillis());
      const start = i.booking?.status === 'booked' ? i.booking.startTime?.toDate() : null;
      if (start) {
        if (start <= now) times.push(start.getTime());
        else if (!nextCall || start < nextCall.at) nextCall = { at: start, inquiryId: i.id, meetingUrl: i.booking?.meetingUrl ?? null };
      }
    }
    people.push({
      key,
      name: latest.name || key,
      email: latest.email,
      company: inquiries.find((i) => i.company)?.company ?? '',
      inquiries,
      isClient: inquiries.some((i) => i.status === 'won'),
      firstContact: first === null ? null : new Date(first),
      lastContact: times.length ? new Date(Math.max(...times)) : null,
      nextCall,
      dueFollowUps: inquiries.filter(isDue).length,
      openInquiries: inquiries.filter((i) => !isClosed(i.status)).length,
    });
  }
  return people.sort((a, b) => (b.lastContact?.getTime() ?? 0) - (a.lastContact?.getTime() ?? 0));
}

/** "2d ago" for a Date. */
export function agoDate(d: Date | null): string {
  if (!d) return '';
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return days < 7 ? `${days}d ago` : shortDate.format(d);
}

/** A new question id, like the ones the server makes (functions/src/discovery.ts). */
export const newQuestionId = () =>
  `q_${Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, '0')).join('')}`;

/** A server error's message without the " [400]"-style status the Firebase library appends. */
export const errorMessage = (e: unknown, fallback: string) =>
  ((e as { message?: string })?.message ?? '').replace(/\s*\[\d{3}\]\s*$/, '').trim() || fallback;
