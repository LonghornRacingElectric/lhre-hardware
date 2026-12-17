import { child, children, parse, value } from './sexpr.mjs';

const round = n => Math.round(n * 1e5) / 1e5;
const xy = ([, x, y]) => [+x, +y];
const points = node => children(child(node, 'pts') ?? [], 'xy').map(xy);
const prop = (node, key) => children(node, 'property').find(p => p[1] === key)?.[2] ?? '';
const hidden = node => value(node, 'hide') === 'yes' || node.includes('hide');
const direction = a => [Math.round(Math.cos(a * Math.PI / 180)), Math.round(Math.sin(a * Math.PI / 180))];

// Library symbols use Y-up local coordinates. Sheet wires and fields are already Y-down in mm.
function transform(node) {
  const [, x, y, angle = 0] = child(node, 'at');
  const [c, s] = direction(+angle);
  const mirror = value(node, 'mirror');
  return ([u, v]) => [
    round(+x + (mirror === 'y' ? -1 : 1) * (u * c - v * s)),
    round(+y + (mirror === 'x' ? 1 : -1) * (u * s + v * c)),
  ];
}

function label(node, text = node[1], convert = p => p, angle = 0) {
  const effects = child(node, 'effects') ?? [];
  const font = child(effects, 'font') ?? [];
  const justify = child(effects, 'justify') ?? [];
  const at = child(node, 'at');
  const [x, y] = convert(xy(at));
  return {
    type: node[0] === 'property' ? node[1] : node[0], text, x, y,
    vertical: ((+at[3] || 0) + angle) % 180 !== 0,
    anchor: justify.includes('left') ? 'start' : justify.includes('right') ? 'end' : 'middle',
    align: justify.includes('top') ? 'top' : justify.includes('bottom') ? 'bottom' : 'center',
    size: +value(font, 'size', 1.27), bold: value(font, 'bold') === 'yes',
  };
}

// Reconstruct the unique circular arc through KiCad's three points, including major arcs.
function arc([x, y], [u, v], [a, b]) {
  const ab = Math.hypot(u - x, v - y);
  const bc = Math.hypot(u - a, v - b);
  const ac = Math.hypot(a - x, b - y);
  const cross = (u - x) * (b - y) - (v - y) * (a - x);
  if (Math.abs(cross) < 1e-8) return 'M' + [x,y] + ' L' + [a,b];
  const r = ab * bc * ac / (2 * Math.abs(cross));
  const major = (x - u) * (a - u) + (y - v) * (b - v) > 0;
  return 'M' + [x,y] + ' A' + [r, r, 0, +major, +(cross > 0), a, b];
}

function drawing(node, convert) {
  const at = key => convert(xy(child(node, key)));
  let d;
  switch (node[0]) {
    case 'rectangle': {
      const [x, y] = at('start'), [x2, y2] = at('end');
      d = 'M' + [x, y] + 'H' + x2 + 'V' + y2 + 'H' + x + 'Z';
      break;
    }
    case 'polyline': d = 'M' + points(node).map(convert).join('L'); break;
    case 'circle': {
      const [x,y] = at('center'), r = +value(node, 'radius');
      d = 'M' + [x-r,y] + 'a' + [r,r,0,1,0,2*r,0] + 'a' + [r,r,0,1,0,-2*r,0];
      break;
    }
    case 'arc': d = arc(at('start'), at('mid'), at('end')); break;
    default: return;
  }
  const stroke = child(node, 'stroke') ?? [];
  return {d, width: +value(stroke,'width') || 0.16, stroke: value(stroke,'type'),
    fill: value(child(node,'fill') ?? [], 'type')};
}

