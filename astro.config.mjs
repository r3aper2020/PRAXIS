// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';
import sitemap from '@astrojs/sitemap';

// https://astro.build/config
export default defineConfig({
  site: 'https://praxis-rpt.com',
  output: 'static',
  trailingSlash: 'never',
  build: { format: 'file' },
  integrations: [
    react(),
    sitemap({
      filter: (page) => !/\/(portal|team|p|demo)(\/|$)/.test(page) && !/\/404$/.test(page),
    }),
  ],
  vite: {
    plugins: [tailwindcss()],
  },
});
