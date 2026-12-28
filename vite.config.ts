import { defineConfig } from 'vite';
/** The browser refuses any code, data or form target that does not come from this site itself. Left out while developing, because live reload needs more. */
const RULES = "default-src 'self'; media-src 'self' blob:; script-src 'self'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' data: blob:; font-src 'self' data:; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'";
const guard = { name: 'page-rules', apply: 'build' as const, transformIndexHtml: { order: 'post' as const, handler: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: RULES }, injectTo: 'head-prepend' as const }, { tag: 'meta', attrs: { name: 'referrer', content: 'strict-origin-when-cross-origin' }, injectTo: 'head' as const }] } };
/** Each build has its own number, so an old tab can tell that a newer version is out. */
const build = String(Date.now());
const version = { name: 'version', apply: 'build' as const, generateBundle(this: { emitFile(f: { type: 'asset'; fileName: string; source: string }): void }) { this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build }) }); } };
// Relative base: works under any GitHub Pages project path.
export default defineConfig({ base: './', worker: { format: 'es' }, define: { __BUILD__: JSON.stringify(build) }, plugins: [guard, version] });
