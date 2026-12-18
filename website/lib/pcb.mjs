import { parse, child, children, value } from './sexpr.mjs'

// KiCad measures rotation counter-clockwise in a coordinate system with y down.
// Only the location of a pad is footprint-relative. Its angle is already absolute.
function placement(at) {
  const [, x, y, degrees = 0] = at
  const a = -degrees * Math.PI / 180, c = Math.cos(a), s = Math.sin(a)
  return (u, v) => [round(+x + c * u - s * v), round(+y + s * u + c * v)]
}

const round = v => Math.round(v * 1e6) / 1e6
const point = (node, key) => child(node, key).slice(1, 3).map(Number)
const tau = 2 * Math.PI

function arc(start, mid, end) {
  const [x, y] = start, u = mid[0] - x, v = mid[1] - y
  const p = end[0] - x, q = end[1] - y, d = 2 * (u * q - v * p)
  if (Math.abs(d) < 1e-10) return [...start, ...end]
  const cx = x + (q * (u*u + v*v) - v * (p*p + q*q)) / d
  const cy = y + (u * (p*p + q*q) - p * (u*u + v*v)) / d
  const radius = Math.hypot(x - cx, y - cy)
  const angle = Math.atan2(y - cy, x - cx)
  const sweep = Math.atan2(end[1] - cy, end[0] - cx) - angle
  const span = d > 0 ? (sweep + tau) % tau : (sweep - tau) % tau
  const steps = Math.max(4, Math.ceil(16 * Math.abs(span)))
  const points = [...start]
  for (let i = 1; i < steps; i++) {
    const a = angle + span * i / steps
    points.push(round(cx + radius * Math.cos(a)), round(cy + radius * Math.sin(a)))
  }
  return points.concat(end)
}

// Keep saved zone polygons and silkscreen paths compact for transfer. Only the
// dense artwork is simplified, never the pad locations, tracks, or board outline.
function polygon(node) {
  const coords = []
  for (const xy of children(child(node, 'pts') || [], 'xy')) {
    const x = Math.round(xy[1] * 1000) / 1000, y = Math.round(xy[2] * 1000) / 1000
    const n = coords.length
    if (n >= 4 && Math.hypot(coords[n - 2] - x, coords[n - 1] - y) < 0.009) continue
    coords.push(x, y)
  }
  return coords
}

function geometry(node) {
  const kind = node[0].replace(/^(gr|fp)_/, '')
  if (kind === 'poly') return polygon(node)
  if (kind === 'circle') {
    const [x,y] = point(node, 'center'), [ex,ey] = point(node, 'end')
    const r = Math.hypot(x - ex, y - ey), points = []
    for (let i = 0; i <= 48; i++) {
      const angle = i * tau / 48
      points.push(round(x + r * Math.cos(angle)), round(y + r * Math.sin(angle)))
    }
    return points
  }
  if (!child(node, 'start') || !child(node, 'end')) return []
  const start = point(node, 'start'), end = point(node, 'end')
  if (kind === 'arc') return arc(start, point(node, 'mid'), end)
  if (kind === 'rect') return [...start, end[0], start[1], ...end, start[0], end[1], ...start]
  return [...start, ...end]
}

function graphic(node, transform) {
  const points = geometry(node)
  if (transform) {
    for (let i = 0; i < points.length; i += 2) {
      const [x, y] = transform(points[i], points[i + 1])
      points[i] = x
      points[i + 1] = y
    }
  }
  const width = +value(child(node, 'stroke') || node, 'width', 0)
  const fill = ['solid', 'yes'].includes(value(node, 'fill'))
  return {points, width, fill}
}

function padData(node, transform, netName) {
  const [, number, type, shape] = node
  const [, u, v, angle = 0] = child(node, 'at')
  const [x, y] = transform(+u, +v)
  const [w, h] = point(node, 'size')
  const layer = child(node, 'layers')?.find(l => l.endsWith?.('.Cu')) || ''
  const pad = {number, net: netName(node), x, y, w, h, angle: +angle, layer, shape}
  if (shape === 'roundrect') pad.radius = Math.min(w,h) * +value(node, 'roundrect_rratio', 0.25)
  if (shape === 'custom') {
    pad.custom = (child(node, 'primitives') || []).slice(1).map(primitive => graphic(primitive))
  }
  const drill = child(node, 'drill')
  if (drill) pad.hole = drill[1] === 'oval' ? [+drill[2], +drill[3]] : [+drill[1], +drill[1]]
  if (type === 'np_thru_hole') pad.npth = true
  return pad
}

export function parsePCB(text) {
  const root = parse(text)
  if (root[0] !== 'kicad_pcb') throw new Error('This file is not a KiCad PCB.')
  const layers = (child(root, 'layers') || []).slice(1).map(l => l[1]).filter(name => name.endsWith('.Cu'))
  const footprints = [], edges = [], tracks = [], vias = [], zones = [], silk = []
  // KiCad 10 uses names directly. Earlier files have a numbered net table.
  const nets = new Map(children(root, 'net').map(n => [n[1], n[2]]))
  const netName = node => {
    const net = child(node, 'net')
    return net ? net[2] ?? nets.get(net[1]) ?? net[1] : ''
  }
  function addGraphic(node, transform) {
    const layer = value(node, 'layer')
    if (layer !== 'Edge.Cuts' && !layer.endsWith('.SilkS')) return
    const g = graphic(node, transform)
    if (g.points.length < 4) return
    if (layer === 'Edge.Cuts') edges.push(g.points)
    else silk.push({layer, ...g})
  }
  for (const node of root.slice(1)) {
    const kind = node[0]
    if (kind === 'footprint') {
      const at = child(node, 'at') || ['at', 0, 0], transform = placement(at)
      const props = children(node, 'property')
      const property = key => props.find(p => p[1] === key)?.[2] || ''
      const pads = children(node, 'pad').map(p => padData(p, transform, netName))
      footprints.push({
        ref: property('Reference'), value: property('Value'), x: +at[1], y: +at[2],
        layer: value(node, 'layer'), sheetfile: value(node, 'sheetfile'),
        sheetname: value(node, 'sheetname'), pads,
      })
      for (const item of node.slice(2)) if (item[0].startsWith('fp_')) addGraphic(item, transform)
    } else if (kind === 'segment' || kind === 'arc') {
      tracks.push({layer: value(node, 'layer'), net: netName(node), width: +value(node, 'width'), points: geometry(node)})
    } else if (kind === 'via') {
      const [x,y] = point(node, 'at')
      vias.push({x, y, net: netName(node), size: +value(node, 'size'), drill: +value(node, 'drill')})
    } else if (kind === 'zone') {
      for (const fill of children(node, 'filled_polygon')) {
        zones.push({layer: value(fill, 'layer'), net: netName(node), points: polygon(fill)})
      }
    } else if (kind.startsWith('gr_')) {
      addGraphic(node)
    }
  }
  return {layers, footprints, edges, tracks, vias, zones, silk}
}
