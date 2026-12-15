/**
 * The step's clock: ms of drawing time, advanced by the one frame loop. Speed scales it; skip jumps it to the end; a
 * gate holds it at zero until the voice starts. A frame never advances more than 64 ms, so a hidden tab, a slow
 * device or a debugger pause does not jump the pen. Pure, for tests (time comes in as an argument).
 */
export const SPEEDS = [0.75, 1, 1.5, 2] as const;
export type Speed = (typeof SPEEDS)[number];

export class Clock {
  t = 0;
  end = 0;
  speed: number = 1;
  /** False while waiting (for the voice to begin). */
  open = true;
  private last: number | null = null;

  reset(end: number) {
    this.t = 0;
    this.end = end;
    this.last = null;
  }

  /** A new step: from the top, or (reduced motion) already finished. */
  start(end: number, still: boolean) {
    this.reset(end);
    if (still) this.skip();
  }

  /** Advance to wall time `now` (ms). Returns the drawing time. */
  tick(now: number): number {
    const dt = this.last === null ? 0 : Math.min(64, Math.max(0, now - this.last));
    this.last = now;
    if (this.open) this.t += dt * this.speed;
    return this.t;
  }

  /** Forget the last frame time (the tab was hidden): the next tick starts from there. */
  pause() {
    this.last = null;
  }

  /** Jump to the end of the drawing. */
  skip() {
    this.open = true;
    this.t = Math.max(this.t, this.end);
  }

  get drawing() {
    return this.t < this.end;
  }
}

const KEY = 'peerhall.explain.v1';
export interface Prefs {
  speed: Speed;
  voice: boolean;
}
export function readPrefs(): Prefs {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Prefs>;
    return { speed: (SPEEDS as readonly number[]).includes(o.speed as number) ? (o.speed as Speed) : 1, voice: o.voice === true };
  } catch {
    return { speed: 1, voice: false };
  }
}
export function writePrefs(p: Prefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* private mode: the choice lasts this visit */
  }
}
