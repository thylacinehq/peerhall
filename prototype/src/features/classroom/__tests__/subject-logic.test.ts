import { expect, it } from 'vitest';
import type { KNode, ModuleState, Progress } from '../../../data/types';
import { leadModule, rightPct, shakiestFirst } from '../subject-logic';

const mods = ['1', '2', '3'].map((id): KNode => ({ id, kind: 'module', name: id, parentId: 's' }));
const p = (nodeId: string, state: ModuleState, right: number, wrong: number): Progress => ({ nodeId, state, right, wrong });

it('shows no percentage before the first answer', () => {
  expect(rightPct(undefined)).toBeUndefined();
  expect(rightPct(p('1', 'untouched', 0, 0))).toBeUndefined();
  expect(rightPct(p('1', 'shaky', 0, 2))).toBe(0);
});
it('orders by right answers, with unpractised modules after in syllabus order', () => {
  expect(shakiestFirst(mods, { 3: p('3', 'shaky', 1, 3), 2: p('2', 'solid', 9, 1) }).map((m) => m.id)).toEqual(['3', '2', '1']);
  expect(shakiestFirst(mods, {}).map((m) => m.id)).toEqual(['1', '2', '3']);
});
it('leads with a shaky module, in the exam first, then due, then the exam, then the first', () => {
  const shaky = { 1: p('1', 'shaky', 1, 9), 2: p('2', 'shaky', 5, 5) };
  expect(leadModule(mods, shaky, ['2'])).toMatchObject({ mod: { id: '2' }, why: 'shaky' });
  expect(leadModule(mods, { 3: p('3', 'due', 5, 1) }, [])).toMatchObject({ mod: { id: '3' }, why: 'due' });
  expect(leadModule(mods, {}, ['2'])).toMatchObject({ mod: { id: '2' }, why: 'exam' });
  expect(leadModule(mods, {}, [])).toMatchObject({ mod: { id: '1' }, why: 'start' });
  expect(leadModule([], {}, [])).toBeUndefined();
});
