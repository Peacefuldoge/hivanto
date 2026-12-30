import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { traffic } from '../host/traffic.mjs';
const countReciprocal = events => traffic(events).reciprocal;

const message = (who, to) => ({ kind: 'message', who, to });

describe('countReciprocal', () => {
  test('returns zero for an empty array', () => {
    assert.equal(countReciprocal([]), 0);
  });

  test('requires a reply from the same recipient', () => {
    assert.equal(countReciprocal([message('A', 'B'), message('B', 'C')]), 0);
  });

  test('counts a round trip as one pair', () => {
    assert.equal(countReciprocal([message('B', 'A'), message('A', 'B')]), 1);
  });

  test('ignores repeated messages in either direction', () => {
    const events = [
      message('A', 'B'), message('A', 'B'),
      message('B', 'A'), message('B', 'A'), message('A', 'B'),
    ];
    assert.equal(countReciprocal(events), 1);
  });

  test('ignores messages to oneself', () => {
    assert.equal(countReciprocal([message('A', 'A'), message('A', 'A')]), 0);
  });

  test('a board announcement cannot complete a round trip', () => {
    const events = [message('A', 'B'), { ...message('B', 'A'), board: true }];
    assert.equal(countReciprocal(events), 0);
  });

  test('only boolean true marks a board announcement', () => {
    const events = [message('A', 'B'), { ...message('B', 'A'), board: 'true' }];
    assert.equal(countReciprocal(events), 1);
  });

  test('ignores invalid entries and non-message replies', () => {
    const events = [
      null, undefined, 42, 'message', {},
      message('A', 'B'), { kind: 'status', who: 'B', to: 'A' },
      message('', 'A'), message('A', ''),
      message(7, 'A'), message('A', 7),
      message(undefined, 'B'), message('B', undefined),
    ];
    assert.equal(countReciprocal(events), 0);
  });

  test('counts separate pairs sharing a member amid one-way traffic', () => {
    const events = [
      message('A', 'B'), message('C', 'A'), message('B', 'C'),
      message('A', 'C'), message('B', 'A'),
    ];
    assert.equal(countReciprocal(events), 2);
  });
});
