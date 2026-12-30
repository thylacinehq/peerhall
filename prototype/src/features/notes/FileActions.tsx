import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { showToast } from '../../ui/Toast';
import { Link, useNavigate } from 'react-router';
import { Sheet } from '../../ui/Sheet';
import { useLibrary } from '../../data/library-store';
import { isLocalId, useLocalFiles } from '../../data/local-files';
import { pendingDeletes } from '../../data/pending-delete-run';
import { deleteCopy, fileActions, type FileActionId } from '../../data/file-actions';
import type { Resource } from '../../data/types';
import { useMyId } from './my-id';
import { api } from '../../data/api';
import { FlagSheet } from '../../ui/FlagSheet';

/**
 * The "..." menu on a file: on every card and in the reader's header. What it offers depends on whose file it is
 * (data/file-actions.ts). Delete waits out the app's undo window (data/pending-delete.ts) before anything is removed;
 * the shared toast (ui/Toast) owns that window, so it pauses on hover and Ctrl/Cmd+Z takes it back.
 */

// ---------- state the cards share ----------

/** Ids waiting out their undo window: cards hide these and the counts leave them out. */
export function usePendingIds(): Set<string> {
  const list = useSyncExternalStore(pendingDeletes.subscribe, pendingDeletes.snapshot, pendingDeletes.snapshot);
  return new Set(list.map((x) => x.id));
}

/** A card's exit, --dur-release. */
export const CARD_EXIT_MS = 160;

/** Keeps a card on screen long enough to fade, then lets it go. */
export function useExit(gone: boolean, ms = CARD_EXIT_MS): 'in' | 'out' | 'gone' {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!gone) return setDone(false);
    const t = setTimeout(() => setDone(true), ms);
    return () => clearTimeout(t);
  }, [gone, ms]);
  return !gone ? 'in' : done ? 'gone' : 'out';
}

/**
 * True when the empty state may show: at once when the list was empty from the start, but only after the last
 * card's exit when it was emptied by a delete or a hide, so the exit is seen instead of being replaced.
 */
export function useEmptyAfterExit(count: number): boolean {
  const had = useRef(count > 0);
  const phase = useExit(count === 0);
  if (count > 0) had.current = true;
  return count === 0 && (!had.current || phase === 'gone');
}

/** A card that fades and leaves when its file is deleted, and comes back if the delete is undone. */
export function ExitBox({ gone, as: Tag = 'div', className = '', children }: { gone: boolean; as?: 'div' | 'li'; className?: string; children: ReactNode }) {
  const phase = useExit(gone);
  if (phase === 'gone') return null;
  return (
    <Tag
      className={`${className} ${phase === 'out' ? 'pointer-events-none opacity-0' : ''}`}
      // Exit: fade and scale .96 over --dur-release with --ease-in (inline, so no new utility lands in the CSS).
      style={{ transition: 'opacity var(--dur-release) var(--ease-in), scale var(--dur-release) var(--ease-in)', scale: phase === 'out' ? '0.96' : undefined }}
      aria-hidden={phase === 'out' || undefined}
    >
      {children}
    </Tag>
  );
}

// ---------- the menu ----------

const LABEL: Record<FileActionId, string> = { rename: 'Rename', hide: 'Hide from my Notes', delete: 'Delete', flag: 'Flag for review', report: 'Report' };

