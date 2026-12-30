// Writes one small sample PDF per seeded file into public/samples/<fileId>.pdf.
// Usage: node scripts/make-sample-pdfs.mjs
//
// Every PDF here is generated from scratch: the text is short, plain lecture-note prose written for
// the prototype, not copied from any textbook or course. Page counts come from `pages` in seed.ts and
// each page shows the topic it is tagged with in seed-notes.ts, so the viewer's placement panel and
// the real page agree. Standard PDF fonts only (no embedding), so the files stay a few KB a page.
import { build } from 'esbuild';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'public', 'samples');

// Load the seed straight from the TypeScript source so page counts and tags never drift.
const entry = await build({
  stdin: {
    contents: "export { files, pageTags } from './src/data/seed-notes'; export { nodes } from './src/data/seed';",
    resolveDir: root,
    loader: 'ts',
  },
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'node',
  logLevel: 'silent',
});
const seedMod = await import('data:text/javascript;base64,' + Buffer.from(entry.outputFiles[0].text).toString('base64'));
const { files, pageTags, nodes } = seedMod;
const nodeById = new Map(nodes.map((n) => [n.id, n]));
const subjectCode = (id) => {
  let n = nodeById.get(id);
  while (n && n.kind !== 'subject') n = nodeById.get(n.parentId);
  return n?.code ?? '';
};

