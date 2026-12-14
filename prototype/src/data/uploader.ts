import type { Origin } from './legal-rules';
import type { Person, Resource } from './types';

/** What the reader says instead of a name when the student may not know who shared a file. */
export const A_CLASSMATE = 'a classmate';

/**
 * May this person know who shared a file? Mirrors private.shown_uploader (migration 20261214001320): the uploader and
 * admins always; anyone else only for a file from their own class that is not a teacher's file or a past paper.
 * On the real build the server already answers (uploader_id is null when not allowed); the demo asks this.
 */
export function uploaderShown(o: { origin?: Origin | null; sameClass: boolean; mine: boolean; admin?: boolean }): boolean {
  if (o.mine || o.admin) return true;
  return o.sameClass && o.origin !== 'teacher' && o.origin !== 'past_paper';
}

/** The demo seed has no origin column: faculty uploads stand for a teacher's file, question papers for past papers. */
export function demoOrigin(f: Pick<Resource, 'kind'>, by: Pick<Person, 'role'> | undefined): Origin {
  if (f.kind === 'question-paper') return 'past_paper';
  return by?.role === 'faculty' ? 'teacher' : 'own';
}

/** The demo's answer for one seed file: same class = same college and the same cohort as the student. */
export function demoUploaderShown(f: Pick<Resource, 'kind' | 'uploaderId'>, by: Person | undefined, me: Person | undefined): boolean {
  if (!by || !me) return false;
  const sameClass = !!by.cohort && by.cohort === me.cohort && by.institutionId === me.institutionId;
  return uploaderShown({ origin: demoOrigin(f, by), sameClass, mine: by.id === me.id });
}
