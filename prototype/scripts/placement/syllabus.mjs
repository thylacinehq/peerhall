// Reads the syllabus tree (subjects, modules, topics) straight out of src/data/seed.ts so the
// placement scripts never keep a second copy. Regex based on purpose: no TS toolchain in scripts.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PROTO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

export function parseSeed(src) {
  const nodes = [...src.matchAll(/\{ id: '([\w-]+)', kind: '(subject|module)', name: '([^']+)', code: '([^']+)'/g)].map((m) => ({
    id: m[1], kind: m[2], name: m[3], code: m[4],
  }));
  const block = src.slice(src.indexOf('const TOPICS'), src.indexOf('export const nodes'));
  const topics = {};
  for (const m of block.matchAll(/'([\w-]+)': \[([^\]]*)\]/g)) {
    topics[m[1]] = [...m[2].matchAll(/'([^']+)'|"([^"]+)"/g)].map((x) => x[1] ?? x[2]);
  }
  const subjects = {};
  for (const n of nodes.filter((x) => x.kind === 'subject')) subjects[n.id] = { id: n.id, name: n.name, modules: [] };
  for (const n of nodes.filter((x) => x.kind === 'module')) {
    const subj = n.id.split('-')[0];
    subjects[subj]?.modules.push({ id: n.id, code: n.code, name: n.name, topics: topics[n.id] ?? [] });
  }
  return subjects;
}

export function loadSyllabus(root = PROTO_ROOT) {
  return parseSeed(readFileSync(join(root, 'src', 'data', 'seed.ts'), 'utf8'));
}

/** Flat candidate list for one subject: one entry per topic. */
export function candidatesFor(subjects, subjectId) {
  const s = subjects[subjectId];
  if (!s) throw new Error(`unknown subject "${subjectId}" (have: ${Object.keys(subjects).join(', ')})`);
  return s.modules.flatMap((m) => m.topics.map((t) => ({ moduleId: m.id, module: m.code, moduleName: m.name, topic: t })));
}
