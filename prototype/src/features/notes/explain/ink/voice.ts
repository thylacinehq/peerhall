/**
 * Reading the tutor's lines aloud, behind a small interface. The web build speaks with speechSynthesis. A webview
 * without it (Android WebView, Linux WebKitGTK under Tauri) gets null, and the "Read aloud" switch is not shown;
 * a desktop or phone build can hand in its own Voice (a Tauri plugin over the OS voice) instead.
 */

export interface Speaking {
  /** Called when the voice actually starts (drawing waits for it). */
  onStart?: () => void;
  /** Called at word boundaries, with the character index, where the engine reports them. */
  onBoundary?: (charIndex: number) => void;
  /** Called once when it finishes, is cancelled, or fails. */
  onEnd?: () => void;
  cancel(): void;
}

export interface Voice {
  speak(text: string, o: { lang: string; rate: number }): Speaking;
}

interface SynthLike {
  speak(u: unknown): void;
  cancel(): void;
}
interface UtteranceLike {
  lang: string;
  rate: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  onboundary: ((e: { charIndex: number }) => void) | null;
}

/** The browser's voice, or null where there is none. `w` is for tests. */
export function webVoice(w: unknown = typeof window !== 'undefined' ? window : undefined): Voice | null {
  const win = w as { speechSynthesis?: SynthLike; SpeechSynthesisUtterance?: new (t: string) => UtteranceLike } | undefined;
  const synth = win?.speechSynthesis;
  const Utt = win?.SpeechSynthesisUtterance;
  if (!synth || typeof synth.speak !== 'function' || typeof Utt !== 'function') return null;
  return {
    speak(text, { lang, rate }) {
      synth.cancel();
      const u = new Utt(text);
      u.lang = lang;
      u.rate = Math.min(2, Math.max(0.5, rate));
      let ended = false;
      const h: Speaking = {
        cancel() {
          if (ended) return;
          ended = true;
          window.clearTimeout(guard);
          synth.cancel();
          h.onEnd?.();
        },
      };
      const end = () => {
        if (ended) return;
        ended = true;
        window.clearTimeout(guard);
        h.onEnd?.();
      };
      // Some engines never fire onend (Chrome drops long utterances): give up a little after it should be done.
      const guard = window.setTimeout(end, 2500 + (text.split(' ').length / 2.6 / u.rate) * 1000 * 1.6);
      u.onstart = () => h.onStart?.();
      u.onend = end;
      u.onerror = end;
      u.onboundary = (e) => h.onBoundary?.(e.charIndex);
      // Kept on the handle: a collected utterance stops firing events in Chrome.
      (h as unknown as { u: unknown }).u = u;
      synth.speak(u);
      return h;
    },
  };
}

/** The language to read a line in: the script decides (Malayalam, Hindi), else the page's language. */
export function langOf(text: string, fallback = 'en-IN'): string {
  if (/[ഀ-ൿ]/.test(text)) return 'ml-IN';
  if (/[ऀ-ॿ]/.test(text)) return 'hi-IN';
  return fallback;
}
