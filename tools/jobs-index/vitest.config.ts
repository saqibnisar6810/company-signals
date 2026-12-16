import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@company-signals/core': fileURLToPath(new URL('../../packages/core/src/index.ts', import.meta.url)),
      '@company-signals/ats': fileURLToPath(new URL('../../packages/ats/src/index.ts', import.meta.url)),
    },
  },
});