// ---------- Content: a few sections per topic. Pages in a range walk through them in order. ----------
// diagram: { graph: [nodes, edges] } | { boxes: [labels] } | { table: [header, ...rows] }
const T = {
  // Notes from earlier stages have no page tags, so these are keyed by file id.
  'r-dbms-norm': [
    { h: 'Functional dependencies', l: ['X -> Y: rows that agree on X also agree on Y.', 'Closure X+ is every attribute X determines.', 'X is a key when X+ is the whole relation and no smaller set does it.'] },
    { h: 'First and second normal form', l: ['1NF: every value is atomic, no repeating groups.', '2NF: 1NF, and no non-key attribute depends on part of a key.', 'Enrol(roll, course, name): roll -> name breaks 2NF.'] },
    { h: 'Third normal form', l: ['For every X -> A: X is a superkey, or A is part of a key.', 'Student(roll, dept, hod): dept -> hod breaks 3NF.', 'Split into (roll, dept) and (dept, hod).'] },
    { h: 'BCNF', l: ['For every non-trivial X -> A, X is a superkey.', 'Every BCNF relation is in 3NF. The reverse is not always true.', 'A BCNF split is lossless but can lose a dependency.'] },
  ],
  'r-os-sched': [
    { h: 'First come, first served', l: ['Bursts P1 = 5, P2 = 3, P3 = 1, all arriving at 0.', 'Order P1, P2, P3. Waiting times 0, 5, 8.', 'Average waiting time 13 / 3 = 4.33.'], d: { boxes: ['P1', 'P2', 'P3'] } },
    { h: 'Shortest job first', l: ['Order P3, P2, P1. Waiting times 0, 1, 4.', 'Average waiting time 5 / 3 = 1.67.', 'Least average waiting time when all arrive together.'], d: { boxes: ['P3', 'P2', 'P1'] } },
    { h: 'Round robin, quantum 2', l: ['P1 0-2, P2 2-4, P3 4-5, P1 5-7, P2 7-8, P1 8-9.', 'Waiting times: P1 4, P2 5, P3 4. Average 4.33.', 'A very large quantum turns it into first come, first served.'] },
  ],
  'r-dsa-trees': [
    { h: 'Tree traversals', l: ['Inorder: left, root, right. Sorted order on a search tree.', 'Preorder: root, left, right.', 'Postorder: left, right, root.'] },
    { h: 'Inorder with a stack', l: ['Push nodes while going left.', 'Pop one, visit it, then go to its right child.', 'Every node is pushed and popped once: O(n).'] },
    { h: 'Binary heap', l: ['Complete tree in an array. Children of i are 2i + 1 and 2i + 2.', 'Max-heap: a parent is never smaller than its children.', 'Insert and delete-max: O(log n). Building a heap: O(n).'] },
    { h: 'Heap sort', l: ['Build a max-heap.', 'Swap the root with the last item, shrink the heap, sift down.', 'O(n log n) in every case, in place, not stable.'] },
  ],
  'Fractional knapsack': [
    { h: 'Problem', l: ['n items, item i has value v_i and weight w_i.', 'Knapsack capacity W. We may take a fraction of an item.', 'Goal: maximise total value without crossing W.'] },
    { h: 'Greedy rule', l: ['Sort items by v_i / w_i, largest first.', 'Take whole items while they fit.', 'Take the fraction of the next item that fills the bag.', 'Sorting dominates: O(n log n).'], d: { table: [['Item', 'v', 'w', 'v/w'], ['A', '60', '10', '6'], ['B', '100', '20', '5'], ['C', '120', '30', '4']] } },
    { h: 'Worked example, W = 50', l: ['Take A (10) and B (20): weight 30, value 160.', 'Room left 20: take 20/30 of C, value 80.', 'Total value 240. Greedy is optimal here because fractions are allowed.'] },
  ],
  Dijkstra: [
    { h: 'Single-source shortest paths', l: ['Graph G(V, E), edge weights w(u, v) >= 0.', 'dist[s] = 0, every other dist = infinity.', 'Repeatedly extract the vertex with the smallest dist.'], d: { graph: [['s', 'a', 'b', 'c', 't'], [[0, 1, '4'], [0, 2, '1'], [2, 1, '2'], [1, 3, '1'], [2, 3, '5'], [3, 4, '3']]] } },
    { h: 'Relaxation', l: ['For each edge (u, v) out of u:', '  if dist[u] + w(u, v) < dist[v] then dist[v] = dist[u] + w(u, v)', 'Keep prev[v] = u to rebuild the path.'] },
    { h: 'Why weights must be non-negative', l: ['Once a vertex is extracted its distance is final.', 'A negative edge found later could make it shorter.', 'Counter-example: s->a = 2, s->b = 3, b->a = -2.', 'Dijkstra fixes a at 2, but the true distance is 1.'], d: { graph: [['s', 'a', 'b'], [[0, 1, '2'], [0, 2, '3'], [2, 1, '-2']]] } },
    { h: 'Running time', l: ['Binary heap: O((V + E) log V).', 'Fibonacci heap: O(E + V log V).', 'Array, dense graphs: O(V^2).'] },
    { h: 'Trace on the example graph', l: ['Extract s (0). Relax: a = 4, b = 1.', 'Extract b (1). Relax: a = 3, c = 6.', 'Extract a (3). Relax: c = 4.', 'Extract c (4). Relax: t = 7. Extract t.'], d: { table: [['Step', 's', 'a', 'b', 'c', 't'], ['0', '0', 'inf', 'inf', 'inf', 'inf'], ['1', '0', '4', '1', 'inf', 'inf'], ['2', '0', '3', '1', '6', 'inf'], ['3', '0', '3', '1', '4', 'inf'], ['4', '0', '3', '1', '4', '7']] } },
    { h: 'Exam points', l: ['State the non-negative weight assumption first.', 'Show the table of dist values per step.', 'Bellman-Ford handles negative edges in O(VE).'] },
  ],
  Prim: [
    { h: 'Minimum spanning tree', l: ['Connected, undirected, weighted graph.', 'A spanning tree with the least total weight.', 'Prim grows one tree from any start vertex.'], d: { graph: [['a', 'b', 'c', 'd', 'e'], [[0, 1, '2'], [0, 2, '3'], [1, 2, '1'], [1, 3, '4'], [2, 4, '5'], [3, 4, '2']]] } },
    { h: 'The rule', l: ['Keep key[v] = cheapest edge joining v to the tree.', 'Add the vertex with the smallest key.', 'Update keys of its neighbours.'] },
    { h: 'Cost', l: ['Binary heap: O(E log V).', 'Adjacency matrix with an array: O(V^2).', 'Cut property: the cheapest edge across any cut is safe.'] },
  ],
  Kruskal: [
    { h: 'Edge by edge', l: ['Sort all edges by weight.', 'Add the cheapest edge that makes no cycle.', 'Stop after V - 1 edges.'], d: { boxes: ['sort E', 'find(u) != find(v)?', 'union(u, v)'] } },
    { h: 'Disjoint sets', l: ['find and union with path compression and union by rank.', 'Total: O(E log E) for the sort, near linear after.', 'Prim suits dense graphs, Kruskal suits sparse ones.'] },
  ],
  '0/1 knapsack': [
    { h: 'Take it or leave it', l: ['No fractions: each item is in or out.', 'Greedy by v/w can fail here.', 'K[i][w] = best value with the first i items and capacity w.'] },
    { h: 'Recurrence', l: ['K[i][w] = K[i-1][w] if w_i > w', 'else max(K[i-1][w], v_i + K[i-1][w - w_i]).', 'Table is (n + 1) x (W + 1): O(nW) time.'], d: { table: [['i \\ w', '0', '1', '2', '3', '4', '5'], ['0', '0', '0', '0', '0', '0', '0'], ['1', '0', '0', '3', '3', '3', '3'], ['2', '0', '0', '3', '4', '4', '7'], ['3', '0', '0', '3', '4', '5', '7']] } },
    { h: 'Reading the answer back', l: ['Start at K[n][W].', 'If K[i][w] != K[i-1][w], item i was taken: w = w - w_i.', 'Move to row i - 1 and repeat.'] },
  ],
  'Matrix chain multiplication': [
    { h: 'Order matters', l: ['A1 (10x30), A2 (30x5), A3 (5x60).', '(A1 A2) A3 = 1500 + 3000 = 4500 multiplications.', 'A1 (A2 A3) = 9000 + 18000 = 27000.'] },
    { h: 'Recurrence', l: ['m[i][j] = min over k of m[i][k] + m[k+1][j] + p(i-1) p(k) p(j).', 'Fill by chain length, s[i][j] stores the best k.', 'O(n^3) time, O(n^2) space.'], d: { table: [['m', '1', '2', '3', '4'], ['1', '0', '1500', '4500', '?'], ['2', '-', '0', '9000', '?'], ['3', '-', '-', '0', '?'], ['4', '-', '-', '-', '0']] } },
  ],
  'Floyd-Warshall': [
    { h: 'All pairs shortest paths', l: ['D0 = weight matrix.', 'Dk[i][j] = min(Dk-1[i][j], Dk-1[i][k] + Dk-1[k][j]).', 'Three nested loops: O(V^3).'], d: { graph: [['1', '2', '3', '4'], [[0, 1, '3'], [1, 2, '2'], [0, 3, '7'], [2, 3, '1']]] } },
    { h: 'One matrix per step', l: ['After step k, paths may pass through vertices 1..k.', 'A negative value on the diagonal means a negative cycle.'] },
  ],
  'Asymptotic notation': [
    { h: 'Big O', l: ['f(n) = O(g(n)) if f(n) <= c g(n) for all n >= n0.', 'An upper bound on growth.'] },
    { h: 'Omega and Theta', l: ['Omega: a lower bound. Theta: both at once.', 'Limit test: lim f/g = constant > 0 gives Theta.'] },
    { h: 'Growth order', l: ['1 < log n < n < n log n < n^2 < 2^n < n!'], d: { boxes: ['log n', 'n', 'n log n', 'n^2', '2^n'] } },
  ],
  Recurrences: [
    { h: 'Substitution', l: ['Guess the form, prove it by induction.', 'T(n) = 2T(n/2) + n, guess T(n) <= c n log n.'] },
    { h: 'Recursion tree', l: ['Each level costs n, there are log n levels.', 'Total n log n.'], d: { boxes: ['n', 'n/2 + n/2', 'n/4 x 4', '...'] } },
  ],
  'Master theorem': [
    { h: 'T(n) = a T(n/b) + f(n)', l: ['Compare f(n) with n^(log_b a).', 'Case 1: f smaller, T = Theta(n^(log_b a)).', 'Case 2: equal, T = Theta(n^(log_b a) log n).', 'Case 3: f larger and regular, T = Theta(f(n)).'] },
  ],
  'AVL trees': [
    { h: 'Balance factor', l: ['height(left) - height(right) in {-1, 0, 1}.', 'Height stays O(log n).'], d: { graph: [['30', '20', '40', '10'], [[0, 1, ''], [0, 2, ''], [1, 3, '']]] } },
    { h: 'Rotations', l: ['LL and RR: one rotation.', 'LR and RL: two rotations.'] },
  ],
  'P, NP and NP-complete': [
    { h: 'Classes', l: ['P: solvable in polynomial time.', 'NP: a certificate can be checked in polynomial time.', 'NP-complete: in NP and every NP problem reduces to it.'], d: { boxes: ['P', 'NP', 'NP-complete'] } },
  ],
  'IPv4 addressing and CIDR': [
    { h: 'An address is 32 bits', l: ['Written as four octets: 192.168.10.5', 'Network part, then host part.'] },
    { h: 'Classful addressing', l: ['A: /8, B: /16, C: /24', 'Wasteful: a class B is 65,534 hosts.'], d: { table: [['Class', 'First octet', 'Default mask'], ['A', '1-126', '255.0.0.0'], ['B', '128-191', '255.255.0.0'], ['C', '192-223', '255.255.255.0']] } },
    { h: 'CIDR', l: ['Prefix length says where the network ends.', '10.0.0.0/22 covers 1024 addresses.', 'Route aggregation shrinks routing tables.'] },
  ],
  Subnetting: [
    { h: 'Borrow host bits', l: ['192.168.10.0/24 into 6 subnets.', '2^3 = 8 >= 6, so borrow 3 bits: /27.', 'Each subnet has 32 addresses, 30 usable hosts.'] },
    { h: 'The subnets', l: ['Block size 32.'], d: { table: [['Subnet', 'Network', 'Broadcast'], ['1', '.0', '.31'], ['2', '.32', '.63'], ['3', '.64', '.95'], ['4', '.96', '.127']] } },
    { h: 'Check yourself', l: ['Mask for /27 is 255.255.255.224.', 'First host is network + 1, last is broadcast - 1.'] },
  ],
  'Distance vector routing': [
    { h: 'Bellman-Ford, distributed', l: ['Each router keeps a vector of distances.', 'Neighbours exchange vectors periodically.', 'D(x, y) = min over v of c(x, v) + D(v, y).'], d: { graph: [['A', 'B', 'C', 'D'], [[0, 1, '1'], [1, 2, '2'], [0, 3, '4'], [2, 3, '1']]] } },
    { h: 'Count to infinity', l: ['A link fails, bad news travels slowly.', 'Fixes: split horizon, poison reverse, a max hop count.'] },
  ],
  'Link state routing': [
    { h: 'Flood, then compute', l: ['Each router floods its link costs to all.', 'Every router builds the same map.', 'Then runs Dijkstra from itself.'], d: { boxes: ['hello', 'LSP flood', 'map', 'Dijkstra'] } },
    { h: 'Compared with distance vector', l: ['Faster convergence, no count to infinity.', 'More memory and CPU per router. OSPF is the example.'] },
  ],
  'Error detection (CRC, checksum)': [
    { h: 'CRC', l: ['Append r zero bits, divide by the generator (mod 2).', 'The remainder is the CRC, sent with the data.', 'Receiver divides again: remainder 0 means no error seen.'], d: { boxes: ['data + 000', 'XOR divide by 1011', 'remainder'] } },
    { h: 'Checksum', l: ['Add 16-bit words with end-around carry.', 'Send the complement of the sum.'] },
  ],
  'Stop-and-wait': [
    { h: 'One frame at a time', l: ['Send, wait for ACK, then send the next.', 'Utilisation = 1 / (1 + 2a), a = prop / trans.'], d: { boxes: ['sender', 'frame 0 ->', '<- ACK', 'receiver'] } },
  ],
  'Go-back-N': [
    { h: 'Window of N', l: ['Up to N unacknowledged frames in flight.', 'Cumulative ACKs.', 'On timeout, resend everything from the lost frame.'], d: { boxes: ['0', '1', '2', '3', '4', '5', '6'] } },
    { h: 'Window size', l: ['With m-bit sequence numbers, N <= 2^m - 1.', 'Window of 7 needs 3 bits.'] },
  ],
  'Selective repeat': [
    { h: 'Resend only what was lost', l: ['Receiver buffers out-of-order frames.', 'Window size <= 2^(m-1).', 'Individual ACKs.'] },
  ],
  'TCP and congestion control': [
    { h: 'Slow start', l: ['cwnd starts at 1 MSS, doubles every RTT.', 'Until it reaches ssthresh.'] },
    { h: 'Congestion avoidance', l: ['cwnd grows by 1 MSS per RTT.', 'On loss: ssthresh = cwnd / 2.', 'Sender window = min(rwnd, cwnd).'], d: { table: [['RTT', '1', '2', '3', '4', '5'], ['cwnd', '1', '2', '4', '8', '9']] } },
  ],
  'Layering (OSI, TCP/IP)': [
    { h: 'Seven layers, five in practice', l: ['Application, transport, network, link, physical.', 'Each layer adds its own header.'], d: { boxes: ['App', 'Transport', 'Network', 'Link', 'Physical'] } },
    { h: 'Lab setup', l: ['Check ifconfig / ip addr on each machine.', 'Record the IP and MAC address in the observation book.'] },
  ],
  'Support vector machines': [
    { h: 'Maximise the margin', l: ['Separating hyperplane w.x + b = 0.', 'Margin = 2 / ||w||.', 'Minimise ||w||^2 / 2 subject to y_i (w.x_i + b) >= 1.'], d: { boxes: ['class -1', 'margin', 'class +1'] } },
    { h: 'Support vectors', l: ['Only points on the margin get non-zero alpha.', 'Remove any other point: the boundary does not move.'] },
    { h: 'Kernel trick', l: ['A ring of points is not linearly separable.', 'Map x to (x1^2, x2^2): now a line separates them.', 'K(x, z) replaces the dot product.'] },
  ],
  'Wumpus world': [
    { h: 'The cave', l: ['4 x 4 grid, a wumpus, pits and gold.', 'Percepts: stench, breeze, glitter, bump, scream.'], d: { table: [['', '1', '2', '3', '4'], ['4', '', '', '', 'P'], ['3', 'W', 'G', 'P', ''], ['2', '', '', '', ''], ['1', 'A', '', 'P', '']] } },
    { h: 'What the agent infers', l: ['Breeze in [2,1]: a pit in [3,1] or [2,2].', 'Stench in [1,2], none in [2,1]: the wumpus is in [1,3].'] },
  ],
  'Propositional logic': [
    { h: 'Syntax', l: ['Symbols, not, and, or, implies, iff.', 'A model assigns true or false to each symbol.'] },
    { h: 'Inference', l: ['Modus ponens: from A and A -> B, infer B.', 'Resolution: from (A or B) and (not B or C), infer (A or C).', 'Convert to CNF first.'] },
  ],
  'First-order logic': [
    { h: 'Quantifiers', l: ['For all x, King(x) -> Person(x).', 'There exists x, Crown(x) and OnHead(x, John).'] },
    { h: 'Unification', l: ['Find a substitution that makes two terms equal.', 'Knows(John, x), Knows(y, Mother(y)): {y/John, x/Mother(John)}.'] },
  ],
  USART: [
    { h: 'Serial frame', l: ['Idle high, one start bit, 8 data bits, optional parity, stop bit.', 'Both ends agree on the baud rate.'], d: { boxes: ['start', 'D0..D7', 'parity', 'stop'] } },
    { h: 'Baud rate on STM32', l: ['USARTDIV = f_clk / baud.', '16 MHz / 9600 = 1666.67, so BRR = 0x683.'] },
  ],
  'I2C and SPI': [
    { h: 'I2C', l: ['Two wires: SDA and SCL, open drain with pull-ups.', 'Start: SDA falls while SCL is high.', '7-bit address, then R/W, then ACK.'], d: { boxes: ['START', 'addr + R/W', 'ACK', 'data', 'STOP'] } },
    { h: 'SPI', l: ['Four wires: SCLK, MOSI, MISO, SS.', 'Full duplex, no addresses.', 'Modes 0-3 set clock polarity and phase.'] },
  ],
  CAN: [
    { h: 'A bus with priorities', l: ['Two wires, differential: CAN_H and CAN_L.', 'Dominant 0 beats recessive 1.', 'Lower identifier wins arbitration, no frame is lost.'], d: { boxes: ['SOF', 'ID (11 bit)', 'DLC', 'data', 'CRC', 'ACK'] } },
    { h: 'Two STM32 boards', l: ['Configure bit timing on both nodes.', 'Set filters so each node takes only its IDs.'] },
  ],
};

