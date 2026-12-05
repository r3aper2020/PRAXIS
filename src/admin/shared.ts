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
export interface PlanEstimate {
  breakdown: { area: string; minutes: number; drivers: string }[];
  contingencyPercent: number;
  basis: string;
  risks: string[];
  simplify: string[];
  recommendation: 'sprint' | 'sprint-if-simplified' | 'larger';
}

/** A capability, exclusion or assumption with its stable id (functions/src/scope.ts). Drafts made before ids are plain strings. */
export type ScopeItem = { id: string; text: string };
type Item = string | ScopeItem;
export const itemText = (i: Item) => (typeof i === 'string' ? i : i.text);

/** A change to the scope that Claude proposed and the engineer has not yet accepted or dismissed. */
export interface ScopeChange {
  id: string;
  kind: 'add' | 'remove' | 'modify';
  section: 'scope' | 'exclusion' | 'assumption' | 'objective' | 'overview' | 'title' | 'sampleData';
  target?: string;
  area?: string;
  text?: string;
  was?: string;
  reason: string;
  impact?: string;
  minutes?: number;
}

/**
 * The project's scope and the statement of work's state. The scope is written by the
 * server only: Claude drafts it once, and after that it changes only when the engineer
 * accepts a proposed change. The document below is rendered from it without Claude.
 */
export interface PrototypePlan {
  status: 'drafting' | 'ready' | 'failed';
  // The scope: what the client reads and approves.
  title?: string;
  overview?: string;
  objective?: string;
  /** Whether the client stated the objective, Claude proposed it, or there is none yet. */
  objectiveStatus?: 'confirmed' | 'proposed' | 'missing';
  /** Earlier drafts only. */
  evaluate?: string[];
  scope?: { area: string; items: Item[] }[];
  sampleData?: string;
  extraDeliverables?: { name: string; description: string }[];
  exclusions?: Item[];
  assumptions?: Item[];
  /** Goes up each time the scope changes. */
  version?: number;
  // Set by the engineer, never by Claude.
  /** Whole US dollars. */
  price?: number | null;
  /** The delivery commitment, e.g. the standard Sprint wording. */
  delivery?: string | null;
  // Internal; never sent to the client.
  estimate?: PlanEstimate;
  openQuestions?: string[];
  decisions?: string[];
  suggestions?: string[];
  proposedChanges?: ScopeChange[];
  /** Claude is working out proposed changes. */
  proposing?: boolean;
  proposeError?: string;
  teamNotes?: string[];
  model?: string;
  generatedAt?: Timestamp | null;
  /** The discovery analysis the scope was last checked against. */
  basedOn?: Timestamp | null;
  sentAt?: Timestamp | null;
  /** Marked by an admin once the scope, price and delivery are final. */
  readyAt?: Timestamp | null;
  /** Marked by an admin when the client approves the statement of work. */
  approvedAt?: Timestamp | null;
  error?: string;
}

/** Where the statement of work stands: a draft to review, ready for the client's approval, or approved. */
export type SowState = 'draft' | 'ready' | 'approved';
export const sowState = (p: PrototypePlan): SowState => (p.approvedAt ? 'approved' : p.readyAt ? 'ready' : 'draft');
export const SOW_STATE_LABEL: Record<SowState, string> = { draft: 'Draft for review', ready: 'Ready for approval', approved: 'Approved' };

/** The public site, from the site's own configuration (astro.config.mjs). */
const SITE = String(import.meta.env.SITE ?? 'https://praxis-rpt.com').replace(/\/+$/, '');

/**
 * The standard content of every Prototype Sprint statement of work, worded from the
 * site's terms (src/pages/terms.astro). The application adds it, not Claude, so it is
 * the same for every client and never drops out. Change it only when the terms change.
 */
