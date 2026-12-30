// Read only the leading {"files":{...}} delivery envelope. The last string may
// end mid-escape or mid-character. Its prefix is a hint for the next worker,
// never a delivery, a log message or a reason to write to a checkout.
export function sourceDraft(text, paths) {
  if (text.length > 64000) return {};
  const start = /^\s*(?:```(?:json)?\s*)?\{\s*"files"\s*:\s*\{\s*/.exec(text);
  if (!start) return {};
  const entries = new Map();
  // Sticky matches keep us inside this object. Only complete JSON escapes
  // are decoded. An unfinished backslash or Unicode escape is left behind.
  const key = /"([a-zA-Z0-9_./-]{1,180})"\s*:\s*"/y;
  const content = /(?:[^"\\\x00-\x1f]|\\(?:["\\/bfnrt]|u[\da-fA-F]{4}))*/y;
  const end = /"|(?:\\(?:u[\da-fA-F]{0,3})?)?$/y;
  const comma = /\s*,\s*/y;
  key.lastIndex = start[0].length;
  for (;;) {
    const match = key.exec(text);
    if (!match) break;
    const [,path] = match;
    content.lastIndex = key.lastIndex;
    const [raw] = content.exec(text);
    end.lastIndex = content.lastIndex;
    if (!end.test(text)) break;
    if (paths.includes(path)) {
      const value = JSON.parse('"' + raw + '"').replace(/[\ud800-\udbff]$/, '');
      if (value.trim() && value.length <= 32000 && !value.includes('\0')) entries.set(path, value);
    }
    comma.lastIndex = end.lastIndex;
    if (!comma.test(text)) break;
    key.lastIndex = comma.lastIndex;
  }
  return Object.fromEntries(entries);
}
