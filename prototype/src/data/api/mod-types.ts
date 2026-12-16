import type { Lane } from '../legal-rules';
/**
 * The moderator console's slice of the data seam. Kept in its own file (and its own lazy chunk) so the first
 * load does not pay for it. Two adapters: demo-mod.ts (seed cases, in memory) and supabase-mod.ts.
 *
 * Privacy: `queue()` returns no message text. A case's text arrives only from `open()`, and every `open()` is
 * written to the audit log, so a moderator sees what they open and nothing else.
 */
/** 'objection': an uploader objected to a removal; after 21 days without a court order the file may come back. */
export type CaseKind = 'chat' | 'takedown' | 'item' | 'file' | 'objection';
/**
 * 'hide' (a takedown: hide the file while it is checked), 'restore' and 'keep_down' (an objection: put the file back,
 * or close the case with the file still down, for example after a court order) are their own steps.
 */
export type ModAction = 'allow' | 'remove' | 'remove_strike' | 'mute_24h' | 'suspend' | 'dismiss' | 'hide' | 'restore' | 'keep_down';
/** A takedown's lane: how long the law gives to act (migrations 20261214001200, 20261214001310). */
export type { Lane };

export interface CaseSummary {
  kind: CaseKind;
  ref: string;
  /** 1 low, 3 high. */
  severity: 1 | 2 | 3;
  /** The legal deadline, for a takedown. Absent for everything else. */
  dueAt?: string;
  createdAt: string;
  /** What the case is about, without message text: a file title, a notice title. */
  label?: string;
  reasons: string[];
  reportCount: number;
  /** The AI check's category, when it held the message. */
  category?: string;
  source?: string;
  /** The AI check's own verdict on a held case ('unsure', ...), when an AI looked at it. A keyword hold has none. */
  aiVerdict?: string;
  /** A takedown's lane. */
  lane?: Lane;
  /** When the file under a takedown was hidden (by the urgent lane, or a moderator). */
  hiddenAt?: string;
  /** An objection: the first day the file may be restored. */
  restoreFrom?: string;
}

export interface AccountHistory {
  name: string;
  suspended: boolean;
  mutedUntil?: string;
  strikes30d: number;
  strikes: { reason: string; at: string }[];
  actions: { action: string; kind: CaseKind; note?: string; at: string }[];
}

export interface CaseDetail {
  kind: CaseKind;
  ref: string;
  /** The message, notice or file title: only what is needed to decide. */
  body?: string;
  title?: string;
  /** For a chat case: up to four messages before it. Nothing after, nothing from elsewhere. */
  context: { who: 'author' | 'other'; body: string; at: string }[];
  /** What reporters said. Never who they are. */
  reports: { reason: string; details?: string }[];
  reportCount: number;
  category?: string;
  dueAt?: string;
  requester?: string;
  account?: AccountHistory;
  /** Takedown: its lane, act-by time, hidden time, status, how it came in and what it names. */
  lane?: Lane;
  hideDueAt?: string;
  hiddenAt?: string;
  status?: string;
  channel?: 'account' | 'public';
  target?: string;
  hasFile?: boolean;
  /** Chat: why it is in the queue ('report', 'hold' = a check held it, 'strikes') and the message state. */
  source?: string;
  /** The AI check's verdict, when an AI looked at the case. Absent for a keyword hold. */
  aiVerdict?: string;
  state?: string;
  /** Notice: whether flags hid it; and its kind (exam, assignment...). File: its kind. */
  hidden?: boolean;
  itemKind?: string;
  fileKind?: string;
  /** Objection: when the file was removed and the first day it may come back. */
  removedAt?: string;
  restoreFrom?: string;
}

export interface ModApi {
  /** Whether this session may use the console. */
  access(): Promise<boolean>;
  queue(): Promise<CaseSummary[]>;
  /** Opens a case and writes a 'view' row to the audit log. */
  open(kind: CaseKind, ref: string): Promise<CaseDetail>;
  /** `suspend` and `keep_down` need a note. Every action is written to the audit log. */
  act(kind: CaseKind, ref: string, action: ModAction, note?: string): Promise<void>;
}
