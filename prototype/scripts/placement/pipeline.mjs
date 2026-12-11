// The pipeline lives in src/placement/pipeline.ts (shared with the browser). This adds keywords.json.
import { placePages as place } from '../../src/placement/pipeline.ts';
import { loadKeywords } from './shortlist.mjs';

export { prepare, SHORTLIST_K, DEFAULTS } from '../../src/placement/pipeline.ts';

export const placePages = (pages, args) => place(pages, { ...args, keywords: args.keywords ?? loadKeywords() });
