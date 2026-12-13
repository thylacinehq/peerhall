import { nodes } from '../seed';

/** "DAA" for the device's subject id ("daa"), or "" when the device does not know it. */
export const subjectCodeOf = (subjectId: string) => nodes.find((n) => n.id === subjectId && n.kind === 'subject')?.code ?? '';
