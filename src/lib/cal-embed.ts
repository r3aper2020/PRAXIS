/**
 * Cal.com's inline embed, loaded the way Cal.com's own snippet does (no npm
 * package). The platform hands back a booking link with the visitor's name,
 * email and inquiry id already in its query string; those are passed to the
 * calendar as prefill, so the booking attaches to their inquiry through the
 * platform's Cal.com webhook. `onBooked` fires only when Cal.com reports that
 * a time was actually booked.
 */

type CalFn = ((...args: unknown[]) => void) & { loaded?: boolean; ns?: Record<string, CalFn>; q?: unknown[] };

declare global {
  interface Window {
    Cal?: CalFn;
  }
}

const NAMESPACE = 'discovery';

function install(embedJsUrl: string) {
  if (window.Cal) return;
  // Cal.com's loader: queues calls until embed.js has loaded, then replays them.
  const push = (target: CalFn, args: unknown) => target.q!.push(args);
  const cal = function (...args: unknown[]) {
    const self = window.Cal!;
    if (!self.loaded) {
      self.ns = {};
      self.q = self.q || [];
      const s = document.createElement('script');
      s.src = embedJsUrl;
      s.async = true;
      document.head.appendChild(s);
      self.loaded = true;
    }
    if (args[0] === 'init') {
      const api = function (...a: unknown[]) {
        push(api as CalFn, a);
      } as CalFn;
      api.q = [];
      const namespace = args[1];
      if (typeof namespace === 'string') {
        self.ns![namespace] = self.ns![namespace] || api;
        push(self.ns![namespace], args);
        push(self, ['initNamespace', namespace]);
      } else push(self, args);
      return;
    }
    push(self, args);
  } as CalFn;
  cal.q = [];
  window.Cal = cal;
}

export interface CalEmbed {
  destroy(): void;
}

/** Renders the booking calendar into `element`. Returns null when the link cannot be used. */
export function mountCalInline(element: HTMLElement, bookingUrl: string, onBooked: (startTime: string | null) => void): CalEmbed | null {
  let url: URL;
  try {
    url = new URL(bookingUrl);
  } catch {
    return null;
  }
  const hosted = /(^|\.)cal\.com$/i.test(url.hostname);
  const origin = hosted ? 'https://app.cal.com' : url.origin;
  const calLink = url.pathname.replace(/^\/+|\/+$/g, '');
  if (!calLink) return null;
  const config: Record<string, string> = { layout: 'month_view', theme: 'dark' };
  url.searchParams.forEach((value, key) => {
    config[key] = value;
  });

  install(`${origin}/embed/embed.js`);
  const Cal = window.Cal!;
  Cal('init', NAMESPACE, { origin });
  const api = Cal.ns![NAMESPACE];
  element.id ||= `cal-inline-${Math.random().toString(36).slice(2)}`;
  api('inline', { elementOrSelector: `#${element.id}`, calLink, config });
  api('ui', { theme: 'dark', layout: 'month_view', hideEventTypeDetails: false, styles: { branding: { brandColor: '#3b7bff' } } });

  let done = false;
  const booked = (startTime: unknown) => {
    if (done) return;
    done = true;
    onBooked(typeof startTime === 'string' ? startTime : null);
  };
  const v2 = (e: { detail?: { data?: { startTime?: unknown } } }) => booked(e.detail?.data?.startTime);
  const v1 = (e: { detail?: { data?: { date?: unknown } } }) => booked(e.detail?.data?.date);
  api('on', { action: 'bookingSuccessfulV2', callback: v2 });
  // Older Cal.com versions only send this one.
  api('on', { action: 'bookingSuccessful', callback: v1 });

  return {
    destroy() {
      done = true;
      api('off', { action: 'bookingSuccessfulV2', callback: v2 });
      api('off', { action: 'bookingSuccessful', callback: v1 });
      element.innerHTML = '';
    },
  };
}
