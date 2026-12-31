import { useEffect, useState } from 'react';
import { api, auth } from '../../data/api';
import { alertText, deadlineAlert } from '../mod/queue-order';

/**
 * Whether to show the way into /mod: moderators only. my_staff_role answers 'admin' for the JWT claim and for an admin row; the
 * console lets in admins and nobody else, so a developer is not sent to a page that turns them away. A failed
 * answer shows nothing. The demo's role is 'developer', so the demo shows no link.
 *
 * The deadline alert: once the role is known, the queue is read (no message text in it) and the link says how many
 * cases are late or fall due within a day: takedowns and grievances. In-app only; a failed read shows no count.
 */
export function useStaff(): { alert: string | null } | null {
  const [admin, setAdmin] = useState(false);
  const [alert, setAlert] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    auth.staffRole().then(
      (r) => {
        if (!live || r !== 'admin') return;
        setAdmin(true);
        api.mod.queue().then((q) => live && setAlert(alertText(deadlineAlert(q))), () => undefined);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, []);
  return admin ? { alert } : null;
}
