import sitemap from '@astrojs/sitemap';
import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://kshetritej.com.np',
  trailingSlash: 'always',
  integrations: [sitemap()],
});
