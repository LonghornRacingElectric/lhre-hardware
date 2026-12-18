import { matchRows } from './compare-findings.mjs';

const hasId = item => item.uuid && !/^[0-]+$/.test(item.uuid);

// A symbol on a repeated sheet can share its UUID with another instance.
// Keep the full sheet path and rule, and ignore movement and item order.
function identity({ type, issue }) {
  const key = (...parts) => JSON.stringify([type, issue.sheet, ...parts]);
  const items = issue.items || [];

  // KiCad can cite a different example alias or attached pin on successive
  // runs of the same ERC. Track the conflicting net or no-connect flag.
  if (type === 'multiple_net_names') {
    const net = issue.message?.match(/; (.+) will be used in the netlist$/);
    if (net) return key('net', net[1]);
  }
  if (type === 'no_connect_connected') {
    const flag = items.find(item => item.text === 'No Connect' && hasId(item));
    if (flag) return key('flag', flag.uuid);
  }

  // A ratsnest may use different tracks or pads as endpoints on identical
  // copper. Compare the number of missing connections per exact named net.
  if (type === 'unconnected_items' && items.length >= 2) {
    const nets = items.map(i => i.text?.match(/\[(.+)\]/)?.[1]);
    if (nets[0] && nets.every(net => net === nets[0])) return key('unrouted', nets[0]);
  }

  const ids = new Set(), descriptions = [];
  for (const item of items) {
    if (hasId(item)) ids.add(item.uuid);
    else descriptions.push(item.text);
  }
  return key([...ids].sort(), descriptions.sort(), ids.size ? null : issue.message);
}

function compareSection(current, previous, sha) {
  const rows = section => section.groups.flatMap(({ type, issues }) => issues.map(issue => ({ type, issue })));
  const now = rows(current);
  const { added, removed } = matchRows(now, rows(previous), identity, ({ type, issue }) =>
    type === 'unconnected_items' ? issue.items.map(i => i.uuid || i.text).sort() : issue.message);
  let next = 0, old = 0;
  const groups = current.groups.map(group => ({
    ...group,
    issues: group.issues.map(issue => ({ ...issue, change: added.has(next++) ? 'new' : 'unchanged' })),
  }));
  const resolved = previous.groups.map(group => ({
    ...group,
    issues: group.issues.filter(() => removed.has(old++)),
  })).filter(group => group.issues.length);
  const comparison = { sha, newCount: added.size, unchangedCount: now.length - added.size,
    resolvedCount: removed.size, resolved };
  return { ...current, groups, comparison };
}

export function compareNative(current, previous) {
  if (!previous || previous.kind !== current.kind) return current;
  const report = compareSection(current, previous, previous.sha);
  if (current.parity && previous.parity) {
    report.parity = compareSection(current.parity, previous.parity, previous.sha);
  }
  return report;
}
