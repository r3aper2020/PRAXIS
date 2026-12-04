/**
 * Privacy-safe, cookie-free analytics (Plausible-compatible). Off unless
 * PUBLIC_ANALYTICS_DOMAIN is set at build time; with it unset no script loads
 * and every call here does nothing.
 *
 * Rules:
 * - Never send personal information: no names, emails, company names, idea
 *   text, booking times or inquiry ids. Properties are short fixed labels.
 * - Event names say exactly what happened, so reports are not misread:
 *     CTA Click               a link to the contact form was clicked
 *     Inquiry Started         someone began typing in the form
 *     Inquiry Submitted       the server confirmed it stored the inquiry
 *     Email Draft Opened      the form opened an email draft (no endpoint, or sending failed)
 *                             (the email may never be sent)
 *     Booking Calendar Shown  the scheduling calendar was displayed
 *     Discovery Call Booked   Cal.com reported a booking was made
 *     Calculator Used         the pricing calculator slider was moved
 *     Demo Opened             the interactive Sprint demo was loaded
 */

export type AnalyticsEvent =
  | 'CTA Click'
  | 'Inquiry Started'
  | 'Inquiry Submitted'
  | 'Email Draft Opened'
  | 'Booking Calendar Shown'
  | 'Discovery Call Booked'
  | 'Calculator Used'
  | 'Demo Opened';

type Props = Record<string, string | number | boolean>;
type Plausible = ((event: string, options?: { props?: Props }) => void) & { q?: unknown[] };

declare global {
  interface Window {
    plausible?: Plausible;
  }
}

export const analyticsDomain = (import.meta.env.PUBLIC_ANALYTICS_DOMAIN as string | undefined)?.trim() || '';
export const analyticsSrc = (import.meta.env.PUBLIC_ANALYTICS_SRC as string | undefined)?.trim() || 'https://plausible.io/js/script.js';
export const analyticsEnabled = analyticsDomain !== '';

/** Only short, fixed labels pass: anything that looks like free text or an email is dropped. */
function clean(props?: Props): Props | undefined {
  if (!props) return undefined;
  const out: Props = {};
  for (const [k, v] of Object.entries(props)) {
    if (typeof v === 'string' && (v.length > 80 || v.includes('@'))) continue;
    out[k] = v;
  }
  return out;
}

export function track(event: AnalyticsEvent, props?: Props) {
  if (!analyticsEnabled || typeof window === 'undefined' || !window.plausible) return;
  try {
    window.plausible(event, { props: clean(props) });
  } catch {
    /* analytics must never break the page */
  }
}

const once = new Set<string>();
/** Track an event at most once per page view. */
export function trackOnce(event: AnalyticsEvent, props?: Props) {
  if (once.has(event)) return;
  once.add(event);
  track(event, props);
}

/** CTA clicks, by delegation: any link into the contact form, labeled by where it leads. */
export function initCtaTracking() {
  if (!analyticsEnabled) return;
  document.addEventListener(
    'click',
    (e) => {
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a) return;
      let url: URL;
      try {
        url = new URL(a.href, location.href);
      } catch {
        return;
      }
      if (url.origin !== location.origin || url.pathname !== '/contact') return;
      const q = url.searchParams;
      track('CTA Click', {
        cta: q.get('intent') === 'call' ? 'discovery call' : 'idea',
        interest: q.get('interest') ?? 'none',
        from: location.pathname,
        place: a.closest('header') ? 'header' : a.closest('footer') ? 'footer' : 'page',
      });
    },
    { capture: true },
  );
}
