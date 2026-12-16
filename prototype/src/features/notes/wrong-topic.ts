/**
 * "Wrong topic?" on a shared file. The fix shows at once on this device; it is only called moved once the server has
 * taken it, so classmates and the person's other devices see it too. A move to another module has no topic to put the
 * pages on, and a refused or offline write stays on this device: the toast says so instead of "Moved".
 */
import { explain } from '../../data/api/errors';
import type { Api } from '../../data/api/types';

export type FixResult = { shared: true } | { shared: false; why: string };

type Place = NonNullable<Api['files']['placePages']>;

export async function shareFix(
  place: Place | undefined,
  fileId: string,
  pages: { from: number; to: number; nodeId: string },
  to: { topic: string } | { module: string },
): Promise<FixResult> {
  if (!place) return { shared: false, why: '' };
  if (!('topic' in to)) return { shared: false, why: 'Only a move to a topic can be shared.' };
  try {
    await place(fileId, { from: pages.from, to: pages.to }, { moduleId: pages.nodeId, topic: to.topic });
    return { shared: true };
  } catch (e) {
    return { shared: false, why: explain(e) };
  }
}

/** The toast after a fix. `server` false: the demo, where nothing is shared and "Moved" is the whole story. */
export function fixToast(r: FixResult, pages: string, to: string, server: boolean): string {
  if (r.shared || !server) return `Moved ${pages} to ${to}`;
  return `Saved on this device only. ${r.why}`.trim();
}
