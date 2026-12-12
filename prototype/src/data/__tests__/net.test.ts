import { describe, expect, it, vi } from 'vitest';
import { createOnlineStore } from '../net';

describe('online store', () => {
  it('reads the browser state and notifies on online and offline events', () => {
    const target = new EventTarget();
    let on = true;
    const store = createOnlineStore(target, () => on);
    const seen: boolean[] = [];
    const off = store.subscribe(() => seen.push(store.get()));

    on = false;
    target.dispatchEvent(new Event('offline'));
    on = true;
    target.dispatchEvent(new Event('online'));
    expect(seen).toEqual([false, true]);

    off();
    on = false;
    target.dispatchEvent(new Event('offline'));
    expect(seen).toHaveLength(2);
  });

  it('subscribe returns a working unsubscribe', () => {
    const target = new EventTarget();
    const cb = vi.fn();
    const off = createOnlineStore(target, () => true).subscribe(cb);
    off();
    target.dispatchEvent(new Event('online'));
    expect(cb).not.toHaveBeenCalled();
  });
});
