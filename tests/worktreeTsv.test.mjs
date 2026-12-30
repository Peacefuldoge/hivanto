import test from 'node:test';
import assert from 'node:assert/strict';
import { worktreeTsv } from '../tools/worktreeTsv.mjs';

const COLUMNS = ['path', 'branch', 'head', 'detached', 'locked', 'prunable', 'bare'];
const HEADER = 'path\tbranch\thead\tdetached\tlocked\tprunable\tbare';
const HEADER_LINE = HEADER + '\n';
const EMPTY_ROW = '\t\t\t0\t0\t0\t0';

function assertTsv(output, expectedRows) {
  assert.equal(typeof output, 'string');
  const expected = [HEADER, ...expectedRows].join('\n') + '\n';
  assert.equal(output, expected);
  assert.ok(output.startsWith(HEADER_LINE), 'output must start with exact header and LF');
  assert.ok(output.endsWith('\n'), 'last line must end with LF');
  const lines = output.split('\n');
  assert.equal(lines[lines.length - 1], '');
  assert.equal(lines.length, expectedRows.length + 2);
  for (let i = 0; i < expectedRows.length; i += 1) {
    assert.equal(lines[i + 1], expectedRows[i]);
  }
}

test('header has exact column names and order and every line ends with LF', () => {
  const output = worktreeTsv([]);
  assert.equal(output, HEADER_LINE);
  assert.equal(output.endsWith('\n'), true);
  assert.equal(output.split('\n').length, 2);
  assert.deepEqual(output.split('\n')[0].split('\t'), COLUMNS);

  const row = {
    path: '/repo/worktree',
    branch: 'feature/tsv',
    head: '0123456789abcdef',
    detached: false,
    locked: true,
    prunable: false,
    bare: true,
  };
  const withRow = worktreeTsv([row]);
  assertTsv(withRow, ['/repo/worktree\tfeature/tsv\t0123456789abcdef\t0\t1\t0\t1']);
  assert.equal(withRow.endsWith('\n'), true);
  assert.equal(withRow.endsWith('\r\n'), false);
  const lines = withRow.split('\n');
  assert.equal(lines.length, 3);
  assert.equal(lines[0], HEADER);
  assert.equal(lines[2], '');
});

test('empty and non-array inputs produce only the header line', () => {
  const nonArrays = [
    undefined,
    null,
    {},
    { 0: { path: '/not-array' }, length: 1 },
    'rows',
    new String('rows'),
    0,
    42,
    true,
    false,
    () => [],
    new Set([{ path: '/set' }]),
  ];
  assert.equal(worktreeTsv(), HEADER_LINE);
  for (const input of nonArrays) {
    assert.equal(worktreeTsv(input), HEADER_LINE);
  }
  assertTsv(worktreeTsv([]), []);
});

test('single and multiple valid rows format with exact columns and LF endings', () => {
  const rows = [
    {
      path: '/home/dev/project',
      branch: 'main',
      head: 'abc123def456',
      detached: false,
      locked: false,
      prunable: false,
      bare: false,
    },
    {
      path: '/home/dev/work tree',
      branch: 'feature/support-tsv',
      head: 'fedcba987654',
      detached: true,
      locked: true,
      prunable: true,
      bare: true,
    },
    {
      path: 'C:/repos/windows path',
      branch: 'release/v1.2.3',
      head: '00112233445566778899aabbccddeeff00112233',
      detached: false,
      locked: true,
      prunable: false,
      bare: true,
    },
  ];
  assertTsv(worktreeTsv([rows[0]]), ['/home/dev/project\tmain\tabc123def456\t0\t0\t0\t0']);
  assertTsv(worktreeTsv(rows), [
    '/home/dev/project\tmain\tabc123def456\t0\t0\t0\t0',
    '/home/dev/work tree\tfeature/support-tsv\tfedcba987654\t1\t1\t1\t1',
    'C:/repos/windows path\trelease/v1.2.3\t00112233445566778899aabbccddeeff00112233\t0\t1\t0\t1',
  ]);
  const output = worktreeTsv(rows);
  assert.equal(output.split('\n').length, rows.length + 2);
  assert.ok(output.endsWith('\n'));
});

