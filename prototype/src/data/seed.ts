/**
 * Demo seed. Every college, person and message here is fictional.
 * Subjects, modules and topics follow the KTU 2024 scheme for S5 CSE, read from college-hosted
 * copies of the syllabus (Vidya Academy and SJCET Palai, fetched 2026-12-10; ktu.edu.in serves the
 * syllabus through a script and could not be read). Topic names are shortened from the module text.
 * Times are relative to "now" so "this week" always has content.
 */
import type {
  Channel,
  Deadline,
  Institution,
  KNode,
  KnowledgeEntry,
  Message,
  OtherCourse,
  Person,
  Question,
  Resource,
  Workspace,
} from './types';
import { REAL } from './mode';

/** ISO time `days` from today (negative = past) at hh:mm local. */
function at(days: number, hh: number, mm = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hh, mm, 0, 0);
  return d.toISOString();
}

export const ME = 'u-me';

/** The demo class's syllabus scheme, and an older one of the same university that some shared files were written for (#12). */
export const SCHEME = '2024';
export const OLD_SCHEME = '2019';

// ---------- Node tree ----------
const rawNodes: KNode[] = [
  { id: 'ktu', kind: 'board', name: 'APJ Abdul Kalam Technological University', code: 'KTU', parentId: null },
  { id: 'ktu-cse', kind: 'program', name: 'B.Tech Computer Science', code: 'CSE', parentId: 'ktu' },
  { id: 's5', kind: 'semester', name: 'Semester 5', code: 'S5', parentId: 'ktu-cse' },

  { id: 'daa', kind: 'subject', name: 'Design and Analysis of Algorithms', code: 'DAA', parentId: 's5', stage: 5, course: { code: 'PCCST502', credits: 4, slot: 'B' } },
  { id: 'daa-m1', kind: 'module', name: 'Analysis, recurrences and AVL trees', code: 'M1', parentId: 'daa' },
  { id: 'daa-m2', kind: 'module', name: 'Disjoint sets, graphs, divide and conquer', code: 'M2', parentId: 'daa' },
  { id: 'daa-m3', kind: 'module', name: 'Greedy, dynamic programming, backtracking', code: 'M3', parentId: 'daa' },
  { id: 'daa-m4', kind: 'module', name: 'Branch and bound, complexity, randomized algorithms', code: 'M4', parentId: 'daa' },

  { id: 'cn', kind: 'subject', name: 'Computer Networks', code: 'CN', parentId: 's5', stage: 5, course: { code: 'PCCST501', credits: 4, slot: 'A' } },
  { id: 'cn-m1', kind: 'module', name: 'Internet and application layer', code: 'M1', parentId: 'cn' },
  { id: 'cn-m2', kind: 'module', name: 'Transport and network layer', code: 'M2', parentId: 'cn' },
  { id: 'cn-m3', kind: 'module', name: 'Data link layer and wireless', code: 'M3', parentId: 'cn' },
  { id: 'cn-m4', kind: 'module', name: 'Network management and physical layer', code: 'M4', parentId: 'cn' },

  { id: 'ml', kind: 'subject', name: 'Machine Learning', code: 'ML', parentId: 's5', stage: 5, course: { code: 'PCCST503', credits: 3, slot: 'C' } },
  { id: 'ml-m1', kind: 'module', name: 'Introduction, estimation and regression', code: 'M1', parentId: 'ml' },
  { id: 'ml-m2', kind: 'module', name: 'Classification', code: 'M2', parentId: 'ml' },
  { id: 'ml-m3', kind: 'module', name: 'SVM and neural networks', code: 'M3', parentId: 'ml' },
  { id: 'ml-m4', kind: 'module', name: 'Unsupervised learning and ensembles', code: 'M4', parentId: 'ml' },

  // Not a core course: AI is one option for the PE-2 elective slot. This student chose it.
  { id: 'ai', kind: 'subject', name: 'Artificial Intelligence', code: 'AI', parentId: 's5', stage: 5, course: { code: 'PECST522', credits: 3, slot: 'E', elective: 'PE-2' } },
  { id: 'ai-m1', kind: 'module', name: 'Introduction to AI', code: 'M1', parentId: 'ai' },
  { id: 'ai-m2', kind: 'module', name: 'Search', code: 'M2', parentId: 'ai' },
  { id: 'ai-m3', kind: 'module', name: 'Knowledge-based agents', code: 'M3', parentId: 'ai' },
  { id: 'ai-m4', kind: 'module', name: 'Reinforcement learning', code: 'M4', parentId: 'ai' },

  // Project based: marks split 60 internal / 40 end-semester, unlike the 40/60 theory courses.
  { id: 'mc', kind: 'subject', name: 'Microcontrollers', code: 'MC', parentId: 's5', stage: 5, course: { code: 'PBCST504', credits: 4, slot: 'D' } },
  { id: 'mc-m1', kind: 'module', name: 'ARM Cortex-M architecture', code: 'M1', parentId: 'mc' },
  { id: 'mc-m2', kind: 'module', name: 'STM32 and peripheral programming', code: 'M2', parentId: 'mc' },
  { id: 'mc-m3', kind: 'module', name: 'Communication protocols and USB', code: 'M3', parentId: 'mc' },
  { id: 'mc-m4', kind: 'module', name: 'IoT, wireless, RTOS and TrustZone', code: 'M4', parentId: 'mc' },

  // Earlier stages, for the class's older notes. Subjects only: no modules are studied here now.
  { id: 's4', kind: 'semester', name: 'Semester 4', code: 'S4', parentId: 'ktu-cse' },
  { id: 'dbms', kind: 'subject', name: 'Database Management Systems', code: 'DBMS', parentId: 's4', stage: 4 },
  { id: 'os', kind: 'subject', name: 'Operating Systems', code: 'OS', parentId: 's4', stage: 4 },
  { id: 's3', kind: 'semester', name: 'Semester 3', code: 'S3', parentId: 'ktu-cse' },
  { id: 'dsa', kind: 'subject', name: 'Data Structures and Algorithms', code: 'DSA', parentId: 's3', stage: 3 },
];

