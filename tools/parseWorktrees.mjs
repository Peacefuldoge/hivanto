export function parseWorktrees(text) {
  const source = typeof text === 'string' ? text : '';
  if (source.length === 0) {
    return [];
  }

  const fields = source.split('\0');
  const worktrees = [];
  let current = null;

  const flush = () => {
    if (current !== null) {
      worktrees.push(current);
      current = null;
    }
  };

  for (let i = 0; i < fields.length; i += 1) {
    const field = fields[i];

    if (field.length === 0) {
      flush();
      continue;
    }

    if (field.startsWith('worktree ')) {
      flush();
      current = {
        path: field.slice('worktree '.length),
        head: '',
        branch: '',
        detached: false,
        locked: false,
        prunable: false,
        bare: false,
      };
      continue;
    }

    if (current === null) {
      continue;
    }

    if (field.startsWith('HEAD ')) {
      current.head = field.slice('HEAD '.length);
    } else if (field.startsWith('branch ')) {
      const ref = field.slice('branch '.length);
      current.branch = ref.startsWith('refs/heads/')
        ? ref.slice('refs/heads/'.length)
        : ref;
    } else if (field === 'detached') {
      current.detached = true;
    } else if (field === 'bare') {
      current.bare = true;
    } else if (field === 'locked' || field.startsWith('locked ')) {
      current.locked = true;
    } else if (field === 'prunable' || field.startsWith('prunable ')) {
      current.prunable = true;
    }
  }

  flush();

  return worktrees;
}
