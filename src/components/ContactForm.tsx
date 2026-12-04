import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { mountCalInline, type CalEmbed } from '../lib/cal-embed';
import { track, trackOnce } from '../lib/analytics';
import { intentFromUrl, setIntent, type Intent } from '../lib/contact-intent';
import { useCaseLabels } from '../data/useCases';

/**
 * The contact form for both journeys. "Tell us your idea" asks for a name, an
 * email and a few words; the discovery call asks for a name and an email, then
 * shows the calendar. Both post to the platform's inquiry endpoint (the same
 * lead pipeline engineers already work from). Without an endpoint the form
 * prepares an email instead, and the call is a request, not a booking.
 */

type Values = { name: string; email: string; company: string; idea: string; topic: string; consent: boolean };
type Field = keyof Values;
type Result = { leadId: string; firstName: string; bookingUrl: string | null; viaEmail: boolean; intent: Intent };

const MIN_IDEA = 20;
const MAX_TEXT = 4000;
const TIMEOUT_MS = 15000;
const INTERESTS: Record<string, string> = {
  sprint: 'prototype_sprint',
  partner: 'innovation_partner',
  lab: 'innovation_lab',
  embedded: 'embedded_innovation',
};
const empty: Values = { name: '', email: '', company: '', idea: '', topic: '', consent: false };
const LABELS: Record<Field, string> = { name: 'Name', email: 'Email', company: 'Company', idea: 'Your idea', topic: 'Topic', consent: 'Consent' };
const newId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : undefined);

function validate(v: Values, intent: Intent): Partial<Record<Field, string>> {
  const e: Partial<Record<Field, string>> = {};
  if (!v.name.trim()) e.name = 'Please tell us your name.';
  else if (v.name.trim().length > 120) e.name = 'Please keep your name under 120 characters.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.email.trim()) || v.email.trim().length > 254) e.email = 'Please enter a valid email address.';
  if (v.company.trim().length > 160) e.company = 'Please keep the company name under 160 characters.';
  if (intent === 'idea') {
    const n = v.idea.trim().length;
    if (n < MIN_IDEA) e.idea = `A few more words, please: at least ${MIN_IDEA} characters (${n}/${MIN_IDEA}).`;
    else if (n > MAX_TEXT) e.idea = 'Please keep it under 4,000 characters.';
  } else if (v.topic.trim().length > MAX_TEXT) e.topic = 'Please keep it under 4,000 characters.';
  if (!v.consent) e.consent = 'Please agree so that we can reply to you.';
  return e;
}

