/**
 * Parse JSON that may be cut off part-way, as it arrives while a model is writing it.
 * Returns the object built so far, or null when nothing usable has arrived yet.
 * Open strings, arrays and objects are closed, and a half-written key or value at the end is dropped.
 */
export function parsePartialJson(text) {
  const src = String(text ?? '').trim();
  if (!src) return null;
  try { return JSON.parse(src); } catch { /* it is incomplete: close it below */ }

  // Rules that remove the unfinished tail, one at a time, from the most to the least specific.
  const trims = [
    (s) => s.replace(/,\s*$/, ''), // a trailing comma
    (s) => s.replace(/,?\s*"(?:[^"\\]|\\.)*"\s*:\s*$/, ''), // a key waiting for its value
    (s) => s.replace(/:\s*[A-Za-z]*$/, ''), // a half-written true / false / null
    (s) => s.replace(/,?\s*"(?:[^"\\]|\\.)*$/, ''), // a key cut off in the middle
  ];

  const attempt = (body) => {
    // Find what is still open at the end of `body`.
    const stack = [];
    let inString = false;
    let escaped = false;
    for (const ch of body) {
      if (inString) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === '"') inString = false;
      } else if (ch === '"') inString = true;
      else if (ch === '{' || ch === '[') stack.push(ch === '{' ? '}' : ']');
      else if (ch === '}' || ch === ']') stack.pop();
    }
    const dangling = inString && escaped ? body.slice(0, -1) : body; // a lone backslash cannot be completed
    try { return JSON.parse(dangling + (inString ? '"' : '') + stack.reverse().join('')); } catch { return undefined; }
  };

  let body = src;
  for (let i = 0; i < 8; i += 1) {
    const parsed = attempt(body);
    if (parsed !== undefined) return parsed;
    const next = trims.map((t) => t(body)).find((s) => s !== body);
    if (next === undefined) return null;
    body = next;
  }
  return null;
}