export function FileMenu({ f, reading = false }: { f: Resource; reading?: boolean }) {
  const me = useMyId();
  const navigate = useNavigate();
  const hide = useLibrary((s) => s.hide);
  const unhide = useLibrary((s) => s.unhide);
  const copy = useLocalFiles((s) => s.files.find((l) => l.id === f.id || l.serverId === f.id));
  const shared = !!copy?.serverId || !isLocalId(f.id);
  const mine = !!copy || f.uploaderId === me;
  const actions = fileActions({ mine, shared, onDevice: !!copy });
  const [open, setOpen] = useState(false);
  const coarse = open && !!window.matchMedia?.('(pointer: coarse)').matches;
  const [sheet, setSheet] = useState<'delete' | 'rename' | 'flag' | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const title = f.title;

  const confirmDelete = () => {
    setSheet(null);
    pendingDeletes.schedule({ id: f.id, title, serverId: shared ? (copy?.serverId ?? f.id) : undefined, localId: copy?.id });
    showToast({ text: 'Deleted', detail: title, undo: () => pendingDeletes.undo(f.id), onCommit: () => pendingDeletes.commit(f.id) });
    if (reading) navigate('/notes', { replace: true });
  };
  // Destructive items go last, under a 1px rule.
  const items = (as: 'menu' | 'sheet') => {
    const cls = as === 'menu' ? ITEM : SHEET_ITEM;
    const role = as === 'menu' ? 'menuitem' : undefined;
    return actions.map((a) =>
      a === 'report' ? (
        <Link key={a} role={role} to={`/takedown?file=${encodeURIComponent(f.id)}&title=${encodeURIComponent(title)}`} onClick={() => setOpen(false)} className={cls}>
          {LABEL[a]}
        </Link>
      ) : (
        <button key={a} type="button" role={role} onClick={() => pick(a)} className={a === 'delete' ? `${cls} mt-1 border-t border-rule text-bad-ink` : cls}>
          {a === 'delete' && !shared ? 'Delete from this device' : LABEL[a]}
        </button>
      ),
    );
  };
  const pick = (id: FileActionId) => {
    setOpen(false);
    if (id === 'hide') {
      hide(f.id);
      showToast({ text: 'Hidden', detail: title, undo: () => unhide(f.id) });
      if (reading) navigate('/notes', { replace: true });
    } else if (id === 'delete' || id === 'rename' || id === 'flag') setSheet(id);
  };

  return (
    <>
      <button
        ref={btn}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`More actions for ${title}`}
        onClick={() => setOpen((o) => !o)}
        className="hit btn btn-tertiary h-8 w-8 !px-0"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <circle cx="5.5" cy="12" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="18.5" cy="12" r="1.8" />
        </svg>
      </button>
      {open && coarse && (
        // Touch: the same items as an action sheet titled with the file, rows a thumb can hit, and a Cancel row.
        <Sheet title={<span className="line-clamp-1 [overflow-wrap:anywhere]">{title}</span>} onClose={() => setOpen(false)}>
          <div className="grid gap-0.5 px-3 py-3">
            {items('sheet')}
            <button type="button" onClick={() => setOpen(false)} className={`${SHEET_ITEM} mt-1 justify-center border-t border-rule font-semibold`}>
              Cancel
            </button>
          </div>
        </Sheet>
      )}
      {open && !coarse && (
        <Menu id={menuId} anchor={btn} onClose={() => { setOpen(false); btn.current?.focus(); }} label={`Actions for ${title}`}>
          {items('menu')}
        </Menu>
      )}
      {sheet === 'flag' && (
        <FlagSheet what="file" reportTo={`/takedown?file=${encodeURIComponent(f.id)}&title=${encodeURIComponent(title)}`} onSend={(r) => api.files.flag(f.id, r)} onClose={() => setSheet(null)} />
      )}
      {sheet === 'delete' && <DeleteSheet title={title} shared={shared} onCancel={() => setSheet(null)} onConfirm={confirmDelete} />}
      {sheet === 'rename' && copy && <RenameSheet current={copy.name.replace(/\.pdf$/i, '')} onClose={() => setSheet(null)} onSave={(n) => { void useLocalFiles.getState().update({ ...copy, name: `${n}.pdf` }); setSheet(null); }} />}
    </>
  );
}

const SHEET_ITEM = 'press flex min-h-[52px] w-full items-center rounded-[12px] px-3 text-left text-[14px] hoverable:bg-paper';
export const ITEM = 'flex min-h-11 w-full items-center rounded-[10px] px-3 text-left text-[13.5px] hoverable:bg-paper focus-visible:bg-paper sm:min-h-9 [@media(pointer:coarse)]:min-h-11';

