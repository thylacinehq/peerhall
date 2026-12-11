// Writes labels-demo.csv from the page tags in src/data/seed-notes.ts (demo data only).
// Usage: node scripts/placement/make-demo-labels.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PROTO_ROOT, loadSyllabus } from './syllabus.mjs';

const src = readFileSync(join(PROTO_ROOT, 'src', 'data', 'seed-notes.ts'), 'utf8');
const block = src.slice(src.indexOf('export const pageTags'), src.indexOf('What happened'));
const subjects = loadSyllabus();
const q = (s) => (/[",]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
const lines = ['file,page_from,page_to,module,topic,subject'];
for (const blk of block.split(/\n  '(?=r-)/).slice(1)) {
  const file = blk.slice(0, blk.indexOf("'"));
  for (const m of blk.matchAll(/from: (\d+), to: (\d+), nodeId: '([\w-]+)', topic: '([^']+)'/g)) {
    const subj = m[3].split('-')[0];
    const mod = subjects[subj].modules.find((x) => x.id === m[3]).code;
    lines.push([`${file}.pdf`, m[1], m[2], mod, q(m[4]), subj].join(','));
  }
}
const out = join(PROTO_ROOT, 'scripts', 'placement', 'labels-demo.csv');
writeFileSync(out, lines.join('\n') + '\n', 'utf8');
console.log(`WROTE ${out} (${lines.length - 1} ranges)`);
