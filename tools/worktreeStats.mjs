const hasOwn = Object.prototype.hasOwnProperty;

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function worktreeStats(rows) {
  if (!Array.isArray(rows)) {
    throw new TypeError('rows must be an array');
  }

  const total = rows.length;
  for (let i = 0; i < total; i += 1) {
    if (!hasOwn.call(rows, i) || !isRecord(rows[i])) {
      throw new TypeError('Each row must be a non-null, non-array object');
    }
  }

  let detached = 0;
  let locked = 0;
  let prunable = 0;
  let bare = 0;

  for (let i = 0; i < total; i += 1) {
    const row = rows[i];
    if (hasOwn.call(row, 'detached') && row.detached === true) {
      detached += 1;
    }
    if (hasOwn.call(row, 'locked') && row.locked === true) {
      locked += 1;
    }
    if (hasOwn.call(row, 'prunable') && row.prunable === true) {
      prunable += 1;
    }
    if (hasOwn.call(row, 'bare') && row.bare === true) {
      bare += 1;
    }
  }

  return {
    total,
    detached,
    locked,
    prunable,
    bare,
  };
}
