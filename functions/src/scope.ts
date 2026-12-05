/**
 * The authoritative project scope behind a statement of work, and the only
 * code that changes it.
 *
 * Claude proposes a scope once (functions/src/plan.ts). After that the scope
 * changes only through explicit changes the engineer accepts, applied here
 * by plain code, so nothing is added, removed or reworded on the way.
 * Every capability, exclusion and assumption has a stable id (S3, X2, A1) so
 * changes and the build plan can refer to it.
 *
 * No Firebase or Claude imports: this file is pure and unit-tested.
 */

export type ScopeItem = { id: string; text: string };
export type ScopeArea = { area: string; items: ScopeItem[] };

/** The parts of inquiry.plan that define what the client is buying. */
export interface ScopeFields {
  title?: string;
  overview?: string;
  objective?: string;
  sampleData?: string;
  scope?: ScopeArea[];
  exclusions?: ScopeItem[];
  assumptions?: ScopeItem[];
  /** The last number used in an id; ids are never reused. */
  seq?: number;
  /** Goes up each time the scope changes. */
  version?: number;
}

export const CHANGE_SECTIONS = ['scope', 'exclusion', 'assumption', 'objective', 'overview', 'title', 'sampleData'] as const;
export type ChangeSection = (typeof CHANGE_SECTIONS)[number];

/** One proposed change to the scope, waiting for the engineer. */
export interface ScopeChange {
  /** The change's own id, e.g. "C2". */
  id: string;
  kind: 'add' | 'remove' | 'modify';
  section: ChangeSection;
  /** The item to remove or modify (scope, exclusion, assumption). */
  target?: string;
  /** The area a new scope item belongs to. */
  area?: string;
  /** The new wording (add, modify). */
  text?: string;
  /** The wording being replaced or removed, kept so the change can be read on its own. */
  was?: string;
  reason: string;
  /** The effect on effort, price or delivery, in words. */
  impact?: string;
  /** Estimated effect on engineer minutes (negative when work is removed). */
  minutes?: number;
}

const PREFIX: Record<'scope' | 'exclusion' | 'assumption', string> = { scope: 'S', exclusion: 'X', assumption: 'A' };
const clean = (t: unknown) => String(t ?? '').replace(/\s+/g, ' ').trim();

/**
 * Gives every capability, exclusion and assumption an id. Accepts Claude's
 * first draft (plain strings) and scopes that already have ids, which it
 * leaves exactly as they are.
 */
export function withIds<T extends Record<string, unknown>>(plan: T): Omit<T, 'scope' | 'exclusions' | 'assumptions' | 'seq' | 'version'> & ScopeFields {
  let seq = typeof plan.seq === 'number' ? plan.seq : 0;
  const seen = (items: unknown[]) => {
    for (const i of items) {
      const n = typeof i === 'object' && i ? Number(String((i as ScopeItem).id ?? '').slice(1)) : NaN;
      if (Number.isFinite(n) && n > seq) seq = n;
    }
  };
  const areas = (Array.isArray(plan.scope) ? plan.scope : []) as { area?: unknown; items?: unknown[] }[];
  const lists = { exclusion: (Array.isArray(plan.exclusions) ? plan.exclusions : []) as unknown[], assumption: (Array.isArray(plan.assumptions) ? plan.assumptions : []) as unknown[] };
  for (const a of areas) seen(a.items ?? []);
  seen(lists.exclusion);
  seen(lists.assumption);
  const item = (kind: keyof typeof PREFIX) => (i: unknown): ScopeItem =>
    typeof i === 'object' && i && (i as ScopeItem).id ? { id: String((i as ScopeItem).id), text: clean((i as ScopeItem).text) } : { id: `${PREFIX[kind]}${++seq}`, text: clean(typeof i === 'object' && i ? (i as ScopeItem).text : i) };
  const scope = areas.map((a) => ({ area: clean(a.area), items: (a.items ?? []).map(item('scope')).filter((i) => i.text) })).filter((a) => a.items.length);
  const exclusions = lists.exclusion.map(item('exclusion')).filter((i) => i.text);
  const assumptions = lists.assumption.map(item('assumption')).filter((i) => i.text);
  return { ...plan, scope, exclusions, assumptions, seq, version: typeof plan.version === 'number' ? plan.version : 1 };
}

/** Every item with an id, for looking up what a change refers to. */
function find(plan: ScopeFields, section: ChangeSection, id: string): ScopeItem | undefined {
  if (section === 'scope') return (plan.scope ?? []).flatMap((a) => a.items).find((i) => i.id === id);
  if (section === 'exclusion') return (plan.exclusions ?? []).find((i) => i.id === id);
  if (section === 'assumption') return (plan.assumptions ?? []).find((i) => i.id === id);
  return undefined;
}

