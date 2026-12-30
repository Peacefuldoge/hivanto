import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countDependencies } from '../host/graph-stats.mjs';

test('空数组返回 0', () => {
  assert.strictEqual(countDependencies([]), 0);
});

test('孤立节点不产生依赖边', () => {
  const nodes = [
    { id: 'A', dependsOn: [] },
    { id: 'B', dependsOn: [] },
    { id: 'C', dependsOn: [] }
  ];
  assert.strictEqual(countDependencies(nodes), 0);
});

test('链式依赖只统计直接依赖边', () => {
  const nodes = [
    { id: 'A', dependsOn: [] },
    { id: 'B', dependsOn: ['A'] },
    { id: 'C', dependsOn: ['B'] },
    { id: 'D', dependsOn: ['C'] }
  ];
  assert.strictEqual(countDependencies(nodes), 3);
});

test('分叉时共享同一前置节点的两条边独立计数', () => {
  const nodes = [
    { id: 'A', dependsOn: [] },
    { id: 'B', dependsOn: ['A'] },
    { id: 'C', dependsOn: ['A'] }
  ];
  assert.strictEqual(countDependencies(nodes), 2);
});

test('汇合时同一节点的多个前置依赖分别计数', () => {
  const nodes = [
    { id: 'A', dependsOn: [] },
    { id: 'B', dependsOn: [] },
    { id: 'C', dependsOn: ['A', 'B'] }
  ];
  assert.strictEqual(countDependencies(nodes), 2);
});
