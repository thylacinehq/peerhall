import { Icon } from '../../ui/Icon';
import { ARROW } from '../../ui/BackArrow';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { AuthApi } from '../../data/api/auth';
import type { ClassAnswers, ClassesApi, College, Programme, StageInfo, University } from '../../data/api/classes-types';
import { explain } from '../../data/api/errors';
import { BusyLabel, ErrorLine, FieldHelper, SuccessCheck, SUCCESS_HOLD_MS, type Busy } from '../../ui/Feedback';
import { Skel } from '../../ui/Skeleton';
import { CollegeStep } from './CollegeStep';
import { collegeEmailInfo, mayBeCollege } from './collegeEmail';
import { field } from './Centered';
import { MAX_DIVISION, matches, normalizeDivision, saveNewClass, stageOptions } from './classStart';
import { classLabel, clearDraft, draftSummary, regionLine, isNightHour, lastChecked, loadDraft, progressFor, requestedBody, saveDraft, slipLine, slipRows, type SlipRow, type WizardStep as Step } from './joinSteps';
import { Progress, StepSwap } from './Doorway';
import { rememberCode } from './onboarding';
import { writeClass } from './paper';
import type { Spot } from './page-hand';

type Mode = 'list' | 'add' | 'sent';

interface Props {
  auth: AuthApi;
  /** The sign-in address, for the reason line under the college guess. */
  email?: string;
  /** Back to the "no code" screen. */
  onBack: () => void;
  /** To the code box: someone sent the link after all. */
  onHaveCode: () => void;
  /** The class exists (or the person is in): the gate re-reads who this is. */
  onDone: () => void;
}

/** How far along each step is, so jumping back slides the right way. */
const ORDER: Record<Step, number> = { college: 0, univ: 0.2, addcollege: 0.4, proposed: 0.4, prog: 1, stage: 2, nosyllabus: 2.5, division: 3, dup: 4, review: 4, requested: 5 };
/** What the programme step needs of a university; a college carries it. */
type Univ = Pick<University, 'id' | 'name' | 'short'>;
const row = 'press press-wide flex w-full min-h-[48px] items-center gap-3 rounded-[16px] border border-rule bg-paper px-3.5 py-2.5 text-left text-[14px] transition-colors hoverable:bg-sunk';
const h1 = 'text-[24px] font-semibold leading-tight tracking-[-0.02em]';
const tertiary = 'btn btn-tertiary h-11 w-full justify-center text-[14px]';

/**
 * Start your class: college, programme, stage, division, then a duplicate check and the class. The university
 * comes from the college; it is asked only when the college is not listed. Every list, the stage word and the
 * region defaults come from the data (see classes-types.ts). Answers build a slip beside the question (laptop) or
 * one line above it (phone), and survive a reload in this tab.
 */
