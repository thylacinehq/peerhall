/** @type {import('tailwindcss').Config} */
// Tokens are CSS variables holding full OKLCH colours, so Tailwind cannot split them into channels.
// color-mix gives opacity modifiers (bg-copper/70) a real meaning; without a modifier <alpha-value>
// is 1 and the colour is unchanged. Before 0.7.0 every /NN modifier on a token silently drew nothing.
const v = (name) => `color-mix(in oklch, var(--${name}) calc(<alpha-value> * 100%), transparent)`;
export default {
  // The staging-only tour (src/features/staging) is left out of production CSS; a staging build sets VITE_STAGING_TOUR=1.
  // Tests are not shipped UI: their ids and strings ('m-2') would otherwise become real classes.
  content: ['./index.html', './src/**/*.{ts,tsx}', '!./src/**/__tests__/**', '!./src/**/*.test.{ts,tsx}', ...(process.env.VITE_STAGING_TOUR === '1' ? [] : ['!./src/features/staging/**'])],
  theme: {
    extend: {
      colors: {
        paper: v('paper'), sheet: v('sheet'), sunk: v('sunk'), rule: v('rule'),
        ink: { DEFAULT: v('ink'), 2: v('ink-2'), 3: v('ink-3') },
        verdigris: { DEFAULT: v('verdigris'), soft: v('verdigris-soft'), ink: v('verdigris-ink') },
        copper: { DEFAULT: v('copper'), soft: v('copper-soft'), ink: v('copper-ink') },
        bad: { DEFAULT: v('bad'), soft: v('bad-soft'), ink: v('bad-ink') },
        rail: { DEFAULT: v('rail'), 2: v('rail-2'), ink: v('rail-ink'), dim: v('rail-dim') },
        c: { 1: v('c-1'), 2: v('c-2'), 3: v('c-3'), 4: v('c-4') },
      },
      fontFamily: {
        ui: ['Manrope', 'Segoe UI', 'system-ui', 'sans-serif'],
        read: ['Newsreader', 'Georgia', 'serif'],
        mono: ['"JetBrains Mono"', 'Consolas', 'monospace'],
      },
      fontSize: {
        meta: ['0.75rem', { lineHeight: '1.4' }],
        sm: ['0.8125rem', { lineHeight: '1.45' }],
        base: ['0.9375rem', { lineHeight: '1.55' }],
        read: ['1.0625rem', { lineHeight: '1.6' }],
      },
      borderRadius: { ctl: '9999px', field: '14px', card: '14px', tile: '22px' },
      maxWidth: { read: '68ch' },
    },
  },
  // Hover sticks on touch screens (a tapped chip stays "hovered"), so every hover style waits for a fine pointer.
  // hoverOnlyWhenSupported also covers group-hover and peer-hover; `hoverable:` is the name new code writes.
  future: { hoverOnlyWhenSupported: true },
  plugins: [
    ({ addVariant }) => addVariant('hoverable', '@media (hover: hover) and (pointer: fine) { &:hover }'),
  ],
};
