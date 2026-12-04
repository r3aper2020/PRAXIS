/**
 * Which journey the contact page shows: sharing an idea, or a discovery call.
 * Kept on <html data-intent> (so the page's intro can switch with CSS and
 * without a flash) and in the URL (?intent=call), and announced with a
 * `praxis:intent` event so the form follows the switch.
 */
export type Intent = 'idea' | 'call';

export const intentFromUrl = (): Intent => {
  const q = new URLSearchParams(window.location.search);
  return q.get('intent') === 'call' || q.get('interest') === 'walkthrough' ? 'call' : 'idea';
};

export function setIntent(intent: Intent) {
  document.documentElement.dataset.intent = intent;
  const url = new URL(window.location.href);
  if (intent === 'call') url.searchParams.set('intent', 'call');
  else url.searchParams.delete('intent');
  history.replaceState(history.state, '', url);
  window.dispatchEvent(new CustomEvent<Intent>('praxis:intent', { detail: intent }));
}