export function StartClass({ auth, email, onBack, onHaveCode, onDone }: Props) {
  const api = auth.classes;
  const [draft] = useState(() => loadDraft());
  const [resumed, setResumed] = useState(!!draft);
  const [step, setStepRaw] = useState<Step>(draft?.step ?? 'college');
  const [back, setBack] = useState(false);
  const [univ, setUniv] = useState<Univ | null>(draft?.univ ?? null);
  const [college, setCollege] = useState<College | null>(draft?.college ?? null);
  const [prog, setProg] = useState<Programme | null>(draft?.prog ?? null);
  const [info, setInfo] = useState<StageInfo | null>(draft?.info ?? null);
  const [stage, setStage] = useState(draft?.stage ?? 0);
  const [division, setDivision] = useState(draft?.division ?? '');
  // "Not listed" forms on the programme step; Back closes the form before it leaves the step.
  const [mode, setMode] = useState<Mode>('list');
  const [live, setLive] = useState(false);
  const finished = useRef(false);
  // The success beat before the class opens; cleared if the student leaves first.
  const doneTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(doneTimer.current), []);

  const go = (s: Step) => {
    setBack(ORDER[s] < ORDER[step]);
    setStepRaw(s);
  };

  // Arriving with a request already waiting (after a reload): show the waiting screen, not the first question.
  useEffect(() => {
    let on = true;
    api.myRequestStatus().then(
      (st) => on && st === 'pending' && setStepRaw('requested'),
      () => undefined,
    );
    return () => {
      on = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!finished.current) saveDraft({ step, univ, college, prog, info, stage, division });
  }, [step, univ, college, prog, info, stage, division]);

  const answers = (): ClassAnswers => ({ collegeId: college!.id, programId: prog!.id, stage, division: normalizeDivision(division) });
  const back1 = () => {
    const prev: Partial<Record<Step, Step>> = { univ: 'college', addcollege: 'univ', prog: 'college', stage: 'prog', division: 'stage', nosyllabus: 'stage', dup: 'division', review: 'division', proposed: 'univ' };
    if (mode !== 'list') {
      setBack(true);
      setMode('list');
    } else if (step === 'college') onBack();
    else go(prev[step] ?? 'college');
  };
  const startOver = () => {
    clearDraft();
    setResumed(false);
    setUniv(null);
    setCollege(null);
    setProg(null);
    setInfo(null);
    setStage(0);
    setDivision('');
    setMode('list');
    go('college');
  };
  const pickCollege = (c: College, u: Univ) => {
    if (c.id !== college?.id) {
      setProg(null);
      setInfo(null);
      setStage(0);
    }
    setUniv(u);
    setCollege(c);
    // The person chose this college: their sign-in domain counts for it (in the background, never a step).
    if (c.id !== college?.id && mayBeCollege(collegeEmailInfo(email))) void api.confirmCollegeEmail(c.id);
    go('prog');
  };

  const rows = slipRows({ college, prog, info, stage, division: normalizeDivision(division) });
  // A row is a way back, never forward: only answered rows before the current step can be clicked.
  const jumpable = (r: SlipRow) => r.v !== null && ORDER[r.step] < ORDER[step] && step !== 'requested' && !live;
  const jump = (r: SlipRow) => {
    setMode('list');
    go(r.step);
  };
  const { at, note } = progressFor(step, step === 'prog' && mode !== 'list');
  const onReview = step === 'review';

  return (
    <div>
      <div className="min-w-0">
        {resumed && college && (
          <p className="anim-fade mb-4 flex flex-wrap items-baseline gap-x-2 rounded-card bg-sunk px-3.5 py-2.5 text-[13px] text-ink-2">
            <span>Picking up where you left off: {draftSummary({ college, prog })}</span>
            <button type="button" onClick={startOver} className="hit font-semibold text-ink-2 underline underline-offset-[3px] hoverable:text-ink">
              Start over
            </button>
          </p>
        )}
        <div className="flex items-center gap-4">
          {step !== 'requested' && !live && (
            <button type="button" onClick={back1} aria-label="Back" title="Back" className={ARROW}>
              <Icon name="chevron" size={18} className="rotate-180" />
            </button>
          )}
          <div className="min-w-0 flex-1"><Progress at={at} note={note} lit={live} /></div>
        </div>
        {!onReview && <SlipLine rows={rows} jumpable={jumpable} onJump={jump} />}
        <div className="mt-6">
          <StepSwap k={step === 'prog' ? `prog-${mode}` : step} back={back}>
            {step === 'univ' && (
              <Pick<University>
                title="Which university or board?"
                hint="Your college is not on the list, so we need the one your degree comes from."
                searchLabel="Search universities"
                placeholder="Type the university or board"
                load={(q) => api.universities(q)}
                text={(u) => u.name}
                sub={(u) => u.short}
                onPick={(u) => {
                  setUniv(u);
                  go('addcollege');
                }}
                notListed="My university is not listed"
                onNotListed={() => go('proposed')}
              />
            )}
            {step === 'proposed' && <ProposeUniversity api={api} onBack={() => go('univ')} />}
            {step === 'college' && <CollegeStep api={api} email={email} onPick={(h) => pickCollege(h, h.university)} onNotListed={() => go('univ')} />}
            {step === 'addcollege' && univ && (
              <ProposeForm
                title="Add your college"
                intro={`You can use it right away. We will check the name against ${univ.short} and mark it confirmed.`}
                label="College name"
                placeholder="Type the full name, e.g. Periyar College of Engineering"
                extraLabel="City (optional)"
                extraPlaceholder="e.g. Kochi"
                cta="Use this college"
                busyCta="Adding"
                onSubmit={async (name, city) => pickCollege(await api.proposeCollege({ universityId: univ.id, name, city }), univ)}
              />
            )}
            {step === 'prog' && univ && (
              <ProgrammeStep
                api={api}
                univ={univ}
                mode={mode}
                setMode={(m) => {
                  setBack(m === 'list');
                  setMode(m);
                }}
                onPick={async (p) => {
                  const i = p.id === prog?.id && info ? info : await api.stageInfo(p.id);
                  if (p.id !== prog?.id) setStage(0);
                  setProg(p);
                  setInfo(i);
                  go('stage');
                }}
              />
            )}
            {step === 'stage' && info && prog && (
              <StageStep
                prog={prog}
                info={info}
                stage={stage}
                onPick={(n) => {
                  setStage(n);
                  go(info.available && !info.available.includes(n) ? 'nosyllabus' : 'division');
                }}
              />
            )}
            {step === 'nosyllabus' && info && <NoSyllabus api={api} info={info} stage={stage} answers={answers()} onContinue={() => go('division')} />}
            {step === 'division' && <DivisionStep value={division} onChange={setDivision} api={api} answers={answers} onNext={(exists) => go(exists ? 'dup' : 'review')} />}
            {step === 'dup' && <Duplicate api={api} answers={answers()} onSent={() => go('requested')} onMissing={() => go('review')} onHaveCode={onHaveCode} />}
            {step === 'review' && college && prog && info && (
              <Review
                api={api}
                college={college}
                rows={rows}
                live={live}
                answers={answers()}
                onCreated={(r) => {
                  finished.current = true;
                  clearDraft();
                  saveNewClass({ classId: r.classId, code: r.code, at: new Date().toISOString(), label: classLabel(rows), college: college?.name });
                  rememberCode(r.code);
                  setLive(true);
                  // The stamp lands, then the class opens.
                  doneTimer.current = window.setTimeout(onDone, SUCCESS_HOLD_MS);
                }}
                onExists={() => go('dup')}
              />
            )}
            {step === 'requested' && (
              <Requested
                api={api}
                onIn={() => {
                  finished.current = true;
                  clearDraft();
                  onDone();
                }}
                onStartOver={startOver}
              />
            )}
          </StepSwap>
        </div>
      </div>
      <PageLines rows={rows} jumpable={jumpable} onJump={jump} />
    </div>
  );
}

