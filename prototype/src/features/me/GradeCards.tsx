import { useState, type FormEvent } from 'react';
import { examPhrase, markFor, nextExam, nodesById, subjects } from '../../data/store';
import { useSyllabus } from '../../data/api/syllabus';
import { showToast } from '../../ui/Toast';
import { HERO, HeroLine, Part } from './MeParts';
import { stageWordOf } from '../notes/data';
import { gradeAfter, readNumber } from './study-days';
import { useTargets, type Grades } from './targets';

const FIELD = 'h-10 rounded-field border border-rule bg-paper px-3 text-[14px] text-ink';
/** Where the grades come from: nothing sends or reads them (targets.ts holds them in this page's memory). */
const TYPED = 'You type these in. They never leave this device, and nothing comes from a college portal.';
const pct = (v: number, max: number) => `${Math.min(100, Math.max(0, (v / max) * 100))}%`;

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
  const g = useTargets((s) => s.grades);
  const setGrades = useTargets((s) => s.setGrades);
  const [editing, setEditing] = useState(false);
  const syl = useSyllabus();
  const first = syl.status === 'ready' ? syl.data.subjects()[0] : undefined;
  const label = syl.status === 'ready' ? syl.data.path(first?.id).find((n) => n.kind === 'semester')?.name ?? '' : '';
  const term = stageWordOf(label).toLowerCase();
  const after = gradeAfter(g.overall, first?.stage ? first.stage - 1 : undefined, g.target);
  if (editing) return <GradesForm grades={g} term={term} onDone={(next) => { if (next) setGrades(next); setEditing(false); }} />;
  return (
    <section aria-label="Your grades" className={HERO}>
      <HeroLine left="Where you are" then="where you want to be" right="Only you can see this page" className="me-wide" />
      <div className="me-grades">
        <Grade name="SGPA" now={g.last} when={`last ${term}`} target={g.target} by={`this ${term}`} scale={g.scale} note={g.last >= g.target ? 'You are at your target.' : `Your target is ${(g.target - g.last).toFixed(1)} higher than last ${term}.`} />
        <Grade name="CGPA" now={g.overall} when="so far" target={g.overallTarget} by="by the end" scale={g.scale} note={after === undefined ? '' : `${g.target} this ${term} takes it to about ${after}.`} />
      </div>
      <div className="me-under">
        <button type="button" onClick={() => setEditing(true)} className="btn btn-secondary max-sm:w-full">Change the numbers</button>
        <p className="text-[13.5px] text-ink-2">{TYPED}</p>
      </div>
    </section>
  );
}

function Grade({ name, now, when, target, by, scale, note }: { name: string; now: number; when: string; target: number; by: string; scale: number; note: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[14px] text-ink-2">{name}</p>
      <div className="mb-3.5 mt-1 flex items-baseline gap-2.5">
        <span className="me-grade font-read text-ink">{now.toFixed(1)}</span>
        <span className="text-[13.5px] text-ink-2">{when}</span>
        <span className="ml-auto text-right text-[13.5px] text-ink-2">Target <span className="text-[16px] font-semibold text-ink">{target.toFixed(1)}</span> {by}</span>
      </div>
      <Meter value={now} target={target} max={scale} />
      <p className="mt-3 min-h-5 text-[13px] text-ink-2">{note}</p>
    </div>
  );
}

function GradesForm({ grades, term, onDone }: { grades: Grades; term: string; onDone: (g?: Grades) => void }) {
  const [v, setV] = useState<Record<keyof Grades, string>>(() => ({ last: `${grades.last}`, target: `${grades.target}`, overall: `${grades.overall}`, overallTarget: `${grades.overallTarget}`, scale: `${grades.scale}` }));
  const [bad, setBad] = useState(false);
  const rows: [keyof Grades, string][] = [['last', `SGPA last ${term}`], ['target', `SGPA target this ${term}`], ['overall', 'CGPA so far'], ['overallTarget', 'CGPA target'], ['scale', 'Out of']];
  const save = (e: FormEvent) => {
    e.preventDefault();
    const scale = readNumber(v.scale, 100);
    const n = (k: keyof Grades) => readNumber(v[k], scale ?? 0);
    const [last, target, overall, overallTarget] = [n('last'), n('target'), n('overall'), n('overallTarget')];
    if (!scale || last === null || target === null || overall === null || overallTarget === null) return setBad(true);
    onDone({ last, target, overall, overallTarget, scale });
  };
  return (
    <form onSubmit={save} aria-label="Your grades" className={`${HERO} anim-appear`}>
      <HeroLine left="Where you are" then="where you want to be" right="Only you can see this page" className="me-wide" />
      <div className="me-grade-fields">
        {rows.map(([k, label], i) => (
          <label key={k} className="flex min-w-0 flex-col justify-end gap-1.5 text-[13px] text-ink-2">
            {label}
            <input autoFocus={i === 0} inputMode="decimal" value={v[k]} onChange={(e) => { setV({ ...v, [k]: e.target.value }); setBad(false); }} className={`${FIELD} w-full`} />
          </label>
        ))}
      </div>
      {bad && <p role="alert" className="mt-3 text-[13px] font-semibold text-ink">Each one needs a number from 0 to {readNumber(v.scale, 100) || 'the "Out of" number'}.</p>}
      <div className="me-under">
        <button type="submit" className="btn btn-primary">Save</button>
        <button type="button" onClick={() => onDone()} className="btn btn-tertiary">Cancel</button>
        <span className="text-[13px] text-ink-2">{TYPED}</span>
      </div>
    </form>
  );
}

