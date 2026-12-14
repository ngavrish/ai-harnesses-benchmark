import v8 from 'node:v8';
import vm from 'node:vm';
import { startServer } from './server.js';
import { shrinkMemory } from './core/db.js';

// Keep RSS low: V8 tends to keep garbage around when there is no pressure.
// Expose gc() and collect when the heap has grown, so large responses/imports don't pin memory.
try {
  v8.setFlagsFromString('--expose-gc');
  const gc = vm.runInNewContext('gc') as () => void;
  let last = 0;
  setInterval(() => {
    const m = process.memoryUsage();
    if (m.heapTotal > 96e6 || (m.rss > 200e6 && Date.now() - last > 5000)) {
      last = Date.now();
      gc();
      if (m.rss > 200e6) shrinkMemory();
    }
  }, 1000).unref();
} catch {
  // gc not available: ignore
}

const port = Number(process.env.PORT || 8080);
const dataDir = process.env.DATA_DIR || './data';
startServer(port, dataDir)
  .then((r) => console.log(`listening on ${r.port}`))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