/**
 * Topics per module. Names that page tags, past questions or progress already point at are kept
 * word for word (Go-back-N, Master theorem, ...); the rest follow the syllabus text.
 */
const TOPICS: Record<string, string[]> = {
  'daa-m1': ['Asymptotic notation', 'Best, worst and average case', 'Recurrences', 'Recursion tree and substitution', 'Master theorem', 'AVL trees'],
  'daa-m2': ['Disjoint sets', 'BFS and DFS', 'Strongly connected components', 'Topological sort', 'Merge sort', "Strassen's matrix multiplication"],
  'daa-m3': ['Fractional knapsack', 'Kruskal', 'Prim', 'Dijkstra', 'Floyd-Warshall', '0/1 knapsack', 'Matrix chain multiplication', 'N-Queens'],
  'daa-m4': ['Branch and bound', 'Travelling salesman', 'P, NP and NP-complete', 'Clique and vertex cover', 'Approximation algorithms', 'Bin packing', 'Monte Carlo and Las Vegas', 'Randomized quicksort'],
  'cn-m1': ['Layering (OSI, TCP/IP)', 'HTTP', 'FTP', 'Electronic mail', 'DNS', 'P2P and BitTorrent'],
  'cn-m2': ['UDP', 'Stop-and-wait', 'Go-back-N', 'Selective repeat', 'TCP and congestion control', 'Socket programming', 'IPv4 addressing and CIDR', 'Subnetting', 'Distance vector routing', 'Link state routing', 'Multicast routing', 'IPv6 and QoS'],
  'cn-m3': ['Error detection (CRC, checksum)', 'Data link control', 'Random access (ALOHA, CSMA)', 'Ethernet and VLAN', 'Connecting devices', 'Wireless LANs', 'Mobile IP'],
  'cn-m4': ['ASN.1 and SNMP', 'Data and signals', 'Digital transmission', 'Analog transmission', 'Bandwidth utilisation', 'Transmission media'],
  'ml-m1': ['ML paradigms', 'MLE and MAP', 'Feature representation and loss', 'Linear regression', 'Gradient descent'],
  'ml-m2': ['Logistic regression', 'Naive Bayes', 'KNN', 'Decision trees (ID3)'],
  'ml-m3': ['Support vector machines', 'Kernel functions', 'Perceptron and neural networks', 'Activation functions', 'Backpropagation'],
  'ml-m4': ['Hierarchical clustering', 'K-means', 'PCA', 'Multidimensional scaling', 'Ensemble learning', 'Cross validation and bias-variance'],
  'ai-m1': ['Foundation and history of AI', 'Agents and environments', 'Problem-solving agents'],
  'ai-m2': ['Uninformed search', 'Heuristic functions', 'A* search', 'Constraint satisfaction', 'Minimax and alpha-beta'],
  'ai-m3': ['Wumpus world', 'Propositional logic', 'First-order logic', 'Inference in first-order logic', 'Forward and backward chaining'],
  'ai-m4': ['Passive reinforcement learning', 'Active reinforcement learning (Q-learning)', 'Policy search', 'Apprenticeship and inverse RL'],
  'mc-m1': ['Embedded systems and embedded C', 'Cortex-M series', 'Registers, memory and buses'],
  'mc-m2': ['STM32U575 and the HAL', 'GPIO, displays and keypad', 'ADC and DAC', 'Interrupts and timers'],
  'mc-m3': ['USART', 'I2C and SPI', 'CAN', 'USB HID'],
  'mc-m4': ['IoT, MQTT and CoAP', 'GSM, Bluetooth and LoRa', 'RTOS and FreeRTOS', 'ARM TrustZone'],
};

