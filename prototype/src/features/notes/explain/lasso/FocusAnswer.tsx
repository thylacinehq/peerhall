import { INK } from '../ink/render';

/**
 * A looped question gets its answer first, in words, above the sheet: the pen then walks through it on the page. The
 * rule down its left is the loop's own pen blue, so answer and loop read as one thing. Sans, not the reading serif:
 * this is the tutor talking, not a kept answer.
 */
export function FocusAnswer({ question, answer, phone }: { question: string; answer: string; phone: boolean }) {
  if (!answer) return null;
  return (
    // On a phone the bottom sheet is short: the answer scrolls in its own box (focusable, so a keyboard can scroll it).
    <div
      data-explain-answer=""
      {...(phone ? { tabIndex: 0, role: 'region', 'aria-label': 'The answer' } : {})}
      style={{ borderLeft: `2px solid ${INK.pen}`, paddingLeft: 10, maxHeight: phone ? 92 : 'none', overflowY: phone ? 'auto' : 'visible', flex: 'none' }}
    >
      <p className="m-0 text-[12.5px] text-ink-3">
        You asked <span className="text-ink-2">{question}</span>
      </p>
      <p className={`m-0 mt-1 leading-snug text-ink ${phone ? 'text-[13px]' : 'text-[14px]'}`}>{answer}</p>
    </div>
  );
}
