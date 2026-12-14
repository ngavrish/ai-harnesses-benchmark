/** Minimal Server-Sent Events parser for fetch streams. */
export interface SseEvent {
  event: string;
  data: string;
}

export class SseParser {
  private buf = '';
  push(chunk: string): SseEvent[] {
    this.buf += chunk.replace(/\r\n?/g, '\n');
    const out: SseEvent[] = [];
    let idx: number;
    while ((idx = this.buf.indexOf('\n\n')) >= 0) {
      const block = this.buf.slice(0, idx);
      this.buf = this.buf.slice(idx + 2);
      const ev = parseBlock(block);
      if (ev) out.push(ev);
    }
    return out;
  }
  flush(): SseEvent[] {
    const rest = this.buf;
    this.buf = '';
    const ev = rest.trim() ? parseBlock(rest) : null;
    return ev ? [ev] : [];
  }
}

function parseBlock(block: string): SseEvent | null {
  let event = 'message';
  const data: string[] = [];
  for (const line of block.split('\n')) {
    if (!line || line.startsWith(':')) continue;
    const i = line.indexOf(':');
    const field = i >= 0 ? line.slice(0, i) : line;
    let value = i >= 0 ? line.slice(i + 1) : '';
    if (value.startsWith(' ')) value = value.slice(1);
    if (field === 'event') event = value;
    else if (field === 'data') data.push(value);
  }
  if (data.length === 0 && event === 'message') return null;
  return { event, data: data.join('\n') };
}

/** Read a Response body as SSE, invoking onEvent for each event. */
export async function readSse(res: Response, onEvent: (e: SseEvent) => void): Promise<void> {
  const parser = new SseParser();
  const body = res.body;
  if (!body || typeof body.getReader !== 'function') {
    const text = await res.text();
    for (const e of parser.push(text)) onEvent(e);
    for (const e of parser.flush()) onEvent(e);
    return;
  }
  const reader = body.getReader();
  const decoder = new TextDecoder();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    for (const e of parser.push(decoder.decode(value, { stream: true }))) onEvent(e);
  }
  for (const e of parser.push(decoder.decode())) onEvent(e);
  for (const e of parser.flush()) onEvent(e);
}
