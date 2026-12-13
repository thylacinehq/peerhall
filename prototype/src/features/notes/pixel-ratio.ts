/**
 * Device pixels per CSS pixel for drawing canvases. On very large screens the page sets `zoom` on <html>
 * (styles/index.css), which enlarges canvases after they are drawn; without folding it in, PDF pages
 * on a 4K TV would be upscaled and blurry.
 */
export function canvasPixelRatio(cap: number): number {
  const z = parseFloat(getComputedStyle(document.documentElement).zoom || '1') || 1;
  return Math.min((window.devicePixelRatio || 1) * z, cap);
}
