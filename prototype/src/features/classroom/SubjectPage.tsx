import { BackArrow } from '../../ui/BackArrow';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import clsx from 'clsx';
import { practiceCards } from '../../data/seed-student';
import { examCountdown, examPhrase, markFor, modulesOf, nextExam, nextPortion, nodesById, peopleById, subjectOf, useApp } from '../../data/store';
import { notesOf } from '../../data/notes-of';
import { askedIn, timesAsked } from '../../data/seed-pyq';
import { files, HOME_COLLEGE } from '../../data/seed-notes';
import { REAL } from '../../data/mode';
import { realClass } from '../../data/real-boot';
import type { ClassQuestion } from '../../data/api/questions-types';
import type { ID, KNode } from '../../data/types';
import { Icon } from '../../ui/Icon';
import { STATE_LABEL } from '../../ui/ModuleTicks';
import { StateView } from '../../ui/StateView';
import { plural } from '../../ui/plural';
import { AskBar } from '../questions/AskBar';
import { ModuleMargin } from '../questions/ModuleMargin';
import { questionsApi } from '../questions/data';
import { moduleName } from '../questions/logic';
import { TEACHER } from './classNotices';
import { leadModule, rightPct, shakiestFirst, type LeadWhy } from './subject-logic';
import '../../ui/frame.css';
import '../home/home.css';
import '../questions/questions.css';

const linkCls = 'hit text-[14px] font-semibold text-ink-2 hoverable:text-ink';
const EYEBROW: Record<LeadWhy, string> = { shaky: 'Your shakiest module', due: 'Due for review', exam: 'Next for the exam', start: 'Start here' };

/**
 * One subject: the module that needs work on top, a line to ask about it, then every module, shakiest first. The margin
 * beside them (under them on a narrow screen) follows the module you tap. A module opens in place for its topics,
 * notes and practice.
 */
export function SubjectPage() {
  const { subjectId = '' } = useParams();
  const subj = nodesById.get(subjectId);
  if (!subj || subj.kind !== 'subject') {
    return (
      <StateView
        kind="not-found"
        body="This subject is not in your class. The link may be mistyped, or the subject may have been removed."
        primary={{ label: 'Back to your class', to: '/classroom' }}
        secondary={{ label: 'Search notes', to: '/search' }}
      />
    );
  }
  return <Subject key={subj.id} subj={subj} />;
}

