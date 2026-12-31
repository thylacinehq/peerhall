import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { showPaper, type PaperKind } from './paper';

const LANDING_FIRST = import.meta.env.VITE_LANDING_FIRST === '1';
/** Back to the landing page's last scene, the one this page grew out of (about/story.js reads #end). */
const FRONT = `${import.meta.env.BASE_URL}about/${LANDING_FIRST ? '' : 'index.html'}#end`;

/**
 * The frame every screen between the landing page and Home sits in: the wordmark, one column of words, and the
 * notebook page beside it (above it on a phone). The words start at the same height on every step and grow downward.
 */
export function Door({ kind = 'join', account, under, children }: { /** The next screen is drawn behind the page: only that one is read out from now on. */ under?: boolean; kind?: Exclude<PaperKind, 'go'>; account?: { email?: string; onSignOut: () => void }; children: ReactNode }) {
  useLayoutEffect(() => showPaper(kind), [kind]);
  const [out, setOut] = useState(false);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);
  return (
    <main aria-hidden={under || undefined} className="door" data-kind={kind === 'in' ? 'sign' : kind}>
      <div className="door-top">
        <a
          href={FRONT}
          aria-label="peerhall, back to the front page"
          className="door-mark"
          onClick={() => {
            try {
              if (LANDING_FIRST) sessionStorage.setItem('ph-front', '1'); // the landing page then shows / as its address
            } catch {
              /* storage blocked: the address reads /about/ */
            }
          }}
        >
          peerhall
        </a>
        {account && (
          <p className="door-who text-[13px] text-ink-3">
            {account.email && <span className="min-w-0 truncate max-sm:hidden">{account.email}&nbsp;·&nbsp;</span>}
            {/* min-h-11 and no clipping parent: the old truncating <p> cut the .hit layer down to the text. */}
            <button
              type="button"
              onClick={() => {
                setOut(true);
                account.onSignOut();
              }}
              className="hit min-h-11 shrink-0 font-semibold text-ink-2 hoverable:text-ink hoverable:underline"
            >
              {out ? 'Signing out' : 'Sign out'}
            </button>
          </p>
        )}
      </div>
      <div className="door-col">{children}</div>
    </main>
  );
}
