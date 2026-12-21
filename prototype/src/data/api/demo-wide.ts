/**
 * Posts for the college or for everyone on the syllabus, in memory, under the same rule as the server
 * (supabase/migrations/20261221000100_wider_layer_items.sql): such a post reaches the wider circle only once a SECOND
 * distinct person has posted the same thing. Until then only its poster sees it, as "waiting for one more person to
 * confirm". The class layer is not here: class posts behave as before (anyone posts, duplicates merge).
 */
import type { NoticeCard } from '../../ingest/notice';
import { WIDE_CONFIRMERS, type NoticeLayer } from '../../ingest/layers';

export { WIDE_CONFIRMERS };

export interface WideItem {
  id: string;
  layer: Exclude<NoticeLayer, 'class'>;
  card: NoticeCard;
  createdBy: string;
  /** Distinct people who posted it, first poster first. */
  confirmers: string[];
}

/** Letters and digits of any script, lower-cased: enough to tell two wordings of one row apart without notice.ts. */
const norm = (t: string) => t.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
const dayOf = (c: NoticeCard) => c.due?.start.slice(0, 10) ?? '';
/** The same thing: the same row text, or the same kind, day and title. Mirrors the server's merge for wider items. */
const same = (a: NoticeCard, b: NoticeCard) =>
  norm(a.sourceText || a.title) === norm(b.sourceText || b.title) ||
  (a.kind === b.kind && dayOf(a) === dayOf(b) && a.title.trim().toLowerCase() === b.title.trim().toLowerCase());

export const isWaiting = (it: Pick<WideItem, 'confirmers'>) => it.confirmers.length < WIDE_CONFIRMERS;

export function createWideBoard() {
  let items: WideItem[] = [];
  let n = 0;
  return {
    /** Posts, or adds this person to the same post. Returns the item as it now stands. */
    post(user: string, card: NoticeCard, layer: Exclude<NoticeLayer, 'class'>): WideItem {
      const hit = items.find((it) => it.layer === layer && same(it.card, card));
      if (hit) {
        if (!hit.confirmers.includes(user)) hit.confirmers = [...hit.confirmers, user];
        return { ...hit };
      }
      const it: WideItem = { id: `wide-${++n}`, layer, card, createdBy: user, confirmers: [user] };
      items = [...items, it];
      return { ...it };
    },
    /** What this person sees: every confirmed post, and their own that still wait. */
    visibleTo(user: string): WideItem[] {
      return items.filter((it) => !isWaiting(it) || it.confirmers.includes(user)).map((it) => ({ ...it }));
    },
    reset() {
      items = [];
    },
  };
}
export type WideBoard = ReturnType<typeof createWideBoard>;
