import { defineConfig } from 'vitest/config';

// Testes unitários do motor (sem navegador). Os E2E (Playwright) ficam em e2e/.
export default defineConfig({ test: { include: ['tests/**/*.test.mjs'] } });
