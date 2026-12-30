import { test } from 'node:test';
import assert from 'node:assert/strict';
import { traffic } from '../host/traffic.mjs';
const countParticipants = events => traffic(events).participants;

test('空数组返回 0', () => {
  assert.equal(countParticipants([]), 0);
});

test('往返消息只计入两名成员', () => {
  assert.equal(countParticipants([
    { kind: 'message', who: 'alice', to: 'bob' },
    { kind: 'message', who: 'bob', to: 'alice' },
  ]), 2);
});

test('重复发送不增加参与人数', () => {
  assert.equal(countParticipants([
    { kind: 'message', who: 'alice', to: 'bob' },
    { kind: 'message', who: 'alice', to: 'bob' },
  ]), 2);
});

test('自发自收不计入参与人数', () => {
  assert.equal(countParticipants([
    { kind: 'message', who: 'alice', to: 'alice' },
  ]), 0);
});

test('公告板消息的发送方和接收方都不计入', () => {
  assert.equal(countParticipants([
    { kind: 'message', who: 'alice', to: 'bob', board: true },
  ]), 0);
});

test('仅布尔值 true 表示公告板消息', () => {
  assert.equal(countParticipants([
    { kind: 'message', who: 'alice', to: 'bob', board: false },
    { kind: 'message', who: 'carol', to: 'dave', board: 'true' },
  ]), 4);
});

test('合并发送方和接收方去重，包含只发送或只接收的成员', () => {
  assert.equal(countParticipants([
    { kind: 'message', who: 'alice', to: 'bob' },
    { kind: 'message', who: 'bob', to: 'carol' },
  ]), 3);
});

test('跳过无效条目，继续统计有效消息', () => {
  assert.equal(countParticipants([
    null,
    undefined,
    42,
    { kind: 'join', who: 'alice', to: 'bob' },
    { who: 'alice', to: 'bob' },
    { kind: 'message', who: '', to: 'bob' },
    { kind: 'message', who: 'alice', to: '' },
    { kind: 'message', who: 1, to: 'bob' },
    { kind: 'message', who: 'alice', to: ['bob'] },
    { kind: 'message', who: 'carol', to: 'dave' },
  ]), 2);
});