export const SPRINT_TERMS = {
  deliverables: (sampleData?: string) => [
    { name: 'Interactive prototype', text: 'A working demonstration of the agreed scope that you can click through.' },
    { name: 'Demonstration data', text: sampleData || 'Sample data representative of your business.' },
    { name: 'Hosted access', text: 'A private link to the prototype, available for 30 days.' },
    { name: 'Guided walkthrough', text: 'A review of the prototype with a Praxis engineer.' },
    { name: 'Revision cycle', text: 'One round of changes within the approved scope.' },
    { name: 'Source code', text: 'The prototype and its source code are assigned to you upon full payment, under our terms of service.' },
  ],
  boundariesIntro: 'This engagement is intended for exploration and evaluation rather than production deployment. The prototype does not include:',
  boundaries: [
    'Use or migration of your real business records',
    'Production authentication, user account management and production-grade access controls',
    'Production hosting, infrastructure, monitoring and backups',
    'Live email, text message or other notifications (any included are shown as previews)',
    'Connections to live third-party systems, and real payments',
  ],
  /** Only for a project the engineer confirms qualifies as a standard Sprint. */
  standardDelivery: 'Within 3 to 5 business days of approval and payment',
  payment: 'Due upon approval of this statement of work',
  revisions: 'One round within the approved scope',
  changes: 'Additional functionality requires a separately agreed change of scope. Nothing is added without your approval.',
  pendingPrice: 'Pending final scope confirmation',
  pendingDelivery: 'Pending engineering review',
  termsUrl: `${SITE}/terms`,
};

export const usd = (n: number) => `$${n.toLocaleString('en-US')}`;

/** One section of the statement of work as the client reads it. */
export type SowSection =
  | { title: string; kind: 'text'; items: string[] }
  | { title: string; kind: 'list'; intro?: string; items: string[] }
  | { title: string; kind: 'objective'; items: { primary: string; secondary: string[]; note?: string }[] }
  | { title: string; kind: 'terms'; items: { name: string; text: string }[] }
  | { title: string; kind: 'parts'; items: { name: string; bullets: string[] }[] };

/** The last section: what the client is asked to do depends on where the document stands. */
function lastSection(p: PrototypePlan): SowSection {
  const terms = `Our terms of service apply: ${SPRINT_TERMS.termsUrl}`;
  const state = sowState(p);
  if (state === 'approved')
    return { title: 'Approval', kind: 'text', items: [`Approved on ${dayLabel.format(p.approvedAt!.toDate())}. Work proceeds under the payment and delivery terms above.`, terms] };
  if (state === 'ready')
    return { title: 'Approval', kind: 'text', items: ['To approve this statement of work, reply to confirm your approval. Development begins following approval and payment.', terms] };
  return {
    title: 'Next steps',
    kind: 'text',
    items: [
      'Please review the proposed scope and let us know if any changes are needed.',
      'Once the scope, investment and delivery timeline are confirmed, we will send the final statement of work for your approval. Development begins following approval and payment.',
    ],
  };
}

const phrase = (t: string) => t.trim().replace(/\.$/, '');

/**
 * The statement of work as the client reads it, in its eight standard sections: one source
 * for the page and the email. Rendered by plain code from the stored scope, the engineer's
 * price and delivery, the document's state and the standard terms, so the same scope
 * always produces the same commitments.
 */
export function sowSections(p: PrototypePlan): SowSection[] {
  const standard = SPRINT_TERMS.boundaries;
  const specific = (p.exclusions ?? []).map((i) => phrase(itemText(i))).filter((t) => t && !standard.some((b) => b.toLowerCase() === t.toLowerCase()));
  const sections: SowSection[] = [
    { title: 'Project overview', kind: 'text', items: (p.overview ?? '').split(/\n\s*\n/).map((t) => t.trim()).filter(Boolean) },
    {
      title: 'Prototype objective',
      kind: 'objective',
      items: [
        {
          primary: p.objective || 'To be agreed with you during review.',
          secondary: p.evaluate ?? [],
          note: p.objective && p.objectiveStatus === 'proposed' && sowState(p) === 'draft' ? 'Proposed objective, subject to your confirmation.' : undefined,
        },
      ],
    },
    { title: 'Prototype scope', kind: 'parts', items: (p.scope ?? []).map((a) => ({ name: a.area, bullets: a.items.map(itemText) })) },
    {
      title: 'Deliverables',
      kind: 'terms',
      items: [...SPRINT_TERMS.deliverables(p.sampleData), ...(p.extraDeliverables ?? []).map((d) => ({ name: d.name, text: d.description }))],
    },
    { title: 'Scope boundaries', kind: 'list', intro: SPRINT_TERMS.boundariesIntro, items: [...standard, ...specific] },
    { title: 'Material assumptions', kind: 'list', items: (p.assumptions ?? []).map(itemText) },
    {
      title: 'Investment and delivery',
      kind: 'terms',
      items: [
        { name: 'Project investment', text: p.price ? usd(p.price) : SPRINT_TERMS.pendingPrice },
        { name: 'Payment', text: SPRINT_TERMS.payment },
        { name: 'Estimated delivery', text: p.delivery || SPRINT_TERMS.pendingDelivery },
        { name: 'Revisions', text: SPRINT_TERMS.revisions },
        { name: 'Changes', text: SPRINT_TERMS.changes },
      ],
    },
    lastSection(p),
  ];
  return sections.filter((sec) => sec.items.length);
}

