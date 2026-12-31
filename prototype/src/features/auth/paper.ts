/**
 * The blank notebook page of the sign-in screens: one element outside React, so it stays the same page from the
 * landing page's last scene, through every step, to the moment it takes the place of Home's lead card.
 *
 * It is also the loading screen. Signing in writes your name on it, and the line under the name is drawn as the class
 * really loads (`drawLine` is told by whoever finished something; between two answers it creeps a little, so a wait
 * never looks stuck). Everything here moves with transform and opacity only.
 */
import './signin.css';
import type { ClassRow, Spot } from './page-hand';

/** sign: signing in. join: name, class, starting a class. in: signed in, the class is loading. go: the move to Home. */
export type PaperKind = 'sign' | 'join' | 'in' | 'go';

const EASE = 'cubic-bezier(0.5, 0, 0.15, 1)';
const OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';
const MOVE_MS = 950;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const page = () => document.documentElement;

let el: HTMLElement | null = null;
let written = '';
/** How far down the photo the words stand, in its own units (720 wide). */
let stands = 0;
/** The class being started, written under the name, and who wants to know where each answer landed. */
let classRows: ClassRow[] = [];
let tell: ((spots: Spot[]) => void) | null = null;
let line = 0;
/** When the person was let in: the waiting lines count from here. */
let since = 0;

const q = (sel: string) => el!.querySelector<HTMLElement>(sel)!;

function build(): HTMLElement {
  const e = document.createElement('div');
  e.id = 'ph-paper';
  e.setAttribute('aria-hidden', 'true');
  e.innerHTML =
    `<div class="pp-b"><div class="pp-i"><div class="pp-s"><img alt="" src="${import.meta.env.BASE_URL}about/img/blank.webp">` +
    '<svg class="pp-name" viewBox="0 0 720 1052"></svg><div class="pp-name pp-other"></div><svg class="pp-name pp-class" viewBox="0 0 720 1052"></svg>' +
    '<div class="pp-w pp-line"><svg viewBox="86 341 446 18" preserveAspectRatio="none"><path d="M91 349C170 345 262 354 352 349C420 345 476 349 526 351"/></svg></div>' +
    '</div></div></div><i class="pp-h"></i>';
  // The page changes height between steps on a phone, and with the window. The words stay in the middle of it.
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => put()).observe(e.querySelector('.pp-h')!);
  return e;
}

/** Puts the page up, or keeps the one that is there. */
export function showPaper(kind: PaperKind): void {
  page().dataset.paper = kind;
  if (kind !== 'in') since = 0;
  if (el?.isConnected) {
    // Not in a class yet: nothing is loading, so there is no line.
    if (kind !== 'in' && line) {
      line = 0;
      uncover(q('.pp-line'), shown(q('.pp-line')), 0, 200, OUT);
    }
    return;
  }
  written = '';
  classRows = [];
  tell = null;
  line = since = 0;
  el = build();
  void hand();
  document.body.append(el);
  const first = document.getElementById('ph-first');
  if (!first) {
    if (!calm()) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 250, easing: 'ease-out' });
    return;
  }
  // first.js painted the same page before the app loaded. Its words go now (ours are in the same place); its picture
  // goes when ours is ready to be drawn.
  first.querySelectorAll('[data-words]').forEach((w) => w.remove());
  const done = () => first.remove();
  void el.querySelector('img')!.decode().then(done, done);
}

/** How far a covered piece is uncovered, 0 to 1, starting from where it is now. */
function uncover(w: HTMLElement, from: number, to: number, ms: number, easing: string) {
  const at = (p: number, sign: 1 | -1) => ({ transform: `translateX(${sign * (p - 1) * 101}%)` });
  const inner = w.firstElementChild as HTMLElement;
  for (const [node, sign] of [[w, 1], [inner, -1]] as const) {
    const old = node.getAnimations();
    node.animate([at(from, sign), at(to, sign)], { duration: calm() ? 0 : ms, easing, fill: 'forwards' });
    old.forEach((a) => a.cancel());
  }
}