const fallback = (f) => [{ h: f.title, l: f.excerpt.split(/(?<=\.)\s+/) }];

// ---------- Drawing ----------
const INK = rgb(0.13, 0.12, 0.11);
const MUTED = rgb(0.42, 0.41, 0.4);
/**
 * Look per kind: board photos, slides, handwritten notes, printed. `s` scales type and diagrams;
 * board and slide pages are read from further away, so everything on them is bigger.
 */
function styleFor(f) {
  if (f.id === 'r-daa-dp-photos') return { size: [800, 600], m: 48, s: 1.7, bg: rgb(0.16, 0.25, 0.2), ink: rgb(0.93, 0.93, 0.88), muted: rgb(0.68, 0.74, 0.68), body: 'hand', board: true };
  if (f.kind === 'slides') return { size: [720, 405], m: 40, s: 1.45, bg: rgb(1, 1, 1), ink: INK, muted: MUTED, body: 'sans', slide: true };
  if (f.kind === 'notes' && f.source.kind !== 'classroom') return { size: [595, 842], m: 60, s: 1.15, bg: rgb(0.99, 0.98, 0.93), ink: rgb(0.1, 0.14, 0.32), muted: rgb(0.35, 0.38, 0.5), body: 'hand', ruled: true };
  if (f.kind === 'question-paper' || f.kind === 'notice') return { size: [595, 842], m: 56, s: 1.1, bg: rgb(1, 1, 1), ink: INK, muted: MUTED, body: 'serif' };
  return { size: [595, 842], m: 56, s: 1.1, bg: rgb(1, 1, 1), ink: INK, muted: MUTED, body: 'sans' };
}

