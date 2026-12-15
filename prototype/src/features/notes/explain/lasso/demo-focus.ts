/**
 * The demo's answers to a loop (no backend): hand-written for two parts of the bundled sample "Greedy method notes",
 * page 4, against that page's real item ids (see demo-script.ts): the relaxation if-line (t21) and the first graph
 * (t8..t18: s-a 4, s-b 1, b-a 2, a-c 1, b-c 5, c-t 3). Any other loop in the demo gets "Live answers need the AI
 * connection". The four suggested questions each get their own short answer; typed text gets the plain explanation.
 * The marks go through the same cleaner as a live answer, scoped to the loop.
 */
import type { Explanation, Step } from '../explain-core';
import { DEMO_FILE, DEMO_PAGE } from '../demo-script';

export const CHIPS = ['Explain this', 'Why?', 'Example', 'Simpler'] as const;
export type Chip = (typeof CHIPS)[number];

type Region = { ids: ReadonlySet<string>; key: string; answers: Record<Chip, string>; steps: Step[] };

const RELAX: Region = {
  key: 'relax',
  ids: new Set(['t21']),
  answers: {
    'Explain this':
      'This line is relaxation. For an edge from u to v it asks: is reaching v through u cheaper than the best distance v has now? If yes, dist[v] drops to that cheaper total. Dijkstra runs this check on every edge out of the vertex it just settled.',
    'Why?':
      'Because the best way to v might pass through u. dist[v] is only the best found so far; each time a vertex u is settled its edges may offer something cheaper, and this line is where that gets noticed and kept.',
    Example:
      'Say dist[u] is 3, the edge from u to v weighs 2, and dist[v] is 7. Then 3 + 2 = 5 is less than 7, so dist[v] becomes 5 and prev[v] becomes u. If dist[v] were 4, nothing would change.',
    Simpler: 'If going through u gets you to v for less, write down the smaller number for v. That is all this line does.',
  },
  steps: [
    {
      say: "This one line is the whole trick. It asks: is going through u cheaper than what v already has?",
      draw: [{ kind: 'highlight', items: ['t21'] }],
    },
    {
      say: 'Try it with numbers. u is at 3 and the edge costs 2, so 5 beats the 7 that v had.',
      draw: [
        { kind: 'arrow', fromItem: 't21', to: { x: 1.15, y: 0.46 }, label: 'cheaper via u? lower dist[v]' },
        { kind: 'table', at: { x: 1.1, y: 0.46 }, rows: [['dist[u]', 'w(u,v)', 'dist[v]'], ['3', '2', '7 -> 5']] },
      ],
    },
    {
      say: 'And the next line keeps prev[v] as u, so you can walk the cheaper path back later.',
      draw: [{ kind: 'highlight', items: ['t22'], style: 'underline' }],
    },
  ],
};

const GRAPH: Region = {
  key: 'graph',
  ids: new Set(['t8', 't9', 't10', 't11', 't12', 't13', 't14', 't15', 't16', 't17', 't18']),
  answers: {
    'Explain this':
      'This is the graph the rules run on. From s, b is settled first at 1, then a at 3 (through b, not the direct 4), then c at 4 and t at 7. The direct edge from s to a costs 4, but s to b to a costs only 3.',
    'Why?':
      'b goes first because Dijkstra always settles the closest unsettled vertex, and b at 1 is closer than a at 4. Settling b first is exactly what finds the cheaper way to a.',
    Example: 'Follow s to t: s to b costs 1, b to a costs 2, a to c costs 1, c to t costs 3. That is 7 in all, and no other route is cheaper.',
    Simpler: 'Start at s. Always visit the nearest place next, and fix the others if you found a shorter way: b, then a, then c, then t.',
  },
  steps: [
    {
      say: 'Start at s with zero. Its edges reach a for 4 and b for 1, so b is closest and settles first.',
      draw: [
        { kind: 'circle', items: ['t14'] },
        { kind: 'circle', items: ['t9'] },
        { kind: 'arrow', fromItem: 't16', to: { x: 1.1, y: 0.25 }, label: 'b settles at 1' },
      ],
    },
    {
      say: 'From b, a costs 1 plus 2, which is 3. That beats the direct 4, so a drops to 3.',
      draw: [
        { kind: 'circle', items: ['t10'] },
        { kind: 'circle', items: ['t8'], style: 'cross' },
        { kind: 'table', at: { x: 1.1, y: 0.3 }, rows: [['vertex', 'dist'], ['s', '0'], ['b', '1'], ['a', '4 -> 3']] },
      ],
    },
    {
      say: 'Then a reaches c for 4, and c reaches t for 7. Each vertex is settled once.',
      draw: [
        { kind: 'circle', items: ['t11'] },
        { kind: 'circle', items: ['t13'] },
        { kind: 'table', at: { x: 1.1, y: 0.33 }, rows: [['vertex', 'dist'], ['s', '0'], ['b', '1'], ['a', '3'], ['c', '4'], ['t', '7']] },
      ],
    },
  ],
};

const REGIONS = [RELAX, GRAPH];

/** Which written part a loop is about: most of what it caught belongs to that part (and it caught the part's core). */
export function demoRegion(fileId: string, page: number, caught: readonly string[]): string | null {
  if (fileId !== DEMO_FILE || page !== DEMO_PAGE || !caught.length) return null;
  for (const r of REGIONS) {
    const mine = caught.filter((id) => r.ids.has(id)).length;
    if (r === RELAX ? caught.includes('t21') && caught.length <= 4 : mine >= 3 && mine / caught.length >= 0.6) return r.key;
  }
  return null;
}

/** The written answer for a loop and a question, or null (the demo has no answer for that part). */
export function demoFocusAnswer(fileId: string, page: number, caught: readonly string[], question: string): Explanation | null {
  const key = demoRegion(fileId, page, caught);
  const r = REGIONS.find((x) => x.key === key);
  if (!r) return null;
  const chip = (CHIPS as readonly string[]).includes(question.trim()) ? (question.trim() as Chip) : 'Explain this';
  return { explanation: r.answers[chip], steps: r.steps };
}
