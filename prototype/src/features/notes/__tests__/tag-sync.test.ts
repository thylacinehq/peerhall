import { describe, expect, it, vi } from 'vitest';
import { shareTags, uploaderTags } from '../tag-sync';
import { createFilesApi } from '../../../data/api/supabase-files';
import { fakeClient } from '../../../data/api/__tests__/fake-client';
import type { FileTags } from '../../../data/tags';

const tags: FileTags = {
  form: { value: 'slides', confidence: 1, ask: false, by: 'uploader' },
  role: { value: 'paper', confidence: 1, ask: false, by: 'uploader' },
  language: { value: 'en', confidence: 0.6, ask: false, by: 'rule' },
  scheme: { value: null, confidence: 0, ask: false, by: 'rule' },
  modules: [],
  legibility: 1,
  confirmed: true,
};

describe('a kind changed after sending reaches the class', () => {
  it("sends only the uploader's own word, never a rule's guess", () => {
    expect(uploaderTags(tags)).toEqual({ form: 'slides', role: 'paper' });
  });

  it('calls update_file_tags with each axis, null where unsaid', async () => {
    const { client, rpcCalls } = fakeClient({}, { rpc: () => ({ data: null, error: null }) });
    const files = createFilesApi({ client, ctx: async () => ({ classId: 'c' }), syllabus: async () => ({ nodes: [], subjectIds: [], examPortion: [] }) });
    expect(await files.setTags!('f1', { role: 'paper' })).toBe(true);
    expect(rpcCalls[0]).toEqual({ fn: 'update_file_tags', args: { p_file: 'f1', p_form: null, p_role: 'paper', p_language: null, p_scheme: null } });
  });

  it('is false while the migration is not applied, and throws when the server refuses', async () => {
    const missing = fakeClient({}, { rpc: () => ({ data: null, error: { message: 'not found', code: 'PGRST202' } }) });
    const files = createFilesApi({ client: missing.client, ctx: async () => ({ classId: 'c' }), syllabus: async () => ({ nodes: [], subjectIds: [], examPortion: [] }) });
    expect(await files.setTags!('f1', {})).toBe(false);
    const refused = fakeClient({}, { rpc: () => ({ data: null, error: { message: 'that file is not yours', code: '42501' } }) });
    const f2 = createFilesApi({ client: refused.client, ctx: async () => ({ classId: 'c' }), syllabus: async () => ({ nodes: [], subjectIds: [], examPortion: [] }) });
    await expect(f2.setTags!('f1', {})).rejects.toThrow(/not yours/);
  });

  it('says plainly whether the class sees it, and nothing in the demo', async () => {
    expect(await shareTags({ setTags: vi.fn().mockResolvedValue(true) }, 'f1', tags)).toBe('Your class sees this too.');
    expect(await shareTags({ setTags: vi.fn().mockResolvedValue(false) }, 'f1', tags)).toBe('Saved on this device. Your class still sees the first guess.');
    expect(await shareTags({ setTags: vi.fn().mockRejectedValue(new Error('that file is not yours')) }, 'f1', tags)).toMatch(/^Saved on this device\. /);
    expect(await shareTags({}, 'f1', tags)).toBeNull();
  });
});
