import { useState } from 'react';
import { FollowUpChip, Pill } from './parts';
import { ago, fmt, setStatus, statusOf, type Inquiry, type StatusId } from './shared';

/** The working stages, shown as columns that share the width. */
const ACTIVE: StatusId[] = ['new', 'contacted', 'call-booked', 'scoping'];
/** Outcomes, shown in one slim lane. Archived inquiries stay off the board. */
const CLOSED: StatusId[] = ['won', 'lost'];

/**
 * Kanban board. Drag a card to another stage, or onto Won or Lost, to change
 * its status (logged on the inquiry's timeline). Click a card to open it.
 * On touch screens, where dragging is awkward, open the card and use its
 * status menu instead.
 */
export default function Pipeline({ items, by, onOpen }: { items: Inquiry[] | null; by: string; onOpen: (id: string) => void }) {
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<StatusId | null>(null);
  const [error, setError] = useState<string | null>(null);
  const archived = (items ?? []).filter((i) => i.status === 'archived').length;

  const drop = async (status: StatusId) => {
    const id = dragging;
    setDragging(null);
    setOver(null);
    const item = items?.find((i) => i.id === id);
    if (!item || item.status === status) return;
    setError(null);
    try {
      await setStatus(item.id, status, by);
    } catch {
      setError('Could not move that card. Please try again.');
    }
  };

  /** Props that make an element a drop target for one status. */
  const dropTarget = (status: StatusId) => ({
    onDragOver: (e: React.DragEvent) => {
      e.preventDefault();
      setOver(status);
    },
    onDragLeave: () => setOver((o) => (o === status ? null : o)),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      drop(status);
    },
  });

  /** Props that make an element a draggable card. */
  const draggable = (i: Inquiry) => ({
    draggable: true,
    onDragStart: (e: React.DragEvent) => {
      setDragging(i.id);
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', i.id);
    },
    onDragEnd: () => {
      setDragging(null);
      setOver(null);
    },
    onClick: () => onOpen(i.id),
  });

  if (items === null) return <p className="p-6 text-muted">Loading…</p>;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-4 py-3 text-sm text-muted sm:px-6">
        <span>Drag a card to change its stage, or onto Won or Lost to close it. Click to open.</span>
        {archived > 0 && <span className="text-muted-2">{archived} archived not shown</span>}
        {error && <span className="text-red-300" role="alert">{error}</span>}
      </div>
      <div className="flex min-h-0 flex-1 gap-3 overflow-x-auto p-3 sm:p-4">
        {ACTIVE.map((status) => {
          const cards = items.filter((i) => i.status === status);
          const s = statusOf(status);
          return (
            <section
              key={status}
              aria-label={`${s.label}, ${cards.length}`}
              {...dropTarget(status)}
              className={`flex min-h-0 min-w-[11rem] flex-1 flex-col rounded-xl border transition-colors ${over === status ? 'border-accent/60 bg-accent-soft/30' : 'border-line bg-white/[0.02]'}`}
            >
              <header className="flex items-center justify-between px-3 py-2.5">
                <Pill className={s.tone}>{s.label}</Pill>
                <span className="num text-xs text-muted-2">{cards.length}</span>
              </header>
              <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto px-2 pb-2">
                {cards.map((i) => (
                  <li key={i.id}>
                    <button
                      type="button"
                      {...draggable(i)}
                      className={`block w-full cursor-grab rounded-lg border border-line bg-ink-2 p-3 text-left transition hover:border-line-strong active:cursor-grabbing ${dragging === i.id ? 'opacity-40' : ''}`}
                    >
                      <span className="block truncate text-sm text-white">{i.name}</span>
                      <span className="mt-0.5 block truncate text-xs text-muted">{i.company || i.email}</span>
                      <span className="mt-2 flex flex-wrap items-center gap-1.5">
                        <Pill className="bg-white/[0.06] text-muted">{i.intent === 'call' ? 'Call' : 'Idea'}</Pill>
                        <FollowUpChip inquiry={i} />
                      </span>
                      {i.booking?.status === 'booked' && i.booking.startTime && (
                        <span className="mt-1.5 block text-xs text-violet-200/80">Call {fmt(i.booking.startTime)}</span>
                      )}
                      <span className="mt-1.5 block text-[0.7rem] text-muted-2">Received {ago(i.createdAt)}</span>
                    </button>
                  </li>
                ))}
                {cards.length === 0 && <li className="px-2 py-6 text-center text-xs text-muted-2">Drop here</li>}
              </ul>
            </section>
          );
        })}

        <section aria-label="Closed" className="flex min-h-0 w-40 flex-none flex-col gap-3">
          {CLOSED.map((status) => {
            const cards = items.filter((i) => i.status === status);
            const s = statusOf(status);
            return (
              <div
                key={status}
                aria-label={`${s.label}, ${cards.length}`}
                {...dropTarget(status)}
                className={`flex min-h-0 flex-1 flex-col rounded-xl border border-dashed transition-colors ${over === status ? 'border-accent/60 bg-accent-soft/30' : 'border-line-strong bg-white/[0.01]'}`}
              >
                <header className="flex items-center justify-between px-3 py-2.5">
                  <Pill className={s.tone}>{s.label}</Pill>
                  <span className="num text-xs text-muted-2">{cards.length}</span>
                </header>
                <ul className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-2">
                  {cards.map((i) => (
                    <li key={i.id}>
                      <button
                        type="button"
                        {...draggable(i)}
                        className={`block w-full cursor-grab truncate rounded-md px-1.5 py-1 text-left text-xs text-muted hover:bg-white/[0.05] hover:text-white ${dragging === i.id ? 'opacity-40' : ''}`}
                        title={i.company ? `${i.name} (${i.company})` : i.name}
                      >
                        {i.name}
                      </button>
                    </li>
                  ))}
                  {cards.length === 0 && <li className="px-1.5 py-3 text-center text-[0.7rem] text-muted-2">Drop to mark {s.label.toLowerCase()}</li>}
                </ul>
              </div>
            );
          })}
        </section>
      </div>
    </div>
  );
}
