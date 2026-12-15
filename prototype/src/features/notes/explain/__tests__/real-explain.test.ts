// The real build's Explain path (a signed-in team member, the explain-page function): what is sent, and that every
// failure ends in a plain note with Retry, never an endless "Planning the drawing".
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EXPLAIN_TIMEOUT_MS, MAX_JPEG_CHARS, OFF_TEXT, RETRYABLE, callFunction, invokeError, runExplain, withDeadline, type DocLike, type Invoke, type Outcome, type Phase } from '../explain-source';
import { runFocused } from '../lasso/ask-region';

vi.mock('../../../../data/mode', () => ({ REAL: true }));

const FILE = 'f0000000-0000-4000-8000-000000000001';
const GOOD = { state: 'ok', cached: false, explanation: 'Hello is a greeting.', steps: [{ say: 'Look at this word.', draw: [{ kind: 'circle', items: ['t0'] }] }] };

/** A one-line page. `render: false`: the page cannot be drawn (no picture). */
function fakeDoc({ render = true }: { render?: boolean } = {}): DocLike {
  return {
    async getPage() {
      return {
        rotate: 0,
        getViewport: ({ scale }: { scale: number }) => ({ width: 600 * scale, height: 800 * scale, transform: [scale, 0, 0, -scale, 0, 800 * scale] }),
        getTextContent: async () => ({ items: [{ str: 'Hello world', transform: [10, 0, 0, 10, 60, 700], width: 80, height: 10 }] }),
        ...(render ? { render: () => ({ promise: Promise.resolve() }) } : {}),
      };
    },
  };
}

/** A canvas good enough for pageJpeg in Node: toDataURL hands back `jpeg`. */
function fakeCanvas(jpeg: string) {
  const g = globalThis as { document?: unknown };
  const before = g.document;
  g.document = {
    createElement: () => ({ width: 0, height: 0, getContext: () => ({ fillRect() {}, fillStyle: '' }), toDataURL: () => `data:image/jpeg;base64,${jpeg}` }),
  };
  return () => {
    g.document = before;
  };
}

const recorder = (reply: { data: unknown; error: unknown } | (() => Promise<never>)) => {
  const calls: { body: Record<string, unknown>; signal?: AbortSignal }[] = [];
  const invoke: Invoke = async (body, signal) => {
    calls.push({ body, signal });
    return typeof reply === 'function' ? reply() : reply;
  };
  return { calls, invoke };
};

afterEach(() => {
  vi.useRealTimers();
});

describe('Explain always sends the page picture', () => {
  it('whole page: the JPEG goes with the text items, and "Looking at the picture" is shown', async () => {
    const restore = fakeCanvas('QUJD');
    try {
      const { calls, invoke } = recorder({ data: GOOD, error: null });
      const phases: Phase[] = [];
      const out = await runExplain({ doc: fakeDoc(), fileId: FILE, page: 1, invoke, onPhase: (p) => phases.push(p) });
      expect(out.state).toBe('ok');
      expect(phases).toEqual(['reading', 'looking', 'planning']);
      expect(calls[0].body.image).toEqual({ mime: 'image/jpeg', data: 'QUJD' });
      expect((calls[0].body.items as unknown[]).length).toBe(1);
    } finally {
      restore();
    }
  });

  it('a page that cannot be drawn, or a picture over the size cap, goes as text only', async () => {
    for (const [doc, jpeg] of [[fakeDoc({ render: false }), 'QUJD'], [fakeDoc(), 'A'.repeat(MAX_JPEG_CHARS + 4)]] as const) {
      const restore = fakeCanvas(jpeg);
      try {
        const { calls, invoke } = recorder({ data: GOOD, error: null });
        expect((await runExplain({ doc, fileId: FILE, page: 1, invoke, onPhase: () => {} })).state).toBe('ok');
        expect(calls[0].body.image).toBeUndefined();
        expect(calls[0].body.items).toBeTruthy();
      } finally {
        restore();
      }
    }
  });

  it('a looped part sends the picture too', async () => {
    const restore = fakeCanvas('QUJD');
    try {
      const { calls, invoke } = recorder({ data: GOOD, error: null });
      const polygon = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
      const out = await runFocused({ doc: fakeDoc(), fileId: FILE, page: 1, invoke, onPhase: () => {}, focus: { polygon, items: [], text: '', question: 'What is this?' } });
      expect(out.state).toBe('ok');
      expect(calls[0].body.image).toEqual({ mime: 'image/jpeg', data: 'QUJD' });
      expect(calls[0].body.focus).toMatchObject({ items: ['t0'] });
    } finally {
      restore();
    }
  });
});

