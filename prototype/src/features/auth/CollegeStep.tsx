import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import type { ClassesApi, CollegeHit } from '../../data/api/classes-types';
import { explain } from '../../data/api/errors';
import { ErrorLine } from '../../ui/Feedback';
import { Skel } from '../../ui/Skeleton';
import { field } from './Centered';
import { moveActive } from './classStart';
import { collegeEmailInfo, mayBeCollege } from './collegeEmail';

const DEBOUNCE_MS = 200;
const optionRow = 'press press-wide flex w-full min-h-[56px] items-center gap-3 rounded-[16px] border border-rule bg-paper px-3.5 py-2.5 text-left text-[14px] transition-colors hoverable:bg-sunk';

/** A phone keeps the keyboard closed until the person taps the box, so the guess above it stays visible. */
const canAutofocus = () => typeof window !== 'undefined' && !!window.matchMedia?.('(hover: hover) and (pointer: fine)').matches;

const subLine = (c: CollegeHit) => [c.city, c.university.short].filter(Boolean).join(' · ');

/**
 * Step 1: which college. A search box with its results listed straight under it (ARIA combobox + listbox, arrow
 * keys and Enter), the email guess on top when the sign-in address names a college, and "My college isn't listed"
 * as the last row. The university is whatever the picked college reports to.
 */
export function CollegeStep({ api, email, onPick, onNotListed }: { api: ClassesApi; email?: string; onPick: (c: CollegeHit) => void; onNotListed: () => void }) {
  const uid = useId();
  const listId = `${uid}-list`;
  const [q, setQ] = useState('');
  const [guess, setGuess] = useState<CollegeHit | null>(null);
  const [items, setItems] = useState<CollegeHit[] | null>(null);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  const [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const text = q.trim();
  const searching = text.length >= 2;

  useEffect(() => {
    let live = true;
    // A personal address (gmail.com ...) says nothing about a college: no round trip for it.
    if (!email || mayBeCollege(collegeEmailInfo(email))) api.collegeForMyEmail().then((g) => live && setGuess(g), () => undefined);
    // A fine pointer gets the field. Touch and switch users get the heading, so focus never sits on <body>.
    if (canAutofocus()) input.current?.focus();
    else if (!heading.current?.closest('[inert]')) {
      heading.current?.focus({ preventScroll: true });
    }
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setActive(-1);
    if (!searching) {
      setItems(null);
      setError('');
      return;
    }
    let live = true;
    const t = setTimeout(() => {
      api.searchColleges(text).then(
        (r) => {
          if (!live) return;
          setItems(r);
          setError('');
        },
        (e) => live && setError(explain(e)),
      );
    }, DEBOUNCE_MS);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // api is stable for the life of the screen; the query and the retry counter are what matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, tick]);

  // The last option is "not listed"; it is only offered once someone has typed, so the empty box stays plain.
  const count = searching && items ? items.length + 1 : 0;
  const choose = (i: number) => {
    if (!items) return;
    if (i < items.length) onPick(items[i]);
    else onNotListed();
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && count) {
      e.preventDefault();
      setActive((a) => moveActive(e.key as 'ArrowDown' | 'ArrowUp', a, count));
    } else if (e.key === 'Enter' && count) {
      e.preventDefault();
      choose(active >= 0 ? active : 0);
    } else if (e.key === 'Escape' && q) {
      e.preventDefault();
      setQ('');
    }
  };
  const optId = (i: number) => `${uid}-opt-${i}`;
  const waiting = searching && items === null && !error;
  const domain = email?.split('@')[1];
  // The highlighted row: a 2px ink bar on the left, not teal (teal is only for the next thing to press).
  const on = (i: number) => (active === i ? 'bg-sunk shadow-[inset_2px_0_0_var(--ink-2)]' : '');

  return (
    <div>
      <h1 ref={heading} tabIndex={-1} className="text-[24px] font-semibold leading-tight tracking-[-0.02em]">Which college are you in?</h1>
      <p className="mt-1.5 text-[13.5px] text-ink-2">Search for it by name or short name. We find the university for you.</p>
      {guess && !text && (
        <div className="mt-5 rounded-tile border border-rule bg-sheet p-4" data-testid="college-guess">
          <p className="text-[16px] font-semibold leading-snug">You're at {guess.name}?</p>
          {subLine(guess) && <p className="mt-0.5 text-[12.5px] text-ink-3">{subLine(guess)}</p>}
          {domain && <p className="mt-1 text-[12.5px] text-ink-3">Your email ends in {domain}</p>}
          <button type="button" onClick={() => onPick(guess)} className="btn btn-primary mt-3 h-11 w-full justify-center text-[14px]">
            Yes, that's my college
          </button>
        </div>
      )}
      <label htmlFor={`${uid}-q`} className="label-caps mt-5 block text-ink-3">
        {guess && !text ? 'Or search for your college' : 'Search for your college'}
      </label>
      <input
        ref={input}
        id={`${uid}-q`}
        role="combobox"
        aria-expanded={count > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? optId(active) : undefined}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={onKey}
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="search"
        maxLength={80}
        placeholder="Type your college name, e.g. MITS"
        className={`${field} mt-2`}
      />
      <ul id={listId} role="listbox" aria-label="Colleges" className="mt-3 grid gap-2" hidden={count === 0}>
        {searching &&
          items?.map((c, i) => (
            <li
              key={c.id}
              id={optId(i)}
              role="option"
              aria-selected={active === i}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(i)}
              className={`${optionRow} cursor-pointer ${on(i)}`}
            >
              <span className="min-w-0 flex-1">
                <span className="block break-words font-medium">{c.name}</span>
                {subLine(c) && <span className="block break-words text-[12.5px] text-ink-3">{subLine(c)}</span>}
              </span>
              {!c.confirmed && <span className="shrink-0 rounded-full bg-sunk px-2 py-0.5 text-[11px] font-semibold text-ink-2">Not confirmed yet</span>}
            </li>
          ))}
        {count > 0 && items && (
          <li
            id={optId(items.length)}
            role="option"
            aria-selected={active === items.length}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => choose(items.length)}
            className={`${optionRow} cursor-pointer border-dashed text-ink-2 ${on(items.length)}`}
          >
            My college isn't listed
          </li>
        )}
      </ul>
      {!searching && !guess && <p className="mt-3 text-[13px] text-ink-3">Your college shows up here as you type.</p>}
      {searching && items?.length === 0 && (
        <p role="status" className="mt-3 text-[13px] text-ink-2">
          No college matches &lsquo;{text}&rsquo;. Check the spelling, or add it.
        </p>
      )}
      {waiting && (
        <ul aria-hidden="true" className="mt-3 grid gap-2">
          {[0, 1, 2].map((i) => (
            <li key={i} className="flex min-h-[56px] flex-col justify-center gap-2 rounded-[16px] border border-rule px-3.5">
              <Skel w="60%" h={13} />
              <Skel w="30%" h={11} />
            </li>
          ))}
        </ul>
      )}
      {waiting && <span role="status" className="sr-only">Searching</span>}
      {error && (
        <div className="mt-3 flex flex-wrap items-center gap-x-3">
          <ErrorLine id={`${uid}-err`} message={error} />
          <button type="button" onClick={() => setTick((t) => t + 1)} className="hit text-[13px] font-semibold text-ink-2 underline">
            Try again
          </button>
        </div>
      )}
    </div>
  );
}
