const HEADER = 'path\tbranch\thead\tdetached\tlocked\tprunable\tbare';

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function textField(value) {
  return typeof value === 'string' ? value.replace(/[\t\r\n]/g, ' ') : '';
}

function booleanField(value) {
  return value === true ? '1' : '0';
}

export function worktreeTsv(rows) {
  const source = Array.isArray(rows) ? rows : [];
  const lines = [HEADER];

  for (let i = 0; i < source.length; i += 1) {
    const value = source[i];
    const row = isRecord(value) ? value : {};
    lines.push([
      textField(row.path),
      textField(row.branch),
      textField(row.head),
      booleanField(row.detached),
      booleanField(row.locked),
      booleanField(row.prunable),
      booleanField(row.bare),
    ].join('\t'));
  }

  return lines.join('\n') + '\n';
}
