import { useEffect, useMemo, useRef, useState } from 'react';

type Stage = 'form' | 'offer' | 'done';
type Values = {
  firstName: string;
  lastName: string;
  email: string;
  jobTitle: string;
  company: string;
  website: string;
  interest: string;
  concept: string;
  budget: string;
  timeframe: string;
  consent: boolean;
};

const INTERESTS = [
  ['sprint', 'Prototype Sprint'],
  ['partner', 'Innovation Partner'],
  ['lab', 'Innovation Lab'],
  ['embedded', 'Embedded Innovation'],
  ['unsure', 'Not sure yet'],
] as const;

const BUDGETS = ['Under $1,000', '$1,000 – $5,000', '$5,000 – $15,000', '$15,000 – $50,000', '$50,000+', 'Undecided'];
const TIMEFRAMES = ['As soon as possible', 'Within 2 weeks', 'Within a month', 'This quarter', 'Just exploring'];

const initial: Values = {
  firstName: '', lastName: '', email: '', jobTitle: '', company: '', website: '',
  interest: '', concept: '', budget: '', timeframe: '', consent: false,
};

const LABELS: Record<keyof Values, string> = {
  firstName: 'First name', lastName: 'Last name', email: 'Business email', jobTitle: 'Job title', company: 'Company name',
  website: 'Company website', interest: 'Service interest', concept: 'Concept description', budget: 'Estimated budget',
  timeframe: 'Desired timeframe', consent: 'Consent',
};

