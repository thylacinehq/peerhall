import { useLocalFiles } from '../../data/local-files';
import { useLegal } from '../../data/legal';
import { Sheet } from '../../ui/Sheet';

/** Confirm step for deleting the account. In the prototype it clears what this browser holds, then restarts. */
export function DeleteAccountSheet({ onClose }: { onClose: () => void }) {
  const wipe = useLegal((s) => s.wipe);
  const go = () => {
    wipe();
    useLegal.persist.clearStorage();
    // Files added on this device go too.
    const restart = () => window.location.assign(import.meta.env.BASE_URL);
    useLocalFiles.getState().clearAll().then(restart, restart);
  };
  return (
    <Sheet
      title="Delete your account?"
      onClose={onClose}
      footer={
        <div className="flex gap-2">
          <button onClick={onClose} className="btn btn-secondary flex-1">
            Keep my account
          </button>
          <button onClick={go} className="btn btn-primary flex-1">
            Delete everything
          </button>
        </div>
      }
    >
      <div className="space-y-4 px-5 py-4 text-[14px] leading-snug">
        <p>This cannot be undone. You will be signed out.</p>
        <div>
          <h3 className="text-[13px] font-semibold">Deleted</h3>
          <ul className="mt-1.5 list-disc space-y-1 pl-5 text-ink-2">
            <li>Your name, sign-in and notebook.</li>
            <li>Your marks and practice history.</li>
            <li>Files you uploaded that you did not share.</li>
            <li>In this prototype: everything saved on this device.</li>
          </ul>
        </div>
        <div>
          <h3 className="text-[13px] font-semibold">Stays</h3>
          <ul className="mt-1.5 list-disc space-y-1 pl-5 text-ink-2">
            <li>Answers your class kept. Your name is removed from them.</li>
            <li>Takedown reports, for 3 years.</li>
            <li>Anything the law says we must keep.</li>
          </ul>
        </div>
      </div>
    </Sheet>
  );
}
