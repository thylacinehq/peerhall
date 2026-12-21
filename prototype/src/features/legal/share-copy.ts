/**
 * The words of the "Who made this?" step, kept pure so tests can read them. The syllabus name comes from the data
 * (the server's university short name, or the demo seed's board code); nothing here names a university.
 */
import type { Origin, UploadShare } from '../../data/legal-rules';
import type { ShareReach } from '../../data/api/types';
import { isUnsure, type PlacedPage } from '../../placement/review';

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

/**
 * Where an upload lands, and the one quiet line under it. The student is sent to the file, never to the check screen;
 * the check link is there only when some pages are unsure. `fileId` is the local id: the check screen reads the
 * device copy, while the file opens at its server id once shared.
 */
export function afterShare(f: { id: string; serverId?: string; pages: PlacedPage[] }): { open: string; line: string; unsure: number; check: string | null } {
  const unsure = f.pages.filter(isUnsure).length;
  const topics = topicCount(f.pages);
  return {
    open: `/notes/${f.serverId ?? f.id}`,
    line: `Placed on ${topics} topic${topics === 1 ? '' : 's'}.`,
    unsure,
    check: unsure ? `/notes/${f.id}/review` : null,
  };
}

/** What the done screen says about where the file went. */
export function sentLine(share: UploadShare | undefined, r: ShareReach | null, onServer: boolean): string {
  if (!onServer) return '';
  return share === 'ktu' ? `${wideLabel(r)} can find it now, and a copy stays on this device.` : 'Your class can see it now, and a copy stays on this device.';
}

/**
 * The share sheet's line when the pages look like a subject from another stage. No stage code: "S5" is one
 * university's shorthand, and the scheme's own word is not in the data here.
 */
export const stageLine = (subject: string) => `This looks like ${subject}, from another term. Keep it?`;
