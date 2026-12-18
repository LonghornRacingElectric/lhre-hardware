const colors = {
  'F.Cu': '#ff8657', 'B.Cu': '#56b7ff', 'In1.Cu': '#73e7b9',
  'In2.Cu': '#e891ce', 'In3.Cu': '#b991ff', 'In4.Cu': '#abc95c'
};
const gold = '#f4c674', active = '#a6ff5c';
const radians = angle => -angle * Math.PI / 180;
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

function path(points) {
  const p = new Path2D();
  p.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) p.lineTo(points[i], points[i + 1]);
  return p;
}

function bounds(points) {
  let x1 = Infinity, x2 = -Infinity, y1 = Infinity, y2 = -Infinity;
  for (const {x, y} of points) {
    x1 = Math.min(x, x1); x2 = Math.max(x, x2);
    y1 = Math.min(y, y1); y2 = Math.max(y, y2);
  }
  return {x: (x1+x2)/2, y: (y1+y2)/2, w: x2-x1, h: y2-y1};
}

// Edge.Cuts lines and arcs may occur in any order. Join matching ends so the
// board substrate follows the actual outline, including rounded corners.
function outline(edges) {
  const pending = [...edges], shape = new Path2D();
  while (pending.length) {
    const edge = pending.pop();
    shape.moveTo(edge[0], edge[1]);
    let x = edge[0], y = edge[1], part = edge;
    const close = (u, v) => Math.hypot(x-u, y-v) < .001;
    while (part) {
      for (let i = 2; i < part.length; i += 2) shape.lineTo(x = part[i], y = part[i+1]);
      if (close(edge[0], edge[1])) break;
      const k = pending.findIndex(e => close(e[0], e[1]) || close(e.at(-2), e.at(-1)));
      if (k < 0) break;
      part = pending.splice(k, 1)[0];
      if (!close(part[0], part[1])) {
        const rev = [];
        for (let i = part.length-2; i >= 0; i -= 2) rev.push(part[i], part[i+1]);
        part = rev;
      }
    }
  }
  return shape;
}

function padPaths(p) {
  const copper = new Path2D(), hole = new Path2D();
  const transform = new DOMMatrix().translate(p.x,p.y).rotate(-p.angle);
  function rectangle(target, w, h, r) {
    const rect = new Path2D();
    rect.roundRect(-w/2, -h/2, w, h, r);
    target.addPath(rect, transform);
  }
  if (!p.npth) rectangle(copper,p.w,p.h,['circle','oval'].includes(p.shape) ? Math.min(p.w,p.h)/2 : p.radius || 0);
  for (const g of p.custom || []) if (g.points.length) copper.addPath(path(g.points), transform);
  if (p.hole) rectangle(hole, ...p.hole, Math.min(...p.hole)/2);
  return {copper, hole};
}

