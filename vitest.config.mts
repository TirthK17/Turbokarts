import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  resolve: {
    alias: {
      '@tka/shared': path.resolve(import.meta.dirname, 'packages/shared/src/index.ts'),
      '@tka/simulation': path.resolve(import.meta.dirname, 'packages/simulation/src/index.ts'),
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    testTimeout: 30000,
  },
});
