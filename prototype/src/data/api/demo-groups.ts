import type { Api, Classmate, GroupInvite } from './types';
import { settled } from './types';
import type { NoticeCard } from '../../ingest/notice';
import { ME, people } from '../seed';

/**
 * Demo versions of the group and notice-confirmation reads. Nothing here leaves the browser; the invite
 * list lives for the visit. The real ones are `my_group_invites`, `accept_group_invite`, `add_to_group`
 * and `item_confirmers` (supabase/migrations).
 */

const titleCase = (s: string) => s.replace(/\b\p{L}/gu, (c) => c.toUpperCase());

/** Names behind a card, from `seenBy`. Anyone the card cannot name is "A classmate", so the list adds up to `seenVia`. */
export function confirmersOf(card: NoticeCard | undefined, classmates: string[] = []): Awaited<ReturnType<Api['notices']['confirmers']>> {
  if (!card) return [];
  const known = (card.seenBy ?? (card.from?.author ? [card.from.author] : [])).map((n) => titleCase(n.trim()));
  // People the card cannot name are drawn from the class, in order, so the same notice always shows the same names.
  const pool = classmates.filter((n) => !known.some((k) => k.toLowerCase() === n.toLowerCase()));
  const rest = Math.max(0, (card.seenVia ?? 1) - known.length);
  const names = [...known, ...Array.from({ length: rest }, (_, i) => pool[i] ?? 'A classmate')];
  // A classmate who can be messaged straight from the list carries their id (the real server never sends one here).
  const byName = new Map(people.map((p) => [p.name.toLowerCase(), p]));
  const myCohort = people.find((p) => p.id === ME)?.cohort;
  return names.map((name) => {
    const p = byName.get(name.toLowerCase());
    const id = p && p.id !== ME && p.cohort && p.cohort === myCohort ? p.id : undefined;
    return { name, id, counts: true, newMember: false };
  });
}

export function createDemoGroups(
  classmates: Classmate[],
  initial: GroupInvite[],
  /** Called when an invite leaves the list, with the group when it was accepted. */
  onAnswer: (joined?: GroupInvite) => Promise<void> | void = () => {},
): Pick<Api, 'groups'> {
  let invites = [...initial];
  const members = new Map<string, Set<string>>();
  return {
    groups: {
      invites: () => settled([...invites]),
      accept: async (id) => {
        const joined = invites.find((i) => i.id === id);
        invites = invites.filter((i) => i.id !== id);
        await onAnswer(joined);
      },
      decline: async (id) => {
        invites = invites.filter((i) => i.id !== id);
        await onAnswer();
      },
      classmates: async (conversationId) => classmates.filter((c) => !conversationId || !members.get(conversationId)?.has(c.id)),
      add: async (id, userId) => {
        if (!classmates.some((c) => c.id === userId)) throw new Error('No such person in your class.');
        members.set(id, (members.get(id) ?? new Set()).add(userId));
        return 'added';
      },
    },
  };
}
