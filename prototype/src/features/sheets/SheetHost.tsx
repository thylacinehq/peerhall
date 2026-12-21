import { Suspense, lazy, useCallback } from 'react';
import { useApp } from '../../data/store';
// The sheets are big (the ask flow, the upload pipeline, the margin and kept-answer views) and open on a tap, so they load then.
const AskSheet = lazy(() => import('../ask/AskSheet').then((m) => ({ default: m.AskSheet })));
const ShareFileSheet = lazy(() => import('../legal/ShareFileSheet').then((m) => ({ default: m.ShareFileSheet })));
const MarginOrKept = lazy(() => import('./MarginSheets').then((m) => ({ default: m.MarginOrKept })));

/** Renders whichever sheet the store says is open. */
export function SheetHost() {
  const sheet = useApp((s) => s.sheet);
  const openSheet = useApp((s) => s.openSheet);
  const close = useCallback(() => openSheet(null), [openSheet]);
  if (!sheet) return null;
  if (sheet.kind === 'margin' || sheet.kind === 'kept') return <Suspense fallback={null}><MarginOrKept sheet={sheet} onClose={close} /></Suspense>;
  if (sheet.kind === 'share') return <Suspense fallback={null}><ShareFileSheet onClose={close} initialFile={sheet.file} /></Suspense>;
  return <Suspense fallback={null}><AskSheet nodeId={sheet.nodeId} draft={sheet.draft} onClose={close} /></Suspense>;
}
