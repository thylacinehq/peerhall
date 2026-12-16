// S6 placement: keywords.json covers the KTU CSE 2024 S6 courses (supabase/reference/ktu-cse-2024/s6.json), so a page
// of S6 notes lands on the right module. Snippets are written the way a student's notes read, not copied from topic names.
import { describe, expect, it } from 'vitest';
import keywords from '../../../scripts/placement/keywords.json';
import type { Subjects } from '../syllabus';
import { buildIndex, scoreAll, shortlist } from '../bm25';

interface Course { short: string; category: string; modules: { n: number; title: string; topics: string[] }[] }
const files = import.meta.glob('../../../../supabase/reference/ktu-cse-2024/s6.json', { eager: true, import: 'default' });
const s6 = files['../../../../supabase/reference/ktu-cse-2024/s6.json'] as { courses: Course[] };

const subjects: Subjects = Object.fromEntries(s6.courses.map((c) => [c.short, {
  id: c.short,
  name: c.short,
  modules: c.modules.map((m) => ({ id: `${c.short}-M${m.n}`, code: `M${m.n}`, name: m.title, topics: m.topics })),
}]));

const kw = keywords as Record<string, unknown>;
const top = (subject: string, text: string, withKeywords = true) => {
  const index = buildIndex(subjects, subject, withKeywords ? keywords : {});
  const best = shortlist(scoreAll(index, text), 1)[0];
  return best === undefined ? null : index.cands[best];
};

describe('S6 keywords', () => {
  it('cover every topic of the four core theory courses and the PE-3 electives', () => {
    const theory = s6.courses.filter((c) => c.category === 'core' || c.category === 'program_elective');
    const missing = theory.flatMap((c) => c.modules.flatMap((m) => m.topics)).filter((t) => !Array.isArray(kw[t]) || (kw[t] as string[]).length === 0);
    expect(missing).toEqual([]);
    expect(theory.map((c) => c.short)).toEqual(expect.arrayContaining(['CD', 'ACS', 'FCS', 'DTPD']));
  });

  it('are keyed only by real topic names (a typo would silently do nothing)', () => {
    const allTopics = new Set(s6.courses.flatMap((c) => c.modules.flatMap((m) => m.topics)));
    const s6Keys = Object.keys(kw).slice(Object.keys(kw).indexOf('Compiler Structure'));
    expect(s6Keys.length).toBe(401);
    expect(s6Keys.filter((k) => !allTopics.has(k))).toEqual([]);
  });
});

describe('S6 placement picks the right module', () => {
  const cases: [string, string, string][] = [
    ['CD', 'Eliminate left recursion from the grammar E -> E + T | T and then left factor it.', 'M2'],
    ['CD', 'Compute FIRST and FOLLOW and build the LL(1) predictive parsing table.', 'M2'],
    ['CD', 'Construct the canonical collection of LR(1) items and the LALR table; show the shift reduce conflict.', 'M3'],
    ['CD', 'Write quadruples and triples for a = b * -c + b * -c in three address code.', 'M3'],
    ['CD', 'NFA to DFA by subset construction; yytext and yylex in a lex program.', 'M1'],
    ['CD', 'Apply local value numbering to the basic block; then loop unrolling and liveness with UEVAR and VARKILL.', 'M4'],
    ['ACS', 'Live migration of a VM: precopy rounds, dirty pages, stop and copy, downtime.', 'M3'],
    ['ACS', 'Single system image features of a cluster and checkpointing for recovery.', 'M2'],
    ['ACS', 'Microservices behind an API gateway with a service registry; Docker daemon and Dockerfile.', 'M4'],
    ['ACS', 'GPU computing with CUDA, multicore CPUs and multithreading, HPC versus HTC.', 'M1'],
    ['FCS', 'SQL injection with OR 1=1, stored and reflected XSS, CSRF token.', 'M2'],
    ['FCS', 'Nmap SYN scan of open ports, Wireshark display filter, ARP spoofing and MITM.', 'M3'],
    ['FCS', 'Buffer overflow overwrites the return address with shellcode; Metasploit payload.', 'M1'],
    ['FCS', 'SELinux enforcing mode, chmod file permissions and sudo on Linux.', 'M4'],
    ['DTPD', 'Draw an empathy map and a customer journey map with personas; ask the five whys.', 'M2'],
    ['DTPD', 'DFMEA: severity, occurrence, detection and the risk priority number; alpha and beta prototypes.', 'M4'],
    ['DTPD', 'Technology readiness level TRL and the business model canvas; patentability check.', 'M1'],
    ['DTPD', 'Divergent and convergent thinking, SCAMPER and brainstorming; proof of concept.', 'M3'],
    ['FOCR', 'RSA: choose p and q, n = pq, then Diffie Hellman key exchange.', 'M3'],
    ['DL', 'LSTM forget gate and BPTT for recurrent neural networks.', 'M3'],
  ];
  it.each(cases)('%s: "%s" -> %s', (subject, text, module) => {
    expect(top(subject, text)?.module).toBe(module);
  });

  // Notes full of textbook jargon that no topic name contains: only keywords.json can place these.
  const jargon: [string, string, string][] = [
    ['CD', 'quadruples, triples and indirect triples; backpatching the jumps', 'M3'],
    ['CD', 'UEVAR, VARKILL and LIVEOUT sets; the activation record prologue and epilogue', 'M4'],
    ['CD', 'yytext, yylex and yywrap; thompson construction then subset construction', 'M1'],
    ['ACS', 'precopy rounds until the dirty pages are few', 'M3'],
    ['ACS', 'gang scheduling on a beowulf, MTTF and MTTR', 'M2'],
    ['ACS', 'cgroups and namespaces; eureka and grpc', 'M4'],
    ['FCS', 'msfconsole payload, strcpy and shellcode', 'M1'],
    ['FCS', 'SPF and DKIM on SMTP, the DVWA and WebGoat labs', 'M2'],
    ['FCS', 'SYN flood from a botnet, smurf attack, tcpdump', 'M3'],
    ['FCS', 'NTLM and Kerberos, UAC prompts', 'M4'],
    ['DTPD', 'SCAMPER and six thinking hats, affinity diagram', 'M3'],
    ['DTPD', 'the risk priority number from severity, occurrence and detection', 'M4'],
    ['DTPD', 'five whys, says thinks does feels, touchpoints', 'M2'],
  ];
  it.each(jargon)('jargon %s: "%s" -> %s', (subject, text, module) => {
    expect(top(subject, text)?.module).toBe(module);
  });
  it('without keywords most jargon pages are lost', () => {
    const right = jargon.filter(([s, t, m]) => top(s, t, false)?.module === m).length;
    expect(right).toBeLessThanOrEqual(jargon.length / 2);
  });
});