/** A menu portaled to body, placed against its button. Arrow keys move, Esc and an outside press close. */
export function Menu({ id, anchor, onClose, label, start = false, children }: { id: string; anchor: React.RefObject<HTMLElement | null>; onClose: () => void; label: string; /** Hang from the button's left edge, not its right. */ start?: boolean; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left?: number; right?: number } | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useLayoutEffect(() => {
    const a = anchor.current;
    const m = box.current;
    if (!a || !m) return;
    // `zoom` on big screens scales fixed offsets but not the rect the browser reports.
    const z = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--zoom')) || 1;
    const r = a.getBoundingClientRect();
    const h = m.offsetHeight;
    const below = r.bottom / z + 6;
    const top = below + h > window.innerHeight / z - 8 ? Math.max(8, r.top / z - 6 - h) : below;
    const w = window.innerWidth / z;
    setPos(start ? { top, left: Math.max(8, Math.min(r.left / z, w - m.offsetWidth - 8)) } : { top, right: Math.max(8, w - r.right / z) });
  }, [anchor, start]);

  useEffect(() => {
    box.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
    // The menu is placed in a layout effect and focused here; a scroll that happens while it opens is not the person's.
    const born = Date.now();
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!box.current?.contains(t) && !anchor.current?.contains(t)) closeRef.current();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeRef.current();
      } else if (e.key === 'Tab') closeRef.current();
    };
    const away = (e: Event) => {
      if (e.type === 'scroll' && (Date.now() - born < 250 || box.current?.contains(e.target as Node))) return;
      closeRef.current();
    };
    document.addEventListener('pointerdown', down);
    window.addEventListener('keydown', key, true);
    window.addEventListener('resize', away);
    window.addEventListener('scroll', away, true);
    return () => {
      document.removeEventListener('pointerdown', down);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('resize', away);
      window.removeEventListener('scroll', away, true);
    };
  }, [anchor]);

  const move = (e: React.KeyboardEvent) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const items = Array.from(box.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    const i = items.indexOf(document.activeElement as HTMLElement);
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : (i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items[next]?.focus();
  };

  return createPortal(
    <div
      ref={box}
      id={id}
      role="menu"
      aria-label={label}
      onKeyDown={move}
      style={pos ?? { top: 0, right: 0, visibility: 'hidden' }}
      className="anim-appear fixed z-[55] min-w-[13rem] max-w-[calc(100vw-1rem)] rounded-[14px] border border-rule bg-sheet p-1.5 shadow-[0_12px_32px_oklch(0_0_0/0.55)]"
    >
      {children}
    </div>,
    document.body,
  );
}

// ---------- the sheets ----------

function DeleteSheet({ title, shared, onCancel, onConfirm }: { title: string; shared: boolean; onCancel: () => void; onConfirm: () => void }) {
  const c = deleteCopy(title, { shared });
  return (
    <Sheet
      title={c.title}
      onClose={onCancel}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          {/* The safe action takes focus first (00-system: destructive sheets). */}
          <button onClick={onCancel} data-autofocus className="btn btn-secondary">Cancel</button>
          <button onClick={onConfirm} className="btn btn-danger">{c.button}</button>
        </div>
      }
    >
      <p className="px-5 py-4 text-[14px] leading-relaxed text-ink-2">{c.body}</p>
    </Sheet>
  );
}

function RenameSheet({ current, onClose, onSave }: { current: string; onClose: () => void; onSave: (name: string) => void }) {
  const [v, setV] = useState(current);
  const name = v.trim().replace(/[\\/]/g, '-');
  const id = useId();
  return (
    <Sheet
      title="Rename file"
      onClose={onClose}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <button onClick={onClose} className="btn btn-secondary">Cancel</button>
          <button onClick={() => onSave(name)} disabled={!name || name === current} className="btn btn-primary">Save name</button>
        </div>
      }
    >
      <form className="px-5 py-4" onSubmit={(e) => { e.preventDefault(); if (name && name !== current) onSave(name); }}>
        <label htmlFor={id} className="text-[13px] font-semibold">Name</label>
        <input id={id} value={v} onChange={(e) => setV(e.target.value)} maxLength={120} autoFocus className="mt-1.5 h-11 w-full rounded-ctl border border-rule bg-paper px-3 text-[14px] outline-none focus:border-verdigris" />
        <p className="mt-2 text-[12.5px] text-ink-3">Only changes the name on this device.</p>
      </form>
    </Sheet>
  );
}
