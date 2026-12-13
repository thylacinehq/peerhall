/**
 * Google sign-in through Google Identity Services (GIS) and Supabase's signInWithIdToken, so Google's own screen
 * names Peerhall instead of the Supabase project host. The script loads lazily (only when the sign-in panel shows
 * in a real build) and if it does not arrive in time the caller falls back to the Supabase redirect.
 */
export const GOOGLE_CLIENT_ID: string =
  (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) || '1091510337745-ik1d4kuj5ualkf8o5qnjiuda4pj49m57.apps.googleusercontent.com';
export const GIS_SRC = 'https://accounts.google.com/gsi/client';
export const GIS_WAIT_MS = 8000;

export interface GisNotification {
  isNotDisplayed(): boolean;
  isSkippedMoment(): boolean;
  isDismissedMoment(): boolean;
  getDismissedReason?(): string;
}
export interface GisId {
  initialize(cfg: Record<string, unknown>): void;
  prompt(cb?: (n: GisNotification) => void): void;
  renderButton(el: HTMLElement, opts: Record<string, unknown>): void;
  cancel?(): void;
}

let loading: Promise<GisId> | null = null;

/** Loads the GIS script once. Rejects after `ms` or on a network/CSP failure; a rejection is not cached, so a retry can work. */
export function loadGis(ms = GIS_WAIT_MS): Promise<GisId> {
  const ready = (window as { google?: { accounts?: { id?: GisId } } }).google?.accounts?.id;
  if (ready) return Promise.resolve(ready);
  if (loading) return loading;
  loading = new Promise<GisId>((resolve, reject) => {
    const s = document.createElement('script');
    const done = (err?: Error) => {
      clearTimeout(timer);
      const gis = (window as { google?: { accounts?: { id?: GisId } } }).google?.accounts?.id;
      if (!err && gis) return resolve(gis);
      loading = null;
      s.remove();
      reject(err ?? new Error('Google sign-in did not load'));
    };
    const timer = setTimeout(() => done(new Error('Google sign-in took too long to load')), ms);
    s.src = GIS_SRC;
    s.async = true;
    s.onload = () => done();
    s.onerror = () => done(new Error('Google sign-in could not load'));
    document.head.appendChild(s);
  });
  return loading;
}

export function randomNonce(): string {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}
/** Google gets the SHA-256 hex of the nonce; Supabase gets the raw one and hashes it again to compare. */
export async function sha256Hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d), (x) => x.toString(16).padStart(2, '0')).join('');
}

export interface GoogleHandlers {
  /** Google handed back a token and it is on its way to Supabase (do not re-enable the button on focus changes now). */
  onCredential?(): void;
  /** The token went to Supabase and the session is set (the panel is about to unmount). */
  onSignedIn?(): void;
  /** Supabase (or the token step) failed: show the calm error. */
  onError(e: unknown): void;
  /** Closed or dismissed without choosing: just re-enable the button. */
  onDismissed(): void;
  /** The browser would not show the prompt (cooldown, blocked): show Google's own button instead. */
  onNeedButton(): void;
}
export interface GoogleSession {
  /** Shows Google's account chooser (FedCM where the browser has it). */
  prompt(): void;
  /** Draws Google's official button into `el`; its click opens the popup. */
  renderButton(el: HTMLElement): void;
}

/** Starts one sign-in attempt with a fresh nonce. `auth.signInWithGoogleIdToken(credential, rawNonce)` finishes it. */
export async function beginGoogle(
  gis: GisId,
  auth: { signInWithGoogleIdToken(credential: string, nonce: string): Promise<void> },
  h: GoogleHandlers,
  clientId = GOOGLE_CLIENT_ID,
): Promise<GoogleSession> {
  const raw = randomNonce();
  const hashed = await sha256Hex(raw);
  gis.initialize({
    client_id: clientId,
    nonce: hashed,
    ux_mode: 'popup',
    use_fedcm_for_prompt: true,
    auto_select: false,
    cancel_on_tap_outside: true,
    itp_support: true,
    callback: (r: { credential?: string }) => {
      if (!r.credential) return h.onDismissed();
      h.onCredential?.();
      auth.signInWithGoogleIdToken(r.credential, raw).then(() => h.onSignedIn?.(), h.onError);
    },
  });
  return {
    prompt: () =>
      gis.prompt((n) => {
        if (n.isNotDisplayed() || n.isSkippedMoment()) return h.onNeedButton();
        if (n.isDismissedMoment() && n.getDismissedReason?.() !== 'credential_returned') h.onDismissed();
      }),
    renderButton: (el) =>
      gis.renderButton(el, { type: 'standard', theme: 'outline', size: 'large', text: 'continue_with', shape: 'rectangular', logo_alignment: 'left', width: Math.min(400, Math.max(200, el.clientWidth || 320)) }),
  };
}
