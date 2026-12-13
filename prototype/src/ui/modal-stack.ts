/**
 * The open modals, in order. The page behind stays inert while any is open, and only the top one answers Escape
 * and traps Tab. Each modal used to save and restore #root's inert on its own, so closing the lower of two open
 * modals made the page reachable under the upper one, and one Escape closed both.
 */
const stack: symbol[] = [];

const sync = () => {
  const root = typeof document === 'undefined' ? null : document.getElementById('root');
  if (root) root.inert = stack.length > 0;
};

/** Registers a modal; call the returned function when it closes. */
export function openModal(): { id: symbol; close: () => void } {
  const id = Symbol('modal');
  stack.push(id);
  sync();
  return {
    id,
    close: () => {
      const i = stack.indexOf(id);
      if (i >= 0) stack.splice(i, 1);
      sync();
    },
  };
}

export const isTopModal = (id: symbol) => stack[stack.length - 1] === id;

/**
 * What Tab really reaches: in a radio group with a checked radio, only that radio is in the Tab order, so the
 * unchecked ones must not count as the trap's first or last stop.
 */
export function tabStops(items: HTMLElement[]): HTMLElement[] {
  return items.filter((el) => {
    if (!(el instanceof HTMLInputElement) || el.type !== 'radio' || el.checked || !el.name) return true;
    const scope = el.form ?? el.ownerDocument;
    const group = [...scope.querySelectorAll<HTMLInputElement>('input[type="radio"]')].filter((r) => r.name === el.name);
    const checked = group.find((r) => r.checked);
    // No choice yet: the browser stops on the first radio of the group only.
    return checked ? false : group[0] === el;
  });
}
