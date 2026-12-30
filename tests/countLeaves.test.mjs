import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { countLeaves } from '../host/graph-stats.mjs';

describe('countLeaves', () => {
  it('returns 0 for an empty array', () => {
    assert.equal(countLeaves([]), 0);
  });

  it('returns 1 for a single node', () => {
    const nodes = [{ id: 'A', dependsOn: [] }];
    assert.equal(countLeaves(nodes), 1);
  });

  it('returns 1 for a linear chain (A -> B -> C)', () => {
    const nodes = [
      { id: 'A', dependsOn: [] },
      { id: 'B', dependsOn: ['A'] },
      { id: 'C', dependsOn: ['B'] },
    ];
    assert.equal(countLeaves(nodes), 1);
  });

  it('returns 2 for a fork / branching graph (A -> B, A -> C)', () => {
    const nodes = [
      { id: 'A', dependsOn: [] },
      { id: 'B', dependsOn: ['A'] },
      { id: 'C', dependsOn: ['A'] },
    ];
    assert.equal(countLeaves(nodes), 2);
  });

  it('returns 1 for a merge / convergence graph (A -> C, B -> C)', () => {
    const nodes = [
      { id: 'A', dependsOn: [] },
      { id: 'B', dependsOn: [] },
      { id: 'C', dependsOn: ['A', 'B'] },
    ];
    assert.equal(countLeaves(nodes), 1);
  });

  it('returns 1 for a diamond graph (A -> B, A -> C, B -> D, C -> D)', () => {
    const nodes = [
      { id: 'A', dependsOn: [] },
      { id: 'B', dependsOn: ['A'] },
      { id: 'C', dependsOn: ['A'] },
      { id: 'D', dependsOn: ['B', 'C'] },
    ];
    assert.equal(countLeaves(nodes), 1);
  });

  it('counts leaves across disconnected components and independent nodes', () => {
    const nodes = [
      { id: 'A', dependsOn: [] },
      { id: 'B', dependsOn: ['A'] },
      { id: 'C', dependsOn: [] },
      { id: 'D', dependsOn: [] },
      { id: 'E', dependsOn: ['D'] },
      { id: 'F', dependsOn: ['D'] },
    ];
    // Leaves are B, C, E, F
    assert.equal(countLeaves(nodes), 4);
  });
});