/** Height a diagram needs at scale s, so the page flow can tell whether it fits. */
function diagramHeight(d, s) {
  if (d.boxes) return 30 * s + 12;
  if (d.table) return d.table.length * 18 * s + 12;
  if (d.graph) return 120 * s + 12;
  return 0;
}

function wrap(text, font, size, maxW) {
  const out = [];
  let line = '';
  for (const w of text.split(' ')) {
    const next = line ? `${line} ${w}` : w;
    if (font.widthOfTextAtSize(next, size) > maxW && line) {
      out.push(line);
      line = w;
    } else line = next;
  }
  if (line) out.push(line);
  return out;
}

function drawDiagram(page, d, x, yTop, w, st, F) {
  const { ink, s } = st;
  if (d.boxes) {
    const n = d.boxes.length;
    const gap = 14 * s;
    const bw = Math.min(110 * s, (w - gap * (n - 1)) / n);
    const bh = 30 * s;
    d.boxes.forEach((label, i) => {
      const bx = x + i * (bw + gap);
      page.drawRectangle({ x: bx, y: yTop - bh, width: bw, height: bh, borderColor: ink, borderWidth: 1 });
      const size = Math.min(10 * s, (bw - 8) / Math.max(1, F.mono.widthOfTextAtSize(label, 1)));
      page.drawText(label, { x: bx + (bw - F.mono.widthOfTextAtSize(label, size)) / 2, y: yTop - bh / 2 - size / 3, size, font: F.mono, color: ink });
      if (i < n - 1) page.drawLine({ start: { x: bx + bw + 2, y: yTop - bh / 2 }, end: { x: bx + bw + gap - 2, y: yTop - bh / 2 }, thickness: 1, color: ink });
    });
  } else if (d.table) {
    const rows = d.table;
    const cw = Math.min(72 * s, w / rows[0].length);
    const rh = 18 * s;
    rows.forEach((row, r) => {
      row.forEach((cell, c) => {
        const cx = x + c * cw;
        const cy = yTop - (r + 1) * rh;
        page.drawRectangle({ x: cx, y: cy, width: cw, height: rh, borderColor: st.muted, borderWidth: 0.6 });
        page.drawText(String(cell), { x: cx + 5 * s, y: cy + 5 * s, size: 9 * s, font: r === 0 ? F.bold : F.mono, color: ink });
      });
    });
  } else if (d.graph) {
    const [names, edges] = d.graph;
    const h = 120 * s;
    const r = 46 * s;
    const cx = x + r * 1.7 + 16;
    const cy = yTop - h / 2;
    const pos = names.map((_, i) => {
      const a = (Math.PI * 2 * i) / names.length - Math.PI / 2;
      return { x: cx + Math.cos(a) * r * 1.6, y: cy + Math.sin(a) * r };
    });
    for (const [a, b, label] of edges) {
      page.drawLine({ start: pos[a], end: pos[b], thickness: 1, color: st.muted });
      if (label) page.drawText(label, { x: (pos[a].x + pos[b].x) / 2 + 4, y: (pos[a].y + pos[b].y) / 2 + 4, size: 9 * s, font: F.mono, color: ink });
    }
    names.forEach((nm, i) => {
      page.drawCircle({ x: pos[i].x, y: pos[i].y, size: 11 * s, color: st.bg, borderColor: ink, borderWidth: 1 });
      page.drawText(nm, { x: pos[i].x - F.mono.widthOfTextAtSize(nm, 9 * s) / 2, y: pos[i].y - 3 * s, size: 9 * s, font: F.mono, color: ink });
    });
  }
}

