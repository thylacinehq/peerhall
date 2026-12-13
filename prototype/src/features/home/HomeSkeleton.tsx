import { Skel } from '../../ui/Skeleton';

/**
 * Home's real layout as bars: greeting, context line, three stat chips, the next-step card with its ring and button,
 * then two tiles. Shown while the class or the Home chunk loads, so the page does not jump when it fills in.
 * Kept in the first download on purpose (it is the fallback for a lazy Home), so it stays this small.
 */
export function HomeSkeleton() {
  const tile = 'rounded-tile border border-rule bg-sheet p-5 lg:p-6';
  return (
    <div aria-busy="true" className="mx-auto w-full max-w-[1220px] px-4 pb-14 pt-6 lg:px-8 lg:pt-8" data-testid="home-skeleton">
      <span className="sr-only" role="status">Opening Today</span>
      <div className="grid items-end gap-5 xl:grid-cols-[1fr_auto]">
        <div>
          <Skel w="60%" h={34} r={10} />
          <Skel w="40%" h={14} className="mt-2.5" />
        </div>
        <div className="flex gap-6">
          {[0, 1, 2].map((i) => (
            <div key={i}>
              <Skel w={72} h={12} />
              <Skel w={44} h={20} className="mt-1.5" />
            </div>
          ))}
        </div>
      </div>
      <div className={`mt-6 grid gap-4 lg:grid-cols-[1fr_auto] ${tile}`}>
        <div>
          <Skel w={80} h={13} />
          <Skel w="70%" h={22} className="mt-2" />
          <Skel w="90%" h={14} className="mt-3" />
          <Skel w="60%" h={14} className="mt-1.5" />
          <Skel w={180} h={44} r={22} className="mt-4" />
        </div>
        <Skel w={40} h={40} r={20} className="max-lg:hidden" />
      </div>
      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        {[0, 1].map((i) => (
          <div key={i} className={tile}>
            <Skel w="35%" h={17} />
            <Skel w="100%" h={44} r={14} className="mt-4" />
            <Skel w="100%" h={44} r={14} className="mt-2" />
          </div>
        ))}
      </div>
    </div>
  );
}
