import test from 'node:test';
import assert from 'node:assert/strict';

import { traffic } from '../host/traffic.mjs';
const countReturns = events => traffic(events).returns;

const message = (who, to, overrides = {}) => ({
  kind: 'message',
  who,
  to,
  ...overrides,
});

test('returns 0 for an empty event list', () => {
  assert.equal(countReturns([]), 0);
});

test('counts each adjacent return in a continuous back-and-forth sequence', () => {
  const events = [
    message('A', 'B'),
    message('B', 'A'),
    message('A', 'B'),
  ];

  assert.equal(countReturns(events), 2);
});

test('does not count consecutive same-direction duplicates', () => {
  const events = [
    message('A', 'B'),
    message('A', 'B'),
    message('A', 'B'),
  ];

  assert.equal(countReturns(events), 0);
});

test('counts a return after a repeated forward message without reordering', () => {
  const events = [
    message('A', 'B'),
    message('A', 'B'),
    message('B', 'A'),
    message('B', 'A'),
  ];

  assert.equal(countReturns(events), 1);
});

test('keeps repeated messages in order when counting surrounding returns', () => {
  const events = [
    message('A', 'B'),
    message('B', 'A'),
    message('B', 'A'),
    message('A', 'B'),
  ];

  assert.equal(countReturns(events), 2);
});

test('counts only exact reverse pairs, not arbitrary direction changes', () => {
  const events = [
    message('A', 'B'),
    message('A', 'C'),
    message('B', 'D'),
  ];

  assert.equal(countReturns(events), 0);
});

test('ignores self-addressed messages without breaking adjacency', () => {
  const selfOnly = [
    message('A', 'A'),
    message('B', 'B'),
  ];
  const bridged = [
    message('A', 'B'),
    message('A', 'A'),
    message('B', 'A'),
  ];

  assert.equal(countReturns(selfOnly), 0);
  assert.equal(countReturns(bridged), 1);
});

test('ignores board messages instead of counting them as returns', () => {
  const events = [
    message('A', 'B'),
    message('B', 'A', { board: true }),
  ];

  assert.equal(countReturns(events), 0);
});

test('ignores board messages without breaking adjacency of valid messages', () => {
  const events = [
    message('A', 'B'),
    message('C', 'D', { board: true }),
    message('B', 'A'),
  ];

  assert.equal(countReturns(events), 1);
});

test('keeps messages with board set to a non-true value', () => {
  const events = [
    message('A', 'B', { board: false }),
    message('B', 'A'),
  ];

  assert.equal(countReturns(events), 1);
});

test('ignores null and undefined entries without breaking adjacency', () => {
  const events = [
    null,
    message('A', 'B'),
    null,
    undefined,
    message('B', 'A'),
    undefined,
  ];

  assert.equal(countReturns(events), 1);
});

test('ignores non-object, non-message, and malformed message entries', () => {
  const events = [
    42,
    'message',
    true,
    [],
    { kind: 'reaction', who: 'A', to: 'B' },
    { kind: 'message', who: '', to: 'B' },
    { kind: 'message', who: 'A', to: '' },
    { kind: 'message', who: null, to: 'B' },
    { kind: 'message', who: 'A', to: 42 },
    message('A', 'B'),
    { kind: 'message', who: 'A', to: 'B' },
    message('B', 'A'),
  ];

  assert.equal(countReturns(events), 1);
});