/**
 * Laptop: the class is written on the notebook page itself (paper.ts), a row for each question. What React adds is
 * the answers for a screen reader, and over each one that can be changed a button the size of the writing.
 */
function PageLines({ rows, jumpable, onJump }: { rows: SlipRow[]; jumpable: (r: SlipRow) => boolean; onJump: (r: SlipRow) => void }) {
  const [spots, setSpots] = useState<Spot[]>([]);
  // The label is already on the row: "Semester - 6", not "Semester - Semester 6".
  const words = JSON.stringify(rows.map((r) => ({ id: r.step, label: r.k, text: r.v?.startsWith(`${r.k} `) ? r.v.slice(r.k.length + 1) : r.v })));
  useEffect(() => {
    const room = window.matchMedia(PAGE_ROOM);
    const draw = () => writeClass(room.matches ? JSON.parse(words) : [], setSpots);
    draw();
    room.addEventListener('change', draw);
    return () => room.removeEventListener('change', draw);
  }, [words]);
  // Leaving without a class (Back, or a code turned up) takes the writing away. A class that started keeps it.
  const started = useRef(false);
  started.current = document.documentElement.dataset.paper === 'in';
  useEffect(() => () => void (started.current || document.documentElement.dataset.paper === 'in' ? undefined : writeClass([], null)), []);
  return (
    <aside aria-label="Your class so far" className="page-lines" data-testid="class-lines">
      {rows.map((r) => {
        const s = spots.find((x) => x.id === r.step);
        const style = { '--y': s?.y, '--n': s?.lines } as CSSProperties;
        return s && jumpable(r) ? (
          <button key={r.step} type="button" onClick={() => onJump(r)} aria-label={`Change ${r.k.toLowerCase()}: ${r.v}`} className="page-line" style={style}>
            <span aria-hidden="true">Change</span>
          </button>
        ) : (
          <p key={r.step} className="sr-only">{r.k}: {r.v ?? 'not answered yet'}</p>
        );
      })}
    </aside>
  );
}
/** Wide enough for the page to sit beside the words. The same rule is in signin.css (.page-lines, .door-line). */
const PAGE_ROOM = '(min-width: 1024px) and (min-aspect-ratio: 1/1)';

/** "Live": the stamp that lands when a class starts. Ink, not teal: teal stays on the button to press. */
function LiveStamp() {
  return (
    <span className="anim-stamp inline-flex h-[22px] items-center rounded-[3px] border border-ink px-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-ink">
      Live
    </span>
  );
}

