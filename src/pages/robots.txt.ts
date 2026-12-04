import type { APIRoute } from 'astro';

/** robots.txt, pointing at the sitemap on whichever address the site is configured for. */
export const GET: APIRoute = ({ site }) => {
  const base = (site?.toString() ?? '').replace(/\/+$/, '');
  const body = ['User-agent: *', 'Allow: /', 'Disallow: /portal', 'Disallow: /admin', 'Disallow: /q/', 'Disallow: /questionnaire', 'Disallow: /team', 'Disallow: /p/', '', `Sitemap: ${base}/sitemap-index.xml`, ''].join('\n');
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
