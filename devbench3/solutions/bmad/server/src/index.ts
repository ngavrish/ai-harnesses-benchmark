import { startServer } from './app.js';

startServer()
  .then((s) => {
    console.log(`family-budget server listening on ${s.port}`);
  })
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => process.exit(0));
}
