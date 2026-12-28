import { defineConfig } from 'vitest/config';
export default defineConfig({ base: './', worker: { format: 'es' }, build: { target: 'es2022' }, test: { testTimeout: 60000 } });
