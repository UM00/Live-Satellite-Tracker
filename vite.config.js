import { defineConfig } from 'vite';

// satellite.js 7 ships an optional WebAssembly engine whose code uses top-level
// await. That needs ES2022 everywhere Vite bundles it: the production build,
// the dev server's dependency pre-bundling, and workers (ES modules, not "iife").
//
// Three.js gets a file of its own: it changes only when we upgrade it, so a
// returning visitor's browser keeps it even after the app's own code changes.
//
// base './': the built page finds its files relative to itself, so it works
// wherever it is served from, such as GitHub Pages' /Live-Satellite-Tracker/.
export default defineConfig(({ command }) => ({
  base: command === 'build' ? './' : '/',
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 600,       // Three.js alone is ~500 kB (125 kB compressed); everything else is small
    rollupOptions: { output: { manualChunks: (id) => (id.includes('/node_modules/three/') ? 'three' : undefined) } },
  },
  optimizeDeps: { esbuildOptions: { target: 'es2022' } },
  worker: { format: 'es' },
}));
