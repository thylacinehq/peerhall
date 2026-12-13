import type { Api, Classmate, GroupInvite } from './types';
import { settled } from './types';
import type { NoticeCard } from '../../ingest/notice';

/**
 * Demo versions of the group and notice-confirmation reads. Nothing here leaves the browser; the invite
 * list lives for the visit. The real ones are `my_group_invites`, `accept_group_invite`, `add_to_group`
 * and `item_confirmers` (supabase/migrations).
 */

const titleCase = (s: string) => s.replace(/\b\p{L}/gu, (c) => c.toUpperCase());

/** Names behind a card, from `seenBy`. Anyone the card cannot name is "A classmate", so the list adds up to `seenVia`. */
export function confirmersOf(card: NoticeCard | undefined): Awaited<ReturnType<Api['notices']['confirmers']>> {
  if (!card) return [];
  const named = (card.seenBy ?? (card.from?.author ? [card.from.author] : [])).map((n) => ({ name: titleCase(n.trim()), counts: true, newMember: false }));
  const rest = Math.max(0, (card.seenVia ?? 1) - named.length);
  return [...named, ...Array.from({ length: rest }, () => ({ name: 'A classmate', counts: true, newMember: false }))];
}

export function createDemoGroups(
  classmates: Classmate[],
  initial: GroupInvite[],
): Pick<Api, 'groups'> {
  let invites = [...initial];
  const members = new Map<string, Set<string>>();
  return {
    groups: {
      invites: () => settled([...invites]),
      accept: async (id) => void (invites = invites.filter((i) => i.id !== id)),
      decline: async (id) => void (invites = invites.filter((i) => i.id !== id)),
      classmates: async (conversationId) => classmates.filter((c) => !conversationId || !members.get(conversationId)?.has(c.id)),
      add: async (id, userId) => {
        if (!classmates.some((c) => c.id === userId)) throw new Error('No such person in your class.');
        members.set(id, (members.get(id) ?? new Set()).add(userId));
        return 'added';
      },
    },
  };
}