/** The rest of S5: courses with no modules to study here. */
const demo_otherCourses: OtherCourse[] = [
  { code: 'PCCSL507', name: 'Networks lab', credits: 2, how: 'Lab' },
  { code: 'PCCSL508', name: 'Machine learning lab', credits: 2, how: 'Lab' },
  { name: 'Constitution of India', credits: 0, how: 'MOOC, no grade points' },
];
export const otherCourses = REAL ? ([] as typeof demo_otherCourses) : demo_otherCourses;

const demo_nodes: KNode[] = rawNodes.map((n) => (TOPICS[n.id] ? { ...n, topics: TOPICS[n.id] } : n));
export const nodes = REAL ? ([] as typeof demo_nodes) : demo_nodes;

// ---------- Institutions (fictional) ----------
const demo_institutions: Institution[] = [
  { id: 'pce', name: 'Periyar College of Engineering', short: 'PCE', city: 'Kochi', boardId: 'ktu' },
  { id: 'mit', name: 'Malabar Institute of Technology', short: 'MIT-K', city: 'Kozhikode', boardId: 'ktu' },
  { id: 'wgec', name: 'Western Ghats Engineering College', short: 'WGEC', city: 'Thrissur', boardId: 'ktu' },
];
export const institutions = REAL ? ([] as typeof demo_institutions) : demo_institutions;

// ---------- People (fictional) ----------
const demo_people: Person[] = [
  { id: ME, name: 'Aditi Nair', role: 'student', institutionId: 'pce', cohort: 'S5 CSE B' },
  { id: 'u-rahul', name: 'Rahul Menon', role: 'rep', institutionId: 'pce', cohort: 'S5 CSE B' },
  { id: 'u-fathima', name: 'Fathima Rasheed', role: 'student', institutionId: 'pce', cohort: 'S5 CSE B' },
  { id: 'u-arjun', name: 'Arjun Das', role: 'student', institutionId: 'pce', cohort: 'S5 CSE B' },
  { id: 'u-sneha', name: 'Sneha Pillai', role: 'student', institutionId: 'pce', cohort: 'S5 CSE B' },
  { id: 'u-nikhil', name: 'Nikhil Varghese', role: 'student', institutionId: 'pce', cohort: 'S5 CSE B' },
  { id: 'u-meera', name: 'Prof. Meera Krishnan', role: 'faculty', institutionId: 'pce' },
  { id: 'u-joseph', name: 'Dr. Joseph Thomas', role: 'faculty', institutionId: 'pce' },
  { id: 'u-anjali', name: 'Dr. Anjali Varma', role: 'faculty', institutionId: 'pce' },
  { id: 'u-harish', name: 'Prof. Harish Kumar', role: 'faculty', institutionId: 'pce' },
  { id: 'u-binu', name: 'Prof. Binu Mathew', role: 'faculty', institutionId: 'pce' },
  { id: 'u-examcell', name: 'Exam Cell, PCE', role: 'faculty', institutionId: 'pce' },
  { id: 'u-ameen', name: 'Ameen K', role: 'student', institutionId: 'mit', cohort: 'S5 CSE A' },
  { id: 'u-lakshmi', name: 'Dr. Lakshmi R', role: 'faculty', institutionId: 'mit' },
  { id: 'u-devika', name: 'Devika S', role: 'rep', institutionId: 'wgec', cohort: 'S5 CSE' },
  { id: 'u-sanjay', name: 'Sanjay George', role: 'mentor', institutionId: 'wgec' },
];
export const people = REAL ? ([] as typeof demo_people) : demo_people;

// ---------- Workspaces and channels ----------
const demo_workspaces: Workspace[] = [
  { id: 'ws-pce', name: 'Periyar College of Engineering', short: 'PCE', kind: 'college', institutionId: 'pce' },
  { id: 'ws-commons', name: 'KTU CSE Commons', short: 'KC', kind: 'community', institutionId: null },
];
export const workspaces = REAL ? ([] as typeof demo_workspaces) : demo_workspaces;

