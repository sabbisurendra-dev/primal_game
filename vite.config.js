import { defineConfig } from 'vite';
import { mkdirSync, readdirSync, copyFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

function copyGameAssets() {
  return {
    name: 'copy-game-assets',
    closeBundle() {
      const srcDir = resolve('assets');
      const outDir = resolve('dist/assets');
      if (!existsSync(srcDir)) return;
      mkdirSync(outDir, { recursive: true });
      for (const file of readdirSync(srcDir)) {
        if (file.endsWith('.webp')) {
          copyFileSync(join(srcDir, file), join(outDir, file));
        }
      }
    }
  };
}

export default defineConfig({
  base: './',
  plugins: [copyGameAssets()],
  build: {
    sourcemap: true,
    outDir: 'dist'
  },
  server: {
    fs: {
      strict: false
    }
  }
});