function Subject({ subj }: { subj: KNode }) {
  const { hash } = useLocation();
  const progress = useApp((s) => s.progress);
  const openSheet = useApp((s) => s.openSheet);
  const resume = useApp((s) => s.lastRead)[subj.id];
  const mods = modulesOf(subj.id);
  const exam = nextExam();
  // The next exam's own portion, the list Home and the shelf read too.
  const portion = nextPortion();
  const lead = leadModule(mods, progress, portion);
  const linked = mods.find((m) => `#${m.id}` === hash)?.id;
  const [active, setActive] = useState<ID | undefined>(linked ?? lead?.mod.id);
  // Opened in place. A link to one module opens it; otherwise the page starts as a short list.
  const [opened, setOpened] = useState<ID | undefined>(linked);
  const [asking, setAsking] = useState(false);
  const [added, setAdded] = useState<ClassQuestion[]>([]);
  const refs = useRef<Record<string, HTMLElement | null>>({});
  const notes = useMemo(() => notesOf(subj.id), [subj.id]);

  // Arriving with #daa-m3: that module opens, comes into view and is the margin's module.
  useEffect(() => {
    if (!linked) return;
    setActive(linked);
    setOpened(linked);
    refs.current[linked]?.scrollIntoView({ block: 'nearest' });
  }, [linked]);

  const teacher = TEACHER[subj.id] ? peopleById.get(TEACHER[subj.id]) : undefined;
  const mark = markFor(subj.id);
  const activeMod = active ? nodesById.get(active) : undefined;
  const elsewhere = files.filter((f) => f.institutionId !== HOME_COLLEGE && f.scope === 'global' && subjectOf(f.nodeId)?.id === subj.id).length;
  const resumeFile = resume ? files.find((x) => x.id === resume.fileId) : undefined;
  const mostAsked = mods.flatMap((m) => askedIn(m.id).map((a) => ({ ...a, mod: m }))).sort((a, b) => b.n - a.n).slice(0, 3);
  const cardsOn = (id: ID) => practiceCards.filter((c) => c.nodeId === id).length;
  const practised = mods.some((m) => rightPct(progress[m.id]) !== undefined);

  const tap = (id: ID) => {
    setOpened(opened === id ? undefined : id);
    setActive(id);
  };
  const toMargin = () => {
    const el = document.getElementById('margin');
    el?.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    el?.focus({ preventScroll: true });
  };
  const addNotes = (file?: File) => openSheet({ kind: 'share', file });
  const canAsk = !!questionsApi();
  const activeName = activeMod ? moduleName(activeMod) : subj.code ?? subj.name;

  return (
    <div className="w-full px-4 pb-14 pt-5 lg:p-[var(--gut)]">
      <header className="subj-head mb-4">
        <div className="flex items-start gap-3">
          <BackArrow to="/classroom" className="lg:hidden" />
          <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.02em]">{subj.name}</h1>
        </div>
        <p className="mt-1.5 text-[12.5px] text-ink-2 lg:hidden">
          {(REAL ? realClass.label : 'S5 CSE B') || 'Your class'} / {subj.code}
          {subj.course && <> <span className="font-mono text-[12px]">{subj.course.code}</span>{subj.course.elective ? `, your ${subj.course.elective} elective` : ''}</>}
          {' '}· {teacher ? teacher.name : 'Teacher not on Peerhall yet'}
        </p>
      </header>

      <div className="subj">
        <div className="q-page min-w-0">
          {!lead && <BackArrow to="/classroom" className="max-lg:hidden" />}
          {lead && (
            <Lead
              lead={lead} quiet={asking} cards={cardsOn(lead.mod.id)} pages={notes.pagesOn(lead.mod.id)} pct={rightPct(progress[lead.mod.id])}
              exam={portion.includes(lead.mod.id) ? examPhrase(exam) : undefined} onAdd={() => addNotes()}
              resume={resume && resumeFile ? { to: `/notes/${resumeFile.id}?page=${resume.page}`, title: resumeFile.title, page: resume.page } : undefined}
            />
          )}

          {canAsk ? (
            <AskBar label={`Ask about ${activeName}`} hint="Or drop notes for it" nodeId={activeMod?.id} open={asking} setOpen={setAsking} onAsked={(q) => setAdded((was) => [q, ...was])} onFile={addNotes} />
          ) : (
            <div className="add-slot" data-surface="">
              <button type="button" onClick={() => addNotes()} className="add-bar">
                <span className="add-plus" aria-hidden="true"><Icon name="plus" size={18} /></span>
                <span className="min-w-0 flex-1 truncate">Add notes for {subj.code ?? subj.name}</span>
                <span className="text-[13px] font-normal text-ink-2 max-sm:hidden">Pages go to their module</span>
              </button>
            </div>
          )}

          <section aria-labelledby="mods-h" className="q-card">
            <div className="q-head">
              <h2 id="mods-h" className="text-[18px] font-bold leading-tight tracking-[-0.01em]">Modules</h2>
              {practised && <span className="q-head-end text-[13px] text-ink-2">Shakiest first</span>}
            </div>
            <ol className="q-list">
              {shakiestFirst(mods, progress).map((mod) => {
                const st = progress[mod.id]?.state ?? 'untouched';
                const pct = rightPct(progress[mod.id]);
                const pages = notes.pagesOn(mod.id);
                const isOpen = opened === mod.id;
                const cards = mod.id === lead?.mod.id ? 0 : cardsOn(mod.id);
                return (
                  <li key={mod.id} id={mod.id} ref={(el) => { refs.current[mod.id] = el; }} className="subj-mod" data-on={active === mod.id || undefined}>
                    <button type="button" aria-expanded={isOpen} aria-controls={`${mod.id}-more`} onClick={() => tap(mod.id)}>
                      <span className="flex items-center gap-3">
                        {/* Signed in there is no practice yet, so a state box would never fill (issue #8). */}
                        {!REAL && <><span aria-hidden="true" className="subj-sq" data-s={st} /><span className="sr-only">{STATE_LABEL[st]}. </span></>}
                        <span className="shrink-0 text-[15px] font-bold">{moduleName(mod)}</span>
                        <span className={clsx('min-w-0 flex-1 text-[15px] text-ink-2', !isOpen && 'truncate')}>{moduleName(mod) !== mod.name && mod.name}</span>
                        <span className="shrink-0 text-[13px] font-semibold tabular-nums">{pct !== undefined ? <>{pct}%<span className="sr-only"> right</span></> : pages > 0 ? plural(pages, 'page') : <span className="font-normal text-ink-2">No notes yet</span>}</span>
                      </span>
                      {pct !== undefined && <span aria-hidden="true" className="subj-bar" data-s={st}><span style={{ width: `${Math.max(pct, 2)}%` }} /></span>}
                    </button>
                    <div id={`${mod.id}-more`} hidden={!isOpen} className="subj-more">
                      {isOpen && (
                        <div className="anim-appear">
                          <p className="text-[13px] text-ink-2">
                            {[
                              !REAL && STATE_LABEL[st],
                              pages > 0 ? `${plural(pages, 'page')} of notes` : `No notes for ${moduleName(mod)} yet`,
                              portion.includes(mod.id) && `in ${examPhrase(exam)}`,
                            ].filter(Boolean).join(' · ')}
                          </p>
                          {mod.topics && (
                            <ul className="mt-2.5 flex flex-wrap gap-1.5">
                              {mod.topics.map((tp) => {
                                const n = timesAsked(mod.id, tp);
                                return (
                                  <li key={tp}>
                                    <Link to={`/notes?in=ktu&node=${mod.id}&topic=${encodeURIComponent(tp)}`} title={n ? `Came ${n} time${n === 1 ? '' : 's'} in past papers` : 'Open the pages on this'} className="hit q-chip gap-1.5">
                                      {tp}
                                      {n > 0 && <span className="font-mono text-[11px] font-semibold text-ink">{n}×</span>}
                                    </Link>
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
                            {cards > 0 && <Link to={`/practice/${mod.id}`} className="btn btn-secondary">Practise {cards} cards</Link>}
                            {pages > 0 ? <Link to={`/notes?node=${mod.id}`} className={linkCls}>Read the notes</Link> : <button type="button" onClick={() => addNotes()} className={linkCls}>Add notes</button>}
                            <button type="button" onClick={toMargin} className={clsx(linkCls, 'xl:hidden')}>{canAsk ? 'See its questions' : 'See its files'}</button>
                          </div>
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>

            <div className="subj-facts">
              {notes.files.length > 0 ? (
                <Link to={`/notes?node=${subj.id}`} className="hit hoverable:text-ink lg:hidden">
                  Notes <b>{plural(notes.files.length, 'file')}, {plural(notes.pages, 'page')}</b> on {notes.covered.size}/{mods.length} modules
                </Link>
              ) : (
                <Link to={`/notes?in=ktu&node=${subj.id}`} className="hit hoverable:text-ink">
                  No notes from your class yet. <b>{elsewhere > 0 ? `${plural(elsewhere, 'file')} from other colleges` : 'See what other colleges shared'}</b>
                </Link>
              )}
              {mark && <span>{mark.examName} <b>{mark.got} out of {mark.max}</b></span>}
              {exam && <span>{examCountdown(exam)}</span>}
              {mostAsked.length > 0 && (
                <span>Asked most in past papers {mostAsked.map((a, i) => <span key={a.mod.id + a.topic}>{i > 0 && ', '}<b>{a.topic}</b> {a.n}×</span>)}</span>
              )}
              {/* Testers looked for question cards here. Signed-in classes have none yet, so say so once. */}
              {REAL && <span>No practice cards{mostAsked.length > 0 ? '' : ' or past questions'} in this class yet. A past paper added as a PDF is searchable like any notes.</span>}
            </div>
          </section>
        </div>

        {activeMod && <ModuleMargin module={activeMod} subject={subj} added={added} onAsk={() => setAsking(true)} />}
      </div>
    </div>
  );
}

function Lead({ lead: { mod, why }, quiet, cards, pages, pct, exam, resume, onAdd }: {
  lead: { mod: KNode; why: LeadWhy };
  quiet: boolean;
  cards: number;
  pages: number;
  pct?: number;
  /** The exam this module is in, as a sentence names it. */
  exam?: string;
  resume?: { to: string; title: string; page: number };
  onAdd: () => void;
}) {
  const asked = askedIn(mod.id)[0];
  const fact = [
    asked && asked.n > 1 && `${asked.topic} came up ${asked.n} times in past papers.`,
    exam && `It is in ${exam}.`,
    pages === 0 && 'It has no notes yet. Add a PDF and its pages get placed here.',
  ].filter(Boolean).join(' ');
  const main = clsx('btn h-[46px] px-7 text-[15px] max-sm:w-full', quiet ? 'btn-secondary' : 'btn-primary');
  const read = `/notes?node=${mod.id}`;
  const ring = 2 * Math.PI * 31;
  return (
    <section aria-labelledby="lead-h" className="q-hero hero anim-appear rounded-tile border border-rule bg-sheet p-5 lg:p-8">
      <div className="flex items-center gap-3">
        <BackArrow to="/classroom" className="-my-2 max-lg:hidden" />
        <div className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-6 gap-y-1 text-[14px] text-ink-2">
          <p>{EYEBROW[why]} <span aria-hidden="true" className="q-slash">/</span> {moduleName(mod)}</p>
          {pages > 0 && <p>{plural(pages, 'page')} of notes</p>}
        </div>
      </div>
      <div className="flex items-start justify-between gap-6">
        <div className="min-w-0">
          <h2 id="lead-h" className="q-hero-title" data-long="">{mod.name}</h2>
          {fact && <p className="q-hero-read">{fact}</p>}
        </div>
        {pct !== undefined && (
          <div className="q-hero-ring mt-3" role="img" aria-label={`${pct}% right`}>
            <svg width="70" height="70" viewBox="0 0 70 70" aria-hidden="true">
              <circle cx="35" cy="35" r="31" fill="none" stroke="var(--rule)" strokeWidth="7" />
              {pct > 0 && <circle cx="35" cy="35" r="31" fill="none" stroke={why === 'shaky' ? 'var(--copper)' : 'var(--ink-2)'} strokeWidth="7" strokeLinecap="round" strokeDasharray={`${(ring * pct) / 100} ${ring}`} transform="rotate(-90 35 35)" />}
              <text x="35" y="43" textAnchor="middle" fill="var(--ink)" fontSize="22" fontWeight="700">{pct}</text>
            </svg>
            <span aria-hidden="true" className="mt-1 block text-[14px] text-ink-2">% right</span>
          </div>
        )}
      </div>
      <div className="q-hero-acts">
        {cards > 0 ? <Link to={`/practice/${mod.id}`} className={main}>Practise {cards} cards</Link>
          : pages > 0 ? <Link to={read} className={main}>Read the notes</Link>
          : <button type="button" onClick={onAdd} className={main}>Add notes</button>}
        {cards > 0 && pages > 0 && <Link to={read} className={linkCls}>Read the notes</Link>}
      </div>
      {resume && (
        <Link to={resume.to} className="q-hero-foot press press-wide hoverable:text-ink">
          <Icon name="file" size={16} className="shrink-0" />
          <span className="min-w-0 flex-1">Open <span className="font-semibold text-ink">{resume.title}</span>, page {resume.page}</span>
          <Icon name="chevron" size={16} className="shrink-0" />
        </Link>
      )}
    </section>
  );
}
