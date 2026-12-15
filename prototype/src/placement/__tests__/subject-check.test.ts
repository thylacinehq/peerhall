import { describe, expect, it } from 'vitest';
import { betterSubject, withModuleNames } from '../subject-check';
import type { Subjects } from '../syllabus';

const subjects: Subjects = {
  daa: { id: 'daa', name: 'Algorithms', modules: [{ id: 'daa-m3', code: 'M3', name: 'Greedy and dynamic programming', topics: ['0/1 knapsack', 'Dijkstra shortest path', 'Matrix chain multiplication'] }] },
  cn: { id: 'cn', name: 'Networks', modules: [{ id: 'cn-m2', code: 'M2', name: 'Network layer', topics: ['IPv4 addressing', 'Subnetting and CIDR', 'Routing protocols OSPF'] }] },
};

const cnPages = [
  'IPv4 addressing: every host has a 32 bit IPv4 address written in dotted decimal',
  'Subnetting and CIDR notation split a network into subnets with a prefix length',
  'Routing protocols such as OSPF compute routes with link state flooding',
  'CIDR blocks and subnetting examples for IPv4 addressing',
];

describe('betterSubject: the wrong-subject catch', () => {
  it('network pages filed under algorithms are caught', () => {
    const v = betterSubject(cnPages, subjects, 'daa');
    expect(v?.better).toBe('cn');
    expect(v?.votes).toBeGreaterThan(v!.voters / 2);
  });
  it('says nothing when the pick is right', () => {
    expect(betterSubject(cnPages, subjects, 'cn')).toBeNull();
  });
  it('says nothing with too little text to judge', () => {
    expect(betterSubject(['', 'cover page', cnPages[0]], subjects, 'daa')).toBeNull();
  });
  it('says nothing for an unknown subject or a one-subject syllabus', () => {
    expect(betterSubject(cnPages, subjects, 'nope')).toBeNull();
    expect(betterSubject(cnPages, { cn: subjects.cn }, 'cn')).toBeNull();
  });
});

describe('withModuleNames: a subject from another stage can still win the vote', () => {
  // The real syllabus reads topic names for the class's own stage only; another stage's modules come bare.
  const mod = (n: number, name: string) => ({ id: `cn-m${n}`, code: `M${n}`, name, topics: [] });
  const bare: Subjects = {
    ...subjects,
    cn: { ...subjects.cn, modules: [mod(1, 'Physical layer and framing'), mod(2, 'IPv4 addressing, subnetting and CIDR'), mod(3, 'Routing protocols OSPF'), mod(4, 'Transport layer')] },
  };
  it('a bare module votes by its name, and modules with topics stay as they are', () => {
    const out = withModuleNames(bare);
    expect(out.cn.modules[1].topics).toEqual(['IPv4 addressing, subnetting and CIDR']);
    expect(out.daa.modules[0].topics).toEqual(subjects.daa.modules[0].topics);
    expect(bare.cn.modules[0].topics).toEqual([]);
  });
  it('catches network pages filed under algorithms when networks has module names only', () => {
    expect(betterSubject(cnPages, bare, 'daa')).toBeNull();
    expect(betterSubject(cnPages, withModuleNames(bare), 'daa')?.better).toBe('cn');
  });
});
