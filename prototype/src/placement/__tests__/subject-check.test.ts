import { describe, expect, it } from 'vitest';
import { betterSubject } from '../subject-check';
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
