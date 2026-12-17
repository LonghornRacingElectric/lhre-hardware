// Compare electrical pads by designator and pin ID, never by position or net code.
// A connector may have multiple pieces of copper for a single named pin.
const order = new Intl.Collator('en', { numeric: true }).compare;

function connectors(board) {
  const parts = new Map();
  for (const { ref, pads, value } of board?.footprints ?? []) {
    if (!/^(J|P|X)\d+$/i.test(ref)) continue;
    const pins = new Map();
    for (const { number, net } of pads) {
      if (!number) continue; // Unnumbered mechanical holes.
      if (!pins.has(number)) pins.set(number, new Set());
      pins.get(number).add(net || '');
    }
    if (pins.size) parts.set(ref, { value, pins });
  }
  return parts;
}

function assignment(part, number) {
  const nets = part?.pins.get(number);
  return nets ? [...nets].sort(order).join(' / ') : null;
}

export function compareConnectors(board, baseline) {
  const current = connectors(board);
  const previous = connectors(baseline);
  const comparable = Boolean(board?.footprints.length && baseline?.footprints.length);
  const refs = new Set([...current.keys(), ...(comparable ? previous.keys() : [])]);
  const parts = [];
  for (const ref of refs) {
    const from = previous.get(ref);
    const to = current.get(ref);
    const numbers = new Set([...(to?.pins.keys() ?? []), ...(from?.pins.keys() ?? [])]);
    const pins = [...numbers].sort(order).map(number => {
      const before = assignment(from, number);
      const after = assignment(to, number);
      return { number, before, after, changed: comparable && before !== after };
    });
    parts.push({ ref, value: (to ?? from).value, pins, changed: pins.filter(pin => pin.changed).length });
  }
  parts.sort((a, b) => b.changed - a.changed || order(a.ref, b.ref));
  return { parts, comparable, changed: parts.reduce((n, part) => n + part.changed, 0) };
}
