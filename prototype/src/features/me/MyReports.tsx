import { Link } from 'react-router';
import { api, auth } from '../../data/api';
import { useQuery } from '../../data/api/hooks';
import { useLegal } from '../../data/legal';
import { formatDate } from '../../ui/intl';
import { Part } from './MeParts';
import { reportItems, type ReportItem } from './report-items';

const SHOWN = 3;
const when = (iso: string) => formatDate(new Date(iso), { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/** The newest reports and the team's replies, on Help itself. The whole log, with removed files, stays at /takedown/log. */
export function MyReports({ sentRef }: { sentRef?: string | null }) {
  const local = useLegal((s) => s.takedowns);
  const files = useQuery(() => api.takedowns.list(), [local]);
  const sent = useQuery(() => auth.myGrievances(), [sentRef]);
  const items = reportItems(files.status === 'ready' ? files.data : [], sent.status === 'ready' ? sent.data : []);
  const failed = files.status === 'error' || sent.status === 'error';
  const loading = files.status === 'loading' || sent.status === 'loading';
  return (
    <Part title="My reports" action={<Link to="/takedown/log" className="hit text-[13px] font-semibold text-ink-2 hoverable:text-ink">Open My reports</Link>}>
      {items.length > 0 && (
        <ul className="me-notes">
          {items.slice(0, SHOWN).map((r) => <Row key={r.id} r={r} />)}
        </ul>
      )}
      {items.length > SHOWN && <p className="mt-2 text-[13px] text-ink-2">And {items.length - SHOWN} older.</p>}
      {failed ? (
        <p role="status" className="mt-2 text-[13px] text-ink-2">Some of your reports could not be read just now. Nothing is lost. Try again in a minute.</p>
      ) : loading ? (
        <p role="status" className="text-[13px] text-ink-2">Reading your reports</p>
      ) : !items.length && (
        <div className="me-note">
          <p className="text-[14.5px] font-semibold">Nothing reported yet</p>
          <p className="mt-1 text-[13px] leading-snug text-ink-2">What you report shows here, and where each one stands.</p>
        </div>
      )}
    </Part>
  );
}

function Row({ r }: { r: ReportItem }) {
  return (
    <li className="me-note">
      <p className="flex justify-between gap-3 text-[14px] font-semibold">
        <span className="min-w-0 break-words">{r.what}</span>
        <span className="shrink-0 text-[13px]">{r.status}</span>
      </p>
      <p className="mt-1 text-[13px] text-ink-2">{`${r.ref}, sent ${when(r.at)}`}</p>
      {r.due && (
        <p className={r.due.late ? 'mt-1 text-[13px] font-semibold text-ink' : 'mt-1 text-[13px] text-ink-2'}>
          {r.due.late ? 'Late. It was due to be' : 'Due to be'} {r.due.word} by {when(r.due.by)}.
        </p>
      )}
      {r.reply && (
        <p className="mt-2 whitespace-pre-wrap border-t border-rule pt-2 text-[13.5px] leading-snug">
          <span className="block text-[12.5px] font-semibold text-ink-2">Reply from the Peerhall team</span>
          {r.reply}
        </p>
      )}
    </li>
  );
}
