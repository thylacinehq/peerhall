/**
 * The few words about who a notice is for, kept apart from notice.ts so the demo adapter and the server mapping (both
 * on first load) can use them without loading the notice rules.
 */

/** The circles a notice can go to: the class, the college, everyone on the syllabus (named from data, see circleLabel). */
export type NoticeLayer = 'class' | 'college' | 'ktu';

/**
 * Distinct people a college or syllabus-wide post needs before anyone but its poster sees it. The server has the same
 * number (supabase/migrations/20261221000100_wider_layer_items.sql, private.wide_confirmers).
 */
export const WIDE_CONFIRMERS = 2;

/** The reason a card made from a calendar row carries (smart-add.ts); the server is told it came from an upload. */
export const CALENDAR_ROW = 'A row of a calendar';
