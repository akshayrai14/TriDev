import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const digest = (hash: ReturnType<typeof createHash>) => hash.digest('hex').slice(0, 12);

/**
 * Emits sw.js from src/serviceWorker.js with each cache named after what it
 * holds: this build's hashed bundles, and the bytes of everything in public/.
 * A rebuild or a repacked prop therefore swaps a cache rather than growing it.
 */
function serviceWorker(): Plugin {
  let root = '';
  let publicDir = '';
  return {
    name: 'banaras-service-worker',
    apply: 'build',
    configResolved(config) {
      root = config.root;
      publicDir = config.publicDir;
    },
    generateBundle(_options, bundle) {
      const assets = Object.keys(bundle).filter(name => name.startsWith('assets/')).sort();
      const media = createHash('sha256');
      const files = readdirSync(publicDir, { recursive: true, withFileTypes: true })
        .filter(entry => entry.isFile())
        .map(entry => join(entry.parentPath, entry.name))
        .sort();
      for (const file of files) media.update(relative(publicDir, file).replaceAll('\\', '/')).update(readFileSync(file));
      const stamps: [string, string][] = [
        ["'__BUILD__'", JSON.stringify(digest(createHash('sha256').update(assets.join('\n'))))],
        ["'__MEDIA__'", JSON.stringify(digest(media))],
        ['[/* __PRECACHE__ */]', JSON.stringify(['./', ...assets])],
      ];
      let source = readFileSync(join(root, 'src', 'serviceWorker.js'), 'utf8');
      for (const [placeholder, value] of stamps) {
        if (!source.includes(placeholder)) this.error(`src/serviceWorker.js has lost its ${placeholder} placeholder.`);
        source = source.replace(placeholder, () => value);
      }
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

export default defineConfig({
  plugins: [react(), serviceWorker()],
  server: {
    port: 5173,
    strictPort: true,
    watch: { ignored: ['**/gptimage2_creds*'] },
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/gptimage2_creds*'] },
  },
  build: {
    chunkSizeWarningLimit: 650,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
        },
      },
    },
  },
});
