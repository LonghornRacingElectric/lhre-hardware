import { createHash } from 'node:crypto';
import { posix as path } from 'node:path';

const list = value => Array.isArray(value) ? value : [];
const text = value => typeof value === 'string' ? value.trim() : '';
const point = p => Number.isFinite(p?.x) && Number.isFinite(p?.y);

// A rule or summary alone cannot identify a finding.
// Compare all fields, preserving array order and ignoring object key order.
function identity(source, finding) {
  const json = JSON.stringify([source, finding], (_, value) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.keys(value).sort().map(k => [k, value[k]])) : value);
  return createHash('sha256').update(json).digest('hex').slice(0, 24);
}

function add(map, key, value) {
  if (!key) return;
  if (!map.has(key)) map.set(key, []);
  map.get(key).push(value);
}

// Walk the active hierarchy. Saved symbol references can belong to a different
// instance of a reused page, or to a sheet no longer in the project.
function designIndex(layout, sheets) {
  const parts = new Map(), labels = new Map(), nets = new Set();
  for (const fp of list(layout?.footprints)) {
    add(parts, fp.ref, { view: 'pcb', pins: list(fp.pads), part: fp });
    for (const pad of list(fp.pads)) if (pad.net) nets.add(pad.net);
  }
  for (const items of [layout?.tracks, layout?.zones, layout?.vias]) {
    for (const item of list(items)) if (item.net) nets.add(item.net);
  }
  const files = Object.keys(sheets);
  const names = new Map(), uses = new Map();
  const stack = new Set();
  function visit(file, scope, ids, id) {
    if (!file || stack.has(file)) return;
    stack.add(file);
    uses.set(file, (uses.get(file) || 0) + 1);
    const sheet = sheets[file];
    for (const part of list(sheet.symbols)) {
      const instanceId = id || Object.keys(part.instances || {}).find(k => part.instances[k] === part.ref);
      if (id && Object.keys(part.instances || {}).length && !part.instances[id]) continue;
      const ref = part.instances?.[instanceId] || part.ref;
      add(parts, ref, { view: 'schematic', file, instanceId, part, pins: list(part.pins) });
    }
    for (const label of list(sheet.labels)) {
      if (!point(label) || !['label', 'global_label', 'hierarchical_label'].includes(label.type)) continue;
      const target = { view: 'schematic', file, instanceId: id, x: label.x, y: label.y,
        net: label.text, label: label.text + ' · ' + (scope.split('/').at(-2) || 'Top') };
      // The analyzer qualifies hierarchical names with sheet UUIDs. The PCB
      // qualifies local names with the sheet names shown in KiCad.
      if (label.type === 'global_label') add(labels, label.text, target);
      else {
        add(labels, ids + label.text, target);
        if (scope !== ids) add(labels, scope + label.text, target);
      }
    }
    for (const sub of list(sheet.sheets)) {
      const child = path.join(path.dirname(file), sub.file.replaceAll('\\', '/'));
      names.set(sub.id, sub.name);
      visit(files.find(f => f.toLowerCase() === child.toLowerCase()),
        scope + sub.name + '/', ids + sub.id + '/', sub.id);
    }
    stack.delete(file);
  }
  visit(files[0], '/', '/');
  return { parts, labels, nets, names, uses };
}

// Resolve a schematic net through the physical pins that actually participate
// in it. A shared suffix (notably GND, EN or Out) cannot establish a net match.
function matchingNet(name, data, index) {
  const observed = new Set();
  for (const pin of list(data?.pins)) {
    for (const part of index.parts.get(pin.component) || []) {
      if (part.view !== 'pcb') continue;
      for (const pad of part.pins) {
        if (pad.number === String(pin.pin_number) && pad.net) observed.add(pad.net);
      }
    }
  }
  if (observed.size) return observed.size === 1 ? [...observed][0] : '';
  return index.nets.has(name) ? name : '';
}

function pinReference(pin, singleRef, index, netPins) {
  if (typeof pin === 'string') {
    const match = /^([^\s.]+)\.([^\s.]+)(?: \(.+\))?$/.exec(pin);
    if (match) return { ref: match[1], number: match[2] };
    if (singleRef) return { ref: singleRef, number: pin };
    return;
  }
  if (!pin) return;
  const ref = pin.ref || pin.component || singleRef;
  if (!ref) return;
  const number = pin.pin_number ?? pin.pad;
  if (number != null) return { ref, number: String(number), position: pin.position };
  // Some schematic detectors use the pin's *name* (e.g. RXCAN).
  const name = String(pin.pin ?? pin.pin_name ?? '');
  if (!name) return;
  const matches = new Set(netPins.filter(p => p.component === ref && p.pin_name === name)
    .map(p => String(p.pin_number)));
  if (!matches.size) {
    for (const part of index.parts.get(ref) || []) {
      for (const p of part.pins) if (p.number === name || p.name === name) matches.add(p.number);
    }
  }
  if (matches.size === 1) return { ref, number: [...matches][0] };
}

