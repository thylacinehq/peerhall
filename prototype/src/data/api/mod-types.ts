/**
 * The moderator console's slice of the data seam. Kept in its own file (and its own lazy chunk) so the first
 * load does not pay for it. Two adapters: demo-mod.ts (seed cases, in memory) and supabase-mod.ts.
 *
 * Privacy: `queue()` returns no message text. A case's text arrives only from `open()`, and every `open()` is
 * written to the audit log, so a moderator sees what they open and nothing else.
 */
export type CaseKind = 'chat' | 'takedown' | 'item' | 'file';
export type ModAction = 'allow' | 'remove' | 'remove_strike' | 'mute_24h' | 'suspend' | 'dismiss';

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
}

export interface ModApi {
  /** Whether this session may use the console. */
  access(): Promise<boolean>;
  queue(): Promise<CaseSummary[]>;
  /** Opens a case and writes a 'view' row to the audit log. */
  open(kind: CaseKind, ref: string): Promise<CaseDetail>;
  /** `suspend` needs a note. Every action is written to the audit log. */
  act(kind: CaseKind, ref: string, action: ModAction, note?: string): Promise<void>;
}