const demo_channels: Channel[] = [
  { id: 'c-ann', workspaceId: 'ws-pce', name: 'announcements', kind: 'announcements', visibility: 'public', topic: 'Official notices from the college, exam cell and department.' },
  { id: 'c-s5b', workspaceId: 'ws-pce', name: 's5-cse-b', kind: 'class', visibility: 'public', topic: 'Class channel. Notices from the class WhatsApp group, posted by anyone in the class.', nodeId: 's5' },
  { id: 'c-cn', workspaceId: 'ws-pce', name: 'computer-networks', kind: 'subject', visibility: 'public', topic: 'CN with Prof. Meera Krishnan.', nodeId: 'cn' },
  { id: 'c-daa', workspaceId: 'ws-pce', name: 'algorithms', kind: 'subject', visibility: 'public', topic: 'Design and Analysis of Algorithms with Dr. Joseph Thomas.', nodeId: 'daa' },
  { id: 'c-ml', workspaceId: 'ws-pce', name: 'machine-learning', kind: 'subject', visibility: 'public', topic: 'Machine Learning with Dr. Anjali Varma.', nodeId: 'ml' },
  { id: 'c-ask', workspaceId: 'ws-pce', name: 'ask', kind: 'qa', visibility: 'public', topic: 'Ask anything about S5. Accepted answers are kept.', nodeId: 's5' },
  { id: 'c-cnlab', workspaceId: 'ws-pce', name: 'cn-lab', kind: 'lab', visibility: 'public', topic: 'Lab programs, records, viva.', nodeId: 'cn' },
  { id: 'c-study', workspaceId: 'ws-pce', name: 'study-group', kind: 'class', visibility: 'private', topic: 'Four of us. Exam prep.', nodeId: 's5' },
  { id: 'dm-rahul', workspaceId: 'ws-pce', name: 'Rahul Menon', kind: 'dm', visibility: 'private', peerId: 'u-rahul' },
  { id: 'dm-fathima', workspaceId: 'ws-pce', name: 'Fathima Rasheed', kind: 'dm', visibility: 'private', peerId: 'u-fathima' },

  { id: 'c-kc-cn', workspaceId: 'ws-commons', name: 'cn-help', kind: 'qa', visibility: 'public', topic: 'Computer Networks help across KTU colleges.', nodeId: 'cn' },
  { id: 'c-kc-daa', workspaceId: 'ws-commons', name: 'daa-help', kind: 'qa', visibility: 'public', topic: 'Algorithms help across KTU colleges.', nodeId: 'daa' },
  { id: 'c-kc-intro', workspaceId: 'ws-commons', name: 'introductions', kind: 'class', visibility: 'public', topic: 'Say which college and semester you are in.' },
];
export const channels = REAL ? ([] as typeof demo_channels) : demo_channels;

