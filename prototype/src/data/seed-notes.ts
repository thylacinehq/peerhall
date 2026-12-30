import type { ID, Resource } from './types';
import { OLD_SCHEME, resources } from './seed';
import { REAL } from './mode';

/**
 * Notes: every file is read on arrival and each page range is placed on the syllabus tree
 * (subject > module > topic). Placement is per page, not per file, so "you are shaky on M3"
 * can open pages 4 to 9 of one PDF. All of this is demo data; nothing here is real.
 */

const HOUR = 60 * 60 * 1000;
const ago = (h: number) => new Date(Date.now() - h * HOUR).toISOString();

/** Files that exist only in the Notes demo: photos of handwritten notes and a forwarded PDF. */
const extra: Resource[] = [
  { id: 'r-daa-dp-photos', title: 'DP class notes, photos of the board', kind: 'notes', nodeId: 'daa-m3', institutionId: 'pce', uploaderId: 'u-arjun', at: ago(5), scope: 'college', pages: 9,
    source: { kind: 'whatsapp', label: 'S5 CSE B (WhatsApp)' }, excerpt: '0/1 knapsack table filled row by row. Matrix chain order for four matrices. Floyd-Warshall on a four-vertex graph, one matrix per step.' },
  { id: 'r-cn-m2-notes', title: 'CN handwritten notes: CRC and sliding windows', kind: 'notes', nodeId: 'cn-m2', institutionId: 'pce', uploaderId: 'u-sneha', at: ago(28), scope: 'college', pages: 12,
    source: { kind: 'telegram', label: 'CSE B notes (Telegram)' }, excerpt: 'CRC worked example and checksum (Module 3), then stop-and-wait timing, go-back-N with a window of 7 and selective repeat (Module 2).' },
  { id: 'r-daa-m1-ppt', title: 'DAA Module 1 slides', kind: 'slides', nodeId: 'daa-m1', institutionId: 'pce', uploaderId: 'u-joseph', at: ago(240), scope: 'college', pages: 22, scheme: OLD_SCHEME,
    source: { kind: 'classroom', label: 'DAA, S5 CSE B' }, excerpt: 'Big O, Omega, Theta with limits. Substitution, recursion tree and master theorem with three cases. AVL rotations.' },
  { id: 'r-dbms-norm', title: 'DBMS normalisation notes: 1NF to BCNF', kind: 'notes', nodeId: 'dbms', institutionId: 'pce', uploaderId: 'u-sneha', at: ago(24 * 190), scope: 'college', pages: 4,
    source: { kind: 'whatsapp', label: 'Class group (WhatsApp)' }, excerpt: 'Functional dependencies, closure of attributes, then 1NF, 2NF, 3NF and BCNF with a small example each.' },
  { id: 'r-os-sched', title: 'OS scheduling, worked Gantt charts', kind: 'notes', nodeId: 'os', institutionId: 'pce', uploaderId: 'u-nikhil', at: ago(24 * 205), scope: 'college', pages: 3,
    source: { kind: 'whatsapp', label: 'Class group (WhatsApp)' }, excerpt: 'First come first served, shortest job first and round robin on the same three processes, with waiting times.' },
  { id: 'r-dsa-trees', title: 'DSA tree traversals and heaps', kind: 'notes', nodeId: 'dsa', institutionId: 'pce', uploaderId: 'u-arjun', at: ago(24 * 370), scope: 'college', pages: 4,
    source: { kind: 'classroom', label: 'DSA' }, excerpt: 'Inorder, preorder and postorder, inorder with a stack. Building a heap, heap sort.' },
];

export const files: Resource[] = REAL ? [] : [...resources, ...extra];

export interface PageTag {
  from: number;
  to: number;
  nodeId: ID;
  topic?: string;
  /** How sure the reader is, 0 to 1. Under 0.7 asks a person to check. */
  conf: number;
}

