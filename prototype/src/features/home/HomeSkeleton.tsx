import { Skel } from '../../ui/Skeleton';

/**
 * Home's real layout as bars: the next-step card with its ring and button, the add bar, then the calendar. Shown while
 * the class or the Home chunk loads, so the page does not jump when it fills in.
 * Kept in the first download on purpose (it is the fallback for a lazy Home), so it stays this small.
 */
export function HomeSkeleton() {
  const tile = 'rounded-tile border border-rule bg-sheet p-5';
  return (
    <div aria-busy="true" className="w-full px-4 pb-14 pt-5 lg:p-[var(--gut)]" data-testid="home-skeleton">
      <span className="sr-only" role="status">Opening Home</span>
      <div className={`${tile} lg:p-8`}>
        <Skel w="35%" h={14} />
        <div className="mt-5 flex justify-between gap-6">
          <Skel w="55%" h={36} r={10} />
          <Skel w={56} h={56} r={28} />
        </div>
        <Skel w="70%" h={18} className="mt-3" />
        <Skel w={145} h={46} r={23} className="mt-6" />
      </div>
      <Skel h={60} r={30} className="mt-5" />
      <div className={`mt-5 grid gap-6 lg:grid-cols-2 lg:p-6 ${tile}`}>
        <Skel h={260} r={14} />
        <Skel h={260} r={14} className="max-lg:hidden" />
      </div>
    </div>
  );
}
