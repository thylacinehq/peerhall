/**
 * What the uploader reads about each of their removed files, one line per removal state. Kept pure so a test can
 * read every state's words.
 */
import { format } from '../../ui/datefmt';
import { RESTORE_WAIT_DAYS, restoreFrom, type Removal, type RemovalState } from '../../data/legal-rules';

export const removalWords: Record<RemovalState, (r: Removal) => string> = {
  removed: (r: Removal) => `Removed ${format(new Date(r.removedAt), 'd MMM yyyy')} after a ${r.lane === 'copyright' ? 'copyright ' : ''}report. Others cannot find it; it is kept for the record. If the report is wrong, tell us why.`,
  objected: (r: Removal) => `You objected on ${format(new Date(r.objectedAt ?? r.removedAt), 'd MMM yyyy')}. If no court order arrives by ${format(new Date(restoreFrom(r) ?? r.removedAt), 'd MMM yyyy')}, the file comes back.`,
  restorable: () => `${RESTORE_WAIT_DAYS} days have passed with no court order. We will put the file back.`,
  restored: (r: Removal) => `Back since ${format(new Date(r.restoredAt ?? r.removedAt), 'd MMM yyyy')}.`,
  kept_down: (r: Removal) => `We read your objection. On ${format(new Date(r.keptDownAt ?? r.removedAt), 'd MMM yyyy')} we decided to keep the file down. The case is closed.`,
};
