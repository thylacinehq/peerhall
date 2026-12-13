import * as notesSeed from './seed-notes';
import { nodePath, within } from './store';
import type { ID } from './types';

/** Notes brought in for a subject: files, pages, and which modules have at least one. */
export function notesOf(subjectId: ID) {
  const files = notesSeed.files.filter((r) => r.institutionId === notesSeed.HOME_COLLEGE && within(subjectId, r.nodeId));
  const pages = files.reduce((n, r) => n + (r.pages ?? 1), 0);
  const covered = new Set(files.map((r) => nodePath(r.nodeId).find((x) => x.kind === 'module')?.id).filter(Boolean));
  return { files, pages, covered };
}
