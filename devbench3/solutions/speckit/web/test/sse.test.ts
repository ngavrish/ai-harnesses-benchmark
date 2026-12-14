import { describe, expect, it } from 'vitest';
import { SseParser, readSse } from '../src/sse';

describe('sse', () => {
  it('parses events across chunks', () => {
    const p = new SseParser();
    expect(p.push('event: delta\ndata: {"text":"He')).toEqual([]);
    expect(p.push('llo"}\n\n: comment\n\nevent: done\r\ndata: {}\r\n\r\n')).toEqual([
      { event: 'delta', data: '{"text":"Hello"}' },
      { event: 'done', data: '{}' },
    ]);
    expect(p.push('data: tail')).toEqual([]);
    expect(p.flush()).toEqual([{ event: 'message', data: 'tail' }]);
  });
  it('reads a streaming response', async () => {
    const enc = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      start(ctrl) {
        ctrl.enqueue(enc.encode('event: tool\ndata: {"name":"x"}\n\n'));
        ctrl.enqueue(enc.encode('event: delta\ndata: {"text":"a"}\n\n'));
        ctrl.close();
      },
    });
    const events: string[] = [];
    await readSse(new Response(stream), (e) => events.push(e.event));
    expect(events).toEqual(['tool', 'delta']);
  });
});
