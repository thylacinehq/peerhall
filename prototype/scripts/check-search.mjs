import { build } from 'esbuild';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const r = await build({ stdin: { contents: "export * from './src/data/search';", resolveDir: root, loader: 'ts' }, bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'silent' });
const m = await import('data:text/javascript;base64,' + Buffer.from(r.outputFiles[0].text).toString('base64'));
console.log('docs', m.docs.length);
for (const [q, c] of [['dijkstra', 'class'], ['dijkstra negative', 'class'], ['subnet', 'class'], ['subnetting', 'ktu'], ['support vectors', 'class'], ['Prove that Dijkstra\'s algorithm finds shortest paths when every edge weight is non-negative.', 'ktu'], ['Explain TCP congestion control with slow start', 'ktu'], ['dijsktra', 'class'], ['knapsak', 'ktu'], ['xyzzy', 'ktu'], ['What is the kernel trick in SVM?', 'class'], ['CN M2', 'class'], ['mst', 'class'], ['dp knapsack', 'ktu'], ['dv routing', 'ktu'], ['svm', 'ktu'], ['gbn', 'ktu'], ['കമ്പ്യൂട്ടർ', 'ktu']]) {
  const res = m.search(q, c);
  console.log(`\n> "${q.slice(0,50)}" in ${c}: counts ${JSON.stringify(res.counts)} kinds ${JSON.stringify(res.byKind)} q=${res.question} topic=${JSON.stringify(res.topic)} sugg=${res.suggestion ?? ''}`);
  res.groups.slice(0, 4).forEach((g) => console.log('   ', g.kind, g.hits[0].doc.title.slice(0, 45), g.hits.map((h) => h.doc.page ?? '').join(','), '|', m.snippet(g.hits[0].doc.text, g.hits[0].terms, 90).map((p) => (p.hit ? `[${p.t}]` : p.t)).join('')));
}
