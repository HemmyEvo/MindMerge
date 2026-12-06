// Vite build for the Symmetry global page (Forge Custom UI).
// The output folder (build/) is what manifest.yml points the `symmetry-app` resource at.
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));

// Why read the manifest: the MCP URL on the Settings screen needs the app ID,
// and manifest.yml is the one place it is written down.
function readAppId() {
  try {
    const text = readFileSync(resolve(here, '../../manifest.yml'), 'utf8');
    const match = text.match(/app\/([0-9a-fA-F-]{36})/);
    return match ? match[1] : '';
  } catch (error) {
    // A missing manifest must not break the build; Settings hides the URL for an empty ID.
    return '';
  }
}

const pkg = JSON.parse(readFileSync(resolve(here, 'package.json'), 'utf8'));

export default defineConfig({
  // Forge serves Custom UI assets under a per-app path, so asset URLs must be relative.
  base: './',
  plugins: [react(), tailwindcss()],
  define: {
    __APP_ID__: JSON.stringify(readAppId()),
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  build: {
    outDir: 'build',
    emptyOutDir: true,
    sourcemap: false,
    // Never emit data: URLs, the Custom UI content security policy would block them.
    assetsInlineLimit: 0,
    // One external CSS file instead of injected <style> tags (no inline styles).
    cssCodeSplit: false,
    modulePreload: false,
  },
  // The dev server may read the shared pure helpers in ../../src/frontend.
  server: { fs: { allow: ['../..'] } },
});