function componentTargets(ref, requested, index, finding) {
  const result = [];
  for (const entry of index.parts.get(ref) || []) {
    const { view, file, instanceId, pins } = entry;
    const base = view === 'pcb' ? { view, ref } : { view, ref, file, instanceId };
    if (!requested.length) {
      result.push({ ...base, label: ref });
      continue;
    }
    for (const { number, position } of requested) {
      let matches = pins.filter(p => p.number === number);
      if (!matches.length) continue;
      // A thermal pad and several vias can carry the same number. Resolve
      // the reported physical pad using dimensions or position when present.
      if (view === 'pcb' && matches.length > 1) {
        if (position) matches = matches.filter(p => Math.hypot(p.x-position[0], p.y-position[1]) < 0.002);
        else if (finding.pad_size_mm) matches = matches.filter(p =>
          Math.abs(p.w-finding.pad_size_mm[0]) < 0.01 && Math.abs(p.h-finding.pad_size_mm[1]) < 0.01);
      }
      for (const pin of matches) {
        const label = ref + (view === 'pcb' ? ' · Pad ' : ' · Pin ') + number;
        const target = { ...base, number, label };
        if (view === 'pcb' && pin.net) target.net = pin.net;
        if (point(pin)) Object.assign(target, { x: pin.x, y: pin.y });
        result.push(target);
      }
    }
  }
  return result;
}

function resolve(f, source, index, schematic) {
  if (['DS-002', 'SS-001'].includes(f.rule_id)) return [];
  const refs = new Set([f.connector_ref, f.component, f.ref, f.reference, f.component_a, f.component_b,
    ...list(f.components), ...list(f.deviator_refs)].filter(ref => text(ref)));
  const singleRef = refs.size === 1 ? [...refs][0] : undefined;
  const named = new Set([...list(f.nets), f.net_name, f.net].filter(name => text(name)));
  const netTargets = [], netPins = [];
  for (const name of named) {
    const data = source === 'schematic' ? schematic?.nets?.[name] : undefined;
    netPins.push(...list(data?.pins));
    const net = matchingNet(name, data, index);
    if (net) netTargets.push({ view: 'pcb', label: net, net });
    for (const key of new Set([name, net, ...list(data?.labels).map(l => l.name)])) {
      netTargets.push(...(index.labels.get(key) || []));
    }
  }

  const byRef = new Map();
  const pins = [...list(f.pads), ...list(f.pins)];
  if (f.pad_number != null) pins.push({ ref: singleRef, pin_number: f.pad_number });
  for (const raw of pins) {
    const pin = pinReference(raw, singleRef, index, netPins);
    if (!pin || !index.parts.has(pin.ref)) continue;
    refs.add(pin.ref);
    add(byRef, pin.ref, pin);
  }
  // A component on an explicitly affected schematic net can have several
  // related pins, e.g. all four VBUS pins on a USB-C connector.
  if (!byRef.size && source === 'schematic') {
    for (const pin of netPins) {
      if (refs.has(pin.component)) add(byRef, pin.component, { number: String(pin.pin_number) });
    }
  }
  const parts = [];
  for (const ref of refs) {
    const exact = componentTargets(ref, byRef.get(ref) || [], index, f);
    parts.push(...(exact.length ? exact : componentTargets(ref, [], index, f)));
  }
  const targets = f.rule_id === 'RT-001' ? [...netTargets, ...parts] : [...parts, ...netTargets];
  targets.sort((a, b) => Number(b.view === source) - Number(a.view === source));
  const unique = [...new Map(targets.map(t => [JSON.stringify(t), t])).values()];
  return unique.map(t => index.uses.get(t.file) > 1
    ? { ...t, instanceName: index.names.get(t.instanceId) } : t);
}

export function normalizeFindings(reports, layout, sheets = {}) {
  const index = designIndex(layout, sheets);
  const distinct = new Map(), diagnostics = [];
  let rawCount = 0;
  // Substitute only UUIDs from the active schematic hierarchy in display copy.
  const display = value => text(value).replace(/\/([\da-f-]{36})(?=\/)/gi,
    (match, id) => index.names.has(id) ? '/' + index.names.get(id) : match);
  for (const source of ['schematic', 'pcb']) {
    const report = reports[source];
    for (const d of list(report?.diagnostics)) {
      if (!d) continue;
      diagnostics.push([source, d.source, d.exception, d.message || text(d), d.effect].filter(Boolean).join(' · '));
    }
    // Prefer the upstream tracking ID across reruns. If the analyzer reuses
    // an ID for different records, preserve each distinct payload.
    const rows = list(report?.findings).map(f => ({ f, key: identity(source, f) }));
    const groups = new Map();
    for (const { f, key } of rows) if (f.finding_id) add(groups, f.finding_id, key);
    rawCount += rows.length;
    for (const { f, key } of rows) {
      const id = f.finding_id && new Set(groups.get(f.finding_id)).size === 1
        ? identity(source, f.finding_id) : key;
      if (distinct.has(id)) {
        distinct.get(id).occurrences++;
        continue;
      }
      const rule = text(f.rule_id) || text(f.detector) || 'Unspecified';
      const title = display(f.summary) || display(f.description) || rule;
      const examples = rule === 'SS-001' && list(f.components).length
        ? 'Examples without MPNs include ' + f.components.slice(0, 8).join(', ') + '.' : '';
      const detail = [...new Set([display(f.description), examples, display(f.recommendation)])]
        .filter(line => line && line !== title).join('\n\n');
      const severity = ['error', 'warning', 'info'].includes(f.severity) ? f.severity : 'info';
      distinct.set(id, { id, source, severity, rule, title, detail, confidence: text(f.confidence),
        scope: text(f.side) || text(f.parameter),
        targets: resolve(f, source, index, reports.schematic), occurrences: 1 });
    }
  }
  const rank = { error: 0, warning: 1, info: 2 };
  const findings = [...distinct.values()].sort((a, b) => rank[a.severity] - rank[b.severity]);
  return { findings, diagnostics, rawCount };
}
