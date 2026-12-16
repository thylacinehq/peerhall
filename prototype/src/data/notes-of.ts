import * as notesSeed from './seed-notes';
import { modulesOf, pagesOn } from './store';
import type { ID } from './types';

/**
 * Notes brought in for a subject: files, pages, and which modules have at least one. A file counts on a module when it
 * sits on that module or any of its page tags does (signed in, files sit on the subject and only the tags say where).
 */
export function notesOf(subjectId: ID) {
  const files = notesSeed.files.filter((r) => r.institutionId === notesSeed.HOME_COLLEGE && pagesOn(r, subjectId) > 0);
  const pages = files.reduce((n, r) => n + pagesOn(r, subjectId), 0);
  const byModule = new Map(modulesOf(subjectId).map((m) => [m.id, files.reduce((n, r) => n + pagesOn(r, m.id), 0)]));
  const covered = new Set([...byModule].filter(([, n]) => n > 0).map(([id]) => id));
  /** Pages of the class's notes placed on one module of this subject. */
  const pagesOnModule = (moduleId: ID) => byModule.get(moduleId) ?? 0;
  return { files, pages, covered, pagesOn: pagesOnModule };
}
