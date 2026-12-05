import { defineConfig } from 'astro/config';
import { devApi } from './scripts/dev-api.mjs';

// Sitio estático en Cloudflare Pages. La API vive en `functions/` (Pages
// Functions + D1, plan gratuito). El catálogo se genera antes del build con
// `npm run build-index`.
export default defineConfig({
  site: 'https://store-os.inled.es',
  output: 'static',
  outDir: './dist',
  publicDir: './public',
  build: { format: 'directory' },
  devToolbar: { enabled: false },
  vite: { plugins: [devApi()] },
});
