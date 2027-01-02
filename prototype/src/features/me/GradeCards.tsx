import { useEffect, useState, type FormEvent } from 'react';
import { nextExam, subjects } from '../../data/store';
import { useSyllabus } from '../../data/api/syllabus';
import { explain } from '../../data/api/errors';
import { REAL } from '../../data/mode';
import { ErrorLine } from '../../ui/Feedback';
import { showToast } from '../../ui/Toast';
import { HERO, HeroLine, Part, Two } from './MeParts';
import { stageWordOf } from '../notes/data';
import { asGrade, gradeAfter, readNumber } from './study-days';
import { gradesNow, newestMark, useTargets, type Grades, type TypedMark } from './targets';

const FIELD = 'h-10 rounded-field border border-rule bg-paper px-3 text-[14px] text-ink';
const ONLY_YOU = 'Only you can see this page';
const TYPED = REAL
  ? 'Saved to your account. Nobody in your class can see them, and nothing comes from a college portal.'
  : 'You type these in. They never leave this device, and nothing comes from a college portal.';
const pct = (v: number, max: number) => `${Math.min(100, Math.max(0, (v / max) * 100))}%`;
const typed = (n: number | undefined) => (n === undefined ? '' : `${n}`);

/** A signed-in student's grades and marks: read from their account, with a plain line for each way that can go. */
export function MyGrades() {
  const status = useTargets((s) => s.status);
  const error = useTargets((s) => s.error);
  const load = useTargets((s) => s.load);
  useEffect(() => { void load(); }, [load]);
  if (status === 'ready') return <><GradesCard /><Two><SeriesMarks /></Two></>;
  return (
    <section aria-label="Your grades" className={HERO} aria-busy={status === 'loading' || undefined}>
      <HeroLine left="Your page" then="grades and marks" right={ONLY_YOU} />
      {status === 'off' ? (
        <>
          <h2 className="me-title">Grades and marks are not here yet</h2>
          <p className="mt-3 text-[15px] text-ink-2">When they are, you can type them in here and only you will see them.</p>
        </>
      ) : status === 'error' ? (
        <>
          <h2 className="me-title">Your grades did not load</h2>
          <ErrorLine id="grades-load-err" message={error} className="mt-3" />
          <div className="me-under"><button type="button" onClick={() => void load()} className="btn btn-secondary">Try again</button></div>
        </>
      ) : (
        <p role="status" className="mt-3 text-[15px] text-ink-2">Loading your grades</p>
      )}
    </section>
  );
}

/** Where you are as a bar, where you are going as a line. The words beside it always say both. */
function Meter({ value, target, max }: { value: number; target?: number; max: number }) {
  return (
    <div className="you-meter" aria-hidden="true" data-met={(target !== undefined && value >= target) || undefined}>
      <i style={{ width: pct(value, max) }} />
      {target !== undefined && <b style={{ left: pct(target, max) }} />}
    </div>
  );
}

export function GradesCard() {
  const kept = useTargets((s) => s.grades);
  const saveGrades = useTargets((s) => s.saveGrades);
  const [editing, setEditing] = useState(false);
  const syl = useSyllabus();
  const first = syl.status === 'ready' ? syl.data.subjects()[0] : undefined;
  const label = syl.status === 'ready' ? syl.data.path(first?.id).find((n) => n.kind === 'semester')?.name ?? '' : '';
  const term = stageWordOf(label).toLowerCase();
  const g = gradesNow(kept, first?.stage);
  if (editing) return <GradesForm grades={g} term={term} save={(next) => saveGrades({ ...next, stage: first?.stage })} onClose={() => setEditing(false)} />;
  const some = g && [g.last, g.target, g.overall, g.overallTarget].some((n) => n !== undefined);
  if (!some) {
    return (
      <section aria-label="Your grades" className={HERO}>
        <HeroLine left="Where you are" then="where you want to be" right={ONLY_YOU} className="me-wide" />
        <h2 className="me-title">Add your SGPA and CGPA</h2>
        <p className="mt-3 text-[15px] text-ink-2">Type in where you are and the target you want. You will see how far apart they are.</p>
        <div className="me-under">
          <button type="button" onClick={() => setEditing(true)} className="btn btn-primary max-sm:w-full">Add your grades</button>
          <p className="text-[13.5px] text-ink-2">{TYPED}</p>
        </div>
      </section>
    );
  }
  const after = g.overall === undefined || g.target === undefined ? undefined : gradeAfter(g.overall, first?.stage ? first.stage - 1 : undefined, g.target);
  const gap = g.last === undefined || g.target === undefined ? '' : g.last >= g.target ? 'You are at your target.' : `Your target is ${asGrade(g.target - g.last)} higher than last ${term}.`;
  return (
    <section aria-label="Your grades" className={HERO}>
      <HeroLine left="Where you are" then="where you want to be" right={ONLY_YOU} className="me-wide" />
      <div className="me-grades">
        <Grade name="SGPA" now={g.last} when={`last ${term}`} target={g.target} by={`this ${term}`} scale={g.scale} note={gap} />
        <Grade name="CGPA" now={g.overall} when="so far" target={g.overallTarget} by="by the end" scale={g.scale} note={after === undefined ? '' : `${g.target} this ${term} takes it to about ${after}.`} />
      </div>
      <div className="me-under">
        <button type="button" onClick={() => setEditing(true)} className="btn btn-secondary max-sm:w-full">Change the numbers</button>
        <p className="text-[13.5px] text-ink-2">{TYPED}</p>
      </div>
    </section>
  );
}

