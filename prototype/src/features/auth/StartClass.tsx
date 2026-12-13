import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { AuthApi } from '../../data/api/auth';
import type { ClassAnswers, ClassesApi, College, Programme, StageInfo, University } from '../../data/api/classes-types';
import { explain } from '../../data/api/errors';
import { CollegeStep } from './CollegeStep';
import { field } from './Centered';
import { MAX_DIVISION, matches, normalizeDivision, regionLine, saveNewClass, stageOptions } from './classStart';
import { rememberCode } from './onboarding';

type Mode = 'list' | 'add' | 'sent';
type Step = 'univ' | 'addcollege' | 'college' | 'prog' | 'stage' | 'division' | 'dup' | 'review' | 'requested' | 'proposed' | 'nosyllabus';

interface Props {
  auth: AuthApi;
  /** Back to the code screen. */
  onBack: () => void;
  /** The class exists (or the person is in): the gate re-reads who this is. */
  onDone: () => void;
}

/** The numbered path. The university is not on it: it comes from the college. */
const STEPS: Step[] = ['college', 'prog', 'stage', 'division', 'review'];
/** What the programme step needs of a university; a college carries it. */
type Univ = Pick<University, 'id' | 'name' | 'short'>;
const row = 'flex w-full min-h-[48px] items-center gap-3 rounded-[16px] border border-rule bg-paper px-3.5 py-2.5 text-left text-[14px] transition-colors hoverable:bg-sunk';

/**
 * Start your class: college, programme, stage, division, then a duplicate check and the class. The university
 * comes from the college; it is asked only when the college is not listed. Every list, the stage word and the region defaults come from the data (see classes-types.ts).
 */
