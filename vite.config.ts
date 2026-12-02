import { defineConfig } from 'vitest/config';

// Relative base so the same build runs at /<repo>/ on GitHub Pages
// and from a file origin inside a native wrapper.
export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    assetsDir: 'app',
    target: 'es2022',
    sourcemap: true,
  },
  server: { host: true, port: 5173 },
  preview: { host: true, port: 4173 },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
  },
});
