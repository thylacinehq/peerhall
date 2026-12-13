import type { ReactNode } from 'react';
import { useRealData } from '../data/real-boot';
import { ErrorBox } from './QueryView';
import { StateView } from './StateView';

/** For a screen outside the shell: holds it back until the class's subjects and notes are in (production only). */
export function RealDataGate({ children }: { children: ReactNode }) {
  const d = useRealData();
  if (d.status === 'error') return <ErrorBox what="Your class" error={d.error!} retry={d.retry} />;
  if (d.status === 'loading') return <StateView kind="loading" variant="page" label="Opening your class" />;
  return <>{children}</>;
}
