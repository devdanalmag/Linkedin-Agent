import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  publicDir: false,
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    target: 'es2022',
    sourcemap: false,
    lib: {
      entry: resolve(__dirname, 'src/content/linkedin.ts'),
      name: 'LinkedInAgentContentScript',
      formats: ['iife'],
      fileName: () => 'content/linkedin.js',
    },
    rollupOptions: {
      output: {
        extend: false,
      },
    },
  },
});
