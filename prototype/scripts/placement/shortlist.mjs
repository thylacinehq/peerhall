// The BM25 code lives in src/placement/bm25.ts (shared with the browser). Only the file read is here.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildIndex as build } from '../../src/placement/bm25.ts';

export * from '../../src/placement/bm25.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
export const loadKeywords = (path = join(HERE, 'keywords.json')) => JSON.parse(readFileSync(path, 'utf8'));

/** Same as the shared buildIndex, but reads keywords.json when none are given. */
export const buildIndex = (subjects, subjectId, keywords = loadKeywords()) => build(subjects, subjectId, keywords);