// ---------- Messages ----------
const demo_messages: Message[] = [
  // announcements
  { id: 'm1', channelId: 'c-ann', authorId: 'u-examcell', at: at(-3, 10, 5), source: { kind: 'email', label: 'examcell@pce (demo)' },
    body: 'Second series examination for S5 starts next Wednesday. Timetable attached. Students with attendance below 75% must meet their tutor before Monday.', resourceIds: ['r-series-tt'] },
  { id: 'm2', channelId: 'c-ann', authorId: 'u-examcell', at: at(-1, 16, 40), source: { kind: 'lms', label: 'College portal' },
    body: 'Semester fee payment closes on Friday at 5 pm. Late payment carries a fine.' },
  { id: 'm3', channelId: 'c-ann', authorId: 'u-meera', at: at(0, 9, 12), source: { kind: 'classroom', label: 'CN, S5 CSE B' },
    body: 'Tomorrow\'s CN class moves to the seminar hall, 10 am.' },

  // class channel
  { id: 'm10', channelId: 'c-s5b', authorId: 'u-rahul', at: at(-2, 20, 14), source: { kind: 'whatsapp', label: 'S5 CSE B (official)', originalSender: 'Prof. Meera Krishnan' },
    body: 'CN Assignment 2 is up. Five questions from Module 3 (CRC and ALOHA numericals), handwritten, submit in class on Friday.' },
  { id: 'm11', channelId: 'c-s5b', authorId: 'u-arjun', at: at(-2, 20, 31), source: { kind: 'native' }, body: 'Individual or group?' },
  { id: 'm12', channelId: 'c-s5b', authorId: 'u-rahul', at: at(-2, 20, 36), source: { kind: 'native' }, body: 'Individual. Ma\'am said so in class.', parentId: 'm11' },
  { id: 'm13', channelId: 'c-s5b', authorId: 'u-rahul', at: at(-1, 18, 2), source: { kind: 'whatsapp', label: 'S5 CSE B (official)', originalSender: 'Lab in-charge' },
    body: 'CN lab record submission on Monday. Programs 1 to 6 must be signed.' },
  { id: 'm14', channelId: 'c-s5b', authorId: 'u-sneha', at: at(-1, 18, 20), source: { kind: 'native' }, body: 'Does program 6 need the output screenshots or just the code?' },
  { id: 'm15', channelId: 'c-s5b', authorId: 'u-nikhil', at: at(-1, 18, 26), source: { kind: 'native' }, body: 'Code and one sample output, last batch did the same.', parentId: 'm14' },
  { id: 'm16', channelId: 'c-s5b', authorId: 'u-rahul', at: at(0, 8, 50), source: { kind: 'telegram', label: 'KTU Updates (channel)' },
    body: 'KTU has published the revised S5 exam schedule. Our series exam dates do not change.' },

  // computer networks
  { id: 'm20', channelId: 'c-cn', authorId: 'u-meera', at: at(-4, 11, 0), source: { kind: 'classroom', label: 'CN, S5 CSE B' },
    body: 'Module 2 slides are uploaded: IPv4 addressing, subnetting, distance vector and link state routing.', resourceIds: ['r-cn-m3'] },
  { id: 'm21', channelId: 'c-cn', authorId: 'u-fathima', at: at(-3, 21, 10), source: { kind: 'native' }, questionId: 'q2',
    body: 'What is the actual difference between flow control and congestion control in TCP? Both slow the sender down.' },
  { id: 'm22', channelId: 'c-cn', authorId: 'u-nikhil', at: at(-3, 21, 34), source: { kind: 'native' }, parentId: 'm21',
    body: 'Flow control protects the receiver: the receiver advertises a window and the sender stays inside it. Congestion control protects the network: the sender guesses capacity from losses and delays and keeps its own congestion window.' },
  { id: 'm23', channelId: 'c-cn', authorId: 'u-fathima', at: at(-3, 21, 40), source: { kind: 'native' }, parentId: 'm21', body: 'So the sender uses the smaller of the two windows?' },
  { id: 'm24', channelId: 'c-cn', authorId: 'u-nikhil', at: at(-3, 21, 42), source: { kind: 'native' }, parentId: 'm21', body: 'Yes, min(rwnd, cwnd).' },
  { id: 'm25', channelId: 'c-cn', authorId: 'u-arjun', at: at(-1, 10, 15), source: { kind: 'native' }, body: 'Malabar\'s 2023 CN paper is in the library, Module 2 has a subnetting question almost every year.', resourceIds: ['r-cn-qp23'] },

  // algorithms
  { id: 'm30', channelId: 'c-daa', authorId: 'u-joseph', at: at(-5, 12, 0), source: { kind: 'classroom', label: 'DAA, S5 CSE B' },
    body: 'Greedy notes for Module 3 are shared. Read the Dijkstra proof before Thursday.' },
  { id: 'm31', channelId: 'c-daa', authorId: 'u-arjun', at: at(-2, 22, 5), source: { kind: 'native' }, questionId: 'q1',
    body: 'Why does Dijkstra fail when there is a negative edge? The algorithm still finishes.' },
  { id: 'm32', channelId: 'c-daa', authorId: 'u-fathima', at: at(-2, 22, 30), source: { kind: 'native' }, parentId: 'm31',
    body: 'It finishes, but with wrong distances. Dijkstra finalises the closest unvisited vertex and never revisits it. That is only safe if no later path can be shorter, which holds when every edge is non-negative. A negative edge found later can make an already finalised vertex cheaper, and Dijkstra will not update it. Use Bellman-Ford for graphs with negative edges.', resourceIds: ['r-daa-greedy'] },
  { id: 'm33', channelId: 'c-daa', authorId: 'u-arjun', at: at(-2, 22, 41), source: { kind: 'native' }, parentId: 'm31', body: 'That makes sense. Accepting this.' },
  { id: 'm34', channelId: 'c-daa', authorId: 'u-sneha', at: at(-1, 9, 30), source: { kind: 'native' }, questionId: 'q6', body: 'Module 3 has both knapsacks. Do we write the greedy one or the DP one if the question just says knapsack?' },

  // machine learning
  { id: 'm40', channelId: 'c-ml', authorId: 'u-nikhil', at: at(-1, 23, 2), source: { kind: 'native' }, questionId: 'q4',
    body: 'Why does an SVM only care about the support vectors? The other points just drop out of the answer.' },

  // ask
  { id: 'm50', channelId: 'c-ask', authorId: ME, at: at(-1, 19, 5), source: { kind: 'native' }, questionId: 'q3',
    body: 'Is the series 2 portion for CN Modules 3 and 4, or does Module 2 come again?' },
  { id: 'm51', channelId: 'c-ask', authorId: 'u-rahul', at: at(-1, 19, 22), source: { kind: 'native' }, parentId: 'm50',
    body: 'Only 3 and 4. Ma\'am confirmed in class, and it is in the timetable notice.', resourceIds: ['r-series-tt'] },

  // cn lab
  { id: 'm60', channelId: 'c-cnlab', authorId: 'u-rahul', at: at(-6, 15, 0), source: { kind: 'whatsapp', label: 'CN Lab S5 B', originalSender: 'Lab in-charge' },
    body: 'Lab manual for this semester attached. Program 5 is the TCP file server and client.', resourceIds: ['r-cn-lab'] },
  { id: 'm61', channelId: 'c-cnlab', authorId: 'u-sneha', at: at(-2, 14, 10), source: { kind: 'native' }, body: 'My file client hangs after the first file. Anyone else?' },
  { id: 'm62', channelId: 'c-cnlab', authorId: 'u-arjun', at: at(-2, 14, 25), source: { kind: 'native' }, parentId: 'm61', body: 'You are probably not closing the socket on the server side after sending, so the client keeps waiting for more data.' },

  // study group (private)
  { id: 'm70', channelId: 'c-study', authorId: 'u-fathima', at: at(-1, 21, 0), source: { kind: 'native' }, body: 'Library tomorrow at 4 for DAA? I will bring last year\'s papers.' },
  { id: 'm71', channelId: 'c-study', authorId: ME, at: at(-1, 21, 8), source: { kind: 'native' }, body: 'In. Can we also do subnetting problems?' },

  // DMs
  { id: 'm80', channelId: 'dm-rahul', authorId: 'u-rahul', at: at(-1, 17, 0), source: { kind: 'native' }, body: 'Can you collect the assignment sheets from the back benches on Friday?' },
  { id: 'm81', channelId: 'dm-rahul', authorId: ME, at: at(-1, 17, 3), source: { kind: 'native' }, body: 'Sure.' },
  { id: 'm82', channelId: 'dm-fathima', authorId: 'u-fathima', at: at(0, 7, 45), source: { kind: 'native' }, body: 'Sent you my greedy notes, the Dijkstra page is the useful one.' },

  // commons
  { id: 'm90', channelId: 'c-kc-cn', authorId: 'u-ameen', at: at(-4, 19, 30), source: { kind: 'native' }, questionId: 'q5',
    body: 'Is go-back-N in our syllabus or only selective repeat? Malabar slides cover both.' },
  { id: 'm91', channelId: 'c-kc-cn', authorId: 'u-sanjay', at: at(-4, 20, 2), source: { kind: 'native' }, parentId: 'm90',
    body: 'Both are in Module 2 under the transport layer. Past papers ask you to compare them on window size and retransmission, so learn them together.' },
  { id: 'm92', channelId: 'c-kc-daa', authorId: 'u-devika', at: at(-3, 18, 0), source: { kind: 'native' },
    body: 'Uploaded the 2024 DAA question paper from WGEC with answer outlines for the DP questions.', resourceIds: ['r-daa-qp24'] },
  { id: 'm93', channelId: 'c-kc-intro', authorId: 'u-devika', at: at(-8, 10, 0), source: { kind: 'native' }, body: 'Devika, S5 CSE rep at WGEC Thrissur. Happy to share our notes.' },
  { id: 'm94', channelId: 'c-kc-intro', authorId: 'u-ameen', at: at(-7, 12, 0), source: { kind: 'native' }, body: 'Ameen, S5 CSE A at MIT-K Kozhikode.' },
];
export const messages = REAL ? ([] as typeof demo_messages) : demo_messages;

