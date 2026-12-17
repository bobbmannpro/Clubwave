// Builds the static demo (no server needed) into dist-static/, for Netlify or GitHub Pages.
// The server code runs in the browser: node built-ins are swapped for small stand-ins in src/static/.
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
const shim = fileURLToPath(new URL('./src/static/shims.js', import.meta.url))
export default defineConfig({
  plugins: [react()],
  define: { 'import.meta.env.VITE_STATIC': 'true' },
  resolve: { alias: { 'node:sqlite': fileURLToPath(new URL('./src/static/sqlite.js', import.meta.url)), 'node:fs': shim, 'node:path': shim, 'node:url': shim, 'node:crypto': shim } },
  build: { outDir: 'dist-static', target: 'es2022', rollupOptions: { input: 'static.html' } },
})
