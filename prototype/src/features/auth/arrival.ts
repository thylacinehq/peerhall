/** Waiting for the screen the person is going to, without asking that screen to know about sign-in. */

/** Home's lead card once Home has its files, or null when the page to open has none. */
export interface Screen {
  card: HTMLElement | null;
}

/** What is on screen now: `undefined` while it is still loading. */
export function screenNow(doc: Pick<Document, 'querySelector'>): Screen | undefined {
  // The staging notice, or anything else built on Centered that asks for a press, is an end of its own.
  if (doc.querySelector('.centered button')) return { card: null };
  const home = doc.querySelector<HTMLElement>('[data-home]');
  if (home) {
    if (home.dataset.home === 'loading') return undefined;
    return { card: home.querySelector<HTMLElement>('.hero:not([aria-busy]), .rounded-tile') };
  }
  const main = doc.querySelector<HTMLElement>('#main');
  if (!main || main.querySelector('[data-testid="home-skeleton"], [aria-busy="true"]')) return undefined;
  return main.querySelector('h1, h2, [role="alert"]') ? { card: null } : undefined;
}

/** Never keep someone from a page that is there: past this, the page opens as it is. */
const GIVE_UP_MS = 10_000;
/** Home's first card can be a piece of its own (a class with no syllabus yet): how long to look for it once Home is up. */
const CARD_MS = 800;

export function screenReady(signal: AbortSignal): Promise<Screen> {
  return new Promise((done) => {
    const until = performance.now() + GIVE_UP_MS;
    let bare = 0;
    const look = () => {
      if (signal.aborted) return;
      const s = screenNow(document);
      const more = s && !s.card && document.querySelector('[data-home]') && performance.now() < (bare ||= performance.now() + CARD_MS);
      if (s && !more) return done(s);
      if (performance.now() > until) return done({ card: null });
      requestAnimationFrame(look);
    };
    look();
  });
}
