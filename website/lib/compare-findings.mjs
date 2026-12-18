// KiCad Happy 3.0.2 can assign the same base ID to many components,
// appending #N in report order. A new row can shift every later ID. Match
// the subject of a rule first, using IDs only to break ties within it.
const perScope = new Set(['DFM-001', 'FD-001', 'OR-001']); // fabrication parameter or copper side
const perProject = new Set(['SS-001', 'DS-002', 'TE-001']); // BOM, datasheets, test coverage
const perNet = new Set(['RT-001', 'CC-002', 'CC-DET', 'TS-DET']);
const perPart = new Set(['PM-001', 'PM-002', 'TV-001']); // overlap pair, placement, thermal pad

const sorted = items => [...new Set(items.map(item => JSON.stringify(item)))].sort();

function subject({ source, rule, scope, targets = [], title = '', id }) {
  const key = (...parts) => JSON.stringify([source, rule, ...parts]);
  if (perScope.has(rule) && scope) return key('scope', scope);
  if (perProject.has(rule)) return key('project');

  // Cross-probes can move or disappear independently of the finding.
  // Use the originating design and ignore coordinates and target order.
  const own = targets.filter(t => t.view === source);
  const locations = own.length ? own : targets;
  const parts = sorted(locations.filter(t => t.ref).map(t => [t.ref, t.number, t.instanceId]));

  // These rules include changing measurements in their summaries. A new
  // distance, width or via count doesn't resolve a still-present condition.
  if (perPart.has(rule) && parts.length) return key('part', parts);

  // Generated schematic net numbers drift. Only ignore them for a known
  // component, preserving named signals, numbered pins and sheet instances.
  const clean = value => parts.length ? value.replace(/\b__unnamed_\d+\b/g, '__unnamed') : value;
  const nets = sorted(locations.filter(t => t.net).map(t => [clean(t.net), t.instanceId || t.file]));
  if (perNet.has(rule) && nets.length) return key('net', nets);
  if (parts.length || nets.length) return key('location', parts, nets, clean(title));
  return key('other', id, title);
}

export function matchRows(current, previous, identify, tieBreaker) {
  const now = current.map(identify);
  const before = previous.map(identify);
  const added = new Set(now.keys());
  const removed = new Set(before.keys());

  // Reserve exact matches before consuming any surplus duplicate by
  // subject. Each normalized finding can match at most one previous row.
  for (const exact of [true, false]) {
    const key = (subject, row) => exact ? JSON.stringify([subject, tieBreaker(row)]) : subject;
    const available = new Map();
    for (const i of removed) {
      const k = key(before[i], previous[i]);
      if (!available.has(k)) available.set(k, []);
      available.get(k).push(i);
    }
    for (const i of added) {
      const prior = available.get(key(now[i], current[i]))?.pop();
      if (prior === undefined) continue;
      removed.delete(prior);
      added.delete(i);
    }
  }

  return { added, removed };
}

export function compareFindings(current, previous) {
  const { added, removed } = matchRows(current.findings, previous.findings, subject, item => item.id);
  return {
    findings: current.findings.map((item, i) => ({ ...item, change: added.has(i) ? 'new' : 'unchanged' })),
    comparison: {
      sha: previous.sha,
      when: previous.when,
      newCount: added.size,
      unchangedCount: current.findings.length - added.size,
      resolvedCount: removed.size,
      resolved: previous.findings.filter((_, i) => removed.has(i)),
    },
  };
}
