import { afterEach, describe, expect, it, vi } from 'vitest';
import { isTopModal, openModal, tabStops } from '../modal-stack';

describe('modal stack', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('keeps the page inert until the last modal closes, whatever the order', () => {
    const root = { inert: false };
    vi.stubGlobal('document', { getElementById: (id: string) => (id === 'root' ? root : null) });
    const a = openModal();
    const b = openModal();
    expect(root.inert).toBe(true);
    expect(isTopModal(b.id)).toBe(true);
    expect(isTopModal(a.id)).toBe(false);
    a.close();
    expect(root.inert).toBe(true);
    expect(isTopModal(b.id)).toBe(true);
    b.close();
    expect(root.inert).toBe(false);
    b.close();
    expect(root.inert).toBe(false);
  });
});

describe('tabStops', () => {
  const radio = (id: string, checked = false) => ({ id, tagName: 'INPUT', type: 'radio', name: 'age', checked });
  it('counts only the checked radio of a group, or the first when none is checked', () => {
    const box = { id: 'c', tagName: 'INPUT', type: 'checkbox', name: 'ok', checked: false };
    const btn = { id: 'b', tagName: 'BUTTON' };
    expect(tabStops([radio('a1'), radio('a2'), box, btn]).map((e) => e.id)).toEqual(['a1', 'c', 'b']);
    expect(tabStops([radio('a1'), radio('a2', true), box, btn]).map((e) => e.id)).toEqual(['a2', 'c', 'b']);
  });
});