function Grade({ name, now, when, target, by, scale, note }: { name: string; now?: number; when: string; target?: number; by: string; scale: number; note: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[14px] text-ink-2">{name}</p>
      <div className="mb-3.5 mt-1 flex items-baseline gap-2.5">
        {now === undefined ? <span className="me-grade me-none text-ink-2">Not added</span> : <span className="me-grade font-read text-ink">{asGrade(now)}</span>}
        <span className="text-[13.5px] text-ink-2">{when}</span>
        {target !== undefined && <span className="ml-auto text-right text-[13.5px] text-ink-2">Target <span className="text-[16px] font-semibold text-ink">{asGrade(target)}</span> {by}</span>}
      </div>
      <Meter value={now ?? 0} target={target} max={scale} />
      <p className="mt-3 min-h-5 text-[13px] text-ink-2">{note}</p>
    </div>
  );
}

/** Runs one save: the button waits, and a failed one keeps what was typed and says why. */
function useSave(onDone: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      onDone();
    } catch (e) {
      setError(`Not saved. ${explain(e)}`);
      setBusy(false);
    }
  };
  return { busy, error, setError, run };
}

function GradesForm({ grades, term, save, onClose }: { grades: Grades | null; term: string; save: (g: Grades) => Promise<void>; onClose: () => void }) {
  type Key = 'last' | 'target' | 'overall' | 'overallTarget' | 'scale';
  const [v, setV] = useState<Record<Key, string>>(() => ({ last: typed(grades?.last), target: typed(grades?.target), overall: typed(grades?.overall), overallTarget: typed(grades?.overallTarget), scale: typed(grades?.scale ?? 10) }));
  const { busy, error, setError, run } = useSave(onClose);
  const rows: [Key, string][] = [['last', `SGPA last ${term}`], ['target', `SGPA target this ${term}`], ['overall', 'CGPA so far'], ['overallTarget', 'CGPA target'], ['scale', 'Out of']];
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const scale = readNumber(v.scale, 100);
    if (!scale) return setError('"Out of" needs a number from 1 to 100.');
    const next: Grades = { scale };
    for (const k of ['last', 'target', 'overall', 'overallTarget'] as const) {
      if (!v[k].trim()) continue;
      const n = readNumber(v[k], scale);
      if (n === null) return setError(`Use a number from 0 to ${scale}, or leave it empty.`);
      next[k] = Math.round(n * 100) / 100;
    }
    void run(() => save(next));
  };
  return (
    <form onSubmit={submit} noValidate aria-label="Your grades" className={`${HERO} anim-appear`}>
      <HeroLine left="Where you are" then="where you want to be" right={ONLY_YOU} className="me-wide" />
      <div className="me-grade-fields">
        {rows.map(([k, label], i) => (
          <label key={k} className="flex min-w-0 flex-col justify-end gap-1.5 text-[13px] text-ink-2">
            {label}
            <input autoFocus={i === 0} inputMode="decimal" value={v[k]} onChange={(e) => { setV({ ...v, [k]: e.target.value }); setError(null); }} className={`${FIELD} w-full`} />
          </label>
        ))}
      </div>
      <p className="mt-3 text-[13px] text-ink-2">Leave anything you do not have yet empty.</p>
      <ErrorLine id="grades-err" message={error} className="mt-3" />
      <div className="me-under">
        <button type="submit" disabled={busy} className="btn btn-primary">{busy ? 'Saving' : 'Save'}</button>
        <button type="button" disabled={busy} onClick={onClose} className="btn btn-tertiary">Cancel</button>
        <span className="text-[13px] text-ink-2">{TYPED}</span>
      </div>
    </form>
  );
}

