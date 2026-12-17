// KiCad stores numbers, identifiers and quoted strings as atoms. Keep them
// as strings until we know whether e.g. "01" is a pin number or coordinate.
export function parse(text) {
  const token = /\s+|[()]|"(?:[^"\\]|\\[\s\S])*"|[^\s()"]+/gy;
  const escapes = { n: '\n', t: '\t', r: '\r', '"': '"', '\\': '\\' };
  const roots = [];
  const stack = [roots];
  let pos = 0;
  while (pos < text.length) {
    const match = token.exec(text);
    if (!match) throw new SyntaxError('Invalid KiCad string at ' + pos);
    pos = token.lastIndex;
    const raw = match[0];
    if (raw === '(') {
      const node = [];
      stack.at(-1).push(node);
      stack.push(node);
    } else if (raw === ')') {
      if (stack.length < 2) throw new SyntaxError('Unexpected ) at ' + pos);
      stack.pop();
    } else if (raw[0] === '"') {
      const s = raw.slice(1, -1);
      stack.at(-1).push(s.includes('\\') ? s.replace(/\\(.)/gs, (m, c) => escapes[c] ?? m) : s);
    } else if (!/\s/.test(raw[0])) {
      stack.at(-1).push(raw);
    }
  }
  if (stack.length !== 1 || roots.length !== 1 || !Array.isArray(roots[0])) {
    throw new SyntaxError('Expected one complete KiCad expression');
  }
  return roots[0];
}

export function child(node, key) {
  return node?.find(item => Array.isArray(item) && item[0] === key);
}

export function children(node, key) {
  return node?.filter(item => Array.isArray(item) && item[0] === key) ?? [];
}

export function value(node, key, fallback = '') {
  return child(node, key)?.[1] ?? fallback;
}
