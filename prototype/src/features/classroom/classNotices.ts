import { messages } from '../../data/seed';
import type { Message } from '../../data/types';
import { scoreMessages } from '../../ingest/notice-filter';

// Kept apart from ClassroomPage so the shell can count notices without loading the whole screen.

/** Who teaches what (demo). Subjects without a teacher on Peerhall yet show none. */
export const TEACHER: Record<string, string> = { cn: 'u-meera', daa: 'u-joseph', ml: 'u-anjali', ai: 'u-harish', mc: 'u-binu' };

const NOTICE_CHANNELS = new Set(['c-ann', 'c-s5b', 'c-cn', 'c-daa', 'c-cnlab']);

/**
 * Notices for the class: anything brought in from outside, plus any classmate's post that reads like a
 * notice. Who posted does not matter (not only the rep posts); what it says does. Questions and chat
 * stay in their subject channel. The same notice detector as the chat import decides.
 */
export function classNotices(): Message[] {
  const posts = messages.filter((m) => NOTICE_CHANNELS.has(m.channelId) && !m.parentId);
  const native = posts.filter((m) => m.source.kind === 'native');
  const scored = scoreMessages(
    native.map((m) => ({ at: m.at, author: m.authorId, text: m.body, attachments: [] as string[] })),
  );
  const isNotice = new Set(native.filter((_, i) => scored[i].verdict === 'likely').map((m) => m.id));
  return posts
    .filter((m) => m.source.kind !== 'native' || isNotice.has(m.id))
    .sort((a, b) => b.at.localeCompare(a.at));
}

