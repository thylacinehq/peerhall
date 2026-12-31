import { describe, expect, it } from 'vitest';
import { createDemoQuestions, QUESTIONS_KEY } from '../demo-questions';
import { refusal } from '../questions-screen';
import { demoApi } from '../demo';
import { nodes } from '../../seed';

const store = () => {
  const m = new Map<string, string>();
  return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

describe('demo questions', () => {
  it('has the class\'s fourteen, three unanswered, and wider circles', async () => {
    const q = createDemoQuestions(store());
    const all = await q.list();
    expect(await q.counts()).toEqual({ all: 14, needs: 3 });
    expect(all).toHaveLength(14);
    expect((await q.list({ needs: true })).every((x) => x.answers === 0)).toBe(true);
    const sorted = [...all].sort((a, b) => b.at.localeCompare(a.at));
    expect(all.map((x) => x.id)).toEqual(sorted.map((x) => x.id));
    expect(all.every((x) => Date.parse(x.at) <= Date.now() && nodes.some((n) => n.id === x.nodeId) && x.subjectId)).toBe(true);
    expect((await q.counts({ reach: 'college' })).all).toBe(3);
    const wide = await q.list({ reach: 'syllabus' });
    expect(wide).toHaveLength(3);
    // Someone from another class has no name here.
    expect(wide.find((x) => x.id === 'q-w2')!.askedBy).toBeUndefined();
  });

  it('every seeded text would pass the academic-only check', async () => {
    const q = createDemoQuestions(store());
    const codes = nodes.filter((n) => n.kind === 'subject').map((n) => n.code ?? '');
    for (const x of [...(await q.list()), ...(await q.list({ reach: 'college' })), ...(await q.list({ reach: 'syllabus' }))]) {
      const got = (await q.get(x.id))!;
      for (const text of [x.title, x.body ?? '', ...got.answers.map((a) => a.body)]) expect(refusal(text, codes), text).toBeUndefined();
    }
  });

  it('puts the checked answer first, with the page it points at', async () => {
    const got = (await createDemoQuestions(store()).get('q-dijkstra'))!;
    expect(got.question).toMatchObject({ helped: 12, checked: true, answers: 2 });
    expect(got.answers.map((a) => a.helped)).toEqual([12, 4]);
    expect(got.answers[0].file).toMatchObject({ id: 'r-daa-greedy', page: 4 });
    expect(await createDemoQuestions(store()).get('nope')).toBeNull();
  });

  it('pages by time, and sorts by help', async () => {
    const q = createDemoQuestions(store());
    const first = await q.list({ limit: 5 });
    const rest = await q.list({ before: first[4].at, limit: 100 });
    expect(new Set([...first, ...rest].map((x) => x.id)).size).toBe(14);
    expect((await q.list({ sort: 'helped' }))[0].id).toBe('q-dijkstra');
    expect((await q.list({ subjectId: 'mc' })).map((x) => x.subjectId)).toEqual(['mc', 'mc']);
  });

  it('asked by name comes to me, and leaves once I answer', async () => {
    const q = createDemoQuestions(store());
    const mine = await q.forMe();
    expect(mine[0].id).toBe('q-subnet'); // nobody has answered it: first
    expect(mine.map((x) => x.id).sort()).toEqual(['ay1', 'ay2', 'q-subnet']);
    expect(mine.every((x) => x.why === 'asked')).toBe(true);
    await q.answer('q-subnet', { body: '32 minus 26 leaves 6 bits, and 2 to the power 6 is 64.' });
    expect((await q.forMe()).map((x) => x.id)).not.toContain('q-subnet');
    expect(await q.counts()).toEqual({ all: 14, needs: 2 });
    // Its reason is told on this list only.
    expect((await q.list()).some((x) => 'why' in x)).toBe(false);
  });

  it('an old unanswered question comes to me once my answer helped in its module', async () => {
    const s = store();
    const old = { id: 'q-old', by: 'u-arjun', nodeId: 'ai-m3', title: 'What is a Horn clause?', at: new Date(Date.now() - 25 * 3_600_000).toISOString(), reach: 'class', same: 0, answers: [] };
    s.setItem(QUESTIONS_KEY, JSON.stringify({ asked: [old, { ...old, id: 'q-solid', nodeId: 'cn-m4' }, { ...old, id: 'q-new', at: new Date().toISOString() }] }));
    // I answered q-chain in ai-m3 and it helped. cn-m4 is solid in my practice, which is not used.
    expect((await createDemoQuestions(s).forMe()).filter((x) => x.why === 'answered').map((x) => x.id)).toEqual(['q-old']);
  });

  it('keeps what I did on the device', async () => {
    const s = store();
    const q = createDemoQuestions(s);
    const mine = await q.ask({ title: 'What is the MC exam pattern?', nodeId: 'mc-m1', askUserId: 'u-arjun' });
    expect(mine).toMatchObject({ mine: true, subjectId: 'mc', answers: 0, reach: 'class' });
    const a = await q.answer('q-kernel', { body: 'It gives the dot product directly.' });
    await q.sameDoubt('q-kernel', true);
    const best = (await q.get('q-pivot'))!.answers[0];
    await q.helped(best.id, true);
    expect(s.m.has(QUESTIONS_KEY)).toBe(true);

    const again = createDemoQuestions(s);
    expect((await again.list())[0].id).toBe(mine.id);
    expect((await again.get('q-kernel'))!).toMatchObject({ question: { answers: 1, sameDoubt: 3, iHaveIt: true }, answers: [{ id: a.id, mine: true }] });
    expect((await again.get('q-pivot'))!.answers[0]).toMatchObject({ helped: 4, helpedMe: true });
    await again.removeQuestion(mine.id);
    await again.removeAnswer(a.id);
    expect(await again.counts()).toEqual({ all: 14, needs: 3 });
  });

  it('keeps the server\'s rules', async () => {
    const q = createDemoQuestions(store());
    const own = (await q.get('q-chain'))!.answers[0];
    await expect(q.helped(own.id, true)).rejects.toThrow(/own answer/);
    await expect(q.sameDoubt('q-knapsack', true)).rejects.toThrow(/own question/);
    await expect(q.check(own.id, true)).rejects.toThrow(/verified teacher/);
    await expect(q.removeQuestion('q-kernel')).rejects.toThrow(/your own/);
    await expect(q.ask({ title: 'Why?' })).rejects.toThrow();
    await expect(q.ask({ title: 'Can someone help me here?', askUserId: 'u-ameen' })).rejects.toThrow(/your class/);
    await expect(q.ask({ title: 'Text me on 98470 12345' })).rejects.toThrow(/Contact details/);
    await expect(q.answer('q-kernel', { body: 'see example.com/notes' })).rejects.toThrow(/Links are not allowed/);
    await expect(q.answer('gone', { body: 'Hello there' })).rejects.toThrow(/not here/);
  });

  it('starts from the seed when storage is unreadable, and is on the demo api', async () => {
    const s = store();
    s.setItem(QUESTIONS_KEY, '{not json');
    expect((await createDemoQuestions(s).counts()).all).toBe(14);
    s.setItem(QUESTIONS_KEY, '{"asked":5}');
    expect((await createDemoQuestions(s).counts()).all).toBe(14);
    expect((await demoApi.questions!.list({ limit: 2 }))).toHaveLength(2);
  });
});
