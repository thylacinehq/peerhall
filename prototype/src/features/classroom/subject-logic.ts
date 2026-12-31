import type { ID, KNode, ModuleState, Progress } from '../../data/types';

/** Right answers out of all, 0 to 100. Undefined before the first one, so nothing is drawn as "0%" that was never tried. */
export function rightPct(p: Progress | undefined): number | undefined {
  const n = p ? p.right + p.wrong : 0;
  return p && n ? Math.round((p.right / n) * 100) : undefined;
}

/** Shakiest first: fewest right answers on top. Modules not practised yet follow in syllabus order. */
export function shakiestFirst(mods: KNode[], progress: Record<ID, Progress>): KNode[] {
  return [...mods].sort((a, b) => (rightPct(progress[a.id]) ?? 101) - (rightPct(progress[b.id]) ?? 101));
}

export type LeadWhy = 'shaky' | 'due' | 'exam' | 'start';

/** The module the page opens with: a shaky one (in the exam first), one due for review, the exam's next one, else the first. */
export function leadModule(mods: KNode[], progress: Record<ID, Progress>, portion: ID[]): { mod: KNode; why: LeadWhy } | undefined {
  const order = shakiestFirst(mods, progress);
  const at = (s: ModuleState) => order.filter((m) => (progress[m.id]?.state ?? 'untouched') === s);
  const first = (xs: KNode[]) => xs.find((m) => portion.includes(m.id)) ?? xs[0];
  const shaky = first(at('shaky'));
  if (shaky) return { mod: shaky, why: 'shaky' };
  const due = first(at('due'));
  if (due) return { mod: due, why: 'due' };
  const exam = at('untouched').find((m) => portion.includes(m.id));
  if (exam) return { mod: exam, why: 'exam' };
  return mods[0] && { mod: mods[0], why: 'start' };
}
