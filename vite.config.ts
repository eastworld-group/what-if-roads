import { defineConfig } from 'vite';
// Relative base: works under any GitHub Pages project path.
export default defineConfig({ base: './', worker: { format: 'es' } });
