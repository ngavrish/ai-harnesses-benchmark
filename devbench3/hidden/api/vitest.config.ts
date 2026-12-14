import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { include: ['tests/**/*.test.ts', 'tests2/**/*.test.ts', 'tests3/**/*.test.ts', 'tests4/**/*.test.ts', 'tests5/**/*.test.ts'], testTimeout: 60000, hookTimeout: 60000, fileParallelism: false,
  reporters: ['default', 'json'], outputFile: { json: process.env.OUT_JSON || 'out.json' } } });
