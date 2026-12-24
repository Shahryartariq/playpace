import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLocalStore } from '@/lib/storage';

/** The parts of a browser window the store uses, with a storage that can be filled up or blocked. */
function fakeWindow() {
  const data = new Map<string, string>();
  const listeners = new Set<(event: { key: string | null }) => void>();
  const state = { full: false, blocked: false };
  return {
    state,
    data,
    emit: (key: string | null) => listeners.forEach((l) => l({ key })),
    addEventListener: (_: string, l: (event: { key: string | null }) => void) => listeners.add(l),
    removeEventListener: (_: string, l: (event: { key: string | null }) => void) => listeners.delete(l),
    localStorage: {
      getItem: (key: string) => {
        if (state.blocked) throw new Error('SecurityError');
        return data.get(key) ?? null;
      },
      setItem: (key: string, value: string) => {
        if (state.full || state.blocked) throw new Error('QuotaExceededError');
        data.set(key, value);
      },
    },
  };
}

const make = () => createLocalStore<string[]>('k', [], (v) => (Array.isArray(v) ? (v as string[]) : null));

describe('createLocalStore', () => {
  let win: ReturnType<typeof fakeWindow>;
  beforeEach(() => {
    win = fakeWindow();
    vi.stubGlobal('window', win);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('saves, reads back and tells listeners', () => {
    const store = make();
    const listener = vi.fn();
    const stop = store.subscribe(listener);
    store.write(['a']);
    expect(store.read()).toEqual(['a']);
    expect(store.read()).toBe(store.read()); // the same object, or React would redraw forever
    expect(win.data.get('k')).toBe('["a"]');
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
    store.write(['b']);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('keeps new changes for this visit when storage is full', () => {
    const store = make();
    store.write(['a']);
    win.state.full = true;
    store.write(['a', 'b']);
    expect(store.read()).toEqual(['a', 'b']);
    win.state.full = false;
    store.write(['a', 'b', 'c']);
    expect(win.data.get('k')).toBe('["a","b","c"]');
    expect(store.read()).toEqual(['a', 'b', 'c']);
  });

  it('works when storage is blocked', () => {
    win.state.blocked = true;
    const store = make();
    expect(store.read()).toEqual([]);
    store.write(['a']);
    expect(store.read()).toEqual(['a']);
  });

  it('follows changes and a full clear made in another tab', () => {
    const store = make();
    const listener = vi.fn();
    store.subscribe(listener);
    store.write(['a']);
    win.data.set('k', '["z"]');
    win.emit('k');
    expect(store.read()).toEqual(['z']);
    win.emit('other');
    expect(listener).toHaveBeenCalledTimes(2);
    win.data.clear();
    win.emit(null);
    expect(listener).toHaveBeenCalledTimes(3);
    expect(store.read()).toEqual([]);
  });

  it('ignores damaged values', () => {
    win.data.set('k', '{oops');
    expect(make().read()).toEqual([]);
    win.data.set('k', '{"a":1}');
    expect(make().read()).toEqual([]);
  });
});
