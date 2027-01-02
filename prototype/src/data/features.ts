/**
 * What is switched on. Staging (the demo) has everything, because it is all local. On the real build a feature that
 * needs a server piece that is not deployed yet stays off until someone sets its flag at build time, so nothing on
 * production looks like it worked when it did not.
 *
 *   VITE_FEATURE_FILE_SHARING=1   r2-sign Edge Function is deployed (sending files to the class)
 *   VITE_FEATURE_MODERATION=1     moderate-message Edge Function is deployed (stranger chats and requests get delivered)
 *   VITE_FEATURE_ACCOUNT_DELETE=1 delete-account Edge Function is deployed
 *   VITE_FEATURE_ASK=1            asking the class a question is stored on the server
 *   VITE_FEATURE_EXPLAIN=1        explain-page Edge Function is deployed ("Explain this page"; the server says who gets it)
 */
const real = !!(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY);
const flag = (v: unknown) => v === '1' || v === 'true';

export const isRealBuild = real;
export const features = {
  fileSharing: !real || flag(import.meta.env.VITE_FEATURE_FILE_SHARING),
  moderation: !real || flag(import.meta.env.VITE_FEATURE_MODERATION),
  accountDelete: !real || flag(import.meta.env.VITE_FEATURE_ACCOUNT_DELETE),
  ask: !real || flag(import.meta.env.VITE_FEATURE_ASK),
  explain: !real || flag(import.meta.env.VITE_FEATURE_EXPLAIN),
};