/** "01 — Project overview". */
export const sowHeading = (n: number, title: string) => `${String(n + 1).padStart(2, '0')} — ${title}`;

/** What has to be settled before the statement of work can be marked ready for approval. */
export function readyBlockers(p: PrototypePlan): string[] {
  const out: string[] = [];
  if (!p.objective) out.push('There is no objective yet. Ask the client what decision the prototype should help them make, then revise.');
  if (!p.price) out.push('Set the price.');
  if (!p.delivery) out.push('Set the delivery.');
  return out;
}

/** Claude's effort estimate in hours: the work, and with contingency. */
export function estimateHours(e: PlanEstimate) {
  const minutes = e.breakdown.reduce((t, r) => t + (Number(r.minutes) || 0), 0);
  const quarter = (m: number) => Math.round((m / 60) * 4) / 4;
  return { work: quarter(minutes), withContingency: quarter(minutes * (1 + (Number(e.contingencyPercent) || 0) / 100)) };
}

export interface BuildBrief {
  status: 'drafting' | 'ready' | 'failed';
  overview?: string;
  approach?: string;
  dataModel?: { entity: string; fields: string[]; notes: string }[];
  seedData?: string[];
  /** covers: the ids of the scope items the screen delivers. */
  screens?: { name: string; covers?: string[]; build: string[]; acceptance: string[] }[];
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
  section(
    `Approved scope${i.plan?.version ? ` (version ${i.plan.version})` : ''}`,
    (i.plan?.scope ?? []).flatMap((a) => [`**${a.area}**`, ...a.items.map((it) => (typeof it === 'string' ? `- ${it}` : `- ${it.id}: ${it.text}`))]),
  );
  section('Approach', b.approach ? [b.approach] : []);
  section(`Build order (about ${buildHours(b)} hours)`, (b.buildOrder ?? []).map((s, n) => `${n + 1}. **${s.step}** (${s.hours}h): ${s.details}`));
  if (b.screens?.length) {
    out.push('', '## Screens');
    for (const s of b.screens) out.push('', `### ${s.name}`, '', ...(s.covers?.length ? [`Delivers scope items: ${s.covers.join(', ')}`, ''] : []), ...list(s.build), '', 'Done when:', ...checks(s.acceptance));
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
  const out: string[] = ['PRAXIS RPT · STATEMENT OF WORK', p.title ?? 'Your prototype', ''];
  if (client) out.push(`Client: ${client}`);
  out.push('Engagement: Prototype Sprint', `Status: ${SOW_STATE_LABEL[sowState(p)]}`);
  sowSections(p).forEach((sec, n) => {
    out.push('', sowHeading(n, sec.title).toUpperCase(), '');
    if (sec.kind === 'text') out.push(sec.items.join('\n\n'));
    else if (sec.kind === 'objective')
      for (const o of sec.items)
        out.push(o.primary, ...(o.secondary.length ? ['', 'It will also help you evaluate:', ...o.secondary.map((t) => `- ${t}`)] : []), ...(o.note ? ['', o.note] : []));
    else if (sec.kind === 'terms') out.push(...sec.items.map((r) => `- ${r.name}: ${r.text}`));
    else if (sec.kind === 'parts') sec.items.forEach((a, k) => out.push(...(k ? [''] : []), a.name, ...a.bullets.map((b) => `- ${b}`)));
    else out.push(...(sec.intro ? [sec.intro, ''] : []), ...sec.items.map((t) => `- ${t}`));
  });
  return out.join('\n').trim();
}

/** A proposed change in a few words, for the list the engineer reviews. */
export function changeLabel(c: ScopeChange): { verb: string; where: string } {
  const where = { scope: c.area ? `Scope · ${c.area}` : 'Scope', exclusion: 'Scope boundary', assumption: 'Assumption', objective: 'Objective', overview: 'Overview', title: 'Title', sampleData: 'Demonstration data' }[c.section];
  return { verb: c.kind === 'add' ? 'Add' : c.kind === 'remove' ? 'Remove' : 'Change', where };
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
