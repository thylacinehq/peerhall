import { api } from './api';
import { useLocalFiles } from './local-files';
import { createPendingDeletes, type PendingItem } from './pending-delete';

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

export const pendingDeletes = createPendingDeletes({ storage, perform });
void useLocalFiles.getState().load().then(() => pendingDeletes.resume());
