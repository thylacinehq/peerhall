/** What a signed-in device does to catch up with the server. Loaded on demand and only with a backend. */
import { restoreUnsent, retryCards, pullNotices, startNoticePolling, startNoticeSync } from '../../features/classroom/notice-sync';
import { pullProgress, startProgressSync } from '../../features/practice/progress-sync';
import { retryUnsent } from '../../features/notes/publish';

export async function catchUp(): Promise<void> {
  startNoticeSync();
  startNoticePolling();
  startProgressSync();
  // Each part is independent: a person with no class yet, or a dropped connection, must not stop the rest.
  await Promise.allSettled([restoreUnsent().catch(() => {}).then(pullNotices).then(retryCards), pullProgress(), retryUnsent()]);
}
