import assert from 'node:assert/strict';
import test from 'node:test';
import { graphDepth } from '../host/graph-stats.mjs';

test('empty graph has depth zero', () => {
  assert.strictEqual(graphDepth([]), 0);
});

test('a single task has depth one', () => {
  assert.strictEqual(graphDepth([{ id: 'a', dependsOn: [] }]), 1);
});

test('a chain counts nodes even when listed in reverse order', () => {
  assert.strictEqual(graphDepth([
    { id: 'c', dependsOn: ['b'] },
    { id: 'b', dependsOn: ['a'] },
    { id: 'a', dependsOn: [] },
  ]), 3);
});

test('a fork counts only the longest branch', () => {
  assert.strictEqual(graphDepth([
    { id: 'a', dependsOn: [] },
    { id: 'b', dependsOn: ['a'] },
    { id: 'c', dependsOn: ['a'] },
    { id: 'd', dependsOn: ['c'] },
  ]), 3);
});

test('a join waits for the longer of two upstream paths', () => {
  assert.strictEqual(graphDepth([
    { id: 'join', dependsOn: ['short', 'long'] },
    { id: 'short', dependsOn: [] },
    { id: 'long', dependsOn: ['middle'] },
    { id: 'middle', dependsOn: ['root'] },
    { id: 'root', dependsOn: [] },
  ]), 4);
});
