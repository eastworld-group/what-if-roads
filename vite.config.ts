import { defineConfig } from 'vite';
/** The browser refuses any code, data or form target that does not come from this site itself. Left out while developing, because live reload needs more. */
const RULES = "default-src 'self'; media-src 'self' blob:; script-src 'self'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' data: blob:; font-src 'self' data:; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'";
const guard = { name: 'page-rules', apply: 'build' as const, transformIndexHtml: { order: 'post' as const, handler: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: RULES }, injectTo: 'head-prepend' as const }, { tag: 'meta', attrs: { name: 'referrer', content: 'strict-origin-when-cross-origin' }, injectTo: 'head' as const }] } };
// Relative base: works under any GitHub Pages project path.
export default defineConfig({ base: './', worker: { format: 'es' }, plugins: [guard] });
