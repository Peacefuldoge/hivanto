import test from 'node:test';
import assert from 'node:assert/strict';
import { worktreeStats } from '../tools/worktreeStats.mjs';

const EXPECTED_KEYS = ['total', 'detached', 'locked', 'prunable', 'bare'];

function checkStats(result, total, detached, locked, prunable, bare) {
  assert.ok(result !== null && typeof result === 'object');
  assert.equal(Object.getPrototypeOf(result), Object.prototype);
  assert.deepEqual(Object.keys(result), EXPECTED_KEYS);
  for (const field of EXPECTED_KEYS) {
    assert.ok(Object.hasOwn(result, field), `Missing field ${field}`);
    assert.equal(typeof result[field], 'number', `${field} must be a number`);
  }
  assert.equal(result.total, total, 'total');
  assert.equal(result.detached, detached, 'detached');
  assert.equal(result.locked, locked, 'locked');
  assert.equal(result.prunable, prunable, 'prunable');
  assert.equal(result.bare, bare, 'bare');
}

test('empty array returns all zeros with exact key set', () => {
  checkStats(worktreeStats([]), 0, 0, 0, 0, 0);
});

test('counts single and multiple true flags across rows', () => {
  checkStats(worktreeStats([{ detached: true }]), 1, 1, 0, 0, 0);
  checkStats(worktreeStats([{ locked: true }]), 1, 0, 1, 0, 0);
  checkStats(worktreeStats([{ prunable: true }]), 1, 0, 0, 1, 0);
  checkStats(worktreeStats([{ bare: true }]), 1, 0, 0, 0, 1);

  checkStats(
    worktreeStats([
      { detached: true },
      { locked: true },
      { prunable: true },
      { bare: true },
    ]),
    4,
    1,
    1,
    1,
    1,
  );

  checkStats(
    worktreeStats([
      { detached: true },
      { detached: true, locked: false },
      { locked: true },
      { prunable: true },
      { bare: true },
      { bare: true },
    ]),
    6,
    2,
    1,
    1,
    2,
  );
});

test('counts only strict true values and ignores false or non-boolean truthy values', () => {
  const nonStrictValues = [
    false,
    0,
    1,
    -1,
    NaN,
    Infinity,
    '',
    'true',
    '1',
    'yes',
    null,
    undefined,
    {},
    { valueOf: () => true },
    [],
    [true],
    new Boolean(true),
    1n,
    Symbol('true'),
    () => true,
  ];

  const rows = nonStrictValues.map((value) => ({
    detached: value,
    locked: value,
    prunable: value,
    bare: value,
  }));

  checkStats(worktreeStats(rows), rows.length, 0, 0, 0, 0);

  checkStats(
    worktreeStats([
      { detached: 'true', locked: 1, prunable: {}, bare: [true] },
      { detached: true, locked: new Boolean(true), prunable: false, bare: true },
    ]),
    2,
    1,
    0,
    0,
    1,
  );
});

test('counts overlapping true flags on the same row and keeps total equal to input length', () => {
  checkStats(
    worktreeStats([
      { detached: true, locked: true, prunable: true, bare: true },
    ]),
    1,
    1,
    1,
    1,
    1,
  );

  checkStats(
    worktreeStats([
      { path: '/wt/main', detached: true, locked: true, prunable: true, bare: true, extra: true },
      { path: '/wt/feat', detached: true, prunable: true },
      { path: '/wt/clean', locked: false, bare: false },
      { path: '/wt/empty' },
    ]),
    4,
    2,
    1,
    2,
    1,
  );
});

test('handles missing flag fields and null-prototype row objects', () => {
  checkStats(worktreeStats([{}]), 1, 0, 0, 0, 0);
  checkStats(worktreeStats([Object.create(null)]), 1, 0, 0, 0, 0);

  const nullProtoWithFlags = Object.create(null);
  nullProtoWithFlags.detached = true;
  nullProtoWithFlags.locked = 'true';
  nullProtoWithFlags.prunable = false;
  nullProtoWithFlags.bare = true;

  const nullProtoEmpty = Object.create(null);

  checkStats(
    worktreeStats([{}, nullProtoEmpty, nullProtoWithFlags]),
    3,
    1,
    0,
    0,
    1,
  );
});

