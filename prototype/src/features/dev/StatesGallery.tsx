import type { ReactNode } from 'react';
import { StateView, type StateViewProps } from '../../ui/StateView';
import { Link } from 'react-router';
import { Icon } from '../../ui/Icon';

/**
 * Every state in the catalog, one card each, at phone width, so the team can review them all on one
 * page. Not linked from any menu; open /dev/states. Each card carries its catalog ID. Skeletons show
 * at once here (delay 0) because the point is to look at them.
 */

const noop = () => {};

type Item = { id: string; name: string; node: ReactNode };
const sv = (p: StateViewProps) => <StateView {...p} />;

const ITEMS: Item[] = [
  { id: 'D1', name: 'List loading (after 300 ms)', node: sv({ kind: 'loading', variant: 'list', delay: 0, label: 'Loading notes' }) },
  { id: 'D1', name: 'Tile grid loading', node: sv({ kind: 'loading', variant: 'tiles', delay: 0, label: 'Loading your home' }) },
  { id: 'D1', name: 'Page loading', node: sv({ kind: 'loading', variant: 'page', delay: 0, label: 'Opening the page' }) },
  { id: 'D3', name: 'PDF opening, no size yet', node: sv({ kind: 'progress', done: 0, total: 0, label: 'Fetching the file' }) },
  { id: 'D5', name: 'Placing pages', node: sv({ kind: 'progress', done: 31, total: 48, unit: 'pages', label: 'Reading pages' }) },
  { id: 'D6', name: 'Reading a chat export', node: sv({ kind: 'progress', done: 4200, total: 9000, unit: 'lines', label: 'Reading the chat' }) },
  { id: 'D7', name: 'Syncing', node: sv({ kind: 'progress', done: 3, total: 8, unit: 'items', label: 'Syncing' }) },
  { id: 'C1', name: 'No files', node: sv({ kind: 'empty', title: 'No notes here yet', body: 'Add the first PDF for your class.', primary: { label: 'Add a file', onClick: noop }, secondary: { label: 'Import a chat', onClick: noop } }) },
  { id: 'C2', name: 'No notices', node: sv({ kind: 'empty', title: 'Nothing posted yet', body: 'Share a notice from your class chat, or paste one.', primary: { label: 'Import class chat', onClick: noop } }) },
  { id: 'C3', name: 'No class', node: sv({ kind: 'empty', title: 'Join your class', body: 'Anyone in your class can share its code. Join to see its notes. The public library still opens.', primary: { label: 'Enter a code', onClick: noop } }) },
  { id: 'C4', name: 'Search, zero results', node: sv({ kind: 'empty', title: 'Nothing matches “graph colouring” yet', body: 'Try fewer words, or the topic name from the syllabus.', primary: { label: 'Ask your class instead', onClick: noop } }) },
  { id: 'C5', name: 'Module with no material', node: sv({ kind: 'empty', title: 'No notes for Module 3 yet', body: 'Add a PDF and its pages get placed here.', primary: { label: 'Add notes', onClick: noop } }) },
  { id: 'C6', name: 'Not found: bad link', node: sv({ kind: 'not-found', what: 'link' }) },
  { id: 'C6', name: 'Not found: removed', node: sv({ kind: 'not-found', what: 'removed' }) },
  { id: 'C7', name: 'Taken down', node: sv({ kind: 'not-found', what: 'taken-down' }) },
  { id: 'C8', name: 'Still processing', node: sv({ kind: 'progress', done: 0, total: 0, label: 'Preparing. You can read it now' }) },
  { id: 'C9', name: 'Scanned PDF', node: sv({ kind: 'empty', title: 'Looks scanned', body: 'You can read this page, but search cannot see inside it yet.' }) },
  { id: 'C10', name: 'PDF failed: damaged', node: sv({ kind: 'error', title: 'This PDF did not open', body: 'The file looks damaged, or it is not a PDF.', secondary: { label: 'Back to notes', to: '/notes' } }) },
  { id: 'C10', name: 'PDF failed: locked', node: sv({ kind: 'error', title: 'This PDF is locked', body: 'It needs a password. Remove the password, then add the file again.', secondary: { label: 'Back to notes', to: '/notes' } }) },
  { id: 'C10', name: 'PDF failed: network', node: sv({ kind: 'offline', title: 'The connection dropped', body: 'The file did not finish loading.', onRetry: noop }) },
  { id: 'C11', name: 'Module chunk failed', node: sv({ kind: 'error', compact: true, title: 'Could not load this module', onRetry: noop }) },
  { id: 'C12', name: 'Syllabus missing', node: sv({ kind: 'empty', title: 'We do not have this syllabus yet', body: 'You can still add notes and place them later.', primary: { label: 'Add notes unplaced', onClick: noop }, secondary: { label: 'Tell me when it is here', onClick: noop } }) },
  { id: 'C13', name: 'Partial data', node: sv({ kind: 'error', compact: true, title: '3 pages did not load', body: 'The rest is ready to read.', onRetry: noop }) },
  { id: 'N1', name: 'Offline', node: sv({ kind: 'offline', onRetry: noop }) },
  { id: 'N3', name: 'Timeout', node: sv({ kind: 'error', title: 'This is taking too long', body: 'Your connection may be slow. Nothing you saved is lost.', onRetry: noop }) },
  { id: 'N4', name: 'Server error', node: sv({ kind: 'error', onRetry: noop }) },
  { id: 'S4', name: 'Storage full', node: sv({ kind: 'storage-full', primary: { label: 'Try again', onClick: noop } }) },
  { id: 'A1', name: 'Session expired', node: sv({ kind: 'not-allowed', why: 'expired', primary: { label: 'Sign in', onClick: noop } }) },
  { id: 'A3', name: 'No access', node: sv({ kind: 'not-allowed', why: 'wrong-institution' }) },
  { id: 'A4', name: 'Not in this group', node: sv({ kind: 'not-allowed', why: 'not-member', primary: { label: 'Enter a code', onClick: noop } }) },
  { id: 'L7', name: 'Maintenance', node: sv({ kind: 'error', title: 'Back soon', body: 'We are making a change. Notes already on this device still open.', primary: { label: 'Open offline notes', to: '/notes' } }) },
  { id: 'L8', name: 'Unsupported browser', node: sv({ kind: 'error', title: 'This browser is too old', body: 'Try a recent Chrome, Edge, Firefox or Safari.', primary: { label: 'Copy the link', onClick: noop } }) },
];

