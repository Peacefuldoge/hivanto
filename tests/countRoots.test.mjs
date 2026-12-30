import { test } from 'node:test';
import { strictEqual } from 'node:assert/strict';
import { countRoots } from '../host/graph-stats.mjs';

test('empty graph has zero roots', () => {
  strictEqual(countRoots([]), 0);
});

test('a single task is a root', () => {
  strictEqual(countRoots([{ id: 'a', dependsOn: [] }]), 1);
});

test('only the first task in a chain is a root', () => {
  strictEqual(countRoots([
    { id: 'a', dependsOn: [] },
    { id: 'b', dependsOn: ['a'] },
    { id: 'c', dependsOn: ['b'] },
  ]), 1);
});

test('a fork has one root shared by both branches', () => {
  strictEqual(countRoots([
    { id: 'a', dependsOn: [] },
    { id: 'b', dependsOn: ['a'] },
    { id: 'c', dependsOn: ['a'] },
  ]), 1);
});

test('two roots feeding a join count separately regardless of input order', () => {
  strictEqual(countRoots([
    { id: 'c', dependsOn: ['a', 'b'] },
    { id: 'a', dependsOn: [] },
    { id: 'b', dependsOn: [] },
  ]), 2);
});