function validate(v: Values): Partial<Record<keyof Values, string>> {
  const e: Partial<Record<keyof Values, string>> = {};
  if (!v.firstName.trim()) e.firstName = 'Please enter your first name.';
  if (!v.lastName.trim()) e.lastName = 'Please enter your last name.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.email.trim())) e.email = 'Please enter a valid email address.';
  if (!v.jobTitle.trim()) e.jobTitle = 'Please enter your job title.';
  if (!v.company.trim()) e.company = 'Please enter your company name.';
  if (v.website.trim() && !/^(https?:\/\/)?[\w.-]+\.[a-z]{2,}([/?#].*)?$/i.test(v.website.trim())) e.website = 'That does not look like a website address.';
  if (!v.interest) e.interest = 'Please choose a service, or “Not sure yet”.';
  if (v.concept.trim().length < 30) e.concept = `Please describe the concept in at least 30 characters (${v.concept.trim().length}/30).`;
  if (!v.budget) e.budget = 'Please choose an estimated budget.';
  if (!v.timeframe) e.timeframe = 'Please choose a timeframe.';
  if (!v.consent) e.consent = 'Please agree so that we can reply to you.';
  return e;
}

export default function ContactForm({ endpoint, bookingUrl, email }: { endpoint?: string; bookingUrl?: string; email: string }) {
  const [values, setValues] = useState<Values>(initial);
  const [errors, setErrors] = useState<Partial<Record<keyof Values, string>>>({});
  const [touchedSubmit, setTouchedSubmit] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [stage, setStage] = useState<Stage>('form');
  const [booked, setBooked] = useState<{ when?: string } | null>(null);
  const [viaEmail, setViaEmail] = useState(false);
  const startedAt = useRef<number>(Date.now());
  const honeypot = useRef<HTMLInputElement>(null);
  const summaryRef = useRef<HTMLDivElement>(null);

  // Pre-select from ?interest= and note ?project=
  const project = useMemo(() => (typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('project') : null), []);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const i = q.get('interest');
    if (i && INTERESTS.some(([k]) => k === i)) setValues((v) => ({ ...v, interest: i }));
    if (i === 'walkthrough') {
      setValues((v) => ({ ...v, interest: 'unsure', concept: project ? `I would like a walkthrough of the ${project.replace(/-/g, ' ')} showcase prototype, and to discuss ` : '' }));
    }
  }, [project]);

  // Listen for Cal.com / Calendly booking events from the embedded calendar
  useEffect(() => {
    if (stage !== 'offer') return;
    const onMsg = (ev: MessageEvent) => {
      const d = ev.data;
      if (!d) return;
      if (d.event === 'calendly.event_scheduled') setBooked({});
      if (typeof d === 'object' && d.type === 'CAL:bookingSuccessful') {
        const start = d.data?.booking?.startTime || d.data?.date;
        setBooked({ when: start ? new Date(start).toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'short' }) : undefined });
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [stage]);

  useEffect(() => {
    if (booked) setStage('done');
  }, [booked]);

  const set = <K extends keyof Values>(k: K, val: Values[K]) => {
    setValues((v) => ({ ...v, [k]: val }));
    if (touchedSubmit) setErrors(validate({ ...values, [k]: val }));
  };

  const onSubmit = async (ev: { preventDefault(): void }) => {
    ev.preventDefault();
    setTouchedSubmit(true);
    const e = validate(values);
    setErrors(e);
    if (Object.keys(e).length) {
      requestAnimationFrame(() => summaryRef.current?.focus());
      return;
    }
    // Bot guards: honeypot and minimum fill time
    if (honeypot.current?.value || Date.now() - startedAt.current < 3000) {
      setStage('offer');
      return;
    }
    setSending(true);
    setSendError(null);
    const payload = { ...values, project, page: window.location.href, submittedAt: new Date().toISOString() };
    try {
      if (endpoint) {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!res.ok) throw new Error(`Request failed (${res.status})`);
      } else {
        // No endpoint configured yet: open a pre-filled email instead.
        const body = [
          `Name: ${values.firstName} ${values.lastName}`,
          `Email: ${values.email}`,
          `Title: ${values.jobTitle}`,
          `Company: ${values.company}${values.website ? ` (${values.website})` : ''}`,
          `Service interest: ${INTERESTS.find(([k]) => k === values.interest)?.[1] ?? values.interest}`,
          `Budget: ${values.budget}`,
          `Timeframe: ${values.timeframe}`,
          project ? `Showcase project: ${project}` : '',
          '',
          'Concept:',
          values.concept,
        ].filter((l) => l !== undefined).join('\n');
        const href = `mailto:${email}?subject=${encodeURIComponent(`Discovery inquiry from ${values.firstName} ${values.lastName} (${values.company})`)}&body=${encodeURIComponent(body)}`;
        window.location.href = href;
        setViaEmail(true);
      }
      setStage('offer');
    } catch {
      setSendError('Something went wrong sending your idea. Please try again, or email us directly.');
    } finally {
      setSending(false);
    }
  };

  const errList = Object.entries(errors) as [keyof Values, string][];
  const inputProps = (k: keyof Values) => ({
    id: k,
    name: k,
    'aria-invalid': errors[k] ? true : undefined,
    'aria-describedby': errors[k] ? `${k}-error` : undefined,
  });
  const Err = ({ k }: { k: keyof Values }) => (errors[k] ? <p id={`${k}-error`} className="error-text">{errors[k]}</p> : null);

  if (stage === 'done') {
    return (
      <div className="rounded-xl border border-success/40 bg-success/10 p-6 lg:p-8" role="status" aria-live="polite">
        <p className="label" style={{ color: '#34d399' }}>Confirmed</p>
        {booked ? (
          <>
            <h2 className="mt-3 text-2xl">You are booked, {values.firstName}.</h2>
            <p className="mt-3 text-muted">
              {booked.when ? `We will see you on ${booked.when}.` : 'Your discovery call is in the calendar.'} A confirmation is on its way to {values.email}. We will come with questions and a draft plan.
            </p>
          </>
        ) : (
          <>
            <h2 className="mt-3 text-2xl">Thank you, {values.firstName}.</h2>
            <p className="mt-3 text-muted">
              {viaEmail
                ? 'Once your email is sent, we will reply within one business day with a plan to approve, or a question or two first.'
                : 'We will reply within one business day with a plan to approve, or a question or two first. A confirmation has been sent to your email.'}
            </p>
          </>
        )}
        <div className="mt-6 flex flex-wrap gap-3">
          {!booked && bookingUrl && (
            <button type="button" className="btn btn-ghost" onClick={() => { setStage('offer'); }}>
              Book a call after all
            </button>
          )}
          <a href="/showcase" className="btn btn-primary">Explore the showcase meanwhile</a>
        </div>
      </div>
    );
  }

  if (stage === 'offer') {
    return (
      <div className="card p-6 lg:p-8" role="status" aria-live="polite">
        <p className="label">Received</p>
        <h2 className="mt-3 text-2xl sm:text-3xl">We have your idea, {values.firstName}.</h2>
        {viaEmail && (
          <p className="mt-3 text-sm text-muted">
            Your email draft should have opened. If it did not, write to <a href={`mailto:${email}`} className="link">{email}</a>.
          </p>
        )}
        <h3 className="mt-8 text-xl">Want to talk it through?</h3>
        <p className="mt-2 text-muted">
          A 30-minute discovery call is optional. Pick a time below, or skip it and we will send you a plan to approve.
        </p>
        {bookingUrl ? (
          <div className="mt-5 overflow-hidden rounded-lg border border-line bg-white">
            <iframe
              title="Book a discovery call"
              src={bookingUrl}
              className="h-[640px] w-full"
              loading="lazy"
            />
          </div>
        ) : (
          <p className="mt-5 rounded-lg border border-line bg-white/[0.02] p-4 text-sm text-muted">
            Online booking is not available yet. Reply to our email with a couple of times that suit you and we will confirm one.
          </p>
        )}
        <div className="mt-6 flex flex-wrap gap-3">
          <button type="button" className="btn btn-primary" onClick={() => { setBooked(null); setStage('done'); }}>
            Skip the call, just send me the plan
          </button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-10">
      {errList.length > 0 && (
        <div ref={summaryRef} tabIndex={-1} className="rounded-lg border border-red-400/40 bg-red-400/10 p-4" role="alert">
          <p className="text-sm font-medium text-white">Please fix the following to send your idea:</p>
          <ul className="mt-2 grid gap-1 text-sm text-red-200">
            {errList.map(([k, msg]) => (
              <li key={k}>
                <a href={`#${k}`} className="underline underline-offset-2">{LABELS[k]}</a>: {msg}
              </li>
            ))}
          </ul>
        </div>
      )}

      <fieldset className="grid gap-5">
        <legend className="label mb-2">About you</legend>
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="field">
            <label htmlFor="firstName">First name <span className="text-accent">*</span></label>
            <input className="input" autoComplete="given-name" {...inputProps('firstName')} value={values.firstName} onChange={(e) => set('firstName', e.target.value)} />
            <Err k="firstName" />
          </div>
          <div className="field">
            <label htmlFor="lastName">Last name <span className="text-accent">*</span></label>
            <input className="input" autoComplete="family-name" {...inputProps('lastName')} value={values.lastName} onChange={(e) => set('lastName', e.target.value)} />
            <Err k="lastName" />
          </div>
        </div>
        <div className="field">
          <label htmlFor="email">Business email <span className="text-accent">*</span></label>
          <input className="input" type="email" autoComplete="email" inputMode="email" {...inputProps('email')} value={values.email} onChange={(e) => set('email', e.target.value)} />
          <Err k="email" />
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="field">
            <label htmlFor="jobTitle">Job title <span className="text-accent">*</span></label>
            <input className="input" autoComplete="organization-title" {...inputProps('jobTitle')} value={values.jobTitle} onChange={(e) => set('jobTitle', e.target.value)} />
            <Err k="jobTitle" />
          </div>
          <div className="field">
            <label htmlFor="company">Company name <span className="text-accent">*</span></label>
            <input className="input" autoComplete="organization" {...inputProps('company')} value={values.company} onChange={(e) => set('company', e.target.value)} />
            <Err k="company" />
          </div>
        </div>
        <div className="field">
          <label htmlFor="website">Company website <span className="text-muted-2">(optional)</span></label>
          <input className="input" type="url" inputMode="url" placeholder="https://" autoComplete="url" {...inputProps('website')} value={values.website} onChange={(e) => set('website', e.target.value)} />
          <Err k="website" />
        </div>
      </fieldset>

      <fieldset className="grid gap-5">
        <legend className="label mb-2">About the idea</legend>
        <div className="field">
          <label htmlFor="interest">Service interest <span className="text-accent">*</span></label>
          <select className="input" {...inputProps('interest')} value={values.interest} onChange={(e) => set('interest', e.target.value)}>
            <option value="">Choose one…</option>
            {INTERESTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <Err k="interest" />
        </div>
        <div className="field">
          <label htmlFor="concept">Describe your concept <span className="text-accent">*</span></label>
          <textarea
            className="input"
            rows={6}
            placeholder="What is the problem, who has it, and what would you want to see working?"
            {...inputProps('concept')}
            value={values.concept}
            onChange={(e) => set('concept', e.target.value)}
          />
          <p className="hint">Confidential. We are happy to sign a mutual NDA before discovery.</p>
          <Err k="concept" />
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="field">
            <label htmlFor="budget">Estimated budget <span className="text-accent">*</span></label>
            <select className="input" {...inputProps('budget')} value={values.budget} onChange={(e) => set('budget', e.target.value)}>
              <option value="">Choose one…</option>
              {BUDGETS.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
            <Err k="budget" />
          </div>
          <div className="field">
            <label htmlFor="timeframe">Desired timeframe <span className="text-accent">*</span></label>
            <select className="input" {...inputProps('timeframe')} value={values.timeframe} onChange={(e) => set('timeframe', e.target.value)}>
              <option value="">Choose one…</option>
              {TIMEFRAMES.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
            <Err k="timeframe" />
          </div>
        </div>
        <div className="field">
          <label className="flex items-start gap-3 text-sm font-normal text-muted">
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 flex-none accent-[#3b7bff]"
              {...inputProps('consent')}
              checked={values.consent}
              onChange={(e) => set('consent', e.target.checked)}
            />
            <span>
              I agree to be contacted about my inquiry and to the <a href="/privacy" className="link">privacy policy</a>. <span className="text-accent">*</span>
            </span>
          </label>
          <Err k="consent" />
        </div>
      </fieldset>

      {/* Honeypot: hidden from people, filled by robots */}
      <div className="absolute -left-[9999px] top-auto h-px w-px overflow-hidden" aria-hidden="true">
        <label htmlFor="company_fax">Fax</label>
        <input ref={honeypot} id="company_fax" name="company_fax" type="text" tabIndex={-1} autoComplete="off" />
      </div>

      {sendError && (
        <p className="rounded-lg border border-red-400/40 bg-red-400/10 p-3 text-sm text-red-200" role="alert">
          {sendError} <a href={`mailto:${email}`} className="underline">{email}</a>
        </p>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <button type="submit" className="btn btn-primary" disabled={sending}>
          {sending ? 'Sending…' : 'Send my idea'}
        </button>
        <p className="text-sm text-muted">No charge until you sign off on the requirements.</p>
      </div>
    </form>
  );
}