describe('failures end in a note with Retry', () => {
  it('rate limited or overloaded is "busy"; anything else that goes wrong is "error"; both offer Retry', async () => {
    const http = (status: number) => ({ context: new Response('{}', { status }) });
    const cases: [{ data: unknown; error: unknown } | (() => Promise<never>), string][] = [
      [{ data: { state: 'busy' }, error: null }, 'busy'],
      [{ data: null, error: http(429) }, 'busy'],
      [{ data: null, error: http(503) }, 'busy'],
      [{ data: { state: 'error' }, error: null }, 'error'],
      [{ data: { state: 'something new' }, error: null }, 'error'],
      [{ data: null, error: null }, 'error'],
      [{ data: null, error: http(500) }, 'error'],
      [() => Promise.reject(new Error('offline')), 'error'],
      [{ data: { state: 'over_cap' }, error: null }, 'over_cap'],
    ];
    for (const [reply, state] of cases) {
      const { invoke } = recorder(reply);
      expect([reply, (await callFunction(invoke, {})).state]).toEqual([reply, state]);
    }
    expect(await invokeError({ context: new Response('{}', { status: 429 }) })).toBe('busy');
    expect(OFF_TEXT.busy).toBe('Busy right now. Try again in a moment.');
    expect(OFF_TEXT.error).toBe('The tutor could not answer just now.');
    expect([...RETRYABLE].sort()).toEqual(['busy', 'error']);
    for (const s of ['over_cap', 'ai_off', 'not_team', 'demo_only']) expect(RETRYABLE.has(s)).toBe(false);
  });

  it('a request that never answers ends as "error" after the time limit, and is aborted', async () => {
    vi.useFakeTimers();
    const restore = fakeCanvas('QUJD');
    try {
      const { calls, invoke } = recorder(() => new Promise<never>(() => {}));
      const phases: Phase[] = [];
      let out: Outcome | null = null;
      void withDeadline((signal) => runExplain({ doc: fakeDoc(), fileId: FILE, page: 1, invoke, signal, onPhase: (p) => phases.push(p) })).then((o) => (out = o));
      await vi.advanceTimersByTimeAsync(EXPLAIN_TIMEOUT_MS - 1);
      expect(out).toBeNull();
      expect(phases.at(-1)).toBe('planning');
      await vi.advanceTimersByTimeAsync(1);
      expect(out).toEqual({ state: 'error' });
      expect(calls[0].signal?.aborted).toBe(true);
    } finally {
      restore();
    }
  });

  it('the limit is 45 s; an answer in time wins; a stream with steps on screen is left to finish', async () => {
    expect(EXPLAIN_TIMEOUT_MS).toBe(45_000);
    vi.useFakeTimers();
    const ok: Outcome = { state: 'busy' };
    expect(await withDeadline(async () => ok, 1000)).toBe(ok);
    expect(await withDeadline(() => Promise.reject(new Error('x')), 1000)).toEqual({ state: 'error' });
    let done: Outcome | null = null;
    let finish: (o: Outcome) => void = () => {};
    const ctrl = new AbortController();
    void withDeadline(() => new Promise<Outcome>((r) => (finish = r)), 1000, ctrl, () => true).then((o) => (done = o));
    await vi.advanceTimersByTimeAsync(5000);
    expect(done).toBeNull();
    expect(ctrl.signal.aborted).toBe(false);
    finish(ok);
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toBe(ok);
  });
});