// ---------- Resources ----------
const demo_resources: Resource[] = [
  { id: 'r-series-tt', title: 'Series exam 2 timetable, S5', kind: 'notice', nodeId: 's5', institutionId: 'pce', uploaderId: 'u-examcell', at: at(-3, 10, 5), scope: 'college', pages: 1,
    source: { kind: 'email', label: 'examcell@pce (demo)' }, excerpt: 'Series exam 2 for S5 from Wednesday. Every subject covers Modules 3 and 4. One paper per day, 9:30 am.' },
  { id: 'r-cn-m3', title: 'CN Module 2 slides: addressing and routing', kind: 'slides', nodeId: 'cn-m2', institutionId: 'pce', uploaderId: 'u-meera', at: at(-4, 11, 0), scope: 'college', pages: 48,
    source: { kind: 'classroom', label: 'CN, S5 CSE B' }, excerpt: 'IPv4 classes, CIDR, subnetting with worked examples, distance vector routing (Bellman-Ford), count-to-infinity, link state routing with Dijkstra.' },
  { id: 'r-cn-qp23', title: 'Computer Networks, series paper 2023', kind: 'question-paper', nodeId: 'cn', institutionId: 'mit', uploaderId: 'u-lakshmi', at: at(-20, 9, 0), scope: 'global', pages: 3, scheme: OLD_SCHEME,
    source: { kind: 'lms', label: 'MIT-K portal' }, excerpt: 'Q4: Divide 192.168.10.0/24 into 6 subnets. Q7: Compare distance vector and link state routing. Q9: Explain TCP congestion control with slow start.' },
  { id: 'r-cn-lab', title: 'CN lab manual, S5', kind: 'lab-manual', nodeId: 'cn', institutionId: 'pce', uploaderId: 'u-rahul', at: at(-6, 15, 0), scope: 'college', pages: 36,
    source: { kind: 'whatsapp', label: 'CN Lab S5 B' }, excerpt: 'Program 5: TCP file server and client. Close the connection after the transfer so the client sees end of file.' },
  { id: 'r-daa-greedy', title: 'Greedy method notes (knapsack, Kruskal, Prim, Dijkstra)', kind: 'notes', nodeId: 'daa-m3', institutionId: 'pce', uploaderId: 'u-fathima', at: at(-5, 12, 0), scope: 'college', pages: 14, scheme: SCHEME,
    source: { kind: 'classroom', label: 'DAA, S5 CSE B' }, excerpt: 'Dijkstra assumes non-negative edge weights: once a vertex is extracted its distance is final. Counter-example with a negative edge on page 6. Bellman-Ford handles negative edges in O(VE). Prim grows one tree from any start vertex; Kruskal adds the cheapest edge that makes no cycle. Fractional knapsack: take items in order of value per kilogram. Greedy-choice property: a locally best choice can be extended to an optimal solution.' },
  { id: 'r-daa-qp24', title: 'DAA, university paper 2024 with DP outlines', kind: 'question-paper', nodeId: 'daa', institutionId: 'wgec', uploaderId: 'u-devika', at: at(-3, 18, 0), scope: 'global', pages: 5,
    source: { kind: 'native' }, excerpt: 'Q11: 0/1 knapsack with dynamic programming, table method. Q12: Matrix chain multiplication. Q14: Prove Dijkstra correct for non-negative weights. Q16: Explain P, NP and NP-complete with an example.' },
  { id: 'r-ml-svm', title: 'SVM margin, worked examples', kind: 'notes', nodeId: 'ml-m3', institutionId: 'wgec', uploaderId: 'u-sanjay', at: at(-12, 18, 0), scope: 'global', pages: 6,
    source: { kind: 'telegram', label: 'WGEC CSE notes' }, excerpt: 'Maximise the margin 2/||w||. Only points on the margin get non-zero weight: these are the support vectors. A two-point example worked by hand, then the kernel trick for a ring of points.' },
  { id: 'r-ai-m3', title: 'AI Module 3 notes: logic and the Wumpus world', kind: 'notes', nodeId: 'ai-m3', institutionId: 'pce', uploaderId: 'u-nikhil', at: at(-7, 21, 0), scope: 'college', pages: 18,
    source: { kind: 'whatsapp', label: 'S5 CSE B (WhatsApp)' }, excerpt: 'Wumpus world percepts and what the agent can infer. Propositional logic, modus ponens, resolution. First-order logic with quantifiers and unification.' },
  { id: 'r-mc-m3', title: 'MC Module 3: USART, I2C, SPI and CAN', kind: 'slides', nodeId: 'mc-m3', institutionId: 'pce', uploaderId: 'u-binu', at: at(-9, 10, 0), scope: 'college', pages: 30,
    source: { kind: 'classroom', label: 'MC, S5 CSE B' }, excerpt: 'Serial frames and baud rate, I2C start and stop conditions, SPI modes, CAN arbitration between STM32 boards, a USB HID keyboard.' },
];
export const resources = REAL ? ([] as typeof demo_resources) : demo_resources;

