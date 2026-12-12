import { useEffect, useState } from 'react';
import { auth } from '../../data/api';

/** The signed-in person's display name, or '' until it is known (or when none is set). */
export function useMyName(): string {
  const [name, setName] = useState('');
  useEffect(() => {
    let live = true;
    void auth
      .getSession()
      .then((s) => (s ? auth.profileName(s.user.id) : ''))
      .then((n) => live && setName(n), () => undefined);
    return () => {
      live = false;
    };
  }, []);
  return name;
}