test('tab, CR, LF, and CRLF in text fields each become a single space', () => {
  const replacements = [
    ['tab', '\t', ' '],
    ['carriage return', '\r', ' '],
    ['line feed', '\n', ' '],
    ['CRLF', '\r\n', '  '],
  ];
  for (const [label, raw, expected] of replacements) {
    const row = {
      path: 'path/' + raw + 'value',
      branch: 'branch/' + raw + 'value',
      head: 'head/' + raw + 'value',
      detached: false,
      locked: false,
      prunable: false,
      bare: false,
    };
    const expectedColumns = [
      'path/' + expected + 'value',
      'branch/' + expected + 'value',
      'head/' + expected + 'value',
      '0',
      '0',
      '0',
      '0',
    ];
    const output = worktreeTsv([row]);
    assertTsv(output, [expectedColumns.join('\t')]);
    assert.equal(output.includes('\r'), false, label + ' must not leave a CR');
  }

  const row = {
    path: 'a\tb\rc\nd\r\ne',
    branch: '\t\r\n',
    head: 'x\r\r\n\ny',
    detached: true,
    locked: false,
    prunable: true,
    bare: false,
  };
  const expectedColumns = [
    'a b c d  e',
    '   ',
    'x    y',
    '1',
    '0',
    '1',
    '0',
  ];
  assertTsv(worktreeTsv([row]), [expectedColumns.join('\t')]);
});

test('missing or non-string text fields render as empty strings', () => {
  const invalidValues = [
    undefined,
    null,
    0,
    42,
    NaN,
    Infinity,
    true,
    false,
    {},
    { toString: () => 'coerced' },
    ['path'],
    new String('path'),
    () => 'path',
    1n,
    Symbol('path'),
  ];
  const fields = ['path', 'branch', 'head'];
  const base = {
    path: '/valid/path',
    branch: 'valid-branch',
    head: 'valid-head',
    detached: true,
    locked: false,
    prunable: true,
    bare: false,
  };
  for (const field of fields) {
    for (const value of invalidValues) {
      const row = { ...base, [field]: value };
      const expected = { ...base, [field]: '' };
      assertTsv(worktreeTsv([row]), [[
        expected.path,
        expected.branch,
        expected.head,
        '1',
        '0',
        '1',
        '0',
      ].join('\t')]);
    }
    const row = { ...base };
    delete row[field];
    const expected = { ...base, [field]: '' };
    assertTsv(worktreeTsv([row]), [[
      expected.path,
      expected.branch,
      expected.head,
      '1',
      '0',
      '1',
      '0',
    ].join('\t')]);
  }
  const entirelyMissing = { detached: false, locked: true, prunable: false, bare: false };
  assertTsv(worktreeTsv([entirelyMissing]), ['\t\t\t0\t1\t0\t0']);
});

