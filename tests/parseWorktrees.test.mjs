import test from 'node:test';
import assert from 'node:assert/strict';
import { parseWorktrees } from '../tools/parseWorktrees.mjs';

test('returns empty array for empty and delimiter-only inputs', () => {
  assert.deepEqual(parseWorktrees(''), []);
  assert.deepEqual(parseWorktrees('\0'), []);
  assert.deepEqual(parseWorktrees('\0\0\0'), []);
  assert.deepEqual(parseWorktrees(undefined), []);
  assert.deepEqual(parseWorktrees(null), []);
});

test('parses multiple worktree groups separated by empty NUL fields', () => {
  const input = [
    'worktree /repo/main',
    'HEAD 1111111111111111111111111111111111111111',
    'branch refs/heads/main',
    '',
    'worktree /repo/feature',
    'HEAD 2222222222222222222222222222222222222222',
    'branch refs/heads/feat/login',
    'locked',
    '',
    'worktree /repo/detached',
    'HEAD 3333333333333333333333333333333333333333',
    'detached',
    'prunable gitdir file points to non-existent location',
    '',
    'worktree /repo/bare.git',
    'bare',
    '',
    '',
  ].join('\0');

  assert.deepEqual(parseWorktrees(input), [
    {
      path: '/repo/main',
      head: '1111111111111111111111111111111111111111',
      branch: 'main',
      detached: false,
      locked: false,
      prunable: false,
      bare: false,
    },
    {
      path: '/repo/feature',
      head: '2222222222222222222222222222222222222222',
      branch: 'feat/login',
      detached: false,
      locked: true,
      prunable: false,
      bare: false,
    },
    {
      path: '/repo/detached',
      head: '3333333333333333333333333333333333333333',
      branch: '',
      detached: true,
      locked: false,
      prunable: true,
      bare: false,
    },
    {
      path: '/repo/bare.git',
      head: '',
      branch: '',
      detached: false,
      locked: false,
      prunable: false,
      bare: true,
    },
  ]);
});

test('handles missing trailing NUL separators and extra empty separators', () => {
  const noTrailingNul = [
    'worktree /repo/one',
    'HEAD aaaa',
    'branch refs/heads/one',
    '',
    'worktree /repo/two',
    'HEAD bbbb',
    'detached',
  ].join('\0');

  assert.deepEqual(parseWorktrees(noTrailingNul), [
    {
      path: '/repo/one',
      head: 'aaaa',
      branch: 'one',
      detached: false,
      locked: false,
      prunable: false,
      bare: false,
    },
    {
      path: '/repo/two',
      head: 'bbbb',
      branch: '',
      detached: true,
      locked: false,
      prunable: false,
      bare: false,
    },
  ]);

  const singleTrailingNul =
    'worktree /repo/single\0HEAD cccc\0branch refs/heads/dev\0';

  assert.deepEqual(parseWorktrees(singleTrailingNul), [
    {
      path: '/repo/single',
      head: 'cccc',
      branch: 'dev',
      detached: false,
      locked: false,
      prunable: false,
      bare: false,
    },
  ]);

  const extraSeparators =
    '\0\0worktree /repo/first\0HEAD dddd\0\0\0worktree /repo/second\0HEAD eeee';

  assert.deepEqual(parseWorktrees(extraSeparators), [
    {
      path: '/repo/first',
      head: 'dddd',
      branch: '',
      detached: false,
      locked: false,
      prunable: false,
      bare: false,
    },
    {
      path: '/repo/second',
      head: 'eeee',
      branch: '',
      detached: false,
      locked: false,
      prunable: false,
      bare: false,
    },
  ]);
});

test('preserves leading and trailing spaces and newlines in path verbatim', () => {
  const spacedPath = '  /tmp/my repo/with spaces  ';
  const multilinePath = '\n /tmp/line1\nline2\r\n\ttrailing \n ';
  const input = [
    `worktree ${spacedPath}`,
    'HEAD 1234',
    'branch refs/heads/main',
    '',
    `worktree ${multilinePath}`,
    'HEAD 5678',
    'detached',
    '',
    '',
  ].join('\0');

  assert.deepEqual(parseWorktrees(input), [
    {
      path: spacedPath,
      head: '1234',
      branch: 'main',
      detached: false,
      locked: false,
      prunable: false,
      bare: false,
    },
    {
      path: multilinePath,
      head: '5678',
      branch: '',
      detached: true,
      locked: false,
      prunable: false,
      bare: false,
    },
  ]);
});

