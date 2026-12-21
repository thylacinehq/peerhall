import type { SupabaseClient } from '@supabase/supabase-js';
import type { NoticeCard } from '../../ingest/notice';
import { WIDE_CONFIRMERS, type NoticeLayer } from '../../ingest/layers';
import { joinMessage } from './auth';

/**
 * Class notices on the server: post_or_merge and friends (supabase/migrations/20261212100002_class_items.sql).
 * Not on the `Api` interface yet: demo mode keeps its cards in the local store, and no screen calls this
 * until the Notices screen is switched over. The server does the merging; this file only maps shapes.
 */

export type SourceKind = 'paste' | 'chat' | 'email' | 'telegram' | 'upload';

export interface ItemRow {
  id: string;
  class_id: string;
  kind: NoticeCard['kind'];
  title: string;
  subject_id: string | null;
  due: string | null;
  all_day: boolean;
  date_state: 'none' | 'inferred' | 'checked';
  seen_via: number;
  flag_count: number;
  created_at: string;
  /** Who first posted it. Null once that account is deleted. */
  created_by?: string | null;
  /** Who it is for (20261221000100). Missing on a server without that migration: the class. */
  layer?: NoticeLayer;
}

/** What the screen shows for a server item: a card-shaped view without the client-only parsing detail. */
export interface ClassItem {
  id: string;
  kind: NoticeCard['kind'];
  title: string;
  subjectId?: string;
  due?: { start: string; allDay: boolean };
  /** Only a 'checked' date may drive a notification or a countdown; 'inferred' shows as "not sure". */
  dateState: ItemRow['date_state'];
  seenVia: number;
  createdAt: string;
  /** This person has posted, merged or confirmed it. Set by the adapter, which knows who is asking. */
  seenByMe?: boolean;
  /** This person posted it (first, or the same notice again), so they may take it back. Set by the adapter. */
  postedByMe?: boolean;
  /** The first poster's display name, when the app may show it. Unset: "a classmate". */
  postedBy?: string;
  /** Wider than the class: the college, or everyone on the syllabus. Unset: the class. */
  layer?: NoticeLayer;
  /** A wider item fewer than two people have posted: only its poster sees it. */
  waiting?: boolean;
}

export function toItem(r: ItemRow): ClassItem {
  return {
    id: r.id,
    kind: r.kind,
    title: r.title,
    subjectId: r.subject_id ?? undefined,
    due: r.due ? { start: r.due, allDay: r.all_day } : undefined,
    dateState: r.date_state,
    seenVia: r.seen_via,
    createdAt: r.created_at,
    ...(r.layer && r.layer !== 'class' ? { layer: r.layer, waiting: r.seen_via < WIDE_CONFIRMERS } : {}),
  };
}

/** Arguments for post_or_merge from a parsed card. A date the student looked at is `due_checked`. */
export function postArgs(classId: string, card: NoticeCard, source: SourceKind = 'paste') {
  return {
    p_class: classId,
    p_kind: card.kind,
    p_title: card.title,
    p_text: card.sourceText.slice(0, 4000),
    p_due: card.due?.start ?? null,
    p_all_day: card.due?.allDay ?? false,
    p_due_checked: !!card.dueConfirmed,
    p_subject: card.subjectId ?? null,
    p_source_kind: source,
  };
}

/** Arguments for post_wide_item: the same notice, for the college or everyone on the syllabus. No subject (it is per class). */
export function wideArgs(classId: string, card: NoticeCard, layer: Exclude<NoticeLayer, 'class'>, source: SourceKind = 'paste') {
  const { p_subject: _subject, ...rest } = postArgs(classId, card, source);
  return { ...rest, p_layer: layer };
}

export function createNoticesApi(client: SupabaseClient) {
  const one = async (fn: string, args: Record<string, unknown>): Promise<ClassItem> => {
    const { data, error } = await client.rpc(fn, args);
    if (error) throw new Error(joinMessage(error));
    return toItem(data as ItemRow);
  };
  const none = async (fn: string, args: Record<string, unknown>) => {
    const { error } = await client.rpc(fn, args);
    if (error) throw new Error(joinMessage(error));
  };
  return {
    /** Post a notice. If the class already has it, it merges and `seenVia` goes up (once per person). */
    postOrMerge: (classId: string, card: NoticeCard, source?: SourceKind) => one('post_or_merge', postArgs(classId, card, source)),
    /** Post for a wider circle. It merges with the same post from anyone in that circle; it shows once two people posted it. */
    postWide: (classId: string, card: NoticeCard, layer: Exclude<NoticeLayer, 'class'>, source?: SourceKind) => one('post_wide_item', wideArgs(classId, card, layer, source)),
    /** "I looked at this and it is right." */
    confirm: (itemId: string) => one('confirm_item', { p_item: itemId }),
    correct: (itemId: string, fix: { title?: string; due?: string; allDay?: boolean; subjectId?: string }) =>
      one('correct_item', { p_item: itemId, p_title: fix.title ?? null, p_due: fix.due ?? null, p_all_day: fix.allDay ?? false, p_subject: fix.subjectId ?? null }),
    flag: (itemId: string, reason?: string) => none('flag_item', { p_item: itemId, p_reason: reason ?? null }),
    retract: (itemId: string) => none('retract_item', { p_item: itemId }),
  };
}
export type NoticesApi = ReturnType<typeof createNoticesApi>;
