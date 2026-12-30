import { describe, expect, it } from 'vitest';
import { nodes } from '../../../data/seed';
import { clearGuess, guessTopics, type TopicOption } from '../guess-topic';

const options: TopicOption[] = nodes.filter((n) => n.kind === 'module').map((m) => ({
  id: m.id, code: nodes.find((n) => n.id === m.parentId)?.code ?? '', module: m.code ?? '', name: m.name, topics: m.topics ?? [],
}));
const top = (s: string) => clearGuess(guessTopics(s, options))?.id;

describe('guessTopics', () => {
  it.each([
    ['Why does Dijkstra fail with a negative edge?', 'daa-m3'],
    ['I do not get AVL trees rotations', 'daa-m1'],
    ['how to do 0/1 knapsack with a table', 'daa-m3'],
    ['stuck on travelling salesman with branch and bound', 'daa-m4'],
  ])('%s', (s, id) => {
    expect(top(s)).toBe(id);
  });
  it('names the topic, not only the module', () => {
    expect(guessTopics('Why does Dijkstra fail with a negative edge?', options)[0].topic).toMatch(/Dijkstra/);
  });
  it('says nothing when the words fit no topic', () => {
    expect(guessTopics('hi can you please help me with this question', options)).toEqual([]);
    expect(guessTopics('', options)).toEqual([]);
  });
  it('does not fill one in when two fit equally', () => {
    const two = [{ id: 'a', code: 'A', module: 'M1', name: '', topics: ['Heaps'] }, { id: 'b', code: 'B', module: 'M1', name: '', topics: ['Heaps'] }];
    const g = guessTopics('heaps', two);
    expect(g).toHaveLength(2);
    expect(clearGuess(g)).toBeUndefined();
  });
});
