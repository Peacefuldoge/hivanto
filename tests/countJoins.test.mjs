import test from 'node:test';
import assert from 'node:assert/strict';
import { countJoins } from '../host/graph-stats.mjs';

test('空数组返回 0', () => {
  assert.strictEqual(countJoins([]), 0);
});

test('链式依赖没有汇合节点时返回 0', () => {
  const nodes = [
    { id: 'a', dependsOn: [] },
    { id: 'b', dependsOn: ['a'] },
    { id: 'c', dependsOn: ['b'] },
    { id: 'd', dependsOn: ['c'] },
  ];

  assert.strictEqual(countJoins(nodes), 0);
});

test('分叉节点本身不增加汇合数', () => {
  const nodes = [
    { id: 'root', dependsOn: [] },
    { id: 'left', dependsOn: ['root'] },
    { id: 'right', dependsOn: ['root'] },
  ];

  assert.strictEqual(countJoins(nodes), 0);
});

test('至少有两个不同直接前置任务的节点计为汇合', () => {
  const nodes = [
    { id: 'a', dependsOn: [] },
    { id: 'b', dependsOn: [] },
    { id: 'c', dependsOn: ['a'] },
    { id: 'd', dependsOn: ['b'] },
    { id: 'join', dependsOn: ['c', 'd'] },
  ];

  assert.strictEqual(countJoins(nodes), 1);
});

test('重复的前置 id 不应重复计数', () => {
  const nodes = [
    { id: 'a', dependsOn: [] },
    { id: 'b', dependsOn: ['a', 'a', 'a'] },
    { id: 'c', dependsOn: ['a'] },
  ];

  assert.strictEqual(countJoins(nodes), 0);
});

test('多个汇合节点分别计数', () => {
  const nodes = [
    { id: 'a', dependsOn: [] },
    { id: 'b', dependsOn: [] },
    { id: 'c', dependsOn: ['a', 'b'] },
    { id: 'd', dependsOn: ['a', 'b', 'c'] },
    { id: 'e', dependsOn: ['c'] },
  ];

  assert.strictEqual(countJoins(nodes), 2);
});

test('缺失 dependsOn 的节点视为没有前置任务', () => {
  const nodes = [
    { id: 'a' },
    { id: 'b', dependsOn: [] },
    { id: 'c', dependsOn: ['a', 'b'] },
    { id: 'd' },
  ];

  assert.strictEqual(countJoins(nodes), 1);
});