export default function ContactForm({
  endpoint,
  email,
  callLabel,
  projectNames,
}: {
  endpoint?: string;
  email: string;
  callLabel: string;
  projectNames: Record<string, string>;
}) {
  const [intent, setLocalIntent] = useState<Intent>('idea');
  const [values, setValues] = useState<Values>(empty);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [showCalendar, setShowCalendar] = useState(false);
  const [booked, setBooked] = useState<{ startTime: string | null } | null>(null);
  // The showcase concept they came from, if any (?project=...). Sent with the inquiry as context.
  const [concept, setConcept] = useState<string | null>(null);
  // The use case they came from (?usecase=...), e.g. "Product and engineering teams".
  const [useCase, setUseCase] = useState<{ id: string; label: string } | null>(null);
  const hints = useRef<{ serviceInterest?: string; project?: string }>({});
  const renderedAt = useRef(Date.now());
  const submissionId = useRef<string | undefined>(undefined);
  const honeypot = useRef<HTMLInputElement>(null);
  const summaryRef = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLDivElement>(null);

  // Follow the page's journey switch, and start from the link they followed.
  useEffect(() => {
    submissionId.current = newId();
    const q = new URLSearchParams(window.location.search);
    const interest = q.get('interest') ?? '';
    const project = q.get('project') ?? '';
    if (INTERESTS[interest]) hints.current.serviceInterest = INTERESTS[interest];
    const uc = q.get('usecase') ?? '';
    if (useCaseLabels[uc]) setUseCase({ id: uc, label: useCaseLabels[uc] });
    if (/^[a-z0-9-]{1,80}$/.test(project)) {
      hints.current.project = project;
      const name = projectNames[project];
      if (name) setConcept(name);
      if (name && interest === 'walkthrough') setValues((v) => ({ ...v, topic: `I would like a walkthrough of the ${name} prototype.` }));
    }
    setLocalIntent(intentFromUrl());
    const onIntent = (e: Event) => setLocalIntent((e as CustomEvent<Intent>).detail);
    window.addEventListener('praxis:intent', onIntent);
    return () => window.removeEventListener('praxis:intent', onIntent);
  }, [projectNames]);

  useEffect(() => {
    if (submitted) setErrors(validate(values, intent));
  }, [intent]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (result) topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [result, booked]);

  const set = <K extends Field>(k: K, val: Values[K]) => {
    trackOnce('Inquiry Started', { journey: intent });
    const next = { ...values, [k]: val };
    setValues(next);
    if (submitted) setErrors(validate(next, intent));
  };

  const onSubmit = async (ev: { preventDefault(): void }) => {
    ev.preventDefault();
    if (sending) return;
    setSubmitted(true);
    setSendError(null);
    const e = validate(values, intent);
    setErrors(e);
    if (Object.keys(e).length) {
      requestAnimationFrame(() => summaryRef.current?.focus());
      return;
    }
    const firstName = values.name.trim().split(/\s+/)[0];
    // A filled hidden field means a robot: thank it and send nothing.
    if (honeypot.current?.value) {
      setResult({ leadId: 'ok', firstName, bookingUrl: null, viaEmail: false, intent });
      return;
    }

    if (!endpoint) {
      // No inquiry endpoint configured: prepare the email instead.
      const text = intent === 'idea' ? values.idea.trim() : values.topic.trim();
      const body = [`Name: ${values.name.trim()}`, `Email: ${values.email.trim()}`, values.company.trim() ? `Company: ${values.company.trim()}` : '', concept ? `Showcase concept: ${concept}` : '', useCase ? `Use case: ${useCase.label}` : '', '', text]
        .filter((l, i, all) => l !== '' || (i > 0 && all[i - 1] !== ''))
        .join('\n');
      const subject = intent === 'call' ? `Discovery call request from ${values.name.trim()}` : `An idea from ${values.name.trim()}`;
      window.location.href = `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
      // Only that an email draft was opened: whether it is sent is unknown.
      track('Email Draft Opened', { journey: intent });
      setResult({ leadId: 'email', firstName, bookingUrl: null, viaEmail: true, intent });
      return;
    }

    setSending(true);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          intent,
          name: values.name.trim(),
          email: values.email.trim(),
          company: values.company.trim(),
          idea: intent === 'idea' ? values.idea.trim() : values.topic.trim(),
          serviceInterest: hints.current.serviceInterest,
          project: hints.current.project,
          useCase: useCase?.id,
          submissionId: submissionId.current,
          website_confirm: honeypot.current?.value ?? '',
          renderedAt: renderedAt.current,
          consent: true,
        }),
        signal: controller.signal,
      });
      const data = (await res.json().catch(() => null)) as
        | { status?: string; message?: string; leadId?: string; firstName?: string; bookingUrl?: string | null; fieldErrors?: Record<string, string[]> }
        | null;
      if (res.ok && data?.status === 'success') {
        track('Inquiry Submitted', { journey: intent });
        setResult({ leadId: data.leadId ?? '', firstName: data.firstName || firstName, bookingUrl: data.bookingUrl ?? null, viaEmail: false, intent });
        setShowCalendar(intent === 'call');
        return;
      }
      if (data?.fieldErrors) {
        const fe: Partial<Record<Field, string>> = {};
        for (const [k, msgs] of Object.entries(data.fieldErrors)) {
          const field = (k === 'idea' ? (intent === 'idea' ? 'idea' : 'topic') : k) as Field;
          if (field in LABELS && msgs?.[0]) fe[field] = msgs[0];
        }
        if (Object.keys(fe).length) {
          setErrors(fe);
          requestAnimationFrame(() => summaryRef.current?.focus());
          return;
        }
      }
      setSendError(data?.message ?? 'Something went wrong sending this. Please try again in a moment.');
    } catch {
      setSendError('We could not reach our server. Please check your connection and try again.');
    } finally {
      clearTimeout(timer);
      setSending(false);
    }
  };

  const reset = () => {
    setValues((v) => ({ ...empty, name: v.name, email: v.email, company: v.company }));
    setErrors({});
    setSubmitted(false);
    setResult(null);
    setBooked(null);
    setShowCalendar(false);
    submissionId.current = newId();
    renderedAt.current = Date.now();
  };

  const onBooked = useCallback((startTime: string | null) => {
    track('Discovery Call Booked');
    setBooked({ startTime });
  }, []);

  /* ------------------------------ After sending ------------------------------ */

  if (result) {
    const first = result.firstName;
    const calendarAvailable = !result.viaEmail && !!result.bookingUrl;

    if (booked) {
      const when = booked.startTime
        ? new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(new Date(booked.startTime))
        : null;
      return (
        <div ref={topRef} className="scroll-mt-28" role="status" aria-live="polite">
          <p className="label" style={{ color: '#34d399' }}>Call booked</p>
          <h2 className="mt-3 text-2xl">You are booked, {first}.</h2>
          <p className="mt-3 text-muted">
            {when ? <>Your discovery call is on <span className="text-white">{when}</span>. </> : 'Your discovery call is in the calendar. '}
            The calendar invite, with the link to join, is on its way to your email. You can reschedule from that invite if anything changes.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <a href="/showcase" className="btn btn-ghost">Explore our work meanwhile</a>
          </div>
        </div>
      );
    }

    if (result.intent === 'call' && calendarAvailable && showCalendar) {
      return (
        <div ref={topRef} className="scroll-mt-28" role="status" aria-live="polite">
          <p className="label">Request received</p>
          <h2 className="mt-3 text-2xl sm:text-3xl">Pick a time that suits you, {first}.</h2>
          <p className="mt-3 text-muted">
            Choose any 30-minute slot below and the invite goes straight to your email. If none of these times work, reply to the confirmation email we
            just sent and we will find one together.
          </p>
          <CalendarStep bookingUrl={result.bookingUrl!} onBooked={onBooked} />
        </div>
      );
    }

    return (
      <div ref={topRef} className="scroll-mt-28" role="status" aria-live="polite">
        <div>
          <p className="label" style={{ color: '#34d399' }}>{result.viaEmail ? 'Almost there' : 'Received'}</p>
          {result.viaEmail ? (
            <>
              <h2 className="mt-3 text-2xl">Your email is ready to send, {first}.</h2>
              <p className="mt-3 text-muted">
                Your email app should have opened with everything filled in. Send it and it reaches our engineers directly. If nothing opened, write to{' '}
                <a href={`mailto:${email}`} className="link">{email}</a>.
              </p>
            </>
          ) : result.intent === 'call' ? (
            <>
              <h2 className="mt-3 text-2xl">Thanks, {first}. Your request is in.</h2>
              <p className="mt-3 text-muted">We will email you to arrange a time for the call. A confirmation is on its way to your inbox.</p>
            </>
          ) : (
            <>
              <h2 className="mt-3 text-2xl">Thanks, {first}. We have your idea.</h2>
              <p className="mt-3 text-muted">A confirmation is on its way to your inbox. Here is what happens next:</p>
            </>
          )}
          {result.intent === 'idea' && (
            <ol className="mt-5 grid gap-3 text-sm">
              {[
                'An engineer reads your idea and replies by email, often with a question or two.',
                'If a prototype is the right next step, you receive a short written scope to review.',
                'Nothing is built or charged until you approve it.',
              ].map((t, i) => (
                <li key={t} className="flex gap-3">
                  <span className="num text-xs text-accent mt-0.5">{String(i + 1).padStart(2, '0')}</span>
                  <span className="text-white/85">{t}</span>
                </li>
              ))}
            </ol>
          )}
          <div className="mt-7 flex flex-wrap gap-3">
            {result.intent === 'idea' && calendarAvailable && (
              <button type="button" className="btn btn-primary" onClick={() => setShowCalendar(true)} aria-expanded={showCalendar}>
                Talk it through on a call
              </button>
            )}
            <a href="/showcase" className="btn btn-ghost">Explore our work</a>
            {result.intent === 'idea' && (
              <button type="button" className="btn btn-ghost" onClick={reset}>Share another idea</button>
            )}
          </div>
        </div>
        {result.intent === 'idea' && calendarAvailable && showCalendar && (
          <div className="mt-8">
            <h2 className="text-xl">Pick a time for a free 30-minute call.</h2>
            <p className="mt-2 text-sm text-muted">Optional. We will reply about your idea either way.</p>
            <CalendarStep bookingUrl={result.bookingUrl!} onBooked={onBooked} />
          </div>
        )}
      </div>
    );
  }

  /* --------------------------------- The form -------------------------------- */

  const errList = Object.entries(errors).filter(([, m]) => m) as [Field, string][];
  const fieldProps = (k: Field) => ({
    id: k,
    name: k,
    'aria-invalid': errors[k] ? true : undefined,
    'aria-describedby': errors[k] ? `${k}-error` : k === 'idea' || k === 'topic' ? `${k}-hint` : undefined,
  });
  const Err = ({ k }: { k: Field }) => (errors[k] ? <p id={`${k}-error`} className="error-text">{errors[k]}</p> : null);
  const isCall = intent === 'call';
  const useCaseNote = useCase && (
    <p className="text-sm text-muted">
      For <span className="text-white">{useCase.label.toLowerCase()}</span>.{' '}
      <button type="button" className="link" onClick={() => setUseCase(null)}>
        Remove
      </button>
    </p>
  );
  const conceptNote = concept && (
    <p className="text-sm text-muted">
      About the <span className="text-white">{concept}</span> concept from our showcase.{' '}
      <button
        type="button"
        className="link"
        onClick={() => {
          setConcept(null);
          hints.current.project = undefined;
        }}
      >
        Remove
      </button>
    </p>
  );
  const submitLabel = isCall ? (endpoint ? 'Continue to pick a time' : callLabel) : 'Submit your idea';

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-6" aria-label={isCall ? callLabel : 'Tell us your idea'}>
      <div ref={topRef} className="scroll-mt-28" />
      {errList.length > 0 && (
        <div ref={summaryRef} tabIndex={-1} className="rounded-lg border border-red-400/40 bg-red-400/10 p-4" role="alert">
          <p className="text-sm font-medium text-white">Please check the following:</p>
          <ul className="mt-2 grid gap-1 text-sm text-red-200">
            {errList.map(([k, msg]) => (
              <li key={k}>
                <a href={`#${k}`} className="underline underline-offset-2">{LABELS[k]}</a>: {msg}
              </li>
            ))}
          </ul>
        </div>
      )}

      {useCaseNote}
      {conceptNote}
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="field">
          <label htmlFor="name">Name</label>
          <input className="input" autoComplete="name" maxLength={120} {...fieldProps('name')} value={values.name} onChange={(e) => set('name', e.target.value)} />
          <Err k="name" />
        </div>
        <div className="field">
          <label htmlFor="email">Email</label>
          <input className="input" type="email" autoComplete="email" inputMode="email" maxLength={254} {...fieldProps('email')} value={values.email} onChange={(e) => set('email', e.target.value)} />
          <Err k="email" />
        </div>
      </div>
      <div className="field">
        <label htmlFor="company">
          Company <span className="font-normal text-muted-2">(optional)</span>
        </label>
        <input className="input" autoComplete="organization" maxLength={160} {...fieldProps('company')} value={values.company} onChange={(e) => set('company', e.target.value)} />
        <Err k="company" />
      </div>

      {isCall ? (
        <div className="field">
          <label htmlFor="topic">
            Anything we should know before the call? <span className="font-normal text-muted-2">(optional)</span>
          </label>
          <textarea
            className="input"
            rows={4}
            maxLength={MAX_TEXT}
            placeholder="The idea or problem you would like to talk through..."
            {...fieldProps('topic')}
            value={values.topic}
            onChange={(e) => set('topic', e.target.value)}
          />
          <p id="topic-hint" className="hint">A sentence or two is plenty. You can also just pick a time.</p>
          <Err k="topic" />
        </div>
      ) : (
        <div className="field">
          <label htmlFor="idea">Your idea</label>
          <textarea
            className="input"
            rows={6}
            maxLength={MAX_TEXT}
            placeholder="An application you've been thinking about, a workflow you want to improve, or a problem you think software could solve..."
            {...fieldProps('idea')}
            value={values.idea}
            onChange={(e) => set('idea', e.target.value)}
          />
          <p id="idea-hint" className="hint">A few sentences is enough. Kept confidential; we are happy to sign an NDA. Please leave out passwords and real customer data.</p>
          <Err k="idea" />
        </div>
      )}

      <div className="field">
        <label className="flex items-start gap-3 text-sm font-normal text-muted">
          <input
            type="checkbox"
            className="mt-1 h-4 w-4 flex-none accent-[#3b7bff]"
            {...fieldProps('consent')}
            checked={values.consent}
            onChange={(e) => set('consent', e.target.checked)}
          />
          <span>
            I agree to be contacted about this and to the <a href="/privacy" className="link">privacy policy</a>.
          </span>
        </label>
        <Err k="consent" />
      </div>

      {/* Honeypot: hidden from people, filled by robots. */}
      <div className="absolute -left-[9999px] top-auto h-px w-px overflow-hidden" aria-hidden="true">
        <label htmlFor="website_confirm">Confirm website</label>
        <input ref={honeypot} id="website_confirm" name="website_confirm" type="text" tabIndex={-1} autoComplete="off" />
      </div>

      {sendError && (
        <p className="rounded-lg border border-red-400/40 bg-red-400/10 p-3 text-sm text-red-200" role="alert">
          {sendError} You can also email <a href={`mailto:${email}`} className="underline">{email}</a>.
        </p>
      )}

      <div className="grid gap-4">
        <button type="submit" className="btn btn-primary w-full sm:w-auto sm:justify-self-start" disabled={sending} aria-busy={sending}>
          {sending ? 'Sending…' : submitLabel}
        </button>
        <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-muted" aria-label="Good to know">
          {['No obligation', 'No payment required', 'No account required'].map((t) => (
            <li key={t} className="flex items-center gap-2">
              <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="#3b7bff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 8.5l2.5 2.5L12 5.5" /></svg>
              {t}
            </li>
          ))}
        </ul>
      </div>
      {!isCall && (
        <p className="text-sm text-muted">
          Ready to talk instead?{' '}
          <button type="button" className="link" onClick={() => setIntent('call')}>{callLabel}</button>
        </p>
      )}
      {isCall && (
        <p className="text-sm text-muted">
          Not ready for a call?{' '}
          <button type="button" className="link" onClick={() => setIntent('idea')}>Tell us your idea instead</button>
        </p>
      )}
    </form>
  );
}

/** The Cal.com calendar for the discovery call, attached to this inquiry. */
function CalendarStep({ bookingUrl, onBooked }: { bookingUrl: string; onBooked: (startTime: string | null) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const link = useMemo(() => bookingUrl, [bookingUrl]);
  useEffect(() => {
    if (!ref.current) return;
    let embed: CalEmbed | null = null;
    try {
      embed = mountCalInline(ref.current, link, onBooked);
      if (!embed) setFailed(true);
      else trackOnce('Booking Calendar Shown');
    } catch {
      setFailed(true);
    }
    return () => embed?.destroy();
  }, [link, onBooked]);
  return (
    <div className="mt-6">
      {failed ? (
        <p className="rounded-lg border border-line p-4 text-sm text-muted">
          The calendar could not load here.{' '}
          <a href={link} target="_blank" rel="noopener" className="link">Open it in a new tab</a> to pick a time.
        </p>
      ) : (
        <>
          <div ref={ref} className="min-h-[560px] overflow-hidden rounded-xl border border-line bg-ink-2" />
          <p className="mt-3 text-xs text-muted-2">
            Calendar not showing? <a href={link} target="_blank" rel="noopener" className="link">Open it in a new tab</a>.
          </p>
        </>
      )}
    </div>
  );
}
