import { useEffect, useMemo, useState } from 'react';

/**
 * The client's questionnaire page (praxis-rpt.com/q/<token>): their
 * pre-call discovery questions with an answer box under each. Answers go to
 * /api/questionnaire (functions/src/questionnaire.ts). What they type is kept
 * in this browser until sent, so nothing is lost if they leave and return.
 */

interface Question {
  id: string;
  question: string;
  answer: string;
}
type State =
  | { kind: 'loading' }
  | { kind: 'invalid'; message: string; expired?: boolean }
  | { kind: 'ready'; firstName: string; company: string; submittedAt: string | null; questions: Question[] }
  | { kind: 'sent'; firstName: string; saved: number };

const tokenFromUrl = () => {
  const m = window.location.pathname.match(/\/q\/([A-Za-z0-9_-]{24,64})\/?$/);
  return m?.[1] ?? new URLSearchParams(window.location.search).get('t') ?? '';
};
const dateLabel = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' });

export default function Questionnaire() {
  const token = useMemo(tokenFromUrl, []);
  const draftKey = `praxis-answers:${token}`;
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setState({ kind: 'invalid', message: 'This link is not complete. Please use the button in your email.' });
      return;
    }
    fetch(`/api/questionnaire?t=${encodeURIComponent(token)}`, { headers: { Accept: 'application/json' } })
      .then(async (r) => {
        const data = await r.json().catch(() => null);
        if (data?.reason === 'expired') {
          setState({ kind: 'invalid', message: data.message, expired: true });
          return;
        }
        if (!r.ok || data?.status !== 'ok') throw new Error(data?.message ?? 'This link is not valid any more.');
        let saved: Record<string, string> = {};
        try {
          saved = JSON.parse(localStorage.getItem(draftKey) ?? '{}');
        } catch {
          /* no draft */
        }
        const initial = Object.fromEntries((data.questions as Question[]).map((q) => [q.id, saved[q.id] ?? q.answer ?? '']));
        setAnswers(initial);
        setState({ kind: 'ready', firstName: data.firstName, company: data.company, submittedAt: data.submittedAt, questions: data.questions });
      })
      .catch((e: Error) => setState({ kind: 'invalid', message: e.message }));
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (id: string, value: string) => {
    const next = { ...answers, [id]: value };
    setAnswers(next);
    try {
      localStorage.setItem(draftKey, JSON.stringify(next));
    } catch {
      /* private mode */
    }
  };

  const filled = Object.values(answers).filter((v) => v.trim()).length;

  const submit = async (e: { preventDefault(): void }) => {
    e.preventDefault();
    if (!filled || sending || state.kind !== 'ready') return;
    setSending(true);
    setError(null);
    try {
      const r = await fetch('/api/questionnaire', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ token, answers }),
      });
      const data = await r.json().catch(() => null);
      if (data?.reason === 'expired') {
        setState({ kind: 'invalid', message: data.message, expired: true });
        return;
      }
      if (!r.ok || data?.status !== 'ok') throw new Error(data?.message ?? 'Something went wrong. Please try again.');
      try {
        localStorage.removeItem(draftKey);
      } catch {
        /* ignore */
      }
      setState({ kind: 'sent', firstName: state.firstName, saved: data.saved });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  };

  if (state.kind === 'loading') return <p className="py-16 text-center text-muted">Loading your questions…</p>;

  if (state.kind === 'invalid') {
    return (
      <div className="card mx-auto max-w-lg p-8 text-center">
        <h1 className="text-2xl">{state.expired ? 'This link has expired' : "This link isn't working"}</h1>
        <p className="mt-3 text-muted">{state.expired ? 'Reply to our email and we will send you a fresh one.' : state.message}</p>
        <p className="mt-6 text-sm text-muted">
          {state.expired ? 'Your answers so far are safe with us. ' : ''}You can always reply to our email instead, or write to{' '}
          <a className="link" href="mailto:contact@praxis-rpt.com">contact@praxis-rpt.com</a>.
        </p>
      </div>
    );
  }

  if (state.kind === 'sent') {
    return (
      <div className="card mx-auto max-w-lg p-8 text-center" role="status">
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-emerald-400/15 text-emerald-300" aria-hidden="true">
          <svg width="22" height="22" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 8.5l2.5 2.5L12 5.5" />
          </svg>
        </span>
        <h1 className="mt-5 text-2xl">Thanks, {state.firstName}. We have your answers.</h1>
        <p className="mt-3 text-muted">
          They help us make the most of our time together. If anything changes, you can come back to this same link and update them.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <a href="/showcase" className="btn btn-ghost">See our work</a>
          <button type="button" className="btn btn-ghost" onClick={() => window.location.reload()}>
            Review my answers
          </button>
        </div>
      </div>
    );
  }

  const { firstName, questions, submittedAt } = state;

  if (!questions.length) {
    return (
      <div className="card mx-auto max-w-lg p-8 text-center">
        <h1 className="text-2xl">You're all set, {firstName}</h1>
        <p className="mt-3 text-muted">There's nothing left to answer here. We look forward to talking.</p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="mx-auto max-w-2xl" noValidate>
      <p className="label">Before we talk</p>
      <h1 className="mt-3 text-3xl leading-tight sm:text-4xl">Hi {firstName}, a few quick questions</h1>
      <p className="mt-4 text-muted sm:text-lg">
        Your answers help us prepare, so our conversation can focus on what matters to you. Short answers are perfect, and skip anything you're
        not sure about.
      </p>
      {submittedAt && (
        <p className="mt-4 rounded-lg border border-emerald-400/25 bg-emerald-400/[0.06] px-4 py-2.5 text-sm text-emerald-100/90">
          You sent answers on {dateLabel.format(new Date(submittedAt))}. You can update them below.
        </p>
      )}

      <ol className="mt-10 grid gap-8">
        {questions.map((q, n) => (
          <li key={q.id}>
            <label htmlFor={`a-${q.id}`} className="flex gap-3 text-[1.05rem] leading-snug text-white">
              <span className="num mt-0.5 text-sm text-accent">{String(n + 1).padStart(2, '0')}</span>
              <span>{q.question}</span>
            </label>
            <textarea
              id={`a-${q.id}`}
              className="input mt-3 min-h-[5.5rem]"
              rows={3}
              maxLength={3000}
              placeholder="Your answer (optional)"
              value={answers[q.id] ?? ''}
              onChange={(e) => set(q.id, e.target.value)}
            />
          </li>
        ))}
      </ol>

      {error && (
        <p className="mt-6 rounded-lg border border-red-400/40 bg-red-400/10 p-3 text-sm text-red-200" role="alert">
          {error}
        </p>
      )}

      <div className="mt-10 flex flex-wrap items-center gap-4 border-t border-line pt-6">
        <button type="submit" className="btn btn-primary" disabled={!filled || sending} aria-busy={sending}>
          {sending ? 'Sending…' : 'Send my answers'}
        </button>
        <span className="text-sm text-muted">
          {filled} of {questions.length} answered. What you type is kept on this device until you send it.
        </span>
      </div>
    </form>
  );
}
