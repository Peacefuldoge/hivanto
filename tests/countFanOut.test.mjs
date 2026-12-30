import assert from 'node:assert/strict';
import test from 'node:test';

import { countFanOut } from '../host/graph-stats.mjs';

test('空数组：严格返回 0，不读取元素、不抛异常、不修改输入', () => {
  const empty = Object.freeze([]);
  assert.strictEqual(countFanOut(empty), 0);
  assert.deepStrictEqual(empty, []);

  let indexedReads = 0;
  const guardedEmpty = new Proxy([], {
    get(target, property, receiver) {
      if (typeof property === 'string' && /^\d+$/.test(property)) {
        indexedReads += 1;
        throw new Error(`unexpected element access: ${property}`);
      }
      return Reflect.get(target, property, receiver);
    },
  });

  assert.doesNotThrow(() => countFanOut(guardedEmpty));
  assert.strictEqual(countFanOut(guardedEmpty), 0);
  assert.strictEqual(indexedReads, 0);
});

test('单节点：没有上游依赖时返回 0', () => {
  const nodes = [
    { id: 'A', dependsOn: [] },
  ];

  assert.strictEqual(countFanOut(nodes), 0);
});

test('链：每个上游只被一个任务直接依赖时返回 0', () => {
  const nodes = [
    { id: 'A', dependsOn: [] },
    { id: 'B', dependsOn: ['A'] },
    { id: 'C', dependsOn: ['B'] },
    { id: 'D', dependsOn: ['C'] },
  ];

  assert.strictEqual(countFanOut(nodes), 0);
});

test('分叉：一个上游被多个任务直接依赖时返回 1', () => {
  const nodes = [
    { id: 'A', dependsOn: [] },
    { id: 'B', dependsOn: ['A'] },
    { id: 'C', dependsOn: ['A'] },
    { id: 'D', dependsOn: ['A'] },
  ];

  assert.strictEqual(countFanOut(nodes), 1);
});

test('菱形：分叉后汇合仅统计分叉处的上游任务', () => {
  const nodes = [
    { id: 'A', dependsOn: [] },
    { id: 'B', dependsOn: ['A'] },
    { id: 'C', dependsOn: ['A'] },
    { id: 'D', dependsOn: ['B', 'C'] },
  ];

  assert.strictEqual(countFanOut(nodes), 1);
});

test('汇合：多个上游同时被两个不同任务直接依赖', () => {
  const nodes = [
    { id: 'U1', dependsOn: [] },
    { id: 'U2', dependsOn: [] },
    { id: 'U3', dependsOn: [] },
    { id: 'U4', dependsOn: [] },
    { id: 'T1', dependsOn: ['U1', 'U2', 'U3'] },
    { id: 'T2', dependsOn: ['U1', 'U2', 'U3'] },
    { id: 'T3', dependsOn: ['U4'] },
  ];

  assert.strictEqual(countFanOut(nodes), 3);
});

test('去重：同一任务重复列出同一上游只算一个直接依赖任务', () => {
  const repeatedOnlyOnce = [
    { id: 'U', dependsOn: [] },
    { id: 'T1', dependsOn: ['U', 'U', 'U'] },
  ];
  assert.strictEqual(countFanOut(repeatedOnlyOnce), 0);

  const repeatedAcrossTasks = [
    { id: 'U', dependsOn: [] },
    { id: 'T1', dependsOn: ['U', 'U', 'U'] },
    { id: 'T2', dependsOn: ['U'] },
  ];
  assert.strictEqual(countFanOut(repeatedAcrossTasks), 1);
});

test('多个层级：返回所有达到阈值上游任务的总数', () => {
  const nodes = [
    { id: 'A', dependsOn: [] },
    { id: 'B', dependsOn: ['A'] },
    { id: 'C', dependsOn: ['A', 'B'] },
    { id: 'D', dependsOn: ['B'] },
  ];

  assert.strictEqual(countFanOut(nodes), 2);
});

test('不可变性：不修改输入数组、任务对象或 dependsOn 数组', () => {
  const input = Object.freeze([
    Object.freeze({ id: 'A', dependsOn: Object.freeze([]) }),
    Object.freeze({ id: 'B', dependsOn: Object.freeze(['A', 'A']) }),
    Object.freeze({ id: 'C', dependsOn: Object.freeze(['A']) }),
  ]);
  const before = JSON.stringify(input);

  assert.strictEqual(countFanOut(input), 1);
  assert.strictEqual(JSON.stringify(input), before);
  assert.strictEqual(input.length, 3);
  assert.deepStrictEqual(input[1].dependsOn, ['A', 'A']);
});
