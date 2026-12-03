import { defineConfig } from 'vitest/config';

// Relative base so the static build works from any sub-path (e.g. GitHub Pages /<repo>/).
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    sourcemap: true,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    testTimeout: 30000,
  },
});