/** One mark: add it for a subject, or correct or remove the one that is there (`was`). */
function MarkForm({ subjectId, was, exam, max, onClose }: { subjectId?: string; was?: TypedMark; exam: string; max?: number; onClose: () => void }) {
  const subs = subjects();
  const marks = useTargets((s) => s.marks);
  const saveMark = useTargets((s) => s.saveMark);
  const removeMark = useTargets((s) => s.removeMark);
  const [subject, setSubject] = useState(subjectId ?? subs[0]?.id ?? '');
  const [v, setV] = useState({ exam: was?.examName ?? exam, got: typed(was?.got), max: typed(was?.max ?? max) });
  const { busy, error, setError, run } = useSave(onClose);
  const put = (k: keyof typeof v) => (e: { target: { value: string } }) => { setV({ ...v, [k]: e.target.value }); setError(null); };
  const code = subs.find((s) => s.id === subject)?.code ?? 'Mark';
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const examName = v.exam.trim();
    const outOf = readNumber(v.max, 1000);
    if (!examName) return setError('Name the test first.');
    if (!outOf) return setError('"Out of" needs the full marks for this test.');
    const got = readNumber(v.got, outOf);
    if (got === null) return setError(`The mark needs a number from 0 to ${outOf}.`);
    // A target goes with the subject, so the next test starts with it when it still fits.
    const target = (was ?? newestMark(marks, subject))?.target;
    const m: TypedMark = { subjectId: subject, examName, got, max: outOf, target: target !== undefined && target <= outOf ? target : undefined };
    void run(async () => {
      await saveMark(m, was);
      showToast({ text: `${code} saved: ${got} / ${outOf}` });
    });
  };
  return (
    <form onSubmit={submit} noValidate aria-label={subjectId ? `${code} mark` : 'Add a mark'} className="me-mark-form anim-appear">
      <div className="me-mark-fields">
        {!subjectId && (
          <label>Subject<select value={subject} onChange={(e) => setSubject(e.target.value)} className={FIELD}>{subs.map((s) => <option key={s.id} value={s.id}>{s.code ?? s.name}</option>)}</select></label>
        )}
        <label className="me-mark-test">Test<input autoFocus={!v.exam} maxLength={40} value={v.exam} onChange={put('exam')} className={FIELD} /></label>
        <label>Mark<input autoFocus={!!v.exam} inputMode="decimal" value={v.got} onChange={put('got')} className={FIELD} /></label>
        <label>Out of<input inputMode="decimal" value={v.max} onChange={put('max')} className={FIELD} /></label>
      </div>
      <ErrorLine id="mark-err" message={error} className="mt-2" />
      <div className="me-mark-go">
        <button type="submit" disabled={busy} className="btn btn-secondary">{busy ? 'Saving' : 'Save'}</button>
        <button type="button" disabled={busy} onClick={onClose} className="btn btn-tertiary">Cancel</button>
        {was && <button type="button" disabled={busy} onClick={() => void run(() => removeMark(was))} className="btn btn-tertiary ml-auto">Remove</button>}
      </div>
    </form>
  );
}

