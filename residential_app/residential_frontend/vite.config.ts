import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ command, mode }) => {
  const { VITE_API_URL: api, VITE_SUPPORT_EMAIL: email } = loadEnv(mode, process.cwd());
  if (command === 'build' && !/^https:\/\/[^/]+$/.test(api ?? '')) throw new Error('Set VITE_API_URL to the https address of the API, without a / at the end');
  if (command === 'build' && !email?.includes('@')) throw new Error('Set VITE_SUPPORT_EMAIL: people write to it to delete their account');
  return {
    plugins: [react(), {
      // The published page may load only its own files and talk only to our API
      name: 'content-security-policy', apply: 'build',
      transformIndexHtml: () => [{ tag: 'meta', injectTo: 'head-prepend', attrs: { 'http-equiv': 'Content-Security-Policy',
        content: `default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' blob: ${api}; connect-src ${api}; base-uri 'none'; form-action 'none'` } }],
    }],
    build: { assetsInlineLimit: 0 },
    server: { port: 3001, strictPort: true }, // the address the API expects (WEB_ORIGINS)
  };
});
