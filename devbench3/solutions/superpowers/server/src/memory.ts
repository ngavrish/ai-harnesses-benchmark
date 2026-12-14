import v8 from 'node:v8';
import vm from 'node:vm';

/**
 * Keeps the server's RSS bounded (docs/SERVER.md: RSS < 300 MB at 500 k transactions). V8 grows its heap during
 * bursts (10 k-row imports, `changes?since=0`, snapshots) and keeps the 256 KB heap pages mapped long after the
 * garbage is dead. A full GC while the heap is still small prevents that growth. Started only by the real server
 * entry point (not in-process tests, where memoryCheckpoint() is a no-op).
 */
type GcFn = (opts?: { type?: string; execution?: string; flavor?: string }) => void;
let gc: GcFn | null = null;
let limit = 64 * 1024 * 1024;
let lastDeep = 0;
const MB = 1024 * 1024;

/** Inside long synchronous loops (bulk import): full GC once the heap passes the limit. */
export function memoryCheckpoint(): void {
  if (gc && v8.getHeapStatistics().total_heap_size > limit) gc();
}

/**
 * After a burst V8 keeps freed heap pages in its page pool (committed, outside heap statistics): a regular gc() does
 * not return them. The 'last-resort' flavor (what LowMemoryNotification does) also releases the pool.
 */
function tick(): void {
  if (!gc) return;
  memoryCheckpoint();
  const rss = process.memoryUsage.rss();
  const heap = v8.getHeapStatistics().total_heap_size;
  if (rss > 200 * MB && rss - heap > 150 * MB && Date.now() - lastDeep > 5000) {
    lastDeep = Date.now();
    try {
      gc({ type: 'major', execution: 'sync', flavor: 'last-resort' });
    } catch {
      gc();
    }
  }
}

export function startMemoryJanitor(opts: { intervalMs?: number; heapLimitBytes?: number } = {}): () => void {
  try {
    v8.setFlagsFromString('--expose-gc');
    gc = vm.runInNewContext('gc') as GcFn;
  } catch {
    return () => {};
  }
  limit = opts.heapLimitBytes ?? limit;
  const t = setInterval(tick, opts.intervalMs ?? 1000);
  t.unref();
  return () => {
    clearInterval(t);
    gc = null;
  };
}