const demo_pageTags: Record<ID, PageTag[]> = {
  'r-daa-greedy': [
    { from: 1, to: 3, nodeId: 'daa-m3', topic: 'Fractional knapsack', conf: 0.94 },
    { from: 4, to: 9, nodeId: 'daa-m3', topic: 'Dijkstra', conf: 0.97 },
    { from: 10, to: 12, nodeId: 'daa-m3', topic: 'Prim', conf: 0.91 },
    { from: 13, to: 14, nodeId: 'daa-m3', topic: 'Kruskal', conf: 0.88 },
  ],
  'r-daa-dp-photos': [
    { from: 1, to: 4, nodeId: 'daa-m3', topic: '0/1 knapsack', conf: 0.86 },
    { from: 5, to: 7, nodeId: 'daa-m3', topic: 'Matrix chain multiplication', conf: 0.81 },
    { from: 8, to: 9, nodeId: 'daa-m3', topic: 'Floyd-Warshall', conf: 0.62 },
  ],
  'r-daa-m1-ppt': [
    { from: 1, to: 9, nodeId: 'daa-m1', topic: 'Asymptotic notation', conf: 0.96 },
    { from: 10, to: 16, nodeId: 'daa-m1', topic: 'Recurrences', conf: 0.93 },
    { from: 17, to: 19, nodeId: 'daa-m1', topic: 'Master theorem', conf: 0.95 },
    { from: 20, to: 22, nodeId: 'daa-m1', topic: 'AVL trees', conf: 0.9 },
  ],
  'r-daa-qp24': [
    { from: 1, to: 2, nodeId: 'daa-m3', topic: 'Dijkstra', conf: 0.9 },
    { from: 3, to: 4, nodeId: 'daa-m3', topic: '0/1 knapsack', conf: 0.87 },
    { from: 5, to: 5, nodeId: 'daa-m4', topic: 'P, NP and NP-complete', conf: 0.89 },
  ],
  'r-cn-m3': [
    { from: 1, to: 14, nodeId: 'cn-m2', topic: 'IPv4 addressing and CIDR', conf: 0.95 },
    { from: 15, to: 26, nodeId: 'cn-m2', topic: 'Subnetting', conf: 0.96 },
    { from: 27, to: 38, nodeId: 'cn-m2', topic: 'Distance vector routing', conf: 0.92 },
    { from: 39, to: 48, nodeId: 'cn-m2', topic: 'Link state routing', conf: 0.9 },
  ],
  'r-cn-m2-notes': [
    { from: 1, to: 4, nodeId: 'cn-m3', topic: 'Error detection (CRC, checksum)', conf: 0.84 },
    { from: 5, to: 7, nodeId: 'cn-m2', topic: 'Stop-and-wait', conf: 0.79 },
    { from: 8, to: 10, nodeId: 'cn-m2', topic: 'Go-back-N', conf: 0.83 },
    { from: 11, to: 12, nodeId: 'cn-m2', topic: 'Selective repeat', conf: 0.66 },
  ],
  'r-cn-qp23': [
    { from: 1, to: 1, nodeId: 'cn-m2', topic: 'Subnetting', conf: 0.93 },
    { from: 2, to: 2, nodeId: 'cn-m2', topic: 'Distance vector routing', conf: 0.9 },
    { from: 3, to: 3, nodeId: 'cn-m2', topic: 'TCP and congestion control', conf: 0.88 },
  ],
  'r-cn-lab': [
    { from: 1, to: 20, nodeId: 'cn-m1', topic: 'Layering (OSI, TCP/IP)', conf: 0.72 },
    { from: 21, to: 36, nodeId: 'cn-m2', topic: 'TCP and congestion control', conf: 0.7 },
  ],
  'r-ml-svm': [{ from: 1, to: 6, nodeId: 'ml-m3', topic: 'Support vector machines', conf: 0.97 }],
  'r-ai-m3': [
    { from: 1, to: 5, nodeId: 'ai-m3', topic: 'Wumpus world', conf: 0.93 },
    { from: 6, to: 12, nodeId: 'ai-m3', topic: 'Propositional logic', conf: 0.91 },
    { from: 13, to: 18, nodeId: 'ai-m3', topic: 'First-order logic', conf: 0.88 },
  ],
  'r-mc-m3': [
    { from: 1, to: 8, nodeId: 'mc-m3', topic: 'USART', conf: 0.95 },
    { from: 9, to: 20, nodeId: 'mc-m3', topic: 'I2C and SPI', conf: 0.93 },
    { from: 21, to: 30, nodeId: 'mc-m3', topic: 'CAN', conf: 0.9 },
  ],
};
export const pageTags = REAL ? ({} as typeof demo_pageTags) : demo_pageTags;

/**
 * Signed in, where each file's pages go arrives with the class's files (NoteFile.tags) and is kept here, in place, so
 * a file stored against its subject still counts on the modules its pages were placed on.
 */
export function setPageTags(next: Record<ID, PageTag[]>) {
  for (const k of Object.keys(pageTags)) delete pageTags[k];
  Object.assign(pageTags, next);
}

/** What happened when each file arrived, newest first. */
export interface Arrival {
  fileId: ID;
  at: string;
  /** Same file forwarded again by others: kept once. */
  copies: number;
  state: 'reading' | 'placed' | 'check';
  /** The name it arrived with. Real arrivals are rarely named; Peerhall names them from the content. */
  arrivedAs: string;
  /** Pages read so far, while reading. */
  read?: number;
}

const demo_arrivals: Arrival[] = [
  { fileId: 'r-daa-dp-photos', arrivedAs: 'IMG-20261205-WA0031.jpg + 8 more', at: ago(0.05), copies: 4, state: 'reading', read: 6 },
  { fileId: 'r-cn-m2-notes', arrivedAs: 'Module 2.pdf', at: ago(28), copies: 2, state: 'placed' },
  { fileId: 'r-daa-greedy', arrivedAs: 'Presentation1++++.pdf', at: ago(50), copies: 11, state: 'placed' },
  { fileId: 'r-cn-m3', arrivedAs: 'MODULE 2 -Autosaved- -Autosaved-.pptx.pdf', at: ago(96), copies: 1, state: 'placed' },
];
export const arrivals = REAL ? ([] as typeof demo_arrivals) : demo_arrivals;

/** Which files each circle can see. Teacher files never leave their college. */
export type Circle = 'class' | 'college' | 'ktu';
/** The student's own college: the demo's fixed one, or (production) the one the server says, set once at start-up. */
export let HOME_COLLEGE = 'pce';
export const setHomeCollege = (id: string) => {
  HOME_COLLEGE = id;
};
export function inCircle(f: Resource, c: Circle) {
  if (f.institutionId === HOME_COLLEGE) return true;
  return c === 'ktu' && f.scope === 'global';
}