/** Where a piece is right now, read from the running animation. */
function shown(w: HTMLElement): number {
  const x = new DOMMatrixReadOnly(getComputedStyle(w).transform).m41;
  return Math.min(1, Math.max(0, 1 + x / (w.offsetWidth * 1.01 || 1)));
}

/** The words that go on the page for a name: "Asha's notes". Empty while there is no name. */
export const pageTitle = (name: string) => {
  const first = name.trim().split(/\s+/)[0] ?? '';
  return first ? `${first}\u2019s notes` : '';
};
/** The handwriting, fetched once the page is up. */
let pen: Promise<typeof import('./page-hand')> | null = null;
const hand = () => (pen ??= import('./page-hand'));
let writing: Promise<unknown> = Promise.resolve();

/** Writes the name with a pen. Called again while someone types theirs, it writes only the new letters. */
export function writeName(name: string): void {
  if (!el?.isConnected) return;
  const title = pageTitle(name);
  if (title === written) return;
  written = title;
  put();
}

/** Writes the class being started under the name, a row for each question. `onSpots` hears where each one is. */
export function writeClass(words: ClassRow[], onSpots: ((spots: Spot[]) => void) | null): void {
  classRows = words;
  tell = onSpots;
  put();
}

function put(): void {
  if (!el?.isConnected || page().dataset.paper === 'go') return;
  const at = el;
  const title = written;
  writing = hand().then(({ canWrite, write, writeClass: writeRows, middle, middleWithClass, ruled }) => {
    if (written !== title || !at.isConnected) return;
    const on = (classRows.length ? middleWithClass : middle)((at.querySelector<HTMLElement>('.pp-h')!.offsetHeight / (at.querySelector<HTMLElement>('.pp-s')!.offsetWidth || 1)) * 720);
    stands = ruled(on, 360);
    at.style.setProperty('--ny', stands.toFixed(1));
    at.style.setProperty('--nr', `${Math.atan((ruled(on, 560) - ruled(on, 160)) / 400).toFixed(4)}rad`);
    const ink = at.querySelector<SVGSVGElement>('svg.pp-name')!;
    const other = at.querySelector<HTMLElement>('.pp-other')!;
    const rows = at.querySelector<SVGSVGElement>('.pp-class')!;
    if (classRows.length || rows.childElementCount) tell?.(writeRows(rows, classRows, on, calm()));
    const mine = canWrite(title);
    other.textContent = mine ? '' : title;
    if (!mine) return ink.replaceChildren();
    const w = write(ink, title, on, calm());
    at.style.setProperty('--nw', String(Math.max(220, w)));
  }, () => undefined);
}

/** Something finished: the line goes to `to`, then creeps towards `next` until the next answer. */
export function drawLine(to: number, next = to): void {
  if (!el?.isConnected || to <= line) return;
  line = to;
  const box = q('.pp-line');
  uncover(box, shown(box), to, 350, OUT);
  if (next <= to || calm()) return;
  window.setTimeout(() => {
    if (line === to && el?.isConnected) uncover(box, shown(box), to + (next - to) * 0.7, 9000, 'cubic-bezier(0.1, 0.6, 0.3, 1)');
  }, 350);
}

/** The person is in: from here the wait is ours to explain. Safe to call again. */
export function letIn(): number {
  return (since ||= performance.now());
}

const wait = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

/** The name and the line are finished before the page leaves. This is the only thing a fast load waits for. */
export async function settled(): Promise<void> {
  if (!el?.isConnected || calm()) return;
  const at = el;
  const done = writing.then(() => Promise.all(at.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => undefined))));
  await Promise.race([done, wait(1200)]);
}

const LEFT = '#root nav[aria-label="Places"], #root .home-side';

/**
 * The page takes the place of `card` (Home's lead card) and the rest of Home comes in around it. Without a card (the
 * person asked for another page, or Home has none yet) the page simply gives way.
 */
