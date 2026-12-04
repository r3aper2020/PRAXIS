// @ts-check
import { defineConfig } from 'astro/config';
import { loadEnv } from 'vite';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';
import sitemap from '@astrojs/sitemap';

/**
 * The public address of the site, set in one place. Canonical URLs, the
 * sitemap, robots.txt, social previews and structured data all derive from it.
 * It stays on the Firebase address until praxis-rpt.com is connected to this
 * hosting and serving the site (see LAUNCH.md); then set
 * PUBLIC_SITE_URL=https://praxis-rpt.com and rebuild.
 */
const env = loadEnv(process.env.NODE_ENV ?? 'production', process.cwd(), '');
const siteUrl = (process.env.PUBLIC_SITE_URL || env.PUBLIC_SITE_URL || 'https://praxis-rpt.web.app').replace(/\/+$/, '');

// https://astro.build/config
export default defineConfig({
  site: siteUrl,
  output: 'static',
  trailingSlash: 'never',
  build: { format: 'file' },
  integrations: [
    react(),
    sitemap({
      filter: (page) => !/\/(portal|team|p|demo|admin)(\/|$)/.test(page) && !/\/404$/.test(page),
    }),
  ],
  vite: {
    plugins: [tailwindcss()],
  },
});
