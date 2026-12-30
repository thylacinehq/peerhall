import { useEffect, useRef, useState } from 'react';
import { plural } from '../../ui/plural';
import { Link, useLocation, useParams } from 'react-router';
import clsx from 'clsx';
import { practiceCards } from '../../data/seed-student';
import { examCountdown, examPhrase, marginOf, markFor, modulesOf, nextExam, nextPortion, nodesById, peopleById, subjectOf, useApp, type Layer } from '../../data/store';
import { notesOf } from '../../data/notes-of';
import type { ID } from '../../data/types';
import { HatchBars, PageHeader, Pill } from '../../ui/Bento';
import { Icon } from '../../ui/Icon';
import { StateView } from '../../ui/StateView';
import { Tile } from '../../ui/Tile';
import { Notch } from '../../ui/Notch';
import { Tick, STATE_LABEL } from '../../ui/ModuleTicks';
import { LayerTabs, MarginBody, ModuleFiles, keptAt, marginCounts, type Scope } from '../margin/Margin';
import { ScopeSwitch } from '../sheets/MarginSheets';
import { TEACHER } from './classNotices';
import { askedIn, timesAsked } from '../../data/seed-pyq';
import { files, HOME_COLLEGE } from '../../data/seed-notes';
import { REAL } from '../../data/mode';
import { realClass } from '../../data/real-boot';

