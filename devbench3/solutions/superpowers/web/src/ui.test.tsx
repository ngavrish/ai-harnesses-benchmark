import { act, renderHook } from '@testing-library/react';
import { useAction } from './ui';

describe('useAction', () => {
  it('runs actions in click order so an older response cannot win', async () => {
    const { result } = renderHook(() => useAction());
    const log: string[] = [];
    let release: () => void = () => undefined;
    const slow = new Promise<void>((r) => (release = r));
    let p1: Promise<boolean> = Promise.resolve(true);
    let p2: Promise<boolean> = Promise.resolve(true);
    act(() => {
      p1 = result.current.run(async () => {
        await slow;
        log.push('first');
      });
      p2 = result.current.run(async () => {
        log.push('second');
        throw new Error('boom');
      });
    });
    expect(log).toEqual([]);
    await act(async () => {
      release();
      await p1;
      await p2;
    });
    expect(log).toEqual(['first', 'second']);
    expect(result.current.error).toContain('boom');
  });
});
