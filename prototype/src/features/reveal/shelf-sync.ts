import { api } from '../../data/api';
import { useLegal } from '../../data/legal';
import { useLibrary } from '../../data/library-store';
import { useLocalFiles } from '../../data/local-files';
import { pick } from '../../data/shelf-build';
import { daysUntil, nextExam, portionOf, useApp } from '../../data/store';
import { REAL } from '../../data/mode';
import { useShelfStore } from './useShelf';

/** People in the demo class. A real class sends its own count. */
const CLASS_SIZE = 58;

/** Signed in: the class's real member count. Unknown counts as 0, so no class count is ever shown on a guess. */
async function classSize(): Promise<number> {
  if (!REAL) return CLASS_SIZE;
  try {
    return (await api.files.reach()).classMembers ?? 0;
  } catch {
    return 0;
  }
}
const noop = () => {};

/**
 * Computes the shelf and writes it to the store, again whenever the files, the student's practice, the
 * library view or the consent change. Runs on this device. The student's practice is read only with the
 * `personalise` consent. Returns the function that stops it.
 */
export function startShelf(): () => void {
  let live = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const run = async () => {
    const [cls, all, syl, size] = await Promise.all([api.notes.list('class', noop), api.notes.list('ktu', noop), api.syllabus(noop), classSize()]).catch(() => [] as never[]);
    if (!live || !cls || !all || !syl) return;
    const personalise = useLegal.getState().optional.personalise;
    const exam = nextExam();
    // An exam from a class notice names its own modules; the seeded exam uses the syllabus portion.
    const named = portionOf(exam);
    const progress = useApp.getState().progress;
    useShelfStore.setState({
      picks: pick({
        classFiles: cls.files,
        allFiles: all.files,
        homeCollege: all.homeCollege,
        nodes: syl.nodes,
        prefs: useLibrary.getState().prefs,
        localTags: Object.fromEntries(useLocalFiles.getState().files.map((f) => [f.id, { tags: f.tags, sha256: f.sha256 }])),
        now: new Date(),
        exam: exam ? { name: exam.name, daysLeft: daysUntil(exam.starts), portion: REAL && named.length ? named : syl.examPortion } : undefined,
        practice: personalise ? Object.fromEntries(Object.entries(progress).map(([k, p]) => [k, { right: p.right, wrong: p.wrong }])) : {},
        personalise,
        classSize: size,
        scheme: syl.scheme,
        // Signed in, the current subjects carry a base need, so the shelf shows before any exam date or practice.
        // The demo keeps its seeded exam as the only signal, as its tests expect.
        subjectIds: REAL ? syl.subjectIds : undefined,
      }),
    });
  };
  const soon = () => {
    clearTimeout(timer);
    timer = setTimeout(() => void run(), 50);
  };
  const offs = [
    api.subscribe('files', soon),
    useLegal.subscribe((s, p) => s.optional !== p.optional && soon()),
    useLibrary.subscribe((s, p) => s.prefs !== p.prefs && soon()),
    useApp.subscribe((s, p) => s.progress !== p.progress && soon()),
    // A new exam notice changes the next exam, and with it the portion and the reasons.
    useApp.subscribe((s, p) => REAL && s.noticeCards !== p.noticeCards && soon()),
  ];
  void run();
  return () => {
    live = false;
    clearTimeout(timer);
    offs.forEach((off) => off());
  };
}
