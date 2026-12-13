import type { NoticeCard } from './notice.ts';
import type { ResolvedDate } from './dates.ts';

const day = (r: ResolvedDate) => r.start.slice(0, 10);

/** Same normalised text, or same kind + subject + due day, is the same notice seen by more people. */
export function dedupeCards(cards: NoticeCard[]): NoticeCard[] {
  const parent = cards.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const seen = new Map<string, number>();
  const link = (key: string, i: number) => {
    const j = seen.get(key);
    if (j === undefined) seen.set(key, i);
    else parent[find(i)] = find(j);
  };
  cards.forEach((c, i) => {
    link(`h:${c.id}`, i);
    if (c.due && c.kind !== 'other') link(`k:${c.kind}|${c.subjectId ?? ''}|${day(c.due)}`, i);
  });
  const groups = new Map<number, NoticeCard[]>();
  cards.forEach((c, i) => {
    const r = find(i);
    groups.set(r, [...(groups.get(r) ?? []), c]);
  });
  const rank = (c: NoticeCard) => (c.dueConfirmed ? 4 : 0) + (c.confidence === 'sure' ? 2 : 0) + (c.due ? 1 : 0);
  return [...groups.values()].map((g) => {
    const best = g.reduce((a, b) => (rank(b) > rank(a) ? b : a), g[0]);
    // Count people, not messages: the same person posting twice is one. Cards with no known author
    // (pasted notices) cannot be matched, so each counts by its own seenVia.
    const people = new Set<string>();
    let anonymous = 0;
    for (const c of g) {
      const who = c.seenBy ?? (c.from?.author ? [c.from.author.trim().toLowerCase()] : []);
      if (who.length) who.forEach((w) => people.add(w));
      else anonymous += c.seenVia ?? 1;
    }
    return { ...best, seenVia: people.size + anonymous, seenBy: people.size ? [...people] : undefined };
  });
}