function Banner({ text, again }: { text: string; again?: boolean }) {
  return (
    <div role="presentation" className="flex items-center gap-2 border-b border-rule bg-sunk px-4 py-2 text-[13px] text-ink">
      <Icon name={again ? 'offline' : 'check'} size={16} className="shrink-0 text-ink-2" />
      <span className="min-w-0 flex-1">{text}</span>
      {again && <span className="shrink-0 font-semibold">Try again</span>}
    </div>
  );
}

export function StatesGallery() {
  return (
    <div className="min-h-full bg-paper px-4 py-6 sm:px-8">
      <h1 className="text-[20px] font-semibold tracking-[-0.01em]">States</h1>
      <p className="mt-1 max-w-read text-[13.5px] text-ink-2">
        Every state in the catalog at phone width, with its ID. Skeletons show immediately here. Turn on reduced motion in your system to check that the shimmer stops.{' '}
        <Link to="/mod" className="text-ink-3 underline">Moderator console (demo cases)</Link>
      </p>
      <ul className="mt-6 flex flex-wrap items-start gap-5">
        <li className="w-[390px] max-w-full overflow-hidden rounded-tile border border-rule bg-sheet" data-state-id="N1-bar">
          <Card id="N1" name="Offline bar">
            <Banner text="You are offline. Notes on this device still open." again />
          </Card>
        </li>
        <li className="w-[390px] max-w-full overflow-hidden rounded-tile border border-rule bg-sheet" data-state-id="N6">
          <Card id="N6" name="Back online">
            <Banner text="Back online." />
          </Card>
        </li>
        {ITEMS.map((it, i) => (
          <li key={i} className="w-[390px] max-w-full overflow-hidden rounded-tile border border-rule bg-sheet" data-state-id={it.id}>
            <Card id={it.id} name={it.name}>
              {it.node}
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Card({ id, name, children }: { id: string; name: string; children: ReactNode }) {
  return (
    <>
      <p className="flex items-center gap-2 border-b border-rule px-4 py-2 text-[12px] text-ink-2">
        <span className="rounded-full bg-sunk px-2 font-mono text-[11.5px] font-semibold text-ink">{id}</span>
        {name}
      </p>
      {children}
    </>
  );
}
