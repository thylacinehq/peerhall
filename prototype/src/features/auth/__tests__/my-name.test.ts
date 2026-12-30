import { beforeEach, describe, expect, it, vi } from 'vitest';

// The name is kept between screens. It must never outlive the person it belongs to, or a change to it.
type S = { user: { id: string } } | null;
const h = vi.hoisted(() => ({ session: null as unknown, change: (_s: unknown) => {}, answers: [] as ((n: string) => void)[] }));
vi.mock('../../../data/api', () => ({
  auth: {
    getSession: async () => h.session,
    onChange: (cb: (s: unknown) => void) => { h.change = cb; return () => {}; },
    profileName: () => new Promise<string>((ok) => h.answers.push(ok)),
  },
}));

let m: typeof import('../useMyName');
const as = (id: string | null) => (h.session = id ? ({ user: { id } } as S) : null);
const tick = () => new Promise((r) => setTimeout(r, 0));
const load = async (answer: string, other = () => {}) => {
  const p = m.loadMyName(other);
  await tick();
  h.answers.at(-1)?.(answer);
  return p;
};

beforeEach(async () => {
  vi.resetModules();
  h.answers = [];
  m = await import('../useMyName');
});

describe('the kept name', () => {
  it('is there for the next screen, and two askers share one read', async () => {
    as('a');
    const both = Promise.all([m.loadMyName(() => {}), m.loadMyName(() => {})]);
    await tick();
    expect(h.answers).toHaveLength(1);
    h.answers[0]('Asha');
    expect(await both).toEqual(['Asha', 'Asha']);
    expect(m.lastName()).toBe('Asha');
  });

  it('goes at sign-out, and an answer still on its way is not kept', async () => {
    as('a');
    await load('Asha');
    const late = m.loadMyName(() => {});
    await tick();
    h.change(null);
    expect(m.lastName()).toBe('');
    h.answers.at(-1)!('Asha');
    await late;
    expect(m.lastName()).toBe('');
  });

  it("is never shown to the next person, even when no sign-out was heard", async () => {
    as('a');
    await load('Asha');
    as('b');
    const other = vi.fn();
    expect(await load('Binu', other)).toBe('Binu');
    expect(other).toHaveBeenCalledOnce();
    expect(m.lastName()).toBe('Binu');
  });

  it('follows a change of name, and an older answer does not undo it', async () => {
    as('a');
    await load('Asha');
    const old = m.loadMyName(() => {});
    await tick();
    m.keepMyName('Asha K');
    h.answers.at(-1)!('Asha');
    await old;
    expect(m.lastName()).toBe('Asha K');
  });
});
