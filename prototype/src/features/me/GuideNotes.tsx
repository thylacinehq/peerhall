import { useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { useApp } from '../../data/store';
import type { GuideNote } from '../../data/types';
import { Icon } from '../../ui/Icon';

const KIND_LABEL: Record<GuideNote['kind'], string> = {
  goal: 'Your goal, in your words',
  style: 'How you learn',
  weak: 'Weak spot',
  habit: 'Habit',
  trusted: 'Trusted on',
};

const btn = 'btn btn-tertiary h-8 px-2 text-[12.5px]';

/** One thing the guide holds. "Why" and the buttons to change it come from the two links under the list. */
function Slip({ note, why, fix, onForgotten }: { note: GuideNote; why: boolean; fix: boolean; onForgotten: () => void }) {
  const forgetNote = useApp((s) => s.forgetNote);
  const [folding, setFolding] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(note.text);
  const done = useRef(false);

  const finish = () => {
    if (done.current) return;
    done.current = true;
    forgetNote(note.id);
    onForgotten();
  };

  useEffect(() => {
    if (!folding) return;
    const t = window.setTimeout(finish, 450);
    return () => {
      window.clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folding]);

  return (
    <li
      className={clsx('border-t border-rule py-3', folding && 'anim-fold')}
      onAnimationEnd={(e) => {
        if (folding && e.target === e.currentTarget) finish();
      }}
    >
      <p className="text-[13px] text-ink-2">{note.byStudent ? 'You told the guide' : KIND_LABEL[note.kind]}</p>
      {editing ? (
        <form
          className="mt-2"
          onSubmit={(e) => {
            e.preventDefault();
            const text = draft.trim();
            if (text) useApp.setState((s) => ({ notes: s.notes.map((n) => (n.id === note.id ? { ...n, text } : n)) }));
            setEditing(false);
          }}
        >
          <input autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} aria-label="Your note" className="h-10 w-full rounded-field border border-rule bg-paper px-3 text-[14px] text-ink" />
          <div className="mt-2 flex gap-2">
            <button type="submit" className="btn btn-secondary">Save</button>
            <button type="button" className="btn btn-tertiary" onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </form>
      ) : (
        <p className="mt-0.5 text-[14.5px] font-semibold leading-snug text-ink">{note.text}</p>
      )}
      {why && <p className="anim-appear mt-1.5 text-[13px] leading-snug text-ink-2">{note.because}</p>}
      {fix && !editing && (
        <div className="anim-appear -ml-2 flex flex-wrap gap-1 pt-1">
          {note.byStudent && (
            <button aria-label={`Edit: ${note.text}`} onClick={() => { setDraft(note.text); setEditing(true); }} className={btn}>Edit</button>
          )}
          <button aria-label={`${note.byStudent ? 'Delete' : 'Not right'}: ${note.text}`} onClick={() => setFolding(true)} className={btn}>
            {note.byStudent ? 'Delete' : 'Not right'}
          </button>
        </div>
      )}
    </li>
  );
}

/** What the guide holds about the student. The goal is the grades card's target, so it is not listed a second time. */
export function GuideList() {
  const notes = useApp((s) => s.notes);
  const held = notes.filter((n) => n.kind !== 'goal');
  const [forgotten, setForgotten] = useState(false);
  const [why, setWhy] = useState(false);
  const [fix, setFix] = useState(false);
  return (
    <>
      {held.length > 0 ? (
        <ul className="mt-3">
          {held.map((n) => <Slip key={n.id} note={n} why={why} fix={fix} onForgotten={() => setForgotten(true)} />)}
        </ul>
      ) : (
        <p className="mt-3 text-[13.5px] text-ink-2">Nothing noted yet.</p>
      )}
      <p role="status" className={clsx('text-[13px] text-ink-2', forgotten && 'anim-appear pb-3')}>
        {forgotten && "Forgotten. The guide won't use it again."}
      </p>
      {held.length > 0 && (
        <div className="flex flex-wrap gap-x-5 gap-y-2 border-t border-rule pt-3 text-[13px] font-semibold text-ink-2">
          <button aria-expanded={why} onClick={() => setWhy(!why)} className="hit hoverable:text-ink">Why these?</button>
          <button aria-expanded={fix} onClick={() => setFix(!fix)} className="hit hoverable:text-ink">Something is not right</button>
        </div>
      )}
    </>
  );
}

/** The student's own line for the guide. Notes they write can be edited or deleted, never argued with. */
export function TellGuide() {
  const addNote = useApp((s) => s.addNote);
  const [text, setText] = useState('');
  const [said, setSaid] = useState(false);
  const ready = text.trim().length >= 3;
  return (
    <form
      className="me-bar"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready) return;
        addNote(text.trim());
        setText('');
        setSaid(true);
      }}
    >
      <span aria-hidden="true" className="me-plus"><Icon name="plus" size={18} /></span>
      <input
        value={text}
        onChange={(e) => { setText(e.target.value); setSaid(false); }}
        placeholder="Tell the guide something"
        aria-label="A note for your guide"
      />
      <span role="status" className="me-bar-hint text-[13px] text-ink-2" hidden={text !== ''}>{said ? 'Noted. It shows under What your guide has noted' : 'It shows under What your guide has noted'}</span>
      <button disabled={!ready} className="btn btn-secondary" data-empty={text === '' || undefined}>Add</button>
    </form>
  );
}
