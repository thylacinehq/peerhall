/**
 * The welcome page's self-playing example: a query types itself, results arrive one by one, then the
 * next query plays. Pure timeline: `frameAt(ms)` says what is on screen, so it can be tested without a clock.
 * Everything here is made up; no real people or colleges. Real visitors see it, so it stays scope-neutral: no
 * university, no exam name, no fixed date (any of those would be false for most visitors). The card says "Sample".
 */

export type Rung = 'class' | 'college' | 'syllabus';
export const RUNGS: { id: Rung; label: string }[] = [
  { id: 'class', label: 'Your class' },
  { id: 'college', label: 'Your college' },
  { id: 'syllabus', label: 'Same syllabus' },
];

export interface DemoResult {
  kind: 'Notes' | 'Paper' | 'Notice' | 'Slides';
  title: string;
  path: string;
  source: string;
  rung: Rung;
  /** A small chip beside the row. */
  chip?: string;
}
export interface DemoScene {
  query: string;
  results: DemoResult[];
}

export const SCENES: DemoScene[] = [
  {
    query: 'dijkstra',
    results: [
      { kind: 'Notes', title: 'Dijkstra, pages 4 to 9', path: 'Module 3 · Shortest paths', source: "from Fathima's notes", rung: 'class' },
      { kind: 'Paper', title: 'Past paper, Q7 (b)', path: 'Module 3 · Shortest paths', source: 'past paper', rung: 'class' },
      { kind: 'Notice', title: 'Algorithms test covers Module 3', path: 'Posted by a classmate', source: '', rung: 'class' },
    ],
  },
  {
    query: 'routing table',
    results: [
      { kind: 'Notes', title: 'Distance vector routing, pages 27 to 38', path: 'Module 2 · Routing', source: "from Meera's slides", rung: 'class' },
      { kind: 'Notes', title: 'Routing tables worked example', path: 'Module 2 · Routing', source: 'from the college group', rung: 'college' },
      { kind: 'Paper', title: 'Past paper, Q4 (a)', path: 'Module 2 · Routing', source: 'past paper, another college', rung: 'syllabus' },
    ],
  },
];

export const TIMING = { lead: 500, perChar: 85, beforeResults: 450, perResult: 520, hold: 3600, fade: 350 };

export interface Frame {
  scene: number;
  typed: number;
  /** Results on screen. */
  shown: number;
  /** Index of the widest rung reached so far; -1 before the first result. */
  rung: number;
  /** True in the last stretch of a scene, when it dims before the next. */
  leaving: boolean;
}

export function sceneLength(s: DemoScene): number {
  const t = TIMING;
  return t.lead + s.query.length * t.perChar + t.beforeResults + s.results.length * t.perResult + t.hold + t.fade;
}
export const LOOP_MS = SCENES.reduce((n, s) => n + sceneLength(s), 0);

/** The finished first scene: what to show when nothing may move. */
export const STATIC_FRAME: Frame = {
  scene: 0,
  typed: SCENES[0].query.length,
  shown: SCENES[0].results.length,
  rung: 0,
  leaving: false,
};

/** The moment scene 0 is fully on screen. The demo starts its clock here, so the first paint is a filled frame. */
export const FILLED_AT = TIMING.lead + SCENES[0].query.length * TIMING.perChar + TIMING.beforeResults + (SCENES[0].results.length - 1) * TIMING.perResult;

export function rungIndex(r: Rung): number {
  return RUNGS.findIndex((x) => x.id === r);
}

export function frameAt(ms: number): Frame {
  const t = TIMING;
  let at = ((ms % LOOP_MS) + LOOP_MS) % LOOP_MS;
  for (let i = 0; i < SCENES.length; i++) {
    const s = SCENES[i];
    const len = sceneLength(s);
    if (at >= len) {
      at -= len;
      continue;
    }
    const typed = Math.max(0, Math.min(s.query.length, Math.floor((at - t.lead) / t.perChar) + (at >= t.lead ? 1 : 0)));
    const resultsAt = t.lead + s.query.length * t.perChar + t.beforeResults;
    const shown = at < resultsAt ? 0 : Math.min(s.results.length, Math.floor((at - resultsAt) / t.perResult) + 1);
    const rung = shown === 0 ? -1 : Math.max(...s.results.slice(0, shown).map((r) => rungIndex(r.rung)));
    return { scene: i, typed, shown, rung, leaving: at >= len - t.fade };
  }
  return STATIC_FRAME;
}

/**
 * Where the clock should sit while the demo is paused: on the current scene's filled frame. Pausing used to
 * freeze whatever was showing, often an empty search box with blank rows. A moment that is already filled stays.
 */
export function holdAt(ms: number): number {
  const t = TIMING;
  const base = Math.floor(ms / LOOP_MS) * LOOP_MS;
  const at = ms - base;
  let start = 0;
  for (const s of SCENES) {
    const len = sceneLength(s);
    if (at < start + len) {
      const filled = start + t.lead + s.query.length * t.perChar + t.beforeResults + (s.results.length - 1) * t.perResult;
      return at < filled || at >= start + len - t.fade ? base + filled : ms;
    }
    start += len;
  }
  return ms;
}
