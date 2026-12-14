import { start, configFromEnv } from './server.js';

const cfg = configFromEnv();
const port = Number(process.env.PORT) || 8080;
start(cfg, port).then((r) => {
  console.log(`Family Budget server listening on ${r.port}`);
  const stop = () => r.close().finally(() => process.exit(0));
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
});
