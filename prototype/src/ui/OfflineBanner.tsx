import { useEffect, useRef, useState } from 'react';
import { useOnline } from '../data/net';
import { Icon } from './Icon';

/**
 * A slim bar across the top of the app while the browser reports no connection. Notes already on
 * the device keep working, so the bar says so instead of blocking anything. "Try again" re-reads
 * the browser's own answer and says plainly if it is still offline. After the connection returns
 * the bar says so for a few seconds, then goes.
 */
export function OfflineBanner() {
  const online = useOnline();
  const [back, setBack] = useState(false);
  const [still, setStill] = useState(false);
  const was = useRef(online);

  useEffect(() => {
    if (!was.current && online) {
      setBack(true);
      const t = window.setTimeout(() => setBack(false), 3000);
      was.current = online;
      return () => window.clearTimeout(t);
    }
    was.current = online;
    setStill(false);
  }, [online]);

  if (online && !back) return null;
  return (
    <div role="status" aria-live="polite" data-state={online ? 'back-online' : 'offline-banner'} className="flex shrink-0 items-center gap-2 border-b border-rule bg-sunk px-4 py-2 text-[13px] text-ink">
      <Icon name={online ? 'check' : 'offline'} size={16} className="shrink-0 text-ink-2" />
      <span className="min-w-0 flex-1">
        {online ? 'Back online.' : still ? 'Still offline. Notes on this device still open.' : 'You are offline. Notes on this device still open.'}
      </span>
      {!online && (
        <button
          type="button"
          onClick={() => setStill(!navigator.onLine)}
          className="btn btn-tertiary h-7 shrink-0 font-semibold text-ink"
        >
          Try again
        </button>
      )}
    </div>
  );
}