export function mountPCB(container, data, { onSelect } = {}) {
  const root = document.createElement('div');
  root.className = 'pcb-view';
  container.replaceChildren(root);
  const {layers, edges, footprints, tracks, zones, silk, vias} = data;
  if (!footprints.length) {
    root.textContent = 'This revision has no placed components.';
    return {focus: () => false, focusTarget: () => false, destroy: () => root.remove()};
  }

  root.innerHTML = '<canvas aria-label="PCB layout. Drag to pan and scroll to zoom."></canvas>' +
    '<form role="search"><input type="search" aria-label="Search references or nets" placeholder="Find ref or net" list="pcb-index" autocomplete="off" spellcheck="false"><datalist id="pcb-index"></datalist></form>' +
    '<select aria-label="Copper layer"><option value="">All layers</option></select>' +
    '<output></output><div class="pcb-controls">' +
    '<button title="Zoom out" aria-label="Zoom out">−</button><button title="Zoom in" aria-label="Zoom in">+</button>' +
    '<button title="Rotate 90°" aria-label="Rotate board">↻</button>' +
    '<button title="Fit board" aria-label="Fit board"><svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M8 3H3v5m9-5h5v5M3 12v5h5m9-5v5h-5"/></svg></button></div>';
  const canvas = root.querySelector('canvas'), ctx = canvas.getContext('2d');
  const layer = root.querySelector('select'), input = root.querySelector('input');
  const status = root.querySelector('output');
  const board = outline(edges);
  const vertices = [];
  for (const e of edges) for (let i = 0; i < e.length; i += 2) vertices.push({x:e[i], y:e[i+1]});
  const area = bounds(vertices.length ? vertices : footprints);
  const geometry = [...zones, ...tracks, ...silk].map(item => ({...item, path: path(item.points)}));
  const pads = footprints.flatMap(fp => fp.pads.map(p => ({...p, fp, ...padPaths(p)})));
  const holes = new Path2D(), rings = new Path2D();
  for (const v of vias) {
    rings.moveTo(v.x + v.size/2, v.y);
    rings.arc(v.x,v.y,v.size/2,0,2*Math.PI);
    if (!v.drill) continue;
    holes.moveTo(v.x + v.drill/2, v.y);
    holes.arc(v.x,v.y,v.drill/2,0,2*Math.PI);
  }
  const nets = new Set([...pads, ...tracks, ...zones, ...vias].map(p => p.net).filter(Boolean));
  const index = [...new Set(footprints.map(f => f.ref).filter(Boolean)), ...nets]
    .sort(new Intl.Collator('en', {numeric:true}).compare);
  const list = root.querySelector('datalist');
  for (const key of index) list.append(new Option('',key));
  for (const l of layers) layer.add(new Option(l,l));

  let width, height, dpr, zoom, cx, cy, turn, selected, pin, mark, net = '', frame, fitted;
  const visible = item => !layer.value || item.layer === '*.Cu' || layer.value === item.layer;
  const rotate = (x,y) => [[x,y],[-y,x],[-x,-y],[y,-x]][turn];
  function screen(x,y) {
    const [u,v] = rotate(x-cx,y-cy);
    return [width/2+u*zoom, height/2+v*zoom];
  }
  function world(x,y) {
    const [u,v] = rotate(x-width/2,y-height/2);
    const factor = (turn%2 ? -1 : 1) / zoom;
    return [cx+u*factor,cy+v*factor];
  }
  function repaint() {
    if (!frame) frame = requestAnimationFrame(paint);
  }
  let manualRotation = false;
  function fit(box = area, margin = 0) {
    const narrow = width <= 440;
    const usableWidth = width - (narrow ? 24 : 46);
    const usableHeight = height - (narrow ? 96 : 112);
    fitted = box === area;
    if (!manualRotation && fitted) turn = usableWidth >= usableHeight && area.w < area.h ? 3 : 0;
    cx = box.x; cy = box.y;
    const [w,h] = turn%2 ? [box.h,box.w] : [box.w,box.h];
    zoom = clamp(Math.min(usableWidth/(w+margin), usableHeight/(h+margin)), .25, 95);
    repaint();
  }
  function scale(factor, x = width/2, y = height/2) {
    const [wx,wy] = world(x,y);
    zoom = clamp(zoom*factor,.25,200);
    const [nx,ny] = world(x,y);
    cx += wx-nx; cy += wy-ny;
    fitted = false;
    repaint();
  }
  function resize() {
    width = root.clientWidth; height = root.clientHeight;
    dpr = window.devicePixelRatio || 1;
    canvas.width = width*dpr; canvas.height = height*dpr;
    if (!zoom || fitted) fit();
    else repaint();
  }

  function paint() {
    frame = 0;
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.clearRect(0,0,width,height);
    ctx.save();
    ctx.translate(width/2,height/2);
    ctx.rotate(turn*Math.PI/2);
    ctx.scale(zoom,zoom);
    ctx.translate(-cx,-cy);
    // Keep remote staging areas out of the overview. Panning, zooming or
    // searching reveals the complete layout, including unplaced parts.
    if (fitted && edges.length) {
      ctx.beginPath();
      ctx.rect(area.x-area.w/2-5,area.y-area.h/2-5,area.w+10,area.h+10);
      ctx.clip();
    }
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.fillStyle = '#103d38';
    ctx.fill(board,'evenodd');
    ctx.strokeStyle = '#89c1ad';
    ctx.lineWidth = 1.25/zoom;
    ctx.stroke(board);
    for (const item of geometry) {
      const isSilk = item.layer.endsWith('.SilkS');
      if (isSilk ? (layer.value ? item.layer[0] !== layer.value[0] : item.layer[0] === 'B') : !visible(item)) continue;
      const hot = net && item.net === net;
      const color = isSilk ? '#e5f6ef' : hot ? active : colors[item.layer] || '#86dabb';
      if (item.width == null) {
        ctx.globalAlpha = hot ? .35 : layer.value ? .24 : .09;
        ctx.fillStyle = color;
        ctx.fill(item.path,'evenodd');
      } else {
        ctx.globalAlpha = hot ? 1 : net ? .35 : isSilk ? .8 : .87;
        if (item.fill) { ctx.fillStyle = color; ctx.fill(item.path); }
        if (item.width) {
          ctx.lineWidth = Math.max(item.width,(hot ? 2 : isSilk ? .55 : .9)/zoom);
          ctx.strokeStyle = color;
          ctx.stroke(item.path);
        }
      }
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#baa16f';
    ctx.fill(rings);
    if (net) {
      ctx.fillStyle = active;
      for (const v of vias) {
        if (v.net !== net) continue;
        ctx.beginPath();
        ctx.arc(v.x,v.y,v.size/2,0,2*Math.PI);
        ctx.fill();
      }
    }
    ctx.fillStyle = '#091719';
    ctx.fill(holes);
    for (const p of pads) {
      if (!visible(p)) continue;
      const hot = net && p.net === net;
      ctx.fillStyle = hot ? active : p.fp === selected ? '#ffe199' : net ? '#968366' : p.layer === 'B.Cu' ? '#77b7db' : gold;
      ctx.fill(p.copper);
      if (p.hole) {ctx.fillStyle = '#081617'; ctx.fill(p.hole);}
    }
    ctx.restore();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label = (text,x,y,color) => {
      ctx.font = '600 11px Consolas, monospace';
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#081917';
      ctx.strokeText(text,x,y);
      ctx.fillStyle = color;
      ctx.fillText(text,x,y);
    };
    for (const f of footprints) {
      if (f === selected || !visible(f) || !f.ref || (zoom < 14 && !/^J\d+$/i.test(f.ref))) continue;
      if (!layer.value && f.layer === 'B.Cu' && zoom < 28) continue;
      if (fitted && (Math.abs(f.x-area.x)>area.w/2+5 || Math.abs(f.y-area.y)>area.h/2+5)) continue;
      const [x,y] = screen(f.x,f.y);
      if (x >= 0 && x <= width && y >= 0 && y <= height) label(f.ref,x,y,'#f1faf6');
    }
    if (selected || mark) {
      const target = mark || pin || selected;
      const [x,y] = screen(target.x,target.y);
      const r = mark ? 16 : Math.max(13, pin ? Math.max(pin.w,pin.h)*zoom*.66+4 : 16);
      ctx.beginPath(); ctx.arc(x,y,r,0,2*Math.PI);
      ctx.lineWidth = 5; ctx.strokeStyle = '#081917c9'; ctx.stroke();
      ctx.lineWidth = 2.5; ctx.strokeStyle = active; ctx.stroke();
      if (mark) {
        ctx.beginPath();
        ctx.moveTo(x-6,y); ctx.lineTo(x+6,y);
        ctx.moveTo(x,y-6); ctx.lineTo(x,y+6);
        ctx.stroke();
      }
      for (const p of selected?.pads || []) {
        if (p.number && Math.min(p.w,p.h)*zoom > 11) label(p.number,...screen(p.x,p.y),'white');
      }
      const name = selected ? selected.ref + (pin?.number ? ' · ' + pin.number : '') : mark.text;
      label(name,x,y-r-10,active);
    }
  }

  function select(fp, pad, name = '', point) {
    selected = fp; pin = pad; net = name || pad?.net || ''; mark = point;
    status.textContent = [fp?.ref,pad?.number && 'Pad '+pad.number,net || fp?.value,mark?.text].filter(Boolean).join('  ·  ');
    status.title = status.textContent;
    onSelect?.(fp ? {ref: fp.ref, number: pad?.number, net, value: fp.value} : null);
    repaint();
  }
  function focus(ref,number) {
    const fp = footprints.find(f => f.ref.toLowerCase() === ref.toLowerCase());
    if (!fp) return false;
    const pad = number ? fp.pads.find(p => p.number === String(number)) : undefined;
    if (number && !pad) return false;
    if (!visible(pad || fp)) layer.value = '';
    select(fp,pad);
    fit(pad ? {x:pad.x,y:pad.y,w:pad.w,h:pad.h} : bounds([fp,...fp.pads]),14);
    return true;
  }
  function search() {
    const query = input.value.trim().toLowerCase();
    if (!query) {select(null); return;}
    const match = index.find(v => v.toLowerCase() === query) || index.find(v => v.toLowerCase().includes(query));
    if (!match) {
      select(null);
      status.textContent = 'No matching reference or net';
      return;
    }
    input.value = match;
    if (focus(match)) return;
    focusNet(match);
  }
  function focusNet(match) {
    layer.value = '';
    select(null,null,match);
    const found = pads.filter(p => p.net === match);
    if (!found.length) {
      for (const v of vias) if (v.net === match) found.push(v);
      for (const t of tracks) {
        if (t.net !== match) continue;
        for (let i = 0; i < t.points.length; i += 2) found.push({x:t.points[i], y:t.points[i+1]});
      }
    }
    // In-progress layouts can park unplaced parts far outside Edge.Cuts.
    // Highlight every pad, but keep the on-board portion legible.
    const inside = found.filter(p =>
      Math.abs(p.x-area.x) <= area.w/2 && Math.abs(p.y-area.y) <= area.h/2);
    if (found.length) fit(bounds(inside.length ? inside : found),12);
    else fit();
  }
  // Issue coordinates use the same absolute millimetres as the source board.
  // Prefer that exact point over a component origin or a duplicate pad number.
  function focusTarget({ref,number,net: name,x,y}) {
    input.value = '';
    layer.value = '';
    if (Number.isFinite(x) && Number.isFinite(y)) {
      const fp = ref && footprints.find(f => f.ref === ref);
      const pad = fp?.pads.find(p => p.number === String(number) && Math.hypot(p.x-x, p.y-y) < 0.002);
      const text = [x,y].map(n => +n.toFixed(4)).join(', ') + ' mm';
      select(fp,pad,nets.has(name) ? name : '',{x,y,text});
      fit({x,y,w:0,h:0},14);
      return true;
    }
    if (ref && focus(ref,number)) return true;
    if (nets.has(name)) {
      focusNet(name);
      return true;
    }
    select(null);
    return false;
  }
  root.querySelector('form').onsubmit = e => {e.preventDefault();search();input.blur();};
  input.onchange = () => {if (index.includes(input.value)) search();};
  input.oninput = () => {if (!input.value) select(null);};
  layer.onchange = () => {
    if (selected && !visible(pin || selected)) select(null);
    repaint();
  };
  const buttons = root.querySelectorAll('button');
  buttons[0].onclick = () => scale(.75);
  buttons[1].onclick = () => scale(1.33);
  buttons[2].onclick = () => {
    manualRotation = true;
    turn = (turn+1)%4;
    if (fitted || (!selected && !net && !mark)) fit();
    else repaint();
  };
  buttons[3].onclick = () => {input.value = ''; select(null); fit();};
  function hit(x,y) {
    const [u,v] = world(x,y);
    let found, best = Infinity;
    ctx.save();
    ctx.resetTransform();
    for (const p of pads) {
      if (!visible(p)) continue;
      const dx = u-p.x, dy = v-p.y, d = Math.hypot(dx,dy);
      if (d >= best) continue;
      const a = radians(p.angle), c = Math.cos(a), s = Math.sin(a);
      if ((p.custom && ctx.isPointInPath(p.copper,u,v)) ||
          (Math.abs(c*dx+s*dy) < p.w/2+3/zoom && Math.abs(c*dy-s*dx) < p.h/2+3/zoom)) {
        found = p; best = d;
      }
    }
    ctx.restore();
    if (found) select(found.fp,found);
    else select(footprints.find(f => visible(f) && Math.hypot(f.x-u,f.y-v) < 9/zoom) || null);
  }
  canvas.onwheel = e => {
    e.preventDefault();
    scale(Math.exp(clamp(-e.deltaY*.0018,-.6,.6)),e.offsetX,e.offsetY);
  };
  const pointers = new Map();
  let moved;
  const distance = () => {
    const [a,b] = pointers.values();
    return Math.hypot(a.x-b.x,a.y-b.y);
  };
  canvas.onpointerdown = e => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,{x:e.offsetX, y:e.offsetY});
    moved = pointers.size > 1;
  };
  canvas.onpointermove = e => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    const x = e.offsetX, y = e.offsetY;
    if (!moved && Math.hypot(x-prev.x,y-prev.y) < 3) return;
    moved = true;
    const gap = pointers.size === 2 && distance();
    pointers.set(e.pointerId,{x,y});
    if (gap) {
      const [a,b] = pointers.values();
      scale(distance()/gap,(a.x+b.x)/2,(a.y+b.y)/2);
    } else {
      const [u,v] = world(prev.x,prev.y), [w,z] = world(x,y);
      cx += u-w; cy += v-z;
      fitted = false;
      repaint();
    }
  };
  canvas.onpointerup = e => {
    pointers.delete(e.pointerId);
    if (!moved) hit(e.offsetX,e.offsetY);
  };
  canvas.onpointercancel = e => pointers.delete(e.pointerId);
  const observer = new ResizeObserver(resize);
  resize();
  observer.observe(root);
  return { focus, focusTarget, destroy() { observer.disconnect(); cancelAnimationFrame(frame); root.remove(); } };
}
