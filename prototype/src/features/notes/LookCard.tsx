import { Link } from 'react-router';
import type { Resource } from '../../data/types';
import { SourceTag } from '../../ui/SourceTag';
import { plural } from '../../ui/plural';
import { placeChips, type NotesBundle, type PageTag } from './data';
import { FileMenu } from './FileActions';
import { SaveButton, ageOf, arrivalOf } from './FileCard';
import { uploaderName } from './library-text';
import type { Look } from './look';

const R = 32;
const ROUND = 2 * Math.PI * R;

function PlacedRing({ placed, total }: { placed: number; total: number }) {
  return (
    <div className="placed-ring" role="img" aria-label={`${placed} of ${plural(total, 'page')} placed`}>
      <span aria-hidden="true">
        <svg viewBox="0 0 72 72" fill="none" strokeWidth="7">
          <circle cx="36" cy="36" r={R} stroke="var(--rule)" />
          <circle cx="36" cy="36" r={R} stroke="var(--ink-2)" strokeLinecap="round" strokeDasharray={`${(placed / total) * ROUND} ${ROUND}`} opacity={placed ? 1 : 0} />
        </svg>
        {placed}
      </span>
      <span aria-hidden="true">of {total} placed</span>
    </div>
  );
}

const quiet = 'hit text-[14px] font-semibold text-ink-2 hoverable:text-ink';

/** The first card on Notes: one file with pages nobody is sure about, and the page's one teal button. */
export function LookCard({ b, f, tags, look, at, of, wide, onLater }: { b: NotesBundle; f: Resource; tags: PageTag[]; look: Look; /** "1 of 2 to check". */ at: number; of: number; wide: boolean; onLater: () => void }) {
  const copies = arrivalOf(b, f.id)?.copies ?? 1;
  const by = look.local ? 'Added by you' : uploaderName(b.notes.people, f.uploaderId);
  const first = tags[0];
  const many = look.count > 1;
  const said = look.pages ? `${many ? 'Pages' : 'Page'} ${look.pages}` : plural(look.count, 'page');
  const check = look.pages ? `Check ${many ? 'pages' : 'page'} ${look.pages}` : `Check ${plural(look.count, 'page')}`;
  return (
    <section aria-labelledby="look-h" className="hero anim-appear rounded-tile border border-rule bg-sheet p-5 lg:p-8">
      <div className="flex items-baseline justify-between gap-4 text-[14px] text-ink-2">
        <p className="flex gap-2.5">
          Needs a look
          {wide && (
            <>
              <span aria-hidden="true" className="text-ink-3">/</span>
              <span>Notes</span>
            </>
          )}
        </p>
        <p>
          {of > 1 && `${at} of `}
          <b className="font-semibold text-ink">{of} to check</b>
        </p>
      </div>
      <div className="mt-3 flex items-start justify-between gap-6">
        <div key={f.id} className="anim-fade min-w-0">
          <h2 id="look-h" className="line-clamp-3 text-[20px] font-semibold leading-[1.2] tracking-[-0.02em] [overflow-wrap:anywhere] lg:text-[36px]">{f.title}</h2>
          <p className="mt-3 max-w-[36em] font-read text-[15px] leading-[1.5] text-ink lg:text-[19px]">
            {said} could not be placed for sure. Say which module {many ? 'they belong' : 'it belongs'} to and {look.local ? 'you' : 'your class'} can find {many ? 'them' : 'it'}.
          </p>
        </div>
        {wide && <PlacedRing placed={look.placed} total={look.total} />}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-7 gap-y-3 lg:mt-6">
        <Link to={look.to} state={look.local ? undefined : { fix: true }} className="btn btn-primary h-[46px] min-w-[145px] px-7 text-[15px]">
          {check}
        </Link>
        <Link to={`/notes/${f.id}${first ? `?page=${first.from}` : ''}`} className={`${quiet} max-sm:hidden`}>Open the file</Link>
        <button type="button" onClick={onLater} className={quiet}>Later</button>
      </div>
      <div className="mt-4 flex items-center gap-3 border-t border-rule pt-3 text-[14px] text-ink-2 lg:mt-6">
        <SourceTag kind={f.source.kind} className="shrink-0" />
        <p className="min-w-0 flex-1 truncate">
          {[by, ageOf(f)].filter(Boolean).join(', ')}
          {copies > 1 && ` · ${copies} copies merged`}
          {look.local && ' · Only on this device'}
          {' · '}
          <b className="font-semibold text-ink">{placeChips(b.syl, tags, f.nodeId).join(', ')}</b>
        </p>
        <span className="-mr-2 flex shrink-0 items-center">
          <SaveButton f={f} />
          <FileMenu f={f} />
        </span>
      </div>
    </section>
  );
}