export function SeriesMarks() {
  const marks = useTargets((s) => s.marks);
  const saveTargets = useTargets((s) => s.saveTargets);
  /** A subject's id: its own form is open. 'add': the one under the list. */
  const [open, setOpen] = useState<string | null>(null);
  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  const close = () => { setOpen(null); setDraft(null); };
  const { busy, error, setError, run } = useSave(() => { close(); });
  const rows = subjects().map((s) => ({ id: s.id, code: s.code ?? s.name, name: s.name, mark: newestMark(marks, s.id) }));
  const filled = rows.flatMap((r) => (r.mark ? [r.mark] : []));
  const count = (exam: string) => filled.filter((m) => m.examName === exam).length;
  const base = [...filled].sort((a, b) => count(b.examName) - count(a.examName))[0];
  // The demo knows its next test. A real class's exam notice names one subject, so the last test typed is the better guess.
  const nextName = REAL ? undefined : nextExam()?.name;
  const last = marks[marks.length - 1];
  const exam = nextName ?? last?.examName ?? '';

  const submitTargets = (e: FormEvent) => {
    e.preventDefault();
    const next: TypedMark[] = [];
    for (const m of filled) {
      const raw = draft?.[m.subjectId] ?? '';
      const n = raw.trim() ? readNumber(raw, m.max) : undefined;
      if (n === null) return setError('A target needs a number from 0 to the full marks, or nothing.');
      if (n !== m.target) next.push({ ...m, target: n });
    }
    void run(() => saveTargets(next));
  };

  const list = (
    <ul className="flex flex-1 flex-col justify-between">
      {rows.map(({ id, code, name, mark: m }) => {
        const left = m?.target === undefined ? undefined : m.target - m.got;
        return (
          <li key={id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5 sm:flex-nowrap" data-open={open === id || undefined}>
            <span className="w-14 shrink-0 text-[14px] font-semibold" title={name}>
              {code}
              {m && (m.examName !== base?.examName || m.max !== base.max) && <span className="block whitespace-nowrap text-[11.5px] font-normal text-ink-3">{m.examName}{m.max !== base?.max && `, of ${m.max}`}</span>}
            </span>
            <span data-empty={!m || undefined} className="order-last w-full sm:order-none sm:w-auto sm:flex-1"><Meter value={m?.got ?? 0} target={m?.target} max={m?.max ?? 1} /></span>
            {!m ? (
              <button type="button" aria-label={`Add mark for ${code}`} disabled={!!draft} onClick={() => setOpen(id)} className="btn btn-secondary ml-auto">Add mark</button>
            ) : draft ? (
              <label className="ml-auto flex items-center gap-2 text-[13px] text-ink-2">
                {m.got} now, target
                <input inputMode="decimal" aria-label={`Target for ${code}, out of ${m.max}`} value={draft[id] ?? ''} onChange={(e) => { setDraft({ ...draft, [id]: e.target.value }); setError(null); }} className={`${FIELD} h-9 w-16`} />
              </label>
            ) : (
              <>
                <button type="button" aria-label={`Change the ${code} mark: ${m.got}${m.target !== undefined ? ` / ${m.target} target, out` : ''} of ${m.max}`} onClick={() => setOpen(id)} className="me-mark-now hit ml-auto shrink-0 text-right text-[14px] tabular-nums text-ink-2 sm:w-16"><span className="font-semibold text-ink">{m.got}</span>{m.target !== undefined ? ` / ${m.target}` : ` of ${m.max}`}</button>
                <span className="w-24 shrink-0 text-right text-[13px] text-ink-2">{left === undefined ? '' : left <= 0 ? <span className="font-semibold text-ink">Target met</span> : `${Math.round(left * 10) / 10} more to go`}</span>
              </>
            )}
            {open === id && <MarkForm subjectId={id} was={m} exam={exam} max={last?.max} onClose={close} />}
          </li>
        );
      })}
    </ul>
  );

  return (
    <Part id="marks" title={REAL ? 'Test marks' : 'Series marks'} action={<span className="text-[13px] text-ink-2">{base ? `${base.examName}, out of ${base.max}. The line is your target.` : rows.length ? 'Add each one as you get it.' : ''}</span>}>
      <div className="me-marks flex flex-1 flex-col">
        {!rows.length && <p className="text-[14px] text-ink-2">Your subjects show here once your class has them.</p>}
        {draft ? (
          <form aria-label="Targets" noValidate onSubmit={submitTargets} className="flex flex-1 flex-col">
            {list}
            <ErrorLine id="targets-err" message={error} className="mt-2" />
            <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
              <button type="submit" disabled={busy} className="btn btn-secondary">{busy ? 'Saving' : 'Save'}</button>
              <button type="button" disabled={busy} onClick={() => { setError(null); close(); }} className="btn btn-tertiary">Cancel</button>
            </div>
          </form>
        ) : list}
        {!draft && open === 'add' && <MarkForm exam={exam} max={last?.max} onClose={close} />}
        {!draft && open === null && filled.length > 0 && (
          <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
            <button type="button" onClick={() => setOpen('add')} className="btn btn-secondary">{nextName ? `Add a ${nextName} mark` : 'Add a mark'}</button>
            <button type="button" onClick={() => setDraft(Object.fromEntries(filled.map((m) => [m.subjectId, typed(m.target)])))} className="btn btn-tertiary ml-auto">Change targets</button>
          </div>
        )}
      </div>
    </Part>
  );
}