test('strips only a leading refs/heads/ prefix from branch', () => {
  const input = [
    'worktree /repo/standard',
    'branch refs/heads/main',
    '',
    'worktree /repo/nested-prefix',
    'branch refs/heads/topic/refs/heads/inner',
    '',
    'worktree /repo/tag-ref',
    'branch refs/tags/v1.0.0',
    '',
    'worktree /repo/remote-ref',
    'branch refs/remotes/origin/main',
    '',
    'worktree /repo/mid-prefix',
    'branch custom/refs/heads/not-stripped',
    '',
    'worktree /repo/empty-after-prefix',
    'branch refs/heads/',
    '',
    '',
  ].join('\0');

  assert.deepEqual(
    parseWorktrees(input).map((entry) => ({
      path: entry.path,
      branch: entry.branch,
    })),
    [
      { path: '/repo/standard', branch: 'main' },
      { path: '/repo/nested-prefix', branch: 'topic/refs/heads/inner' },
      { path: '/repo/tag-ref', branch: 'refs/tags/v1.0.0' },
      { path: '/repo/remote-ref', branch: 'refs/remotes/origin/main' },
      { path: '/repo/mid-prefix', branch: 'custom/refs/heads/not-stripped' },
      { path: '/repo/empty-after-prefix', branch: '' },
    ]
  );
});

test('handles boolean flags with and without reasons', () => {
  const input = [
    'worktree /repo/bare-flags',
    'HEAD a1',
    'detached',
    'locked',
    'prunable',
    'bare',
    '',
    'worktree /repo/flags-with-reasons',
    'HEAD b2',
    'locked reason with spaces\nand a second line',
    'prunable gitdir file points to non-existent location',
    '',
    'worktree /repo/empty-reasons',
    'HEAD c3',
    'locked ',
    'prunable ',
    '',
    'worktree /repo/non-matching-prefixes',
    'HEAD d4',
    'lockedby someone',
    'prunable_extra',
    'detached reason',
    'bare reason',
    '',
    '',
  ].join('\0');

  assert.deepEqual(parseWorktrees(input), [
    {
      path: '/repo/bare-flags',
      head: 'a1',
      branch: '',
      detached: true,
      locked: true,
      prunable: true,
      bare: true,
    },
    {
      path: '/repo/flags-with-reasons',
      head: 'b2',
      branch: '',
      detached: false,
      locked: true,
      prunable: true,
      bare: false,
    },
    {
      path: '/repo/empty-reasons',
      head: 'c3',
      branch: '',
      detached: false,
      locked: true,
      prunable: true,
      bare: false,
    },
    {
      path: '/repo/non-matching-prefixes',
      head: 'd4',
      branch: '',
      detached: false,
      locked: false,
      prunable: false,
      bare: false,
    },
  ]);
});

test('skips unknown fields before, inside, and outside worktree groups', () => {
  const input = [
    'orphan-before-first value',
    'HEAD ignored-head',
    '',
    'unknown-only-group',
    'branch refs/heads/ignored',
    '',
    'worktree /repo/with-unknowns',
    'future-flag',
    'HEAD 9999',
    'unknown-key some value\nwith newline',
    'branch refs/heads/release',
    'locked',
    'another-unknown 123',
    '',
    '',
  ].join('\0');

  assert.deepEqual(parseWorktrees(input), [
    {
      path: '/repo/with-unknowns',
      head: '9999',
      branch: 'release',
      detached: false,
      locked: true,
      prunable: false,
      bare: false,
    },
  ]);
});

test('defaults missing HEAD and branch to empty strings and flags to false', () => {
  const input = [
    'worktree /repo/only-path',
    '',
    'worktree /repo/no-branch',
    'HEAD deadbeef',
    '',
    'worktree /repo/no-head',
    'branch refs/heads/orphan-branch',
    '',
    '',
  ].join('\0');

  assert.deepEqual(parseWorktrees(input), [
    {
      path: '/repo/only-path',
      head: '',
      branch: '',
      detached: false,
      locked: false,
      prunable: false,
      bare: false,
    },
    {
      path: '/repo/no-branch',
      head: 'deadbeef',
      branch: '',
      detached: false,
      locked: false,
      prunable: false,
      bare: false,
    },
    {
      path: '/repo/no-head',
      head: '',
      branch: 'orphan-branch',
      detached: false,
      locked: false,
      prunable: false,
      bare: false,
    },
  ]);
});

test('is pure and returns fresh objects on repeated calls', () => {
  const input = 'worktree /repo/pure\0HEAD abcdef\0branch refs/heads/main\0\0';
  const first = parseWorktrees(input);
  first[0].path = '/mutated';
  first[0].locked = true;
  first.push({
    path: '/extra',
    head: '',
    branch: '',
    detached: false,
    locked: false,
    prunable: false,
    bare: false,
  });

  const second = parseWorktrees(input);
  assert.deepEqual(second, [
    {
      path: '/repo/pure',
      head: 'abcdef',
      branch: 'main',
      detached: false,
      locked: false,
      prunable: false,
      bare: false,
    },
  ]);
});
