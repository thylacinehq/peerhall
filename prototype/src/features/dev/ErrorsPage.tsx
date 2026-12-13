import { useState } from 'react';
import { clearQueue, queued } from '../../data/telemetry-core';
import { isSupabase } from '../../data/api';

/**
 * The crash reports kept on this device. In demo they stay here; with Supabase they wait here until sent
 * (a few seconds after the page is idle), so an empty list usually means "all sent". Not linked from any menu.
 */
export function ErrorsPage() {
  const [items, setItems] = useState(() => queued());
  return (
    <main className="mx-auto w-full max-w-[720px] px-5 py-10">
      <h1 className="text-[20px] font-semibold tracking-[-0.01em] text-ink">Crash reports on this device</h1>
      <p className="mt-2 text-[14px] leading-relaxed text-ink-2">
        {isSupabase ? 'These are waiting to be sent. Nothing personal is in them.' : 'Demo mode: reports stay in this browser and are never sent.'}
      </p>
      <div className="mt-4">
        <button
          className="btn btn-secondary"
          disabled={!items.length}
          onClick={() => {
            clearQueue();
            setItems([]);
          }}
        >
          Clear
        </button>
      </div>
      {items.length === 0 ? (
        <p className="mt-6 text-[14px] text-ink-2">No reports.</p>
      ) : (
        <ul className="mt-6 space-y-3">
          {items.map((r, i) => (
            <li key={i} className="rounded-lg border border-line p-3 text-[13px] text-ink">
              <p className="font-medium">{r.message}</p>
              <p className="mt-1 text-ink-2">
                {r.source} on {r.route}, v{r.app_version}, {r.browser}, {r.occurred_at}
                {r.seen > 1 ? `, seen ${r.seen} times` : ''}
              </p>
              {r.frames.length > 0 && <p className="mt-1 font-mono text-[12px] text-ink-2">{r.frames.join('  ')}</p>}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