const LG = '(min-width: 1024px)';
const useWide = () => {
  const [wide, setWide] = useState(() => window.matchMedia(LG).matches);
  useEffect(() => {
    const mq = window.matchMedia(LG);
    const on = () => setWide(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return wide;
};

/**
 * One subject: the syllabus as a page of modules, each prefilled from the KTU scheme so it is
 * never blank. On laptop the margin is a real column that follows the module in view; on phone
 * the notch opens it as a sheet.
 */
export function SubjectPage() {
  const { subjectId = '' } = useParams();
  const { hash } = useLocation();
  const subj = nodesById.get(subjectId);
  const wide = useWide();
  const progress = useApp((s) => s.progress);
  const openSheet = useApp((s) => s.openSheet);
  const localDoubts = useApp((s) => s.doubts);
  const lastRead = useApp((s) => s.lastRead);
  const [scope, setScope] = useState<Scope>('class');
  const [layer, setLayer] = useState<Layer>('kept');
  const mods = subj ? modulesOf(subj.id) : [];
  // With no module in the link, the margin opens on the module that needs work, not on Module 1.
  const needsWork = mods.find((m) => progress[m.id]?.state === 'shaky' && nextPortion().includes(m.id))?.id;
  const [active, setActive] = useState<ID | undefined>(hash ? hash.slice(1) : needsWork ?? mods[0]?.id);
  const refs = useRef<Record<string, HTMLElement | null>>({});
  // Held until the student scrolls, so the first scroll-spy pass does not snap it back to Module 1.
  const pinned = useRef(!hash && !!needsWork);

  useEffect(() => {
    const root = document.getElementById('main');
    if (!root || !pinned.current) return;
    const release = () => {
      pinned.current = false;
    };
    root.addEventListener('wheel', release, { once: true, passive: true });
    root.addEventListener('touchmove', release, { once: true, passive: true });
    root.addEventListener('keydown', release, { once: true });
    return () => {
      root.removeEventListener('wheel', release);
      root.removeEventListener('touchmove', release);
      root.removeEventListener('keydown', release);
    };
  }, [subjectId]);

  // Arriving with #daa-m3: scroll that module into view and make it the margin's module.
  useEffect(() => {
    const id = hash.slice(1);
    if (id && refs.current[id]) {
      pinned.current = true;
      setActive(id);
      refs.current[id]!.scrollIntoView({ block: 'start' });
      window.setTimeout(() => {
        pinned.current = false;
      }, 400);
    }
  }, [hash, subjectId]);

  // The margin follows the module nearest the top of the reading area.
  useEffect(() => {
    if (!wide) return;
    const root = document.getElementById('main');
    const io = new IntersectionObserver(
      (entries) => {
        if (pinned.current) return;
        const top = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (top) setActive(top.target.id);
      },
      { root, rootMargin: '-15% 0px -55% 0px' },
    );
    Object.values(refs.current).forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, [wide, subjectId]);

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

  const teacher = TEACHER[subj.id] ? peopleById.get(TEACHER[subj.id]) : undefined;
  const mark = markFor(subj.id);
  const notes = notesOf(subj.id);
  const exam = nextExam();
  // The next exam's own portion, the list Home and the shelf read too.
  const portion = nextPortion();
  const weakest = mods.find((m) => progress[m.id]?.state === 'shaky' && portion.includes(m.id));
  const weakCards = weakest ? practiceCards.filter((c) => c.nodeId === weakest.id).length : 0;
  const portionMods = mods.filter((m) => portion.includes(m.id)).map((m) => m.code?.replace('M', ''));
  const activeNode = active ? nodesById.get(active) : undefined;
  const am = active ? marginOf(active) : undefined;
  const activeLocal = localDoubts.filter((d) => d.nodeId === active).length;
  const resume = lastRead[subj.id];
  const elsewhere = files.filter((f) => f.institutionId !== HOME_COLLEGE && f.scope === 'global' && subjectOf(f.nodeId)?.id === subj.id).length;
  const resumeFile = resume ? files.find((x) => x.id === resume.fileId) : undefined;
  const mostAsked = mods
    .flatMap((m) => askedIn(m.id).map((a) => ({ ...a, mod: m })))
    .sort((a, b) => b.n - a.n)
    .slice(0, 3);

  const openMargin = (id: ID, l: Layer = 'kept') => {
    if (wide) {
      pinned.current = true;
      setActive(id);
      setLayer(l);
      window.setTimeout(() => {
        pinned.current = false;
      }, 400);
    } else openSheet({ kind: 'margin', nodeId: id, layer: l });
  };

  // From the readiness chart: bring that module into view and make it the margin's module.
  const jump = (id: ID) => {
    pinned.current = true;
    setActive(id);
    refs.current[id]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    window.setTimeout(() => {
      pinned.current = false;
    }, 700);
  };

  return (
    <div className="mx-auto w-full max-w-[1180px] px-4 pb-14 pt-5 lg:px-7 lg:pt-7">
      <PageHeader
        title={subj.name}
        sub={
          <>
            <Link to="/classroom" className="hit hoverable:text-ink">{REAL ? [realClass.college, realClass.label].filter(Boolean).join(' / ') || 'Your class' : 'PCE / S5 CSE B'}</Link> / {subj.code}
            {subj.course && (
              <>
                {' '}
                <span className="font-mono text-[12px]">{subj.course.code}</span>
                {subj.course.elective ? `, your ${subj.course.elective} elective` : ''}
              </>
            )}{' '}
            · {teacher ? teacher.name : 'Teacher not on Peerhall yet'}
          </>
        }
        pill={
          exam || !REAL ? (
            <Pill tone={exam ? 'copper' : 'none'}>
              {exam ? examCountdown(exam) : 'No exam scheduled'}
            </Pill>
          ) : undefined
        }
      />

      {(weakest || resumeFile) && (
      <div className={clsx(
        // minmax(0,1fr) on phone too: an auto track grows to the long file title and pushes both cards off screen.
        'mt-4 grid grid-cols-[minmax(0,1fr)] gap-3.5', weakest && resumeFile && 'xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]')}>
      {weakest && (
        <div className="flex flex-wrap items-center gap-3 rounded-tile border border-rule bg-sheet py-4 pl-4 pr-5 [box-shadow:inset_3px_0_0_var(--copper)]">
          <span className="min-w-0 flex-1 basis-[14rem] text-[14px]">
            <b className="font-semibold">{weakest.code} {weakest.name}</b> is shaky
            <span className="text-ink-2"> · in the {examPhrase(exam)} portion</span>
          </span>
          {weakCards > 0 ? (
            <Link to={`/practice/${weakest.id}`} className="btn btn-primary">
              Practise {weakCards} cards
            </Link>
          ) : !REAL ? (
            <button onClick={() => openSheet({ kind: 'ask', nodeId: weakest.id })} className="btn btn-primary">
              Ask about it
            </button>
          ) : null}
        </div>
      )}
      {resumeFile && resume && (
        <Link
          to={`/notes/${resumeFile.id}?page=${resume.page}`}
          className="flex items-center gap-3 rounded-tile border border-rule bg-sheet py-4 pl-4 pr-5 transition-colors hoverable:border-ink-3"
        >
          <Icon name="file" size={18} className="shrink-0 text-ink-2" />
          <span className="min-w-0 flex-1">
            <span className="block text-[12.5px] text-ink-2">Pick up where you left off · page {resume.page}</span>
            <span className="block truncate text-[14px] font-semibold">{resumeFile.title}</span>
          </span>
          <Icon name="chevron" size={16} className="shrink-0 text-ink-2" />
        </Link>
      )}
      </div>
      )}

      <div className="mt-5 grid grid-cols-[minmax(0,1fr)] gap-3.5 xl:grid-cols-[repeat(3,minmax(0,1fr))]">
        <Tile
          className="xl:col-span-2"
          title="Readiness by module"
          action={<span className="text-[12.5px] text-ink-3">Right answers. Tap a module</span>}
        >
          <div className="mt-3">
            <HatchBars
              height={170}
              axis={[100, 50, 0]}
              bars={mods.map((m) => {
                const p = progress[m.id];
                const v = p && p.right + p.wrong ? Math.round((p.right / (p.right + p.wrong)) * 100) : 0;
                const st = p?.state ?? 'untouched';
                return {
                  key: m.id,
                  label: [m.code ?? '', STATE_LABEL[st]] as [string, string],
                  value: v,
                  top: `${v}%`,
                  tone: st === 'solid' ? ('on' as const) : st === 'shaky' ? ('warn' as const) : st === 'due' ? ('ghost' as const) : ('none' as const),
                  selected: m.id === active,
                  title: `${m.code} ${m.name}: ${v}% right, ${STATE_LABEL[st]}`,
                  onClick: () => jump(m.id),
                };
              })}
            />
          </div>
        </Tile>
        <Tile title={mark ? mark.examName : REAL ? 'Notes' : 'Last mark'}>
          {(mark || !REAL) && (
          <div className="mt-2 flex items-end gap-3">
            <span className="text-[44px] font-semibold leading-none tracking-[-0.03em]">{mark ? mark.got : '-'}</span>
            <span className="pb-1 text-[13px] text-ink-2">out of {mark?.max ?? 50}</span>
          </div>
          )}
          {notes.files.length > 0 ? (
            <Link to={`/notes?node=${subj.id}`} className="hit mt-4 flex flex-wrap items-center gap-x-3 gap-y-0.5 rounded-[20px] border border-rule bg-paper px-3.5 py-2 hoverable:border-ink-3">
              <span className="shrink-0 text-[12px] text-ink-2">Notes</span>
              <span className="flex-1 whitespace-nowrap font-mono text-[12px] text-ink">
                {plural(notes.files.length, 'file')} · {plural(notes.pages, 'page')}
              </span>
              <span className="whitespace-nowrap text-[12px] text-ink-2">{notes.covered.size}/{mods.length} modules</span>
            </Link>
          ) : (
            <Link to={`/notes?in=ktu&node=${subj.id}`} className="mt-4 block rounded-[16px] border border-rule bg-paper px-3.5 py-2.5 hoverable:border-ink-3">
              <span className="block text-[12.5px] text-ink">No notes from your class yet</span>
              <span className="block text-[12px] text-verdigris-ink">
                {elsewhere > 0 ? `${plural(elsewhere, 'file')} from other colleges` : 'See what other colleges shared'}
              </span>
            </Link>
          )}
          {mostAsked.length > 0 ? (
            <div className="mt-2.5 rounded-[16px] border border-rule bg-paper px-3.5 py-2.5">
              <p className="text-[12px] text-ink-2">Asked most in past papers</p>
              <ul className="mt-1 space-y-0.5">
                {mostAsked.map((a) => (
                  <li key={a.mod.id + a.topic} className="flex items-center gap-2 text-[13px]">
                    <span className="w-6 shrink-0 font-mono text-[11px] text-ink-2">{a.mod.code}</span>
                    <span className="min-w-0 flex-1 truncate">{a.topic}</span>
                    <span className="shrink-0 font-mono text-[12px] text-ink-2">{a.n}×</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            // No portion source in a real class yet (audit #39): an exam with no portion names no modules.
            exam && portionMods.length > 0 && (
              <p className="mt-2.5 text-[12.5px] text-ink-2">Modules {portionMods.join(', ')} are in the {examPhrase(exam)} portion.</p>
            )
          )}
        </Tile>
      </div>

      <div className="mt-3.5 grid grid-cols-[minmax(0,1fr)] gap-3.5 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,25rem)]">
        {/* ---------- the page ---------- */}
        <article className="min-w-0">
          <ol className="space-y-3">
            {mods.map((mod) => {
              const p = progress[mod.id];
              const st = p?.state ?? 'untouched';
              const c = marginCounts(mod.id, scope, localDoubts.filter((d) => d.nodeId === mod.id).length);
              const inExam = portion.includes(mod.id);
              const cards = practiceCards.filter((x) => x.nodeId === mod.id).length;
              const isActive = wide && active === mod.id;
              const empty = !c.due && !c.kept && !c.doubts && !c.files;
              const right = p && p.right + p.wrong ? Math.round((p.right / (p.right + p.wrong)) * 100) : 0;
              const pages = notes.pagesOn(mod.id);
              return (
                <li
                  key={mod.id}
                  id={mod.id}
                  ref={(el) => {
                    refs.current[mod.id] = el;
                  }}
                  className={clsx('relative scroll-mt-6 rounded-tile border bg-sheet p-6 transition-colors', isActive ? 'border-ink-2' : 'border-rule')}
                >
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="label-caps text-ink-3">Module {mod.code?.replace('M', '')}</span>
                    <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-ink-2">
                      <Tick state={st} size="sm" />
                      {STATE_LABEL[st]}
                    </span>
                    {inExam && <span className="text-[12px] text-ink-2">in {examPhrase(exam)}</span>}
                  </div>
                  <h2 className="mt-1.5 text-[clamp(1.15rem,1.05rem+0.5vw,1.35rem)] font-semibold leading-tight tracking-[-0.01em]">
                    {mod.name}
                  </h2>
                  {mod.topics && (
                    <ul className="mt-2.5 flex flex-wrap gap-1.5">
                      {mod.topics.map((tp) => {
                        const n = timesAsked(mod.id, tp);
                        return (
                          <li key={tp}>
                            <Link
                              to={`/notes?in=ktu&node=${mod.id}&topic=${encodeURIComponent(tp)}`}
                              title={n ? `Came ${n} time${n === 1 ? '' : 's'} in past papers` : 'Open the pages on this'}
                              className="hit inline-flex h-7 items-center gap-1.5 rounded-full border border-rule px-2.5 text-[12.5px] text-ink-2 transition-colors hoverable:border-ink-3 hoverable:text-ink"
                            >
                              {tp}
                              {n > 0 && <span className="font-mono text-[11px] font-semibold text-ink">{n}×</span>}
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                    <span className="h-2 min-w-[6rem] flex-1 overflow-hidden rounded-full bg-sunk" role="img" aria-label={`${right}% right`}>
                      <span
                        className={clsx('block h-full rounded-full', st === 'solid' ? 'bg-verdigris' : st === 'shaky' ? 'bg-copper' : st === 'due' ? 'bg-verdigris/60' : 'bg-rule')}
                        style={{ width: `${Math.max(right, 2)}%` }}
                      />
                    </span>
                    <span className="min-w-0 font-mono text-[12px] text-ink-2">
                      {[`${right}% right`, pages && `${pages}p notes`, c.kept && `${c.kept} kept`, c.doubts && `${c.doubts} doubt${c.doubts === 1 ? '' : 's'}`]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </div>

                  {pages === 0 && (
                    <div className="mt-4 rounded-card border border-rule bg-sunk/40">
                      <StateView
                        kind="empty"
                        compact
                        title={`No notes for Module ${mod.code?.replace('M', '')} yet`}
                        body="Add a PDF and its pages get placed here."
                        primary={{ label: 'Add notes', onClick: () => openSheet({ kind: 'share' }) }}
                      />
                    </div>
                  )}
                  <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-2">
                    {empty ? null : (
                      <Notch {...c} active={isActive} onOpen={() => openMargin(mod.id, c.due || c.files ? 'dated' : c.kept ? 'kept' : 'doubts')} />
                    )}
                    <span className="flex-1" />
                    <span className="flex gap-2">
                    {cards > 0 && (
                      <Link
                        to={`/practice/${mod.id}`}
                        className="btn btn-primary"
                      >
                        Practise · {cards} cards
                      </Link>
                    )}
                    {!REAL && (
                    <button
                      onClick={() => openSheet({ kind: 'ask', nodeId: mod.id })}
                      className="btn btn-secondary"
                    >
                      {empty ? 'Ask the first question' : 'Ask'}
                    </button>
                    )}
                    </span>
                  </div>
                </li>
              );
            })}
          </ol>
          {/* Testers looked for question cards here. Signed-in classes have none yet (Practice runs on demo cards
              only), so say so once instead of leaving them to hunt. */}
          {REAL && (
            <p className="mt-3 text-[12.5px] text-ink-3">
              No practice cards{mostAsked.length > 0 ? '' : ' or past questions'} in this class yet. A past paper added as a PDF is searchable like any notes.
            </p>
          )}
        </article>

        {/* ---------- the margin (laptop) ---------- */}
        <aside aria-label="Margin" className="hidden lg:block">
          <div className="sticky top-6 min-h-[calc(100dvh/var(--zoom)-3rem)] rounded-tile border border-rule bg-sheet p-5">
            {activeNode && am && (
              <div key={activeNode.id} className="anim-appear">
                <p className="text-[12px] text-copper-ink">
                  Margin · Module {activeNode.code?.replace('M', '')}
                </p>
                <h2 className="mt-0.5 text-[15px] font-semibold leading-snug">{activeNode.name}</h2>
                {REAL ? (
                  <div className="mt-1 max-h-[calc(100dvh/var(--zoom)-13rem)] overflow-y-auto pr-1">
                    <ModuleFiles nodeId={activeNode.id} />
                  </div>
                ) : (
                <>
                <div className="mt-3 space-y-2.5">
                  <LayerTabs
                    value={layer}
                    onChange={setLayer}
                    counts={{
                      dated: am.dated.length + am.files.length,
                      kept: keptAt(am.kept, scope).length,
                      doubts: am.doubts.length + activeLocal,
                    }}
                  />
                  {layer === 'kept' && <ScopeSwitch value={scope} onChange={setScope} />}
                </div>
                <div className="mt-1 max-h-[calc(100dvh/var(--zoom)-13rem)] overflow-y-auto pr-1">
                  <MarginBody nodeId={activeNode.id} layer={layer} scope={scope} />
                </div>
                </>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
