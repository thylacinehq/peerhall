import { Link, useLocation } from 'react-router';

/**
 * An address the app does not know: an old link, a typo, a page that moved. Says so plainly, shows what was asked
 * for, and gives one way home plus search. Its own chunk; nobody downloads it until they need it.
 */
export function NotFoundPage() {
  const { pathname } = useLocation();
  return (
    <div className="mx-auto w-full max-w-[720px] px-4 pb-14 pt-10 lg:px-8 lg:pt-[calc(14dvh/var(--zoom))]">
      <section aria-labelledby="nf-h" className="anim-appear rounded-tile border border-rule bg-sheet p-6 lg:p-8" data-testid="not-found">
        <p className="font-mono text-[13px] font-medium text-ink-3">404</p>
        <h1 id="nf-h" className="mt-2 text-[26px] font-semibold leading-tight tracking-[-0.02em] lg:text-[30px]">
          This page isn't here
        </h1>
        <p className="mt-2 max-w-read text-[14.5px] text-ink-2">
          The link may be old, or the page has moved. Your notes and your class are where you left them.
        </p>
        <p className="mt-4 break-all rounded-card bg-sunk px-3.5 py-2.5 font-mono text-[13px] text-ink-2">{pathname}</p>
        <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
          <Link to="/today" className="btn btn-primary">
            Go to Today
          </Link>
          <Link to="/search" className="hit text-[13px] font-semibold text-ink-2 hoverable:text-ink">
            Search your notes
          </Link>
        </div>
      </section>
    </div>
  );
}
