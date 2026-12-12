/**
 * Browser storage runs out in two shapes: IndexedDB raises QuotaExceededError, and a write
 * transaction that hits the limit can instead abort with a bare AbortError. Both mean the same
 * thing to a student: there is no room on this device. Everything else is some other fault.
 */
export function isStorageFull(err: unknown): boolean {
  const name = (err as { name?: string } | null)?.name;
  const code = (err as { code?: number } | null)?.code;
  if (name === 'QuotaExceededError' || name === 'AbortError' || name === 'NS_ERROR_DOM_QUOTA_REACHED') return true;
  return code === 22 && name !== 'SyntaxError';
}

/** Ask the browser not to clear our files when it is short on space. Safe to call twice; never throws. */
export async function requestPersist(storage: Pick<StorageManager, 'persist' | 'persisted'> | undefined = typeof navigator !== 'undefined' ? navigator.storage : undefined): Promise<boolean> {
  try {
    if (!storage?.persist) return false;
    if (await storage.persisted?.()) return true;
    return await storage.persist();
  } catch {
    return false;
  }
}
