/**
 * The demo's explanation: what "Explain this page" plays with no backend (the public demo, e2e), on the bundled
 * sample "Greedy method notes", page 4 (Dijkstra). Hand-written against that page's real text item ids, read from
 * public/samples/r-daa-greedy.pdf with page-items.ts (t3 "Dijkstra", t21 the relaxation rule, t30 the "-2" edge...).
 * It goes through the same cleaner as a live answer, so an id that stopped existing would simply not be drawn.
 */
import type { Explanation } from './explain-core';

export const DEMO_FILE = 'r-daa-greedy';
export const DEMO_PAGE = 4;

export const DEMO_EXPLANATION: Explanation = {
  explanation:
    'Dijkstra finds the shortest distance from one start vertex to every other vertex. It keeps a best-known distance for each vertex, always settles the closest unsettled one next, and relaxes its edges: if going through u is shorter, the distance of v is lowered. Settling is final, which is only safe when no edge is negative. The second graph shows the failure: a is settled at 2, but s to b to a costs 3 - 2 = 1.',
  // Each line is said aloud: one idea, one or two short sentences, the way a teacher talks beside you. At most three
  // marks a step.
  steps: [
    {
      say: "Let's start with what Dijkstra is for. You give it one start vertex, and it finds the shortest way to every other one.",
      draw: [
        { kind: 'circle', items: ['t3'] },
        { kind: 'highlight', items: ['t4'], style: 'underline' },
        { kind: 'arrow', fromItem: 't14', to: { x: 1.2, y: 0.33 }, label: 'start here: dist[s] = 0' },
      ],
    },
    {
      say: 'Here is the setup. The start gets zero, everyone else gets infinity, and I always pick the closest vertex next.',
      draw: [
        { kind: 'highlight', items: ['t6', 't7'], style: 'bracket' },
        { kind: 'table', at: { x: 1.1, y: 0.16 }, rows: [['vertex', 'dist'], ['s', '0'], ['a, b, c, t', 'inf']] },
      ],
    },
    {
      say: 'This line is the heart of it. If going through u is cheaper, I lower dist of v, and I remember u as the way in.',
      draw: [
        { kind: 'highlight', items: ['t21'] },
        { kind: 'arrow', fromItem: 't22', to: { x: 1.2, y: 0.48 }, label: 'prev[v] rebuilds the path' },
      ],
    },
    {
      say: "Now the catch. Once a vertex is settled, it's final, so a negative edge can only show up too late.",
      draw: [
        { kind: 'highlight', items: ['t24'] },
        // The negative edge is the counter-example: the red pen.
        { kind: 'circle', items: ['t30'], style: 'warn' },
        { kind: 'graph', at: { x: 1.1, y: 0.7 }, nodes: [{ id: 's', label: 's' }, { id: 'a', label: 'a' }, { id: 'b', label: 'b' }], edges: [['s', 'a', '2'], ['s', 'b', '3'], ['b', 'a', '-2']] },
      ],
    },
    {
      say: 'See it here? a gets settled at 2, but going s to b to a costs 3 minus 2, which is just 1.',
      draw: [
        { kind: 'highlight', items: ['t27'], style: 'underline' },
        { kind: 'note', at: { x: 0.5, y: 0.75 }, text: 'true distance to a is 1' },
      ],
    },
  ],
};
