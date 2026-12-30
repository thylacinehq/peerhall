import { describe, expect, it } from 'vitest';

// The build swaps Supabase's realtime and storage code for the stand-ins in supabase-lite.ts, which throw when used.
// Tests and local dev run the real packages, so only this check would notice a new use before it is live.
const files = import.meta.glob('/src/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const uses = (re: RegExp) => Object.keys(files).filter((f) => !f.includes('__tests__') && re.test(files[f]));

describe('supabase-lite', () => {
  it('nothing in the app opens a realtime channel or a storage bucket', () => {
    expect(Object.keys(files)).toContain('/src/data/api/client.ts');
    expect(uses(/\.(channel|removeChannel|removeAllChannels|getChannels)\(|\.realtime\b/)).toEqual([]);
    expect(uses(/\.storage\s*(\?\.|\.)\s*(from|createBucket|getBucket|listBuckets)\b/)).toEqual([]);
  });
});
