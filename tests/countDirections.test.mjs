import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { traffic } from '../host/traffic.mjs';
const countDirections = events => traffic(events).directions;

describe('countDirections', () => {
  test('returns 0 for empty array', () => {
    assert.equal(countDirections([]), 0);
  });

  test('returns 0 for non-array inputs', () => {
    assert.equal(countDirections(null), 0);
    assert.equal(countDirections(undefined), 0);
    assert.equal(countDirections({}), 0);
    assert.equal(countDirections('not-an-array'), 0);
  });

  test('counts opposite directions separately (round-trip)', () => {
    const events = [
      { kind: 'message', who: 'alice', to: 'bob' },
      { kind: 'message', who: 'bob', to: 'alice' },
    ];
    assert.equal(countDirections(events), 2);
  });

  test('deduplicates repeated messages in the same direction', () => {
    const events = [
      { kind: 'message', who: 'alice', to: 'bob' },
      { kind: 'message', who: 'alice', to: 'bob' },
      { kind: 'message', who: 'alice', to: 'bob', board: false },
    ];
    assert.equal(countDirections(events), 1);
  });

  test('ignores self-send messages', () => {
    const events = [
      { kind: 'message', who: 'alice', to: 'alice' },
    ];
    assert.equal(countDirections(events), 0);
  });

  test('ignores board messages', () => {
    const events = [
      { kind: 'message', who: 'alice', to: 'bob', board: true },
    ];
    assert.equal(countDirections(events), 0);
  });

  test('ignores invalid entries (null, undefined, primitives, wrong kind, empty who/to)', () => {
    const events = [
      null,
      undefined,
      42,
      'string',
      true,
      { kind: 'status', who: 'alice', to: 'bob' },
      { who: 'alice', to: 'bob' },
      { kind: 'message', who: '', to: 'bob' },
      { kind: 'message', who: '   ', to: 'bob' },
      { kind: 'message', who: 'alice', to: '' },
      { kind: 'message', who: 'alice', to: '   ' },
      { kind: 'message', who: null, to: 'bob' },
      { kind: 'message', who: 'alice', to: 123 },
    ];
    assert.equal(countDirections(events), 0);
  });

  test('counts distinct valid directed edges amidst mixed invalid/filtered entries', () => {
    const events = [
      null,
      { kind: 'message', who: 'alice', to: 'bob' },
      { kind: 'message', who: 'alice', to: 'bob' },
      { kind: 'message', who: 'bob', to: 'charlie' },
      { kind: 'message', who: 'bob', to: 'bob' },
      { kind: 'message', who: 'charlie', to: 'alice', board: true },
      { kind: 'event', who: 'dave', to: 'eve' },
    ];
    assert.equal(countDirections(events), 2);
  });
});