export function SeriesMarks() {
  const targets = useTargets((s) => s.marks);
  const setMarks = useTargets((s) => s.setMarks);
  const added = useTargets((s) => s.added);
  const addMark = useTargets((s) => s.addMark);
  const [mode, setMode] = useState<'view' | 'add' | 'targets'>('view');
  const subs = subjects();
  const exam = nextExam();
  const rows = subs.flatMap((s) => {
    const m = [...added].reverse().find((x) => x.subjectId === s.id) ?? markFor(s.id);
    return m ? [{ id: s.id, code: s.code ?? s.name, name: s.name, got: m.got, max: m.max, exam: m.examName, target: targets[s.id] as number | undefined }] : [];
  });
  const base = rows.map((r) => r.exam).sort((a, b) => rows.filter((r) => r.exam === b).length - rows.filter((r) => r.exam === a).length)[0];
  const max = rows[0]?.max ?? 50;
  const [subjectId, setSubjectId] = useState(subs[0]?.id ?? '');
  const [got, setGot] = useState('');
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [bad, setBad] = useState(false);
  const close = () => { setMode('view'); setBad(false); setGot(''); };

  const saveMark = (e: FormEvent) => {
    e.preventDefault();
    const n = readNumber(got, max);
    if (n === null) return setBad(true);
    addMark({ subjectId, examName: examPhrase(exam, true), got: n, max });
    showToast({ text: `${nodesById.get(subjectId)?.code ?? 'Mark'} saved: ${n} / ${max}` });
    close();
  };
  const saveTargets = (e: FormEvent) => {
    e.preventDefault();
    const next = rows.map((r) => [r.id, readNumber(draft[r.id] ?? '', r.max)] as const);
    if (next.some(([, n]) => n === null)) return setBad(true);
    setMarks({ ...targets, ...Object.fromEntries(next as [string, number][]) });
    close();
  };

  return (
    <Part id="marks" title="Series marks" action={<span className="text-[13px] text-ink-2">{base}, out of {max}. The line is your target.</span>}>
      <form aria-label="Series marks" onSubmit={mode === 'add' ? saveMark : saveTargets} className="me-marks flex flex-1 flex-col">
        <ul className="flex flex-1 flex-col justify-between">
          {rows.map((r) => {
            const left = r.target === undefined ? undefined : r.target - r.got;
            return (
              <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5 sm:flex-nowrap">
                <span className="w-14 shrink-0 text-[14px] font-semibold" title={r.name}>
                  {r.code}
                  {r.exam !== base && <span className="block whitespace-nowrap text-[11.5px] font-normal text-ink-3">{r.exam}</span>}
                </span>
                <span className="order-last w-full sm:order-none sm:w-auto sm:flex-1"><Meter value={r.got} target={r.target} max={r.max} /></span>
                {mode === 'targets' ? (
                  <label className="ml-auto flex items-center gap-2 text-[13px] text-ink-2">
                    {r.got} now, target
                    <input inputMode="decimal" aria-label={`Target for ${r.code}, out of ${r.max}`} value={draft[r.id] ?? ''} onChange={(e) => { setDraft({ ...draft, [r.id]: e.target.value }); setBad(false); }} className={`${FIELD} h-9 w-16`} />
                  </label>
                ) : (
                  <>
                    <span className="ml-auto shrink-0 text-right text-[14px] tabular-nums text-ink-2 sm:w-16"><span className="font-semibold text-ink">{r.got}</span>{r.target !== undefined && ` / ${r.target}`}</span>
                    <span className="w-24 shrink-0 text-right text-[13px] text-ink-2">{left === undefined ? '' : left <= 0 ? <span className="font-semibold text-ink">Target met</span> : `${Math.round(left * 10) / 10} more to go`}</span>
                  </>
                )}
              </li>
            );
          })}
        </ul>
        {bad && <p role="alert" className="mt-2 text-[13px] font-semibold text-ink">Use a number from 0 to {max}.</p>}
        <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
          {mode === 'add' && (
            <>
              <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)} aria-label="Subject" className={FIELD}>
                {subs.map((s) => <option key={s.id} value={s.id}>{s.code}</option>)}
              </select>
              <input autoFocus value={got} onChange={(e) => { setGot(e.target.value); setBad(false); }} inputMode="decimal" placeholder={`/ ${max}`} aria-label={`Marks out of ${max}`} className={`${FIELD} w-20`} />
            </>
          )}
          {mode !== 'view' ? (
            <>
              <button type="submit" className="btn btn-secondary">Save</button>
              <button type="button" onClick={close} className="btn btn-tertiary">Cancel</button>
            </>
          ) : (
            <>
              <button type="button" onClick={() => setMode('add')} className="btn btn-secondary">Add {/^[aeiou]/i.test(examPhrase(exam)) ? 'an' : 'a'} {exam?.name ?? 'new'} mark</button>
              <button type="button" onClick={() => { setDraft(Object.fromEntries(rows.map((r) => [r.id, `${r.target ?? ''}`]))); setMode('targets'); }} className="btn btn-tertiary ml-auto">Change targets</button>
            </>
          )}
        </div>
      </form>
    </Part>
  );
}
