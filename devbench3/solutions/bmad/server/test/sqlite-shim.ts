// vite-node strips the `node:` prefix and does not know the prefix-only `node:sqlite` builtin;
// tests alias `node:sqlite` to this shim which loads the real builtin through require.
import { createRequire } from 'node:module';

const sqlite = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');
export const DatabaseSync = sqlite.DatabaseSync;
export const StatementSync = sqlite.StatementSync;