// ---------- Questions ----------
const demo_questions: Question[] = [
  { id: 'q1', messageId: 'm31', status: 'resolved', acceptedMessageId: 'm32', nodeId: 'daa-m3' },
  { id: 'q2', messageId: 'm21', status: 'answered', nodeId: 'cn-m2' },
  { id: 'q3', messageId: 'm50', status: 'answered', nodeId: 'cn' },
  { id: 'q4', messageId: 'm40', status: 'open', nodeId: 'ml-m3' },
  { id: 'q5', messageId: 'm90', status: 'answered', nodeId: 'cn-m2' },
  { id: 'q6', messageId: 'm34', status: 'open', nodeId: 'daa-m3' },
];
export const questions = REAL ? ([] as typeof demo_questions) : demo_questions;

// ---------- Knowledge entries (kept answers) ----------
const demo_knowledge: KnowledgeEntry[] = [
  { id: 'k1', title: 'Why Dijkstra gives wrong answers with negative edges', nodeId: 'daa-m3', institutionId: 'pce', authorId: 'u-fathima', fromQuestionId: 'q1', scope: 'college', at: at(-2, 22, 41),
    usedBy: 212, checkedBy: 'u-joseph', licence: 'CC BY 4.0',
    body: 'Dijkstra finalises the closest unvisited vertex and never revisits it. That is safe only when no later path can be shorter, which holds when all edges are non-negative. A negative edge discovered later can lower the cost of a vertex that is already final, and Dijkstra will not update it. Use Bellman-Ford when negative edges are possible.',
    citations: [{ kind: 'message', id: 'm32' }, { kind: 'resource', id: 'r-daa-greedy' }] },
  { id: 'k4', title: 'Prim or Kruskal: which one to write in the exam', nodeId: 'daa-m3', institutionId: 'mit', authorId: 'u-ameen', scope: 'global', at: at(-9, 21, 0),
    usedBy: 88, licence: 'CC BY 4.0',
    body: 'Both give a minimum spanning tree. Kruskal sorts all edges and adds the cheapest one that does not make a cycle, so it suits sparse graphs and is easy to trace by hand. Prim grows one tree from a start vertex, so it suits dense graphs. If the question gives an edge list, trace Kruskal; if it gives an adjacency matrix, trace Prim.',
    citations: [{ kind: 'resource', id: 'r-daa-greedy' }] },
  { id: 'k5', title: 'Fractional knapsack is greedy, 0/1 knapsack is not', nodeId: 'daa-m3', institutionId: 'wgec', authorId: 'u-devika', scope: 'global', at: at(-6, 19, 0),
    usedBy: 141, licence: 'CC BY-SA 4.0',
    body: 'Taking items in order of value per kilogram is optimal only when you may take a fraction of an item. With whole items only, a high-ratio item can block a better combination, so 0/1 knapsack needs dynamic programming, later in the same module.',
    citations: [{ kind: 'resource', id: 'r-daa-qp24' }] },
  { id: 'k6', title: 'Subnetting into 6 subnets: why /27, not /26', nodeId: 'cn-m2', institutionId: 'pce', authorId: 'u-nikhil', scope: 'college', at: at(-1, 22, 0),
    usedBy: 34, licence: 'CC BY 4.0',
    body: 'Six subnets need 3 borrowed bits, because 2 bits give only 4 subnets. A /24 plus 3 bits is /27: 8 subnets of 32 addresses, 30 usable hosts each. /26 is only 4 subnets.',
    citations: [{ kind: 'resource', id: 'r-cn-m3' }, { kind: 'resource', id: 'r-cn-qp23' }] },
  { id: 'k2', title: 'Go-back-N and selective repeat are both in Module 2', nodeId: 'cn-m2', institutionId: 'wgec', authorId: 'u-sanjay', fromQuestionId: 'q5', scope: 'global', at: at(-4, 20, 2),
    usedBy: 57, licence: 'CC BY 4.0',
    body: 'Both protocols are in the transport layer half of Module 2. Past papers usually ask for a comparison on window size and retransmission, so study them together.',
    citations: [{ kind: 'message', id: 'm91' }] },
  { id: 'k3', title: 'Why only the support vectors decide an SVM', nodeId: 'ml-m3', institutionId: 'wgec', authorId: 'u-sanjay', scope: 'global', at: at(-12, 18, 0),
    usedBy: 309, licence: 'CC BY 4.0',
    body: 'An SVM places the boundary to make the margin as wide as possible, and the margin is set by the closest points of each class. Only those closest points, the support vectors, get non-zero weight in the solution. Move any other point without crossing the margin and the boundary does not change.',
    citations: [{ kind: 'resource', id: 'r-ml-svm' }] },
];
export const knowledge = REAL ? ([] as typeof demo_knowledge) : demo_knowledge;

// ---------- Deadlines ----------
const demo_deadlines: Deadline[] = [
  { id: 'd1', title: 'CN Assignment 2 (Module 3, handwritten)', due: at(2, 9, 0), nodeId: 'cn-m3', institutionId: 'pce', sourceMessageId: 'm10' },
  { id: 'd2', title: 'Semester fee payment', due: at(2, 17, 0), nodeId: 's5', institutionId: 'pce', sourceMessageId: 'm2' },
  { id: 'd3', title: 'CN lab record, programs 1 to 6 signed', due: at(4, 9, 0), nodeId: 'cn', institutionId: 'pce', sourceMessageId: 'm13' },
  { id: 'd4', title: 'Series exam 2 begins', due: at(6, 9, 30), nodeId: 's5', institutionId: 'pce', sourceMessageId: 'm1' },
];
export const deadlines = REAL ? ([] as typeof demo_deadlines) : demo_deadlines;
