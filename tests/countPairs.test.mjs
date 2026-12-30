import { test } from 'node:test';
import assert from 'node:assert/strict';

import { traffic } from '../host/traffic.mjs';
const countPairs = events => traffic(events).pairs;

test('空数组返回 0', () => {
  assert.equal(countPairs([]), 0);
});

test('双方往返消息只算一对', () => {
  const events = [
    { kind: 'message', who: 'alice', to: 'bob' },
    { kind: 'message', who: 'bob', to: 'alice' },
  ];

  assert.equal(countPairs(events), 1);
});

test('重复发送只算一对', () => {
  const events = [
    { kind: 'message', who: 'alice', to: 'bob' },
    { kind: 'message', who: 'alice', to: 'bob' },
    { kind: 'message', who: 'alice', to: 'bob' },
  ];

  assert.equal(countPairs(events), 1);
});

test('自发自收消息不计入', () => {
  assert.equal(
    countPairs([{ kind: 'message', who: 'alice', to: 'alice' }]),
    0,
  );

  const events = [
    { kind: 'message', who: 'alice', to: 'alice' },
    { kind: 'message', who: 'alice', to: 'bob' },
  ];

  assert.equal(countPairs(events), 1);
});

test('board: true 的公告板消息不计入', () => {
  const events = [
    { kind: 'message', who: 'alice', to: 'bob', board: true },
    { kind: 'message', who: 'bob', to: 'alice', board: true },
    { kind: 'message', who: 'carol', to: 'dave', board: false },
  ];

  assert.equal(countPairs(events), 1);
});

test('过滤 null、非对象、非 message、空字符串和非字符串成员名等无效条目', () => {
  const events = [
    null,
    undefined,
    'message',
    42,
    true,
    ['alice', 'bob'],
    { kind: 'join', who: 'alice', to: 'bob' },
    { who: 'alice', to: 'bob' },
    { kind: 'message', who: '', to: 'bob' },
    { kind: 'message', who: 'alice', to: '' },
    { kind: 'message', who: 123, to: 'bob' },
    { kind: 'message', who: 'alice', to: null },
    { kind: 'message', who: ['alice'], to: 'bob' },
    { kind: 'message', who: 'alice', to: { name: 'bob' } },
    { kind: 'message', who: 'alice', to: 'alice' },
    { kind: 'message', who: 'alice', to: 'bob', board: true },
    { kind: 'message', who: 'alice', to: 'bob' },
    { kind: 'message', who: 'bob', to: 'alice' },
    { kind: 'message', who: 'carol', to: 'dave' },
  ];

  assert.equal(countPairs(events), 2);
});

test('非数组输入返回 0', () => {
  assert.equal(countPairs(null), 0);
  assert.equal(countPairs(undefined), 0);
  assert.equal(countPairs({ kind: 'message', who: 'alice', to: 'bob' }), 0);
  assert.equal(countPairs('message'), 0);
  assert.equal(countPairs(123), 0);
  assert.equal(countPairs(new Set()), 0);
});