/** The class slip: every answer so far, each one a way back to change it. */
function Slip({ rows, jumpable, onJump, outlined = false, live = false }: { rows: SlipRow[]; jumpable: (r: SlipRow) => boolean; onJump: (r: SlipRow) => void; outlined?: boolean; live?: boolean }) {
  return (
    <div className={`anim-fade relative rounded-tile border bg-sheet p-4 transition-colors duration-200 ${outlined ? 'border-[1.5px] border-ink' : 'border-rule'} `} data-testid="class-slip">
      <div className="flex items-center justify-between">
        <p className="label-caps text-ink-3">Your class</p>
        {live && <LiveStamp />}
      </div>
      <dl className="mt-2 grid gap-0.5 text-[14px]">
        {rows.map((r) => {
          const can = jumpable(r);
          const inner = (
            <>
              <dt className="w-24 shrink-0 text-ink-3">{r.k}</dt>
              <dd key={r.v ?? '-'} className={`min-w-0 flex-1 break-words ${r.v ? 'anim-appear text-ink' : 'text-ink-3'}`}>
                {r.v ?? '-'}
              </dd>
              {can && <span className="shrink-0 text-[12px] text-ink-2 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">Change</span>}
            </>
          );
          return can ? (
            <button key={r.k} type="button" onClick={() => onJump(r)} aria-label={`Change ${r.k.toLowerCase()}: ${r.v}`} className="group press press-wide -mx-2 flex min-h-11 items-center gap-3 rounded-card px-2 py-1.5 text-left hoverable:bg-sunk">
              {inner}
            </button>
          ) : (
            <div key={r.k} className="flex min-h-11 items-center gap-3 py-1.5">
              {inner}
            </div>
          );
        })}
      </dl>
    </div>
  );
}

