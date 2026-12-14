import { wsUrl } from '../api';

export interface LiveHandlers {
  onChanges(cursor: number): void;
  onBilling(): void;
  onOpen?(): void;
  onClose?(): void;
}

/** Live websocket with automatic reconnect (at most once per second). */
export class LiveConnection {
  private ws: WebSocket | null = null;
  private stopped = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastAttempt = 0;
  open = false;

  constructor(
    private baseUrl: string,
    private hid: string,
    private token: string,
    private handlers: LiveHandlers,
    private minDelayMs = 1000,
  ) {}

  start(): void {
    this.stopped = false;
    this.connect();
  }

  private connect(): void {
    if (this.stopped || typeof WebSocket === 'undefined') return;
    this.lastAttempt = Date.now();
    let ws: WebSocket;
    try {
      ws = new WebSocket(
        wsUrl(this.baseUrl, `/api/households/${encodeURIComponent(this.hid)}/live?token=${encodeURIComponent(this.token)}`),
      );
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.ws = ws;
    ws.onopen = () => {
      this.open = true;
      this.handlers.onOpen?.();
    };
    ws.onmessage = (ev: MessageEvent) => {
      try {
        const msg = JSON.parse(String(ev.data));
        if (msg && msg.type === 'changes') this.handlers.onChanges(Number(msg.cursor) || 0);
        else if (msg && msg.type === 'billing') this.handlers.onBilling();
      } catch {
        /* ignore malformed */
      }
    };
    ws.onerror = () => {
      /* close follows */
    };
    ws.onclose = () => {
      const wasOpen = this.open;
      this.open = false;
      this.ws = null;
      if (wasOpen) this.handlers.onClose?.();
      this.scheduleReconnect();
    };
  }

  private scheduleReconnect(): void {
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
      try {
        this.ws.close();
      } catch {
        /* ignore */
      }
    }
    this.ws = null;
    this.open = false;
  }
}