export async function intoHome(card: HTMLElement | null): Promise<void> {
  if (!el?.isConnected) return;
  const door = document.querySelector<HTMLElement>('.door');
  window.scrollTo(0, 0);
  const still = calm();
  if (!card || still) {
    page().dataset.paper = 'go';
    const o = { duration: still ? 120 : 260, easing: 'ease-out', fill: 'forwards' } as const;
    // The screen comes in after the words have gone, so the two are never read through each other.
    door?.animate([{ opacity: 1 }, { opacity: 0 }], { ...o, duration: o.duration / 2 });
    document.querySelector('#root > :has(#main)')?.animate([{ opacity: 0 }, { opacity: 1 }], { ...o, delay: o.duration / 2, fill: 'backwards' });
    await el.animate([{ opacity: 1 }, { opacity: 0 }], o).finished.catch(() => undefined);
    return;
  }
  card.getAnimations().forEach((a) => a.cancel()); // its own fade-in would move it while we measure
  // Lengths inside a zoomed page (large screens) are multiplied by the zoom; what we measure already is.
  const z = parseFloat(getComputedStyle(page()).zoom) || 1;
  const a = el.getBoundingClientRect();
  const b = card.getBoundingClientRect();
  const s = b.width / a.width;
  const cut0 = -new DOMMatrixReadOnly(getComputedStyle(q('.pp-b')).transform).m42;
  const cut1 = Math.max(0, (a.height - b.height / s) / z);
  // The photo slides up as the page gets shorter, so the name stays in the middle of what is left.
  const unit = q('.pp-s').offsetWidth / 720;
  const up = written && stands ? Math.max(0, (stands - 25 - 126.2) * unit - b.height / s / z / 2) : 0;
  // Everything on Home beside the card, at whatever depth the card sits.
  const rest: Element[] = [];
  for (let n: Element | null = card; n?.parentElement && !n.matches('.home'); n = n.parentElement) rest.push(...[...n.parentElement.children].filter((c) => c !== n));
  page().dataset.paper = 'go';

  const t = { duration: MOVE_MS, easing: EASE, fill: 'both' } as const;
  const move = el.animate([{ transform: 'none' }, { transform: `translate(${(b.left - a.left) / z}px, ${(b.top - a.top) / z}px) scale(${s})` }], t);
  q('.pp-b').animate([{ transform: `translateY(${-cut0}px)` }, { transform: `translateY(${-cut1}px)` }], t);
  q('.pp-i').animate([{ transform: `translateY(${cut0}px)` }, { transform: `translateY(${cut1 - up}px)` }], t);
  door?.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(-28px)' }], { duration: 280, easing: 'ease-out', fill: 'forwards' });

  const arrive = (node: Element, from: string, delay: number) =>
    node.animate([{ opacity: 0, transform: from }, { opacity: 1, transform: 'none' }], { duration: 480, delay, easing: OUT, fill: 'backwards' });
  document.querySelectorAll(LEFT).forEach((n, i) => arrive(n, `translateX(${i ? -30 : -60}px)`, 330 + i * 60));
  document.querySelectorAll('#root nav[aria-label="Main"]').forEach((n) => arrive(n, 'translateY(60px)', 330));
  rest.forEach((n, i) => arrive(n, 'translateY(40px)', 480 + Math.min(i, 4) * 60));
  // Your name is not left lying over the card's own words.
  el.querySelectorAll('.pp-class').forEach((n) => n.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'both' }));
  el.querySelectorAll('.pp-name:not(.pp-class), .pp-w > *').forEach((n) => n.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, delay: MOVE_MS * 0.55, fill: 'both' }));
  // The card is under the page from the moment the page covers its place.
  card.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 1, delay: MOVE_MS * 0.8, fill: 'backwards' });
  const fade = el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 380, delay: MOVE_MS * 0.84, easing: 'ease-in-out', fill: 'both' });
  await Promise.all([move.finished, fade.finished]).catch(() => undefined);
}