/** Phone: the slip as one line under the progress strip. Tap it to see the rows and change one. */
function SlipLine({ rows, jumpable, onJump }: { rows: SlipRow[]; jumpable: (r: SlipRow) => boolean; onJump: (r: SlipRow) => void }) {
  const [open, setOpen] = useState(false);
  const line = slipLine(rows);
  // An empty line of the same height holds the heading still between the first step and the second.
  if (!line) return <div aria-hidden="true" className="door-line mt-3 h-5" />;
  return (
    <div className="door-line anim-fade mt-3">
      {/* 44px to the finger, 20px to the eye: the negative margin keeps the line where it was. Truncation sits on the
          inner span, because overflow on the button itself would clip the .hit layer. */}
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} title={line} className="press -my-3 flex min-h-11 w-full items-center text-left text-[12.5px] text-ink-2">
        <span className="min-w-0 truncate">{line}</span>
      </button>
      <div className="reveal-rows" data-open={open} aria-hidden={!open}>
        <div>
          {open && (
          <div className="pt-2">
            <Slip
              rows={rows}
              jumpable={jumpable}
              onJump={(r) => {
                setOpen(false);
                onJump(r);
              }}
            />
          </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Three rows at the real rows' height while a list loads. */
function SkeletonRows() {
  return (
    <ul aria-hidden="true" className="mt-3 grid gap-2">
      {[0, 1, 2].map((i) => (
        <li key={i} className="flex min-h-[56px] flex-col justify-center gap-2 rounded-[16px] border border-rule px-3.5">
          <Skel w="60%" h={13} />
          <Skel w="30%" h={11} />
        </li>
      ))}
    </ul>
  );
}

/** A search box over a list, with a "not listed" link under it. */
function Pick<T extends { id: string }>({ title, hint, searchLabel, placeholder, load, text, sub, tag, onPick, notListed, onNotListed, local }: {
  title: string;
  hint?: string;
  searchLabel: string;
  placeholder: string;
  load: (q: string) => Promise<T[]>;
  text: (x: T) => string;
  sub?: (x: T) => string | undefined;
  tag?: (x: T) => ReactNode;
  onPick: (x: T) => void;
  notListed: string;
  onNotListed: () => void;
  /** The list loads once and the box filters it here. */
  local?: boolean;
}) {
  const [q, setQ] = useState('');
  const [items, setItems] = useState<T[] | null>(null);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  const loaded = useRef<T[] | null>(null);
  useEffect(() => {
    let on = true;
    const run = async () => {
      try {
        if (local) {
          loaded.current ??= await load('');
          if (on) setItems(loaded.current.filter((x) => matches(text(x), q, [sub?.(x) ?? ''])));
        } else {
          const r = await load(q);
          if (on) setItems(r);
        }
        if (on) setError('');
      } catch (e) {
        if (on) setError(explain(e));
      }
    };
    const t = setTimeout(() => void run(), local ? 0 : 180);
    return () => {
      on = false;
      clearTimeout(t);
    };
    // load/text/sub change identity every render; the query and the retry counter are what matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, tick, local]);
  return (
    <div>
      <h1 className={h1}>{title}</h1>
      {hint && <p className="mt-1.5 text-[13.5px] text-ink-2">{hint}</p>}
      <label htmlFor="sc-search" className="label-caps mt-5 block text-ink-3">
        {searchLabel}
      </label>
      <input id="sc-search" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" autoCapitalize="none" spellCheck={false} enterKeyHint="search" maxLength={80} placeholder={placeholder} className={`${field} mt-2`} />
      {items === null && !error ? (
        <SkeletonRows />
      ) : (
        <ul className="mt-3 grid gap-2" aria-label="Results">
          {items?.map((x) => (
            <li key={x.id}>
              <button type="button" onClick={() => onPick(x)} className={`${row} min-h-[56px]`}>
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-medium">{text(x)}</span>
                  {sub?.(x) && <span className="block break-words text-[12.5px] text-ink-3">{sub(x)}</span>}
                </span>
                {tag?.(x)}
              </button>
            </li>
          ))}
        </ul>
      )}
      {items?.length === 0 && <p role="status" className="mt-3 text-[13px] text-ink-3">Nothing matches. Check the spelling, or say it is not listed.</p>}
      {error && (
        <div className="mt-3 flex flex-wrap items-center gap-x-3">
          <ErrorLine id="sc-search-err" message={error} />
          <button type="button" onClick={() => setTick((t) => t + 1)} className="hit text-[13px] font-semibold text-ink-2 underline">
            Try again
          </button>
        </div>
      )}
      <button type="button" onClick={onNotListed} className={`${tertiary} mt-2`}>
        {notListed}
      </button>
    </div>
  );
}

/** Not-listed form: a name (and optionally a second line), sent as a proposal. */
function ProposeForm({ title, intro, label, placeholder, extraLabel, extraPlaceholder, cta, busyCta = 'Sending', onSubmit }: {
  title: string;
  intro: string;
  label: string;
  placeholder: string;
  extraLabel?: string;
  extraPlaceholder?: string;
  cta: string;
  busyCta?: string;
  onSubmit: (name: string, extra: string) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [extra, setExtra] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [tried, setTried] = useState(false);
  const short = tried && name.trim().length < 3 ? 'Type the full name, at least 3 letters.' : null;
  const shown = short ?? (error || null);
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (name.trim().length < 3) return;
        setBusy(true);
        setError('');
        onSubmit(name.trim(), extra.trim()).catch((err) => {
          setError(explain(err));
          setBusy(false);
        });
      }}
    >
      <h1 className={h1}>{title}</h1>
      <p className="mt-1.5 text-[13.5px] text-ink-2">{intro}</p>
      <label htmlFor="sc-name" className="label-caps mt-5 block text-ink-3">
        {label}
      </label>
      <input
        id="sc-name"
        value={name}
        onChange={(e) => {
          setName(e.target.value);
          setError('');
        }}
        autoFocus
        maxLength={120}
        aria-invalid={!!short || undefined}
        aria-describedby="sc-name-err"
        placeholder={placeholder}
        className={`${field} mt-2 ${short ? 'border-bad' : ''}`}
      />
      {extraLabel && (
        <>
          <label htmlFor="sc-extra" className="label-caps mt-4 block text-ink-3">
            {extraLabel}
          </label>
          <input id="sc-extra" value={extra} onChange={(e) => setExtra(e.target.value)} maxLength={80} placeholder={extraPlaceholder} className={`${field} mt-2`} />
        </>
      )}
      <ErrorLine id="sc-name-err" message={shown} className="mt-2" />
      <button type="submit" disabled={busy} className="btn btn-primary mt-4 h-11 w-full justify-center text-[14px]">
        <BusyLabel state={busy ? 'busy' : 'rest'} rest={cta} busy={busyCta} />
      </button>
    </form>
  );
}

function ProposeUniversity({ api, onBack }: { api: ClassesApi; onBack: () => void }) {
  const [sent, setSent] = useState(false);
  if (sent) return <Sent what="university" onBack={onBack} />;
  return (
    <ProposeForm
      title="Tell us which university"
      intro="We will add it. Your class can start as soon as it is there."
      label="University or board name"
      placeholder="Type the full name of the university or board"
      extraLabel="Country (optional)"
      extraPlaceholder="The country it is in"
      cta="Send to Peerhall"
      onSubmit={async (name, country) => {
        await api.proposeUniversity({ name, country });
        setSent(true);
      }}
    />
  );
}

function Sent({ what, onBack }: { what: string; onBack: () => void }) {
  return (
    <div role="status">
      <h1 className={h1}>Thanks, we have it</h1>
      <p className="mt-1.5 text-[13.5px] text-ink-2">
        We will add your {what} and you can start your class then. Come back to this page later, or ask a classmate for an invite link in the meantime.
      </p>
      <button type="button" onClick={onBack} className="btn btn-secondary mt-4 h-11 w-full justify-center text-[14px]">
        Back to the list
      </button>
    </div>
  );
}

function ProgrammeStep({ api, univ, mode, setMode, onPick }: { api: ClassesApi; univ: Univ; mode: Mode; setMode: (m: Mode) => void; onPick: (p: Programme) => Promise<void> }) {
  if (mode === 'sent') return <Sent what="programme" onBack={() => setMode('list')} />;
  if (mode === 'add')
    return (
      <ProposeForm
        title="Tell us your programme"
        intro="We will add it. Your class can start as soon as it is there."
        label="Programme or branch"
        placeholder="Type it as you would say it, e.g. B.Tech Mechanical"
        cta="Send to Peerhall"
        onSubmit={async (name) => {
          await api.proposeProgramme({ universityId: univ.id, name });
          setMode('sent');
        }}
      />
    );
  return (
    <Pick<Programme>
      title="Which programme or branch?"
      searchLabel="Search programmes"
      placeholder="Type your branch, e.g. Computer Science"
      local
      load={() => api.programmes(univ.id)}
      text={(p) => p.name}
      onPick={(p) => void onPick(p)}
      notListed="My programme is not listed"
      onNotListed={() => setMode('add')}
    />
  );
}

/**
 * Only the stages that have a syllabus loaded are offered up front (the data says which). The rest sit behind
 * "not here", so nobody lands in a class with no subjects without being told. A tapped tile shows its check for
 * 150ms before the step moves on.
 */
function StageStep({ prog, info, stage, onPick }: { prog: Programme; info: StageInfo; stage: number; onPick: (n: number) => void }) {
  const [more, setMore] = useState(false);
  const [picked, setPicked] = useState(0);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const all = stageOptions(info);
  const loaded = info.available ? all.filter((o) => info.available!.includes(o.n)) : all;
  const rest = all.filter((o) => !loaded.includes(o));
  const shown = more ? all : loaded;
  const word = info.label.toLowerCase();
  const chosen = picked || stage;
  return (
    <div>
      <h1 className={h1}>Where are you now?</h1>
      <p className="mt-1.5 text-[13.5px] text-ink-2">{prog.name}</p>
      {loaded.length === 0 && !more && (
        <p role="status" className="mt-3 rounded-card bg-sunk p-3 text-[13.5px] leading-relaxed text-ink-2">
          No {word} of this programme has its syllabus on Peerhall yet. You can still start your class, and we will load the syllabus when we have it.
        </p>
      )}
      <div role="group" aria-label={info.label} className={`anim-fade mt-5 grid grid-cols-2 gap-2.5 ${shown.length >= 6 ? 'lg:grid-cols-3' : ''}`}>
        {shown.map((o) => {
          const on = chosen === o.n;
          const has = loaded.includes(o);
          return (
            <button
              key={o.n}
              type="button"
              aria-pressed={on}
              onClick={() => {
                if (picked) return;
                setPicked(o.n);
                timer.current = window.setTimeout(() => onPick(o.n), 150);
              }}
              className={`press flex min-h-[48px] flex-col items-center justify-center rounded-[16px] border px-3 py-2 text-[14px] font-semibold transition-colors ${on ? 'border-[1.5px] border-ink bg-sheet' : 'border-rule bg-paper hoverable:bg-sunk'} ${has ? '' : 'text-ink-2'}`}
            >
              <span className="inline-flex items-center gap-1.5">
                {on && <SuccessCheck size={16} />}
                {o.label}
              </span>
              {!has && <span className="text-[12px] font-normal text-ink-3">No syllabus yet</span>}
            </button>
          );
        })}
      </div>
      {!more && (rest.length > 0 || loaded.length === 0) && (
        <button type="button" onClick={() => setMore(true)} className={`${tertiary} mt-2`}>
          {loaded.length === 0 ? `Choose my ${word}` : `My ${word} is not here`}
        </button>
      )}
    </div>
  );
}

/** A stage with no syllabus yet: say so calmly, still let the class start, and offer to tell the team. */
function NoSyllabus({ api, info, stage, answers, onContinue }: { api: ClassesApi; info: StageInfo; stage: number; answers: ClassAnswers; onContinue: () => void }) {
  const [state, setState] = useState<'idle' | 'busy' | 'sent'>('idle');
  const [error, setError] = useState('');
  const name = `${info.label} ${stage}`;
  const tell = async () => {
    setState('busy');
    setError('');
    try {
      await api.requestSyllabus({ collegeId: answers.collegeId, programId: answers.programId, stage });
      setState('sent');
    } catch (e) {
      setError(explain(e));
      setState('idle');
    }
  };
  return (
    <div>
      <h1 className={h1}>{name} has no syllabus on Peerhall yet</h1>
      <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-2">
        You can still start or join your class for {name}. Subjects, notes and notices for it appear once the syllabus is loaded. Telling us helps it come sooner.
      </p>
      <div className="mt-5 grid gap-2.5">
        <button type="button" onClick={onContinue} className="btn btn-primary h-11 w-full justify-center text-[14px]">
          Continue with {name}
        </button>
        {state === 'sent' ? (
          <p role="status" className="anim-fade flex min-h-11 items-center gap-2 text-[13.5px] text-ink-2">
            <SuccessCheck size={12} />
            Thanks, we have your request. We'll load {name} as soon as we can.
          </p>
        ) : (
          <button type="button" onClick={() => void tell()} disabled={state === 'busy'} className="btn btn-secondary h-11 w-full justify-center text-[14px]">
            <BusyLabel state={state === 'busy' ? 'busy' : 'rest'} rest="Tell Peerhall I need it" busy="Sending" />
          </button>
        )}
      </div>
      <ErrorLine id="sc-nosyl-err" message={error} className="mt-3" />
    </div>
  );
}

function DivisionStep({ value, onChange, api, answers, onNext }: { value: string; onChange: (v: string) => void; api: ClassesApi; answers: () => ClassAnswers; onNext: (exists: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const clean = normalizeDivision(value);
  const tooLong = clean.length > MAX_DIVISION;
  const shown = tooLong ? `Keep it to ${MAX_DIVISION} characters or fewer.` : error || null;
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (tooLong) return;
        setBusy(true);
        setError('');
        api.classExists(answers()).then(onNext, (err) => {
          setError(explain(err));
          setBusy(false);
        });
      }}
    >
      <h1 className={h1}>Division or section</h1>
      <p className="mt-1.5 text-[13.5px] text-ink-2">If your class has one, such as B. Leave it empty if not.</p>
      <label htmlFor="sc-div" className="label-caps mt-5 block text-ink-3">
        Division (optional)
      </label>
      <input
        id="sc-div"
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setError('');
        }}
        autoFocus
        autoComplete="off"
        enterKeyHint="next"
        maxLength={24}
        aria-invalid={tooLong || undefined}
        aria-describedby="sc-div-err sc-div-saved"
        placeholder="e.g. B. Leave it empty if there is none"
        className={`${field} mt-2 ${tooLong ? 'border-bad' : ''}`}
      />
      <FieldHelper id="sc-div-saved" open={!!clean && !tooLong}>
        Saved as {clean}
      </FieldHelper>
      <ErrorLine id="sc-div-err" message={shown} className="mt-2" />
      <button type="submit" disabled={busy} className="btn btn-primary mt-4 h-11 w-full justify-center text-[14px]">
        <BusyLabel state={busy ? 'busy' : 'rest'} rest="Continue" busy="Checking" />
      </button>
    </form>
  );
}

