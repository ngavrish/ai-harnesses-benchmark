import { createServer } from './app.js';
import { loadConfig } from './config.js';
import { startMemoryJanitor } from './memory.js';

process.removeAllListeners('warning');
process.on('warning', (w) => {
  if (w.name !== 'ExperimentalWarning') console.warn(w);
});

export async function start(): Promise<void> {
  const s = await createServer(loadConfig());
  startMemoryJanitor();
  console.log(`listening on ${s.port}`);
  const stop = () => {
    s.close().finally(() => process.exit(0));
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
  // Safety net (real entry only, after a successful start): a stray throw in some event handler must not take the
  // whole process (and every in-flight request) down. Tests run the app in-process and don't install this.
  process.on('uncaughtException', (e) => console.error('uncaughtException (kept serving)', e));
  process.on('unhandledRejection', (e) => console.error('unhandledRejection (kept serving)', e));
}

start().catch((e) => {
  console.error(e);
  process.exit(1);
});