const LABEL: Record<ChangeSection, string> = {
  scope: 'scope',
  exclusion: 'scope boundary',
  assumption: 'assumption',
  objective: 'objective',
  overview: 'overview',
  title: 'title',
  sampleData: 'demonstration data',
};

/** One line for the activity log and the change list, e.g. `Added to scope (Coordinators): Log phone requests`. */
export function describeChange(c: ScopeChange): string {
  const where = c.section === 'scope' && c.area ? ` (${c.area})` : '';
  if (c.kind === 'add') return `Added to ${LABEL[c.section]}${where}: ${c.text}`;
  if (c.kind === 'remove') return `Removed from ${LABEL[c.section]}: ${c.was ?? c.target}`;
  return `Changed ${LABEL[c.section]}: ${c.text}`;
}

/**
 * Tidies the changes Claude proposes against the current scope: drops ones
 * that point at nothing or change nothing, records the wording being
 * replaced, and numbers them. Never changes the scope.
 */
export function normalizeChanges(plan: ScopeFields, raw: Partial<ScopeChange>[]): ScopeChange[] {
  const out: ScopeChange[] = [];
  for (const r of raw) {
    const section = CHANGE_SECTIONS.find((s) => s === r.section);
    const kind = r.kind === 'add' || r.kind === 'remove' || r.kind === 'modify' ? r.kind : undefined;
    if (!section || !kind) continue;
    const text = clean(r.text);
    const listed = section === 'scope' || section === 'exclusion' || section === 'assumption';
    const base = { id: `C${out.length + 1}`, section, reason: clean(r.reason), impact: clean(r.impact) || undefined, minutes: Number.isFinite(r.minutes) ? Math.round(Number(r.minutes)) : 0 };
    if (!listed) {
      // Single fields are only ever reworded.
      const was = clean(plan[section as 'objective' | 'overview' | 'title' | 'sampleData']);
      if (!text || text === was) continue;
      out.push({ ...base, kind: 'modify', text, was: was || undefined });
    } else if (kind === 'add') {
      if (!text) continue;
      out.push({ ...base, kind, text, ...(section === 'scope' ? { area: clean(r.area) || 'Other' } : {}) });
    } else {
      const target = find(plan, section, clean(r.target));
      if (!target) continue;
      if (kind === 'modify' && (!text || text === target.text)) continue;
      out.push({ ...base, kind, target: target.id, was: target.text, ...(kind === 'modify' ? { text } : {}) });
    }
  }
  // Firestore refuses undefined values, so optional fields that are empty are left out altogether.
  return out.map((c) => Object.fromEntries(Object.entries(c).filter(([, v]) => v !== undefined)) as unknown as ScopeChange);
}

/**
 * Applies accepted changes to the scope. Returns the new scope (one version
 * up) and a line for each change that was applied; a change whose item has
 * gone is skipped, not guessed at.
 */
export function applyChanges<T extends ScopeFields>(plan: T, changes: ScopeChange[]): { plan: T; applied: string[] } {
  const next = withIds(structuredClone(plan) as unknown as Record<string, unknown>) as unknown as T;
  let seq = next.seq ?? 0;
  const applied: string[] = [];
  for (const c of changes) {
    const text = clean(c.text);
    if (c.section === 'objective' || c.section === 'overview' || c.section === 'title' || c.section === 'sampleData') {
      if (!text) continue;
      next[c.section] = text;
    } else if (c.kind === 'add') {
      if (!text) continue;
      const item = { id: `${PREFIX[c.section]}${++seq}`, text };
      if (c.section === 'scope') {
        const name = clean(c.area) || 'Other';
        const area = (next.scope ??= []).find((a) => a.area.toLowerCase() === name.toLowerCase());
        if (area) area.items.push(item);
        else next.scope.push({ area: name, items: [item] });
      } else if (c.section === 'exclusion') (next.exclusions ??= []).push(item);
      else (next.assumptions ??= []).push(item);
    } else {
      const target = find(next, c.section, c.target ?? '');
      if (!target) continue;
      if (c.kind === 'modify') {
        if (!text) continue;
        target.text = text;
      } else if (c.section === 'scope') {
        next.scope = (next.scope ?? []).map((a) => ({ ...a, items: a.items.filter((i) => i.id !== target.id) })).filter((a) => a.items.length);
      } else if (c.section === 'exclusion') next.exclusions = (next.exclusions ?? []).filter((i) => i.id !== target.id);
      else next.assumptions = (next.assumptions ?? []).filter((i) => i.id !== target.id);
    }
    applied.push(describeChange(c));
  }
  next.seq = seq;
  if (applied.length) next.version = (next.version ?? 1) + 1;
  return { plan: next, applied };
}
