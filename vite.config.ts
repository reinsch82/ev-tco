import preact from '@preact/preset-vite';
import { defineConfig } from 'vitest/config';

// Für GitHub Pages wird BASE_PATH im Workflow gesetzt (z. B. /ev-tco/)
export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
  plugins: [preact()],
  test: {
    include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'],
  },
});