test('boolean columns use strict true comparison and emit only 0 or 1', () => {
  const flags = ['detached', 'locked', 'prunable', 'bare'];
  const nonTrueValues = [
    false,
    0,
    1,
    -1,
    NaN,
    '',
    'true',
    '1',
    'false',
    {},
    [],
    [true],
    () => true,
    null,
    undefined,
    new Boolean(true),
    1n,
    Symbol('true'),
  ];
  const base = {
    path: '/repo',
    branch: 'main',
    head: 'abc123',
    detached: false,
    locked: false,
    prunable: false,
    bare: false,
  };
  for (const flag of flags) {
    const trueRow = { ...base, [flag]: true };
    const expectedTrue = flags.map((name) => (name === flag ? '1' : '0')).join('\t');
    assertTsv(worktreeTsv([trueRow]), [
      ['/repo', 'main', 'abc123', expectedTrue].join('\t'),
    ]);
    for (const value of nonTrueValues) {
      const row = { ...base, [flag]: value };
      assertTsv(worktreeTsv([row]), [
        ['/repo', 'main', 'abc123', '0\t0\t0\t0'].join('\t'),
      ]);
    }
    const omittedRow = { ...base };
    delete omittedRow[flag];
    assertTsv(worktreeTsv([omittedRow]), [
      ['/repo', 'main', 'abc123', '0\t0\t0\t0'].join('\t'),
    ]);
  }

  assertTsv(worktreeTsv([{ ...base, detached: true, locked: true, prunable: true, bare: true }]), [
    ['/repo', 'main', 'abc123', '1\t1\t1\t1'].join('\t'),
  ]);
  assertTsv(worktreeTsv([
    { ...base, detached: true, locked: false, prunable: true, bare: false },
    { ...base, detached: false, locked: true, prunable: false, bare: true },
  ]), [
    ['/repo', 'main', 'abc123', '1\t0\t1\t0'].join('\t'),
    ['/repo', 'main', 'abc123', '0\t1\t0\t1'].join('\t'),
  ]);
});

test('null and non-object entries inside rows produce empty data rows in place', () => {
  const valid = {
    path: '/repo/one',
    branch: 'main',
    head: 'abc123',
    detached: true,
    locked: false,
    prunable: true,
    bare: false,
  };
  const invalidEntries = [
    null,
    undefined,
    0,
    42,
    'text',
    true,
    false,
    [],
    ['/repo/array'],
    () => {},
    1n,
    Symbol('entry'),
    new String('text'),
  ];
  const output = worktreeTsv(invalidEntries);
  assertTsv(output, invalidEntries.map(() => EMPTY_ROW));
  assert.equal(output.split('\n').length, invalidEntries.length + 2);

  const mixedOutput = worktreeTsv([null, valid, 42, ['/ignored'], 'ignored', undefined]);
  assertTsv(mixedOutput, [
    EMPTY_ROW,
    '/repo/one\tmain\tabc123\t1\t0\t1\t0',
    EMPTY_ROW,
    EMPTY_ROW,
    EMPTY_ROW,
    EMPTY_ROW,
  ]);
});

test('does not mutate the input array or row objects', () => {
  const first = {
    path: '/repo/one',
    branch: 'main\tbranch',
    head: 'abc\r\n123',
    detached: true,
    locked: false,
    prunable: true,
    bare: false,
  };
  const second = {
    path: '/repo/two',
    branch: null,
    head: 42,
    detached: false,
    locked: true,
    prunable: false,
    bare: true,
  };
  const rows = [first, second];
  const snapshots = rows.map((row) => ({ ...row }));
  const keysBefore = rows.map((row) => Object.keys(row));
  const firstRef = rows[0];
  const secondRef = rows[1];
  Object.freeze(first);
  Object.freeze(second);
  Object.freeze(rows);

  const expectedRows = [
    ['/repo/one', 'main branch', 'abc' + '  ' + '123', '1', '0', '1', '0'].join('\t'),
    ['/repo/two', '', '', '0', '1', '0', '1'].join('\t'),
  ];
  assertTsv(worktreeTsv(rows), expectedRows);
  assert.equal(rows.length, 2);
  assert.equal(rows[0], firstRef);
  assert.equal(rows[1], secondRef);
  assert.deepEqual(rows, snapshots);
  assert.deepEqual(rows.map((row) => Object.keys(row)), keysBefore);
  assert.equal(rows[0].path, '/repo/one');
  assert.equal(rows[0].branch, 'main\tbranch');
  assert.equal(rows[0].head, 'abc\r\n123');
  assert.equal(rows[1].branch, null);
  assert.equal(rows[1].head, 42);
  assertTsv(worktreeTsv(rows), expectedRows);
});
