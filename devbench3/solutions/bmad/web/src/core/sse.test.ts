import { describe, expect, it } from 'vitest';
import { SseParser, readSse } from './sse';

describe('sse', () => {
  it('parses events across chunks', () => {
    const p = new SseParser();
    expect(p.feed('event: tool\ndata: {"name":"x"}\n')).toEqual([]);
    expect(p.feed('\r\nevent: delta\ndata: {"text":"hi"}\n\n: comment\n\n')).toEqual([
      { event: 'tool', data: '{"name":"x"}' },
      { event: 'delta', data: '{"text":"hi"}' },
    ]);
    p.feed('data: tail');
    expect(p.flush()).toEqual([{ event: 'message', data: 'tail' }]);
    expect(p.flush()).toEqual([]);
  });

  it('reads a streamed response', async () => {
    const res = new Response('event: delta\ndata: {"text":"a"}\n\nevent: done\ndata: {"message":{}}\n\n');
    const events: string[] = [];
    await readSse(res, (e) => events.push(e.event));
    expect(events).toEqual(['delta', 'done']);
  });
});