/** The class is already there. Says so and shows nothing about it: no code, no members, no name. */
function Duplicate({ api, answers, onSent, onMissing, onHaveCode }: { api: ClassesApi; answers: ClassAnswers; onSent: () => void; onMissing: () => void; onHaveCode: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const ask = async () => {
    setBusy(true);
    setError('');
    try {
      if ((await api.requestToJoin(answers)) === null) return onMissing();
      onSent();
    } catch (e) {
      setError(explain(e));
      setBusy(false);
    }
  };
  return (
    <div>
      <h1 className={h1}>Your class may already be on Peerhall</h1>
      <p className="mt-1.5 text-[13.5px] text-ink-2">Ask a classmate for the invite link. Or ask to join here, and anyone already in the class can let you in.</p>
      <div className="mt-5 grid gap-2.5">
        <button type="button" onClick={() => void ask()} disabled={busy} className="btn btn-primary h-11 w-full justify-center text-[14px]">
          <BusyLabel state={busy ? 'busy' : 'rest'} rest="Ask to join" busy="Asking" />
        </button>
        <button type="button" onClick={onHaveCode} className="btn btn-secondary h-11 w-full justify-center text-[14px]">
          Paste an invite link
        </button>
      </div>
      <ErrorLine id="sc-dup-err" message={error} className="mt-3" />
    </div>
  );
}

function Review({ api, college, rows, live, answers, onCreated, onExists }: {
  api: ClassesApi;
  college: College;
  rows: SlipRow[];
  live: boolean;
  answers: ClassAnswers;
  onCreated: (r: { classId: string; code: string }) => void;
  onExists: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const create = async () => {
    setBusy(true);
    setError('');
    try {
      onCreated(await api.createClass(answers));
    } catch (e) {
      // Someone made it between the check and now.
      if (/already exists/i.test((e as Error).message)) return onExists();
      setError(explain(e));
      setBusy(false);
    }
  };
  const state: Busy = live ? 'done' : busy ? 'busy' : 'rest';
  const region = regionLine(college);
  return (
    <div>
      <h1 className={h1}>Start this class?</h1>
      {/* Phone: the answers as a card here. Laptop: the slip beside this column is outlined instead. */}
      <div className={`mt-4 rounded-tile border border-rule bg-sheet p-4 transition-opacity duration-200 lg:hidden ${busy && !live ? 'opacity-60' : ''}`}>
        <div className="flex items-center justify-between">
          <p className="label-caps text-ink-3">Your class</p>
          {live && <LiveStamp />}
        </div>
        <dl className="mt-2 grid gap-1.5 text-[14px]">
          {rows
            .filter((r) => r.v)
            .map((r) => (
              <div key={r.k} className="flex gap-3">
                <dt className="w-24 shrink-0 text-ink-3">{r.k}</dt>
                <dd className="min-w-0 break-words">{r.v}</dd>
              </div>
            ))}
        </dl>
      </div>
      {!college.confirmed && <p className="mt-3 text-[13px] text-ink-2">Your college is new to Peerhall, so it shows as not confirmed until we have checked the name.</p>}
      {region && <p className="mt-3 text-[13px] text-ink-3">{region}</p>}
      <button type="button" onClick={() => void create()} disabled={busy} className="btn btn-primary mt-5 h-11 w-full justify-center text-[14px]">
        <BusyLabel state={state} rest="Start my class" busy={live ? 'Started' : 'Starting'} />
      </button>
      <ErrorLine id="sc-review-err" message={error} className="mt-3" />
    </div>
  );
}

/**
 * After "Ask to join": waits, checks every 10 seconds, and lets the gate in once someone approves. Says when it
 * last checked, so a pending screen never looks frozen, and is honest about the night.
 */
function Requested({ api, onIn, onStartOver }: { api: ClassesApi; onIn: () => void; onStartOver: () => void }) {
  const [status, setStatus] = useState<'pending' | 'denied'>('pending');
  const [error, setError] = useState('');
  const [checkedAt, setCheckedAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  const [polling, setPolling] = useState(false);
  const [manual, setManual] = useState(false);
  const check = async (byHand = false) => {
    setPolling(true);
    if (byHand) setManual(true);
    try {
      const s = await api.myRequestStatus();
      if (s === 'approved') return onIn();
      setStatus(s === 'denied' ? 'denied' : 'pending');
      setError('');
    } catch (e) {
      setError(explain(e));
    } finally {
      setCheckedAt(Date.now());
      setPolling(false);
      setManual(false);
    }
  };
  useEffect(() => {
    const poll = setInterval(() => void check(), 10_000);
    const clock = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(poll);
      clearInterval(clock);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const night = isNightHour(new Date(now));
  return (
    <div>
      <h1 className={h1}>{status === 'denied' ? 'Not this time' : 'Asked your class'}</h1>
      <p role="status" className="mt-1.5 text-[13.5px] text-ink-2">
        {status === 'denied' ? 'Someone in the class said no. If that was a mistake, ask them in your group for the invite link.' : requestedBody(night)}
      </p>
      {status === 'pending' && (
        <p aria-live="off" className="mt-3 flex items-center gap-2 text-[12.5px] text-ink-3">
          <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full bg-ink-3 ${polling ? 'anim-cell-wait' : ''}`} />
          {lastChecked(checkedAt, Math.max(now, checkedAt))}
        </p>
      )}
      <div className="mt-5 grid gap-2.5">
        {status === 'pending' && (
          <button type="button" onClick={() => void check(true)} disabled={manual} className="btn btn-secondary h-11 w-full justify-center text-[14px]">
            <BusyLabel state={manual ? 'busy' : 'rest'} rest="Check now" busy="Checking" />
          </button>
        )}
        <button type="button" onClick={onStartOver} className={tertiary}>
          Start over
        </button>
      </div>
      <ErrorLine id="sc-req-err" message={error} className="mt-3" />
    </div>
  );
}
