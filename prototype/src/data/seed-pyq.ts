import type { ID } from './types';
import { REAL } from './mode';

/**
 * Past exam questions, tagged the way college question banks tag them: module, topic, marks, year,
 * and which exam. Written for the demo in the style of KTU papers; none is copied from a real paper.
 * A question that sits in a paper we hold links to the page it is on.
 */
export interface PastQuestion {
  id: ID;
  text: string;
  nodeId: ID;
  topic: string;
  year: number;
  exam: 'University' | 'Series';
  marks: number;
  /** The college whose paper it came from. */
  institutionId: ID;
  /** The paper file and page, when we hold that paper. */
  paperId?: ID;
  page?: number;
}

const q = (
  id: string,
  nodeId: ID,
  topic: string,
  year: number,
  exam: PastQuestion['exam'],
  marks: number,
  institutionId: ID,
  text: string,
  paper?: [ID, number],
): PastQuestion => ({ id, nodeId, topic, year, exam, marks, institutionId, text, paperId: paper?.[0], page: paper?.[1] });

const demo_pastQuestions: PastQuestion[] = [
  // DAA
  q('pq1', 'daa-m3', 'Dijkstra', 2024, 'University', 7, 'wgec', 'Prove that Dijkstra\'s algorithm finds shortest paths when every edge weight is non-negative.', ['r-daa-qp24', 1]),
  q('pq2', 'daa-m3', 'Dijkstra', 2023, 'University', 7, 'mit', 'Trace Dijkstra\'s algorithm on the given graph from vertex A. Show the distance table after every step.'),
  q('pq3', 'daa-m3', 'Dijkstra', 2022, 'Series', 3, 'pce', 'Why does Dijkstra\'s algorithm fail on graphs with negative edge weights? Give an example.'),
  q('pq4', 'daa-m3', '0/1 knapsack', 2024, 'University', 7, 'wgec', 'Solve the 0/1 knapsack instance below with dynamic programming. Show the table and the items chosen.', ['r-daa-qp24', 3]),
  q('pq5', 'daa-m3', '0/1 knapsack', 2022, 'University', 7, 'mit', 'Explain why the greedy method does not give an optimal answer for 0/1 knapsack, with an example.'),
  q('pq6', 'daa-m3', 'Matrix chain multiplication', 2023, 'University', 7, 'wgec', 'Find the optimal parenthesisation of a chain of four matrices with dimensions 10, 30, 5, 60, 10.'),
  q('pq7', 'daa-m3', 'Kruskal', 2023, 'Series', 3, 'pce', 'Compare Prim\'s and Kruskal\'s algorithms for minimum spanning trees.'),
  q('pq8', 'daa-m4', 'P, NP and NP-complete', 2024, 'University', 3, 'wgec', 'Define P, NP and NP-complete with one example of each.', ['r-daa-qp24', 5]),
  q('pq9', 'daa-m4', 'P, NP and NP-complete', 2023, 'University', 3, 'mit', 'What does it mean for a problem to be NP-complete? Name one NP-complete problem.'),
  q('pq10', 'daa-m1', 'Master theorem', 2023, 'University', 3, 'mit', 'Solve T(n) = 2T(n/2) + n using the master theorem.'),
  q('pq11', 'daa-m1', 'Master theorem', 2022, 'Series', 3, 'pce', 'Solve T(n) = 4T(n/2) + n^2 and state which case of the master theorem applies.'),

  // CN
  q('pq20', 'cn-m2', 'Subnetting', 2023, 'Series', 7, 'mit', 'Divide 192.168.10.0/24 into 6 subnets. Give the mask, and the network and broadcast address of each subnet.', ['r-cn-qp23', 1]),
  q('pq21', 'cn-m2', 'Subnetting', 2024, 'University', 7, 'wgec', 'An organisation is given 172.16.0.0/16 and needs 30 subnets. Find the subnet mask and hosts per subnet.'),
  q('pq22', 'cn-m2', 'Subnetting', 2022, 'University', 3, 'mit', 'What is CIDR? How is it better than classful addressing?'),
  q('pq23', 'cn-m2', 'Distance vector routing', 2023, 'Series', 7, 'mit', 'Compare distance vector and link state routing. What is the count-to-infinity problem?', ['r-cn-qp23', 2]),
  q('pq24', 'cn-m2', 'TCP and congestion control', 2023, 'Series', 7, 'mit', 'Explain TCP congestion control with slow start and congestion avoidance.', ['r-cn-qp23', 3]),
  q('pq25', 'cn-m2', 'TCP and congestion control', 2024, 'University', 3, 'wgec', 'Differentiate between flow control and congestion control in TCP.'),
  q('pq26', 'cn-m2', 'Go-back-N', 2022, 'University', 7, 'mit', 'Compare go-back-N and selective repeat on window size and retransmission.'),
  q('pq27', 'cn-m3', 'Error detection (CRC, checksum)', 2024, 'University', 7, 'wgec', 'Find the CRC for the message 1101011011 with generator x^4 + x + 1.'),
  q('pq28', 'cn-m3', 'Error detection (CRC, checksum)', 2023, 'Series', 3, 'pce', 'How does a receiver detect an error using CRC?'),
  q('pq29', 'cn-m3', 'Random access (ALOHA, CSMA)', 2023, 'University', 3, 'mit', 'Find the maximum throughput of pure ALOHA and slotted ALOHA.'),

  // ML
  q('pq40', 'ml-m3', 'Support vector machines', 2024, 'University', 7, 'wgec', 'Explain the maximum margin classifier. What are support vectors?'),
  q('pq41', 'ml-m3', 'Support vector machines', 2023, 'University', 7, 'mit', 'What is the kernel trick? Show how it separates points that lie on a ring.'),
  q('pq42', 'ml-m3', 'Backpropagation', 2023, 'Series', 7, 'pce', 'Derive the weight update for one hidden layer using backpropagation.'),
  q('pq43', 'ml-m2', 'Decision trees (ID3)', 2024, 'University', 7, 'wgec', 'Build a decision tree with ID3 for the data below. Show entropy and information gain at the root.'),
  q('pq44', 'ml-m2', 'Decision trees (ID3)', 2022, 'University', 7, 'mit', 'Define entropy and information gain. Which attribute does ID3 choose first, and why?'),

  // AI
  q('pq60', 'ai-m3', 'Wumpus world', 2024, 'University', 7, 'wgec', 'Describe the Wumpus world using PEAS. What can the agent infer after sensing a breeze in [2,1]?'),
  q('pq61', 'ai-m3', 'First-order logic', 2023, 'University', 7, 'mit', 'Convert the sentences below to first-order logic and prove the goal by resolution.'),
  q('pq62', 'ai-m2', 'A* search', 2024, 'University', 7, 'wgec', 'Explain A* search. When is A* optimal? Trace it on the map below.'),
  q('pq63', 'ai-m2', 'A* search', 2022, 'Series', 3, 'pce', 'What is an admissible heuristic? Give an example.'),

  // MC
  q('pq80', 'mc-m3', 'I2C and SPI', 2024, 'University', 7, 'wgec', 'Compare I2C and SPI. Draw the I2C start and stop conditions.'),
  q('pq81', 'mc-m3', 'CAN', 2023, 'University', 7, 'mit', 'Explain bit-wise arbitration in CAN with two nodes sending at once.'),
  q('pq82', 'mc-m2', 'Interrupts and timers', 2023, 'Series', 3, 'pce', 'What does the NVIC do in a Cortex-M processor?'),
];
export const pastQuestions = REAL ? ([] as typeof demo_pastQuestions) : demo_pastQuestions;

/** " · 7 marks", or nothing when the paper gave no marks for it (a question read from a paper may have none). */
export const marksPart = (marks: number) => (marks > 0 ? ` · ${marks} marks` : '');

/** How many times a topic has come in past papers. */
export function timesAsked(nodeId: ID, topic: string) {
  return pastQuestions.filter((p) => p.nodeId === nodeId && p.topic === topic).length;
}

/** Topics of a module with the number of past questions on each, most asked first. */
export function askedIn(nodeId: ID) {
  const m = new Map<string, number>();
  pastQuestions.filter((p) => p.nodeId === nodeId).forEach((p) => m.set(p.topic, (m.get(p.topic) ?? 0) + 1));
  return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([topic, n]) => ({ topic, n }));
}
