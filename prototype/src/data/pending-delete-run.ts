import { api } from './api';
import { useLocalFiles } from './local-files';
import { UNDO_MS, createPendingDeletes, type PendingItem } from './pending-delete';

/** The app's one queue. Loaded with the Notes screens, or by itself at boot when an earlier visit left a delete behind. */
const storage = (() => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
})();

async function perform(it: PendingItem) {
  // Server first: if it fails the device copy stays, and the whole delete is tried again on the next load.
  if (it.serverId) await api.files.remove(it.serverId);
  if (it.localId) await useLocalFiles.getState().remove(it.localId, { skipServer: true });
}

// The undo toast ends the window (commit) when it runs out; its clock pauses while hovered, so the timer here is a
// backstop for a toast that never finished (a closed tab is handled by resume on the next load).
export const pendingDeletes = createPendingDeletes({ storage, perform, windowMs: 10 * UNDO_MS });
void useLocalFiles.getState().load().then(() => pendingDeletes.resume());