export function StartClass({ auth, onBack, onDone }: Props) {
  const api = auth.classes;
  const [step, setStep] = useState<Step>('college');
  const [univ, setUniv] = useState<Univ | null>(null);
  const [college, setCollege] = useState<College | null>(null);
  const [prog, setProg] = useState<Programme | null>(null);
  const [info, setInfo] = useState<StageInfo | null>(null);
  const [stage, setStage] = useState(0);
  const [division, setDivision] = useState('');
  // "Not listed" forms on the college and programme steps; Back closes the form before it leaves the step.
  const [mode, setMode] = useState<Mode>('list');
  // Arriving with a request already waiting (after a reload): show the waiting screen, not the first question.
  useEffect(() => {
    let live = true;
    api.myRequestStatus().then(
      (st) => live && st === 'pending' && setStep('requested'),
      () => undefined,
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const answers = (): ClassAnswers => ({ collegeId: college!.id, programId: prog!.id, stage, division: normalizeDivision(division) });
  const at = STEPS.indexOf(step);
  const back = () => {
    const prev: Partial<Record<Step, Step>> = { univ: 'college', addcollege: 'univ', prog: 'college', stage: 'prog', division: 'stage', nosyllabus: 'stage', dup: 'division', review: 'division', proposed: 'univ' };
    if (mode !== 'list') setMode('list');
    else if (step === 'college') onBack();
    else setStep(prev[step] ?? 'college');
  };

  return (
    <div key={step} className="anim-appear">
      {at >= 0 && (
        <p className="label-caps text-ink-3" data-testid="start-step">
          Start your class, step {at + 1} of {STEPS.length}
        </p>
      )}
      {step === 'univ' && (
        <Pick<University>
          title="Which university or board?"
          hint="Your college is not on the list, so we need the one your degree comes from."
          searchLabel="Search universities"
          placeholder="Type the university or board, e.g. KTU"
          load={(q) => api.universities(q)}
          text={(u) => u.name}
          sub={(u) => u.short}
          onPick={(u) => {
            setUniv(u);
            setStep('addcollege');
          }}
          notListed="My university is not listed"
          onNotListed={() => setStep('proposed')}
        />
      )}
      {step === 'proposed' && <ProposeUniversity api={api} onBack={() => setStep('univ')} />}
      {step === 'college' && (
        <CollegeStep
          api={api}
          onPick={(h) => {
            setUniv(h.university);
            setCollege(h);
            setStep('prog');
          }}
          onNotListed={() => setStep('univ')}
        />
      )}
      {step === 'addcollege' && univ && (
        <ProposeForm
          title="Add your college"
          intro={`You can use it right away. We will check the name against ${univ.short} and mark it confirmed.`}
          label="College name"
          placeholder="Type the full name, e.g. Periyar College of Engineering"
          extraLabel="City (optional)"
          extraPlaceholder="e.g. Kochi"
          cta="Use this college"
          onSubmit={async (name, city) => {
            const c = await api.proposeCollege({ universityId: univ.id, name, city });
            setCollege(c);
            setStep('prog');
          }}
        />
      )}
      {step === 'prog' && univ && (
        <ProgrammeStep
          api={api}
          univ={univ}
          mode={mode}
          setMode={setMode}
          onPick={async (p) => {
            setProg(p);
            setInfo(await api.stageInfo(p.id));
            setStep('stage');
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
            setStep(info.available && !info.available.includes(n) ? 'nosyllabus' : 'division');
          }}
        />
      )}
      {step === 'nosyllabus' && info && <NoSyllabus api={api} info={info} stage={stage} answers={answers()} onContinue={() => setStep('division')} />}
      {step === 'division' && (
        <DivisionStep
          value={division}
          onChange={setDivision}
          api={api}
          answers={answers}
          onNext={(exists) => setStep(exists ? 'dup' : 'review')}
        />
      )}
      {step === 'dup' && (
        <Duplicate
          api={api}
          answers={answers()}
          onSent={() => setStep('requested')}
          onMissing={() => setStep('review')}
        />
      )}
      {step === 'review' && college && prog && info && (
        <Review
          api={api}
          college={college}
          prog={prog}
          info={info}
          answers={answers()}
          onCreated={(r) => {
            saveNewClass({ classId: r.classId, code: r.code, at: new Date().toISOString() });
            rememberCode(r.code);
            onDone();
          }}
          onExists={() => setStep('dup')}
        />
      )}
      {step === 'requested' && <Requested api={api} onIn={onDone} onStartOver={() => setStep('college')} />}
      {step !== 'requested' && (
        <button type="button" onClick={back} className="hit mt-5 text-[13px] font-semibold text-ink-2 hoverable:text-ink">
          Back
        </button>
      )}
    </div>
  );
}

/** A search box over a list, with a "not listed" row at the end. */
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
    let live = true;
    const run = async () => {
      try {
        if (local) {
          loaded.current ??= await load('');
          if (live) setItems(loaded.current.filter((x) => matches(text(x), q, [sub?.(x) ?? ''])));
        } else {
          const r = await load(q);
          if (live) setItems(r);
        }
        if (live) setError('');
      } catch (e) {
        if (live) setError(explain(e));
      }
    };
    const t = setTimeout(() => void run(), local ? 0 : 180);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // load/text/sub change identity every render; the query and the retry counter are what matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, tick, local]);
  return (
    <div>
      <h1 className="mt-2 text-[24px] font-semibold leading-tight tracking-[-0.02em]">{title}</h1>
      {hint && <p className="mt-1.5 text-[13.5px] text-ink-2">{hint}</p>}
      <label htmlFor="sc-search" className="label-caps mt-5 block text-ink-3">
        {searchLabel}
      </label>
      <input id="sc-search" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={80} placeholder={placeholder} className={`${field} mt-2`} />
      <ul className="mt-3 grid gap-2" aria-label="Results">
        {items?.map((x) => (
          <li key={x.id}>
            <button type="button" onClick={() => onPick(x)} className={row}>
              <span className="min-w-0 flex-1">
                <span className="block break-words font-medium">{text(x)}</span>
                {sub?.(x) && <span className="block break-words text-[12.5px] text-ink-3">{sub(x)}</span>}
              </span>
              {tag?.(x)}
            </button>
          </li>
        ))}
        <li>
          <button type="button" onClick={onNotListed} className={`${row} border-dashed text-ink-2`}>
            {notListed}
          </button>
        </li>
      </ul>
      {items === null && !error && <p role="status" className="mt-3 text-[13px] text-ink-3">Loading</p>}
      {items?.length === 0 && <p role="status" className="mt-3 text-[13px] text-ink-3">Nothing matches. Check the spelling, or say it is not listed.</p>}
      {error && (
        <p role="alert" className="mt-3 text-[13px] font-semibold text-ink">
          {error}{' '}
          <button type="button" onClick={() => setTick((t) => t + 1)} className="hit underline">
            Try again
          </button>
        </p>
      )}
    </div>
  );
}

/** Not-listed form: a name (and optionally a second line), sent as a proposal. */
function ProposeForm({ title, intro, label, placeholder, extraLabel, extraPlaceholder, cta, onSubmit }: {
  title: string;
  intro: string;
  label: string;
  placeholder: string;
  extraLabel?: string;
  extraPlaceholder?: string;
  cta: string;
  onSubmit: (name: string, extra: string) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [extra, setExtra] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setBusy(true);
        setError('');
        onSubmit(name.trim(), extra.trim()).catch((err) => {
          setError(explain(err));
          setBusy(false);
        });
      }}
    >
      <h1 className="mt-2 text-[24px] font-semibold leading-tight tracking-[-0.02em]">{title}</h1>
      <p className="mt-1.5 text-[13.5px] text-ink-2">{intro}</p>
      <label htmlFor="sc-name" className="label-caps mt-5 block text-ink-3">
        {label}
      </label>
      <input id="sc-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus maxLength={120} placeholder={placeholder} className={`${field} mt-2`} />
      {extraLabel && (
        <>
          <label htmlFor="sc-extra" className="label-caps mt-4 block text-ink-3">
            {extraLabel}
          </label>
          <input id="sc-extra" value={extra} onChange={(e) => setExtra(e.target.value)} maxLength={80} placeholder={extraPlaceholder} className={`${field} mt-2`} />
        </>
      )}
      <button type="submit" disabled={busy || name.trim().length < 3} className="btn btn-primary mt-4 h-11 w-full justify-center text-[14px]">
        {busy ? 'Sending' : cta}
      </button>
      {error && (
        <p role="alert" className="mt-3 text-[13px] font-semibold text-ink">
          {error}
        </p>
      )}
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
      extraPlaceholder="e.g. India"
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
      <h1 className="mt-2 text-[24px] font-semibold leading-tight tracking-[-0.02em]">Thanks, we have it</h1>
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
 * "not here", so nobody lands in a class with no subjects without being told.
 */
function StageStep({ prog, info, stage, onPick }: { prog: Programme; info: StageInfo; stage: number; onPick: (n: number) => void }) {
  const [more, setMore] = useState(false);
  const all = stageOptions(info);
  const loaded = info.available ? all.filter((o) => info.available!.includes(o.n)) : all;
  const rest = all.filter((o) => !loaded.includes(o));
  const shown = more ? all : loaded;
  const word = info.label.toLowerCase();
  return (
    <div>
      <h1 className="mt-2 text-[24px] font-semibold leading-tight tracking-[-0.02em]">Where are you now?</h1>
      <p className="mt-1.5 text-[13.5px] text-ink-2">{prog.name}</p>
      {loaded.length === 0 && !more && (
        <p role="status" className="mt-3 rounded-card bg-sunk p-3 text-[13.5px] leading-relaxed text-ink-2">
          No {word} of this programme has its syllabus on Peerhall yet. You can still start your class, and we will load the syllabus when we have it.
        </p>
      )}
      <div role="group" aria-label={info.label} className="mt-5 grid grid-cols-2 gap-2.5">
        {shown.map((o) => (
          <button key={o.n} type="button" aria-pressed={stage === o.n} onClick={() => onPick(o.n)} className={`${row} justify-center font-semibold ${stage === o.n ? 'border-verdigris' : ''} ${loaded.includes(o) ? '' : 'text-ink-2'}`}>
            {o.label}
          </button>
        ))}
      </div>
      {!more && (rest.length > 0 || loaded.length === 0) && (
        <button type="button" onClick={() => setMore(true)} className={`${row} mt-2.5 justify-center border-dashed text-ink-2`}>
          {loaded.length === 0 ? `Choose my ${word}` : `My ${word} is not here`}
        </button>
      )}
    </div>
  );
}

/** A stage with no syllabus yet: say so calmly, offer to tell the team, and still let the class start. */
function NoSyllabus({ api, info, stage, answers, onContinue }: { api: ClassesApi; info: StageInfo; stage: number; answers: ClassAnswers; onContinue: () => void }) {
  const [state, setState] = useState<'idle' | 'busy' | 'sent'>('idle');
  const [error, setError] = useState('');
  const word = info.label.toLowerCase();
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
      <h1 className="mt-2 text-[24px] font-semibold leading-tight tracking-[-0.02em]">Your {word}'s syllabus isn't on Peerhall yet</h1>
      <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-2">
        You can still start or join your class for {info.label} {stage}. Subjects, notes and notices for it appear once the syllabus is loaded. Telling us helps it come sooner.
      </p>
      <div className="mt-5 grid gap-2.5">
        <button type="button" onClick={() => void tell()} disabled={state !== 'idle'} className="btn btn-secondary h-11 w-full justify-center text-[14px]">
          {state === 'sent' ? 'Thanks, we have your request' : state === 'busy' ? 'Sending' : `Tell Peerhall I need this ${word}`}
        </button>
        <button type="button" onClick={onContinue} className="btn btn-primary h-11 w-full justify-center text-[14px]">
          Continue with {info.label} {stage}
        </button>
      </div>
      {error && <p role="alert" className="mt-3 text-[13px] font-semibold text-ink">{error}</p>}
    </div>
  );
}

function DivisionStep({ value, onChange, api, answers, onNext }: { value: string; onChange: (v: string) => void; api: ClassesApi; answers: () => ClassAnswers; onNext: (exists: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const clean = normalizeDivision(value);
  const tooLong = clean.length > MAX_DIVISION;
  return (
    <form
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
      <h1 className="mt-2 text-[24px] font-semibold leading-tight tracking-[-0.02em]">Division or section</h1>
      <p className="mt-1.5 text-[13.5px] text-ink-2">If your class has one, such as B. Leave it empty if not.</p>
      <label htmlFor="sc-div" className="label-caps mt-5 block text-ink-3">
        Division (optional)
      </label>
      <input id="sc-div" value={value} onChange={(e) => onChange(e.target.value)} autoFocus autoComplete="off" maxLength={24} placeholder="e.g. B. Leave it empty if there is none" className={`${field} mt-2`} />
      {clean && !tooLong && <p className="mt-2 text-[12.5px] text-ink-3">Saved as {clean}</p>}
      {tooLong && <p role="alert" className="mt-2 text-[13px] font-semibold text-ink">Keep it to {MAX_DIVISION} characters or fewer.</p>}
      <button type="submit" disabled={busy || tooLong} className="btn btn-primary mt-4 h-11 w-full justify-center text-[14px]">
        {busy ? 'Checking' : 'Continue'}
      </button>
      {error && (
        <p role="alert" className="mt-3 text-[13px] font-semibold text-ink">
          {error}
        </p>
      )}
    </form>
  );
}

/** The class is already there. Says so and shows nothing about it: no code, no members, no name. */
function Duplicate({ api, answers, onSent, onMissing }: { api: ClassesApi; answers: ClassAnswers; onSent: () => void; onMissing: () => void }) {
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
      <h1 className="mt-2 text-[24px] font-semibold leading-tight tracking-[-0.02em]">Your class may already be on Peerhall</h1>
      <p className="mt-1.5 text-[13.5px] text-ink-2">
        Ask a classmate for the invite link. Or ask to join here, and anyone already in the class can let you in.
      </p>
      <button type="button" onClick={() => void ask()} disabled={busy} className="btn btn-primary mt-5 h-11 w-full justify-center text-[14px]">
        {busy ? 'Asking' : 'Ask to join'}
      </button>
      {error && (
        <p role="alert" className="mt-3 text-[13px] font-semibold text-ink">
          {error}
        </p>
      )}
    </div>
  );
}

function Review({ api, college, prog, info, answers, onCreated, onExists }: {
  api: ClassesApi;
  college: College;
  prog: Programme;
  info: StageInfo;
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
  const rows: [string, string][] = [
    ['College', college.name],
    ['Programme', prog.name],
    [info.label, String(answers.stage)],
    ...(answers.division ? ([['Division', answers.division]] as [string, string][]) : []),
  ];
  const region = regionLine(college);
  return (
    <div>
      <h1 className="mt-2 text-[24px] font-semibold leading-tight tracking-[-0.02em]">Start this class?</h1>
      <dl className="mt-4 grid gap-1.5 rounded-tile border border-rule bg-sheet p-4 text-[14px]">
        {rows.map(([k, v]) => (
          <div key={k} className="flex gap-3">
            <dt className="w-24 shrink-0 text-ink-3">{k}</dt>
            <dd className="min-w-0 break-words">{v}</dd>
          </div>
        ))}
      </dl>
      {!college.confirmed && <p className="mt-3 text-[13px] text-ink-2">Your college is new to Peerhall, so it shows as not confirmed until we have checked the name.</p>}
      {region && <p className="mt-3 text-[13px] text-ink-3">{region}</p>}
      <button type="button" onClick={() => void create()} disabled={busy} className="btn btn-primary mt-5 h-11 w-full justify-center text-[14px]">
        {busy ? 'Starting' : 'Start my class'}
      </button>
      {error && (
        <p role="alert" className="mt-3 text-[13px] font-semibold text-ink">
          {error}
        </p>
      )}
    </div>
  );
}

/** After "Ask to join": waits, checks every few seconds, and lets the gate in once someone approves. */
function Requested({ api, onIn, onStartOver }: { api: ClassesApi; onIn: () => void; onStartOver: () => void }) {
  const [status, setStatus] = useState<'pending' | 'denied'>('pending');
  const [error, setError] = useState('');
  const check = async () => {
    try {
      const s = await api.myRequestStatus();
      if (s === 'approved') onIn();
      else setStatus(s === 'denied' ? 'denied' : 'pending');
      setError('');
    } catch (e) {
      setError(explain(e));
    }
  };
  useEffect(() => {
    const t = setInterval(() => void check(), 10_000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div role="status">
      <h1 className="mt-2 text-[24px] font-semibold leading-tight tracking-[-0.02em]">{status === 'denied' ? 'Not this time' : 'Asked your class'}</h1>
      <p className="mt-1.5 text-[13.5px] text-ink-2">
        {status === 'denied'
          ? 'Someone in the class said no. If that was a mistake, ask them in your group for the invite link.'
          : 'Anyone already in the class can let you in, and one yes is enough. This page checks for you. You can also ask them for the invite link and paste it on the first screen.'}
      </p>
      <div className="mt-5 grid gap-2.5">
        {status === 'pending' && (
          <button type="button" onClick={() => void check()} className="btn btn-secondary h-11 w-full justify-center text-[14px]">
            Check now
          </button>
        )}
        <button type="button" onClick={onStartOver} className="btn btn-tertiary h-11 w-full justify-center text-[14px]">
          Start over
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-[13px] font-semibold text-ink">
          {error}
        </p>
      )}
    </div>
  );
}