test('ignores inherited true properties and counts only own properties', () => {
  const proto = {
    detached: true,
    locked: true,
    prunable: true,
    bare: true,
  };

  const inheritedOnly = Object.create(proto);
  const partialOverride = Object.assign(Object.create(proto), {
    detached: true,
    locked: false,
    prunable: 'true',
  });

  class WorktreeRow {}
  WorktreeRow.prototype.detached = true;
  WorktreeRow.prototype.bare = true;
  const instance = new WorktreeRow();
  instance.locked = true;

  checkStats(worktreeStats([inheritedOnly]), 1, 0, 0, 0, 0);
  checkStats(worktreeStats([inheritedOnly, partialOverride, instance]), 3, 1, 1, 0, 0);
});

test('throws TypeError for non-array inputs', () => {
  assert.throws(() => worktreeStats(), TypeError);

  const invalidInputs = [
    undefined,
    null,
    {},
    { length: 0 },
    { 0: { detached: true }, length: 1 },
    '',
    '[]',
    0,
    42,
    NaN,
    true,
    false,
    1n,
    Symbol('rows'),
    () => [],
    new Set(),
    new Map(),
    new Uint8Array(0),
  ];

  for (const input of invalidInputs) {
    assert.throws(() => worktreeStats(input), TypeError);
  }
});

test('throws TypeError for arrays containing invalid entries', () => {
  const invalidEntries = [
    null,
    undefined,
    0,
    1,
    NaN,
    '',
    'worktree',
    true,
    false,
    [],
    [{ detached: true }],
    () => ({ detached: true }),
    Symbol('row'),
    1n,
  ];

  for (const entry of invalidEntries) {
    assert.throws(() => worktreeStats([entry]), TypeError);
    assert.throws(
      () => worktreeStats([{ detached: true }, { bare: true }, entry]),
      TypeError,
    );
  }
});

test('throws TypeError for sparse arrays and holes', () => {
  assert.throws(() => worktreeStats(new Array(1)), TypeError);
  assert.throws(() => worktreeStats(new Array(3)), TypeError);
  assert.throws(() => worktreeStats([,]), TypeError);
  assert.throws(() => worktreeStats([{ detached: true }, , { bare: true }]), TypeError);

  const deletedSlot = [{ detached: true }, { locked: true }];
  delete deletedSlot[1];
  assert.throws(() => worktreeStats(deletedSlot), TypeError);

  const sparseWithProtoIndex = new Array(1);
  const arrayProtoWithIndex = Object.create(Array.prototype);
  arrayProtoWithIndex[0] = { detached: true };
  Object.setPrototypeOf(sparseWithProtoIndex, arrayProtoWithIndex);
  assert.throws(() => worktreeStats(sparseWithProtoIndex), TypeError);
});

test('does not mutate input array or row objects', () => {
  const row1 = Object.freeze({ path: '/wt/a', detached: true, locked: false });
  const row2 = Object.freeze({ path: '/wt/b', prunable: true, bare: true });
  const row3 = Object.freeze(Object.assign(Object.create(null), { locked: true }));
  const rows = Object.freeze([row1, row2, row3]);

  const first = worktreeStats(rows);
  const second = worktreeStats(rows);

  checkStats(first, 3, 1, 1, 1, 1);
  checkStats(second, 3, 1, 1, 1, 1);
  assert.notEqual(first, second);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[0], { path: '/wt/a', detached: true, locked: false });
  assert.deepEqual(rows[1], { path: '/wt/b', prunable: true, bare: true });
  assert.equal(rows[2].locked, true);
  assert.equal(Object.getPrototypeOf(rows[2]), null);
});