function pin(node, lib, convert) {
  const at = child(node, 'at');
  const [u, v] = xy(at);
  const [du, dv] = direction(+at[3]);
  const length = +value(node, 'length');
  const [x, y] = convert([u, v]);
  const [x2, y2] = convert([u + du * length, v + dv * length]);
  const names = child(lib, 'pin_names') ?? [];
  const numbers = child(lib, 'pin_numbers') ?? [];
  return {
    number: value(node,'number'), name: value(node,'name'), x, y, x2, y2,
    hideNumber: hidden(numbers), hideName: hidden(names), offset: +value(names,'offset',0.51),
    hidden: hidden(node), style: node[2],
  };
}

function symbol(node, lib) {
  const convert = transform(node);
  const angle = +child(node,'at')[3] || 0;
  const [x,y] = convert([0,0]);
  const unit = +value(node,'unit',1);
  const style = +value(node,'body_style',1);
  const labels = children(node,'property')
    .filter(field => !hidden(field) && field[2] && child(field,'at'))
    .map(field => {
      const result = label(field, field[2], undefined, angle);
      // The field's justification is relative to its owning symbol.
      const mirror = value(node,'mirror');
      const flip = (angle >= 180) !== (result.vertical ? mirror === 'x' : mirror === 'y');
      if (flip && result.anchor !== 'middle') result.anchor = result.anchor === 'start' ? 'end' : 'start';
      return result;
    });
  const pins = [], drawings = [];
  for (const body of children(lib ?? [], 'symbol')) {
    const [, bodyUnit, bodyStyle] = /_(\d+)_(\d+)$/.exec(body[1]) ?? [];
    if ((+bodyUnit && +bodyUnit !== unit) || (+bodyStyle && +bodyStyle !== style)) continue;
    for (const item of body.slice(2)) {
      if (item[0] === 'pin') pins.push(pin(item, lib, convert));
      else if (item[0] === 'text') labels.push(label(item, item[1], convert, angle));
      else {
        const shape = drawing(item, convert);
        if (shape) drawings.push(shape);
      }
    }
  }
  const instances = {};
  for (const project of children(child(node, 'instances') ?? [], 'project')) {
    for (const path of children(project, 'path')) {
      const reference = value(path, 'reference');
      if (reference) instances[path[1].split('/').at(-1)] = reference;
    }
  }
  return {x, y, ref: prop(node,'Reference'), value: prop(node,'Value'), unit,
    instances, pins, drawings, labels, dnp: value(node,'dnp') === 'yes', missing: !lib};
}

function sheet(node) {
  const [x,y] = xy(child(node,'at')), [w,h] = xy(child(node,'size'));
  const pins = children(node,'pin').map(item => {
    const info = label(item);
    return {...info, angle: +child(item,'at')[3]};
  });
  return {x,y,w,h, pins, id: value(node,'uuid'),
    name: prop(node,'Sheetname') || prop(node,'Sheet name'),
    file: prop(node,'Sheetfile') || prop(node,'Sheet file')};
}

export function parseSchematic(text) {
  const root = parse(text);
  if (root[0] !== 'kicad_sch') throw new Error('Expected a KiCad schematic');
  const library = new Map(children(child(root, 'lib_symbols') ?? [], 'symbol').map(s => [s[1],s]));
  const result = {sheets: [], symbols: [], wires: [], labels: [], drawings: [], junctions: [], noConnects: []};
  for (const item of root.slice(1)) {
    switch (item[0]) {
      case 'sheet': result.sheets.push(sheet(item)); break;
      case 'symbol': {
        const source = library.get(value(item, 'lib_name')) ?? library.get(value(item, 'lib_id'));
        result.symbols.push(symbol(item, source));
        break;
      }
      case 'junction': result.junctions.push(xy(child(item,'at'))); break;
      case 'no_connect': result.noConnects.push(xy(child(item,'at'))); break;
      case 'wire': case 'bus': result.wires.push({points: points(item), bus: item[0] === 'bus'}); break;
      case 'label': case 'global_label': case 'hierarchical_label': case 'text':
        result.labels.push(label(item)); break;
      default: {
        const shape = drawing(item, p => p);
        if (shape) result.drawings.push(shape);
      }
    }
  }
  return result;
}
