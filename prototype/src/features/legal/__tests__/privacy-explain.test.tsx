import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

// The notice says what goes to Google when someone uses "Explain this page", and only in a build that has it.
async function notice(explain: string) {
  vi.resetModules();
  vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co');
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'public');
  vi.stubEnv('VITE_FEATURE_EXPLAIN', explain);
  const { PrivacyPage } = await import('../PrivacyPage');
  return renderToStaticMarkup(<MemoryRouter><PrivacyPage /></MemoryRouter>);
}
afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

describe('privacy notice: Explain this page', () => {
  it('is there only when the feature is built in', async () => {
    expect(await notice('1')).toMatch(/Gemini AI, only when you use &quot;Explain this page&quot;/);
    expect(await notice('')).not.toMatch(/Gemini/);
  });
});
