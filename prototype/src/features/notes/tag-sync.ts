/**
 * What a sent file is, changed after sending: the uploader's word goes to the server too (update_file_tags), so
 * classmates see the new kind. Returns the line to show under the chips, or null where there is no server (the demo).
 */
import { explain } from '../../data/api/errors';
import type { Api } from '../../data/api/types';
import type { FileTags } from '../../data/tags';

/** Only what the uploader said; a rule's guess is not theirs to send. */
export function uploaderTags(t: FileTags): { form?: string; role?: string; language?: string; scheme?: string } {
  const out: Record<string, string> = {};
  for (const axis of ['form', 'role', 'language', 'scheme'] as const) {
    const v = t[axis];
    if (v.by === 'uploader' && v.value) out[axis] = v.value;
  }
  return out;
}

export async function shareTags(files: Pick<Api['files'], 'setTags'>, serverId: string, t: FileTags): Promise<string | null> {
  if (!files.setTags) return null;
  try {
    return (await files.setTags(serverId, uploaderTags(t))) ? 'Your class sees this too.' : 'Saved on this device. Your class still sees the first guess.';
  } catch (e) {
    return `Saved on this device. ${explain(e)}`;
  }
}
