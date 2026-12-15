/**
 * The words of the "Who made this?" step, kept pure so tests can read them. The syllabus name comes from the data
 * (the server's university short name, or the demo seed's board code); nothing here names a university.
 */
import type { Origin, UploadShare } from '../../data/legal-rules';
import type { ShareReach } from '../../data/api/types';
import { stageCode } from '../../data/stage';

/** "Everyone on KTU", or a plain fallback when the name is not known. */
export const wideLabel = (r: ShareReach | null) => (r?.label ? `Everyone on ${r.label}` : 'Everyone on your syllabus');

/** Who can find the file, with a count when one is known. */
export function reachLine(share: UploadShare, r: ShareReach | null): string {
  if (share === 'ktu') {
    const n = r?.syllabusStudents;
    const on = r?.label || 'your syllabus';
    return n && n > 1 ? `${n.toLocaleString()} students on ${on} can find this.` : `Everyone on ${on} who signs in can find this.`;
  }
  const m = r?.classMembers;
  return m && m > 1 ? `Only your class can find this: ${m} people.` : 'Only your class can find this.';
}

/** The one extra line an answer needs, or null. */
export function originNote(o: Origin): string | null {
  if (o === 'teacher') return 'Your teacher gets the credit, not you. A teacher can ask us to remove it.';
  if (o === 'book') return "Pages from a book or a website stay in your class. They can't be shared wider.";
  return null;
}

/** "Placed on 7 topics", from the pages the placement put somewhere. */
export function topicCount(pages: { module?: string | null; topic?: string | null }[]): number {
  return new Set(pages.filter((p) => p.module && p.topic).map((p) => `${p.module}/${p.topic}`)).size;
}

/** What the done screen says about where the file went. */
export function sentLine(share: UploadShare | undefined, r: ShareReach | null, onServer: boolean): string {
  if (!onServer) return '';
  return share === 'ktu' ? `${wideLabel(r)} can find it now, and a copy stays on this device.` : 'Your class can see it now, and a copy stays on this device.';
}

/** The share sheet's line when the pages look like a subject from another stage: "This looks like S5 Machine Learning. Keep it?" */
export const stageLine = (stage: number, subject: string) => `This looks like ${stageCode(stage)} ${subject}. Keep it?`;
