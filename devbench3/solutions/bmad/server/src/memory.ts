/** Keep RSS low: run a full GC after heavy requests when started with --expose-gc. */
let last = 0;
let scheduled = false;

export function maybeCollect(): void {
  const g = (globalThis as { gc?: () => void }).gc;
  if (!g || scheduled) return;
  const mu = process.memoryUsage();
  if (mu.heapUsed < 96 * 1024 * 1024 && mu.rss < 200 * 1024 * 1024) return;
  const t = Date.now();
  if (t - last < 1000) return;
  scheduled = true;
  setTimeout(() => {
    scheduled = false;
    last = Date.now();
    try {
      g();
      if (process.env.DEBUG_MEM) console.log("mem", JSON.stringify(process.memoryUsage()));
    } catch {}
  }, 50).unref();
}
