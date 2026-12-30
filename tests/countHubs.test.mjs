import test from 'node:test';
import assert from 'node:assert/strict';
import { traffic } from '../host/traffic.mjs';
const countHubs = events => traffic(events).hubs;

test('空数组、非数组及无效项均被忽略并返回 0', () => {
  assert.equal(countHubs([]), 0);
  assert.equal(countHubs(null), 0);
  assert.equal(countHubs(undefined), 0);
  assert.equal(countHubs('not-an-array'), 0);
  assert.equal(countHubs({}), 0);

  const invalidEvents = [
    null,
    undefined,
    42,
    'message',
    true,
    {},
    { kind: 'status', who: 'alice', to: 'bob' },
    { kind: 'message', who: '', to: 'bob' },
    { kind: 'message', who: '   ', to: 'bob' },
    { kind: 'message', who: 'alice', to: '' },
    { kind: 'message', who: 'alice', to: '\t\n ' },
    { kind: 'message', who: 123, to: 'bob' },
    { kind: 'message', who: 'alice', to: null },
  ];
  assert.equal(countHubs(invalidEvents), 0);
});

test('往返消息不构成两位不同收件人，向至少两位不同收件人发送才计入', () => {
  const pingPongOnly = [
    { kind: 'message', who: 'alice', to: 'bob' },
    { kind: 'message', who: 'bob', to: 'alice' },
  ];
  assert.equal(countHubs(pingPongOnly), 0);

  const withHubs = [
    { kind: 'message', who: 'alice', to: 'bob' },
    { kind: 'message', who: 'bob', to: 'alice' },
    { kind: 'message', who: 'alice', to: 'carol' },
    { kind: 'message', who: 'carol', to: 'alice' },
    { kind: 'message', who: 'carol', to: 'dave' },
  ];
  assert.equal(countHubs(withHubs), 2);
});

test('重复消息对同一收件人只计一次', () => {
  const duplicateEvents = [
    { kind: 'message', who: 'alice', to: 'bob' },
    { kind: 'message', who: 'alice', to: 'bob' },
    { kind: 'message', who: 'alice', to: 'bob' },
  ];
  assert.equal(countHubs(duplicateEvents), 0);

  const duplicatePlusSecondRecipient = [
    ...duplicateEvents,
    { kind: 'message', who: 'alice', to: 'carol' },
    { kind: 'message', who: 'alice', to: 'carol' },
  ];
  assert.equal(countHubs(duplicatePlusSecondRecipient), 1);
});

test('自发自收消息被忽略', () => {
  const selfEvents = [
    { kind: 'message', who: 'alice', to: 'alice' },
    { kind: 'message', who: 'alice', to: 'bob' },
  ];
  assert.equal(countHubs(selfEvents), 0);
});

test('公告板消息 (board: true) 被忽略', () => {
  const boardEvents = [
    { kind: 'message', who: 'alice', to: 'bob', board: false },
    { kind: 'message', who: 'alice', to: 'carol', board: true },
    { kind: 'message', who: 'bob', to: 'alice', board: true },
    { kind: 'message', who: 'bob', to: 'carol', board: true },
  ];
  assert.equal(countHubs(boardEvents), 0);

  const mixedBoardEvents = [
    ...boardEvents,
    { kind: 'message', who: 'alice', to: 'dave' },
  ];
  assert.equal(countHubs(mixedBoardEvents), 1);
});
