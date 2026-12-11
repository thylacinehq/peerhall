#!/usr/bin/env node
// Usage: node scripts/placement/eval.mjs --labels labels.csv --pdf-dir public/samples
//          [--mode titles|notitle|noisy|both|all] [--subject daa] [--provider mock] [--pen-topic N] [--pen-module N]
// Compares placements to hand labels. Reports module and topic accuracy for raw BM25 (top-1 per
// page) and for the full pipeline (BM25 + LLM + Viterbi), accuracy per confidence level, and a
// module confusion table. Pages with no text layer are excluded and counted separately.
//
// Modes simulate how much the page text helps:
//   titles    demo page header removed, slide titles intact
//   notitle   same, and every syllabus topic name masked out of the text (body words only)
//   noisy     notitle, then 40% of the words dropped (seeded): a crude stand-in for OCR on photos
//   --no-keywords ablation: BM25 over topic and module names only, without keywords.json
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadSyllabus } from './syllabus.mjs';
import { extractPages, stripDemoHeader, maskTopicNames, dropWords } from './text.mjs';
import { parseLabels, labelsForFile } from './labels.mjs';
import { placePages } from './pipeline.mjs';
import { mockProvider } from './llm.mjs';
import { parseArgs } from './args.mjs';

const pct = (a, n) => (n ? `${((100 * a) / n).toFixed(1)}%` : 'n/a');
const LEVELS = ['high', 'medium', 'low'];

/** Score one mode. Returns plain numbers so tests and the CLI share it. */
export async function evaluate({ rows, pdfDir, subjects, mode, provider = mockProvider, opts = {}, defaultSubject = null, extract = extractPages, keywords }) {
  const files = [...new Set(rows.map((r) => r.file))];
  const allTopics = Object.values(subjects).flatMap((s) => s.modules.flatMap((m) => m.topics));
  const tot = { n: 0, noText: 0, bm25: { mod: 0, top: 0 }, full: { mod: 0, top: 0 }, topicN: 0, byConf: Object.fromEntries(LEVELS.map((l) => [l, { n: 0, mod: 0, top: 0, topicN: 0 }])), confusion: {} };
  for (const file of files) {
    const labels = labelsForFile(rows, file);
    const subjectId = [...labels.values()][0].subject ?? defaultSubject;
    if (!subjectId) throw new Error(`${file}: no subject (add the subject column or pass --subject)`);
    let pages = await extract(join(pdfDir, file));
    pages = pages.map((p) => {
      let t = stripDemoHeader(p.text);
      if (mode === 'notitle' || mode === 'noisy') t = maskTopicNames(t, allTopics).replace(/\s+/g, ' ').trim();
      if (mode === 'noisy') t = dropWords(t, 0.4, file);
      return { ...p, text: t, needsVision: p.needsVision };
    });
    const res = await placePages(pages, { subjects, subjectId, provider, opts, keywords });
    for (const r of res) {
      const lab = labels.get(r.page);
      if (!lab) continue;
      if (r.needs_vision) { tot.noText++; continue; }
      tot.n++;
      const wantMod = lab.module;
      const hasTopic = lab.topic !== '';
      if (hasTopic) tot.topicN++;
      const bmMod = (r.bm25?.module ?? 'none') === wantMod, bmTop = bmMod && r.bm25?.topic === lab.topic;
      const fMod = (r.module ?? 'none') === wantMod, fTop = fMod && r.topic === lab.topic;
      if (bmMod) tot.bm25.mod++;
      if (hasTopic && bmTop) tot.bm25.top++;
      if (fMod) tot.full.mod++;
      if (hasTopic && fTop) tot.full.top++;
      const c = tot.byConf[r.confidence];
      c.n++; if (fMod) c.mod++; if (hasTopic) { c.topicN++; if (fTop) c.top++; }
      const key = `${wantMod} -> ${r.module ?? 'none'}`;
      tot.confusion[key] = (tot.confusion[key] ?? 0) + 1;
    }
  }
  return tot;
}

export function formatReport(mode, t) {
  const L = [];
  L.push(`== ${mode}: ${t.n} labelled pages scored (${t.noText} excluded: no text layer), ${t.topicN} with a topic label`);
  L.push('method                     module     topic');
  L.push(`BM25 top-1 alone           ${pct(t.bm25.mod, t.n).padEnd(10)} ${pct(t.bm25.top, t.topicN)}`);
  L.push(`+ LLM + Viterbi (final)    ${pct(t.full.mod, t.n).padEnd(10)} ${pct(t.full.top, t.topicN)}`);
  L.push(`Viterbi gain               ${((100 * (t.full.mod - t.bm25.mod)) / (t.n || 1)).toFixed(1).padStart(5)} pts   ${((100 * (t.full.top - t.bm25.top)) / (t.topicN || 1)).toFixed(1).padStart(5)} pts`);
  L.push('by confidence (final):     pages   module     topic');
  for (const l of LEVELS) { const c = t.byConf[l]; L.push(`  ${l.padEnd(24)} ${String(c.n).padEnd(7)} ${pct(c.mod, c.n).padEnd(10)} ${pct(c.top, c.topicN)}`); }
  L.push('module confusion (true -> predicted : pages):');
  for (const [k, v] of Object.entries(t.confusion).sort()) L.push(`  ${k.padEnd(14)} ${v}`);
  return L.join('\n');
}

async function main() {
  const a = parseArgs(process.argv.slice(2));
  if (!a.labels) { console.error('usage: node scripts/placement/eval.mjs --labels labels.csv --pdf-dir public/samples [--mode titles|notitle|both]'); process.exit(2); }
  if (a.provider && a.provider !== 'mock') { console.error('eval runs the mock provider only; the anthropic provider needs a paid batch run'); process.exit(2); }
  const rows = parseLabels(readFileSync(a.labels, 'utf8'));
  const subjects = loadSyllabus();
  const opts = {};
  if (a.penTopic) opts.penTopic = Number(a.penTopic);
  if (a.penModule) opts.penModule = Number(a.penModule);
  const modes = { both: ['titles', 'notitle'], all: ['titles', 'notitle', 'noisy'] }[a.mode ?? 'both'] ?? [a.mode];
  const keywords = process.argv.includes('--no-keywords') ? {} : undefined;
  for (const mode of modes) {
    const t = await evaluate({ rows, pdfDir: resolve(a.pdfDir ?? 'public/samples'), subjects, mode, opts, defaultSubject: a.subject ?? null, keywords });
    console.log(formatReport(mode, t) + '\n');
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch((err) => { console.error(err.message); process.exit(1); });