async function makePdf(f) {
  const doc = await PDFDocument.create();
  doc.setTitle(f.title);
  doc.setProducer('Peerhall prototype sample generator');
  doc.setSubject('Generated demo file. Not real course material.');
  const F = {
    sans: await doc.embedFont(StandardFonts.Helvetica),
    bold: await doc.embedFont(StandardFonts.HelveticaBold),
    serif: await doc.embedFont(StandardFonts.TimesRoman),
    serifBold: await doc.embedFont(StandardFonts.TimesRomanBold),
    hand: await doc.embedFont(StandardFonts.TimesRomanItalic),
    handBold: await doc.embedFont(StandardFonts.TimesRomanBoldItalic),
    mono: await doc.embedFont(StandardFonts.Courier),
  };
  const st = styleFor(f);
  const { s, m } = st;
  const body = F[st.body];
  const head = st.body === 'hand' ? F.handBold : st.body === 'serif' ? F.serifBold : F.bold;
  const tags = pageTags[f.id] ?? [];
  const total = f.pages ?? 1;
  const [W, H] = st.size;
  const bottom = st.slide ? 30 : 48;
  const size = 11 * s;
  const RULE = 26;
  const lead = st.ruled ? RULE : size * 1.6;

  for (let p = 1; p <= total; p++) {
    const page = doc.addPage([W, H]);
    page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: st.bg });
    const tag = tags.find((t) => p >= t.from && p <= t.to);
    const sections = (tag?.topic && T[tag.topic]) || T[f.id] || fallback(f);
    const k = tag ? p - tag.from : p - 1;

    if (st.ruled) {
      for (let y = H - 117; y > 40; y -= RULE) page.drawLine({ start: { x: 0, y }, end: { x: W, y }, thickness: 0.5, color: rgb(0.72, 0.8, 0.9) });
      page.drawLine({ start: { x: 46, y: 0 }, end: { x: 46, y: H }, thickness: 0.7, color: rgb(0.88, 0.6, 0.6) });
    }

    // Running header: subject + module on the left, page on the right.
    const code = tag ? `${subjectCode(tag.nodeId)} ${nodeById.get(tag.nodeId)?.code ?? ''}` : subjectCode(f.nodeId);
    const hs = 8 * Math.min(s, 1.3);
    page.drawText(code, { x: m, y: H - m + 14, size: hs, font: F.mono, color: st.muted });
    const pn = `${p} / ${total}`;
    page.drawText(pn, { x: W - m - F.mono.widthOfTextAtSize(pn, hs), y: H - m + 14, size: hs, font: F.mono, color: st.muted });

    let y = H - m - 14;
    if (p === 1 && !st.slide && !st.board) {
      for (const ln of wrap(f.title, head, 18, W - 2 * m)) {
        page.drawText(ln, { x: m, y, size: 18, font: head, color: st.ink });
        y -= 23;
      }
      y -= 10;
    }
    const topic = tag?.topic ?? (p === 1 ? '' : f.title);
    if (topic) {
      const ts = 15 * s;
      page.drawText(topic, { x: m, y, size: ts, font: head, color: st.ink });
      y -= ts + 14;
    }

    // Flow sections from this page's starting point until the page is full. Slides and board
    // photos hold one idea each, as real ones do.
    const most = st.slide || st.board ? 1 : sections.length;
    for (let i = 0; i < most; i++) {
      const sec = sections[(k + i) % sections.length];
      const round = Math.floor((k + i) / sections.length);
      const lines = sec.l.flatMap((raw) => wrap(st.slide ? `- ${raw}` : raw, body, size, W - 2 * m));
      const need = 12.5 * s + 10 + lines.length * lead + (sec.d ? diagramHeight(sec.d, s) + 8 : 0);
      if (i > 0 && y - need < bottom + 10) break;
      const subH = round > 0 ? `${sec.h}, example ${round + 1}` : sec.h;
      page.drawText(subH, { x: m, y, size: 12.5 * s, font: head, color: st.ink });
      y -= 12.5 * s + 10;
      for (const ln of lines) {
        page.drawText(ln, { x: m + (st.slide && !ln.startsWith('- ') ? 10 : 0), y, size, font: body, color: st.ink });
        y -= lead;
      }
      if (sec.d) {
        y -= 4;
        drawDiagram(page, sec.d, m, y, W - 2 * m, st, F);
        y -= diagramHeight(sec.d, s) + 4;
      }
      y -= 14;
    }

    // Every page says what it is, so a screenshot can never pass for real course material.
    page.drawText('Peerhall demo sample. Generated text, not real course material.', { x: m, y: st.slide ? 12 : 22, size: 7, font: F.sans, color: st.muted });
  }
  return doc.save({ useObjectStreams: true });
}

mkdirSync(outDir, { recursive: true });
let sum = 0;
for (const f of files) {
  const bytes = await makePdf(f);
  writeFileSync(join(outDir, `${f.id}.pdf`), bytes);
  sum += bytes.length;
  console.log(`${f.id}.pdf  ${f.pages ?? 1}p  ${(bytes.length / 1024).toFixed(1)} KB`);
}
console.log(`total ${(sum / 1024).toFixed(1)} KB, ${files.length} files`);
