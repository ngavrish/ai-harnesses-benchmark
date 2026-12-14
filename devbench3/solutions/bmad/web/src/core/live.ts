/** Live WebSocket: `{type:"changes",cursor}` and `{type:"billing"}` notifications. */

export interface LiveHandlers {
  onChanges(cursor: number): void;
  onBilling(): void;
  onOpen?(): void;
  onClose?(): void;
}

export function liveUrl(base: string, hid: string, token: string): string {
  const u = base.trim().replace(/\/+$/, '').replace(/^http/i, 'ws');
  return `${u}/api/households/${encodeURIComponent(hid)}/live?token=${encodeURIComponent(token)}`;
}

export class LiveClient {
  private ws: WebSocket | null = null;
  private stopped = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastAttempt = 0;
  open = false;

  constructor(
    private readonly url: string,
    private readonly handlers: LiveHandlers,
    private readonly minDelayMs = 1000,
  ) {}

  start(): void {
    this.stopped = false;
    this.connect();
  }

  private connect(): void {
    if (this.stopped) return;
    if (typeof WebSocket === 'undefined') return;
    this.lastAttempt = Date.now();
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.url);
    } catch {
      this.schedule();
      return;
    }
    this.ws = ws;
    ws.onopen = () => {
      this.open = true;
      this.handlers.onOpen?.();
    };
    ws.onmessage = (ev: MessageEvent) => {
      let msg: { type?: string; cursor?: number };
      try {
        msg = JSON.parse(String(ev.data)) as { type?: string; cursor?: number };
      } catch {
        return;
      }
      if (msg.type === 'changes') this.handlers.onChanges(Number(msg.cursor ?? 0));
      else if (msg.type === 'billing') this.handlers.onBilling();
    };
    ws.onclose = () => {
      const wasOpen = this.open;
      this.open = false;
      this.ws = null;
      if (wasOpen) this.handlers.onClose?.();
      this.schedule();
    };
    ws.onerror = () => {
      /* close follows */
    };
  }

  private schedule(): void {
    if (this.stopped || this.timer) return;
    const wait = Math.max(this.minDelayMs, this.minDelayMs - (Date.now() - this.lastAttempt));
    this.timer = setTimeout(() => {
      this.timer = null;
      this.connect();
    }, wait);
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.close();
    }
    this.ws = null;
    this.open = false;
  }
}
