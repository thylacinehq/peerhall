// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { isTopModal, openModal, tabStops } from '../modal-stack';

describe('modal stack', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="root"></div>';
  });
  it('keeps the page inert until the last modal closes, whatever the order', () => {
    const root = document.getElementById('root')!;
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
  it('counts only the checked radio of a group, or the first when none is checked', () => {
    document.body.innerHTML = `<form>
      <input type="radio" name="age" id="a1"><input type="radio" name="age" id="a2">
      <input type="checkbox" id="c"><button id="b">ok</button></form>`;
    const all = [...document.querySelectorAll<HTMLElement>('input,button')];
    expect(tabStops(all).map((e) => e.id)).toEqual(['a1', 'c', 'b']);
    (document.getElementById('a2') as HTMLInputElement).checked = true;
    expect(tabStops(all).map((e) => e.id)).toEqual(['a2', 'c', 'b']);
  });
});
