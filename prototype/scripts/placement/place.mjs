#!/usr/bin/env node
// Usage: node scripts/placement/place.mjs <pdf> --subject daa [--provider mock|anthropic] [--dry-run]
//        [--pen-topic 0.35] [--pen-module 1.0] [--out file.json]
// Prints JSON: one entry per page { page, module, topic, confidence, reasons, ... }.
import { basename } from 'node:path';
import { pathToFileURL } from 'node:url';
import { writeFileSync } from 'node:fs';
import { loadSyllabus } from './syllabus.mjs';
import { extractPages } from './text.mjs';
import { buildIndex } from './shortlist.mjs';
import { prepare, placePages } from './pipeline.mjs';
import { parseArgs } from './args.mjs';
import { mockProvider, anthropicProvider, buildBatch, estimateCost } from './llm.mjs';

const usd = (n) => '$' + n.toFixed(4);

export function dryRunReport(pages, subjects, subjectId, fileId) {
  const index = buildIndex(subjects, subjectId);
  const { jobs } = prepare(pages, index);
  const ctx = { fileId, subjectName: subjects[subjectId].name, cands: index.cands };
  const batch = buildBatch(jobs, ctx);
  return { batch, cost: estimateCost(batch.requests), skippedNoText: pages.filter((p) => p.needsVision).length };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const pdf = args._[0];
  if (!pdf || !args.subject) {
    console.error('usage: node scripts/placement/place.mjs <pdf> --subject daa [--provider mock|anthropic] [--dry-run]');
    process.exit(2);
  }
  const subjects = loadSyllabus();
  if (!subjects[args.subject]) { console.error(`unknown subject "${args.subject}" (have: ${Object.keys(subjects).join(', ')})`); process.exit(2); }
  const pages = await extractPages(pdf);
  const fileId = basename(pdf).replace(/\.pdf$/i, '');

  if (args.dryRun) {
    const { batch, cost, skippedNoText } = dryRunReport(pages, subjects, args.subject, fileId);
    console.log(JSON.stringify(batch, null, 2));
    console.error(`dry run: ${cost.requests} requests (${skippedNoText} pages have no text layer and are skipped), ~${cost.inputTokens} input + ${cost.outputTokens} output tokens, ~${usd(cost.usd)} via Batches API. Nothing was sent.`);
    return;
  }

  let provider = mockProvider;
  if (args.provider === 'anthropic') {
    if (!process.env.ANTHROPIC_API_KEY) { console.error('provider anthropic needs ANTHROPIC_API_KEY. Use --dry-run to see the batch, or --provider mock.'); process.exit(2); }
    const index = buildIndex(subjects, args.subject);
    provider = anthropicProvider({ fileId, subjectName: subjects[args.subject].name, cands: index.cands });
  } else if (args.provider !== 'mock') { console.error(`unknown provider "${args.provider}"`); process.exit(2); }

  const opts = {};
  if (args.penTopic) opts.penTopic = Number(args.penTopic);
  if (args.penModule) opts.penModule = Number(args.penModule);
  const result = await placePages(pages, { subjects, subjectId: args.subject, provider, opts });
  const json = JSON.stringify({ file: basename(pdf), subject: args.subject, provider: provider.name, pages: result }, null, 2);
  if (args.out) writeFileSync(args.out, json, 'utf8'); else console.log(json);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch((err) => { console.error(err.message); process.exit(1); });
