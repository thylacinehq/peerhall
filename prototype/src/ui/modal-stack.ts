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
export function tabStops<T extends Pick<HTMLElement, 'tagName'>>(items: T[]): T[] {
  type Radio = { type?: string; name?: string; checked?: boolean };
  const radio = (el: T) => el.tagName === 'INPUT' && (el as unknown as Radio).type === 'radio' && !!(el as unknown as Radio).name;
  return items.filter((el) => {
    if (!radio(el)) return true;
    const me = el as unknown as Radio;
    if (me.checked) return true;
    // The group, as far as the trap can see it: every radio of that name among the items.
    const group = items.filter((x) => radio(x) && (x as unknown as Radio).name === me.name);
    // No choice yet: the browser stops on the first radio of the group only.
    return group.some((x) => (x as unknown as Radio).checked) ? false : group[0] === el;
  });
}
