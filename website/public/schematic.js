// Render source geometry in KiCad sheet coordinates (mm). Never inject Git text as markup.
function el(parent, name, attrs = {}, text) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [key, val] of Object.entries(attrs)) node.setAttribute(key, val);
  if (text != null) node.textContent = text;
  parent.append(node);
  return node;
}

function field(parent, info, color, text = info.text, bold = info.bold) {
  const {x, y, size, anchor, vertical, align} = info;
  const lines = text.split('\n');
  const base = align === 'top' ? .65 : align === 'bottom' ? -.7 : 0;
  lines.forEach((line,i) => {
    const dy = (base + 1.6 * (i - (lines.length - 1) / 2)) * size;
    el(parent,'text',{x, y:y+dy, fill:color, 'font-size':size*1.25,
      'font-weight':bold ? 700 : 500, 'text-anchor':anchor,
      'dominant-baseline':'central', transform:vertical ? 'rotate(-90 '+ x +' '+ y +')' : ''}, line);
  });
}

function draw(parent, shapes, color) {
  for (const s of shapes) {
    const fill = s.fill === 'background' ? '#fff0c2' : s.fill === 'outline' ? color : 'none';
    el(parent, 'path', {d:s.d, stroke:color, fill, 'stroke-width':s.width,
      'stroke-dasharray':s.stroke === 'dash' ? '1 .5' : s.stroke === 'dot' ? '.25 .5' : 'none'});
  }
}

function sheet(group,s) {
  const {x,y,w,h} = s;
  el(group, 'rect', {x,y,width:w,height:h, fill:'#e5f0f5', stroke:'#285875','stroke-width':.24, class:'sch-target'});
  el(group, 'title', {}, 'Open ' + s.file);
  field(group, {x,y:y-1.65,size:1.6,anchor:'start'}, '#153f60', s.name, true);
  field(group, {x,y:y+h+1.5,size:1.08,anchor:'start'}, '#506678', s.file);
  for (const p of s.pins) {
    const a = p.angle * Math.PI / 180;
    el(group,'circle',{cx:p.x, cy:p.y, r:.36, fill:'#285875'});
    field(group, {...p, x:p.x-1.2*Math.cos(a), y:p.y+1.2*Math.sin(a)}, '#234c67');
  }
}

function pin(group,p) {
  if (p.hidden) return;
  const {x,y,x2,y2,name,number} = p;
  const length = Math.hypot(x2-x,y2-y);
  if (!length) return;
  const dx = (x2-x)/length, dy = (y2-y)/length;
  const g = el(group, 'g', {'data-number':number});
  el(g,'title',{}, 'Pin ' + number + (name && name !== '~' ? ' · '+name : ''));
  const attr = {x1:x,y1:y,x2,y2};
  el(g, 'line', {...attr, stroke:'#95462d', 'stroke-width':.17});
  if (!p.hideNumber) {
    field(g,{x:(x+x2)/2-(dy ? .8:0),y:(y+y2)/2-(dx ? .8:0),size:.96,
      anchor:'middle',vertical:!!dy},'#973820',number);
  }
  if (!p.hideName && name !== '~') {
    const offset = p.offset || .55;
    field(g,{x:x2+dx*offset,y:y2+dy*offset,size:1.02,
      anchor:dx > 0 || dy < 0 ? 'start' : 'end',vertical:!!dy},'#035f63',name);
  }
  el(g, 'line', {...attr, class:'sch-pin',stroke:'transparent','stroke-width':.86});
}

function symbol(group,s) {
  const title = el(group,'title');
  draw(group,s.drawings,'#93371e');
  for (const p of s.pins) pin(group,p);
  if (s.missing) el(group,'text',{x:s.x,y:s.y,'font-size':2},'?');
  const bounds = group.getBBox();
  const x = bounds.x - .6, y = bounds.y - .6;
  const width = bounds.width + 1.2, height = bounds.height + 1.2;
  group.prepend(el(group,'rect',{x,y,width,height,rx:.5,fill:'transparent',class:'sch-target'}));
  const fields = el(group,'g');
  if (s.dnp) el(group,'path',{d:'M'+[x,y]+'l'+[width,height]+'M'+[x,y+height]+'l'+[width,-height],
    stroke:'#8b3522','stroke-width':.35,'pointer-events':'none'});
  return id => {
    const ref = s.instances[id] || s.ref;
    title.textContent = ref + ' · ' + s.value;
    fields.replaceChildren();
    for (const p of s.labels) {
      const isRef = p.type === 'Reference';
      field(fields, p, isRef ? '#8b3522' : '#1f4d51', isRef ? ref : p.text, isRef || p.bold);
    }
  };
}

export function mountSchematic(container, data, {onSelect, onSheet, files, file, refFiles = {}, instanceId}) {
  const root = document.createElement('div');
  root.className = 'sch-root';
  root.innerHTML = '<form class="sch-controls"><select aria-label="Schematic sheet"></select>' +
    '<input type="search" placeholder="Find ref" aria-label="Find reference" autocomplete="off">' +
    '<button type="submit" aria-label="Find part">Go</button>' +
    '<button type="button" aria-label="Zoom out">−</button><button type="button" aria-label="Zoom in">+</button>' +
    '<button type="button" title="Fit schematic">Fit</button></form><div class="sch-message" role="status" hidden></div>';
  const form = root.querySelector('form');
  const select = form.querySelector('select'), input = form.querySelector('input');
  const [,minus,plus,fit] = form.querySelectorAll('button');
  const message = root.querySelector('.sch-message');
  const tell = t => { message.hidden = !t; message.textContent = t; };
  files.forEach((name,i) => select.add(new Option((i ? '' : 'Top · ') + name.replace(/\.kicad_sch$/i,''), name)));
  select.value = file;
  select.onchange = () => onSheet(select.value);
  const lookup = name => files.find(n => n.toLowerCase() === name?.toLowerCase());
  const svg = el(root, 'svg', {role:'img','aria-label':file, 'font-family':'Segoe UI, sans-serif',
    'stroke-linecap':'round', 'stroke-linejoin':'round'});
  container.replaceChildren(root);
  const scene = el(svg, 'g');
  draw(scene, data.drawings, '#687383');
  for (const w of data.wires) el(scene,'polyline',{points:w.points.join(' '),fill:'none',
    stroke:w.bus ? '#293596' : '#197452','stroke-width':w.bus ? .43 : .16});
  for (const [x,y] of data.junctions) el(scene,'circle',{cx:x,cy:y,r:.44,fill:'#0b6d43'});
  for (const [x,y] of data.noConnects) {
    el(scene,'path',{d:'M'+[x-.56,y-.56]+'l1.12,1.12m-1.12,0l1.12,-1.12',stroke:'#314b98','stroke-width':.2});
  }
  // Local and hierarchical labels can occupy exactly the same anchor.
  const anchorKey = p => JSON.stringify([p.x,p.y,p.text]);
  const hierarchy = new Set(data.labels.filter(p=>p.type === 'hierarchical_label').map(anchorKey));
  for (const p of data.labels) {
    const wire = p.type === 'label';
    if (wire && hierarchy.has(anchorKey(p))) continue;
    field(scene, {...p, align: wire ? 'bottom' : p.align},
      wire ? '#146044' : p.type === 'text' ? '#364268' : '#862b58');
  }
  data.sheets.forEach((s,i) => sheet(el(scene,'g',{class:'sch-click','data-sheet':i}),s));
  const parts = data.symbols.map((s,i) => {
    const group = el(scene,'g',{class:'sch-click','data-part':i});
    const update = symbol(group,s);
    update(instanceId);
    return {s,group,update};
  });
  const all = scene.getBBox();
  if (!all.width && !all.height) tell('No schematic objects on this sheet.');
  else if (parts.some(p=>p.s.missing)) tell('Some symbols have no embedded graphics.');
  const marker = el(svg,'circle',{r:1.2,fill:'#fca13077',stroke:'#b83e02','stroke-width':.33,
    'pointer-events':'none',visibility:'hidden'});
  let cx,cy,scale,base,active;
  const width = () => Math.max(1,svg.clientWidth);
  const height = () => Math.max(1,svg.clientHeight);
  function paint() {
    const w = width()/scale, h = height()/scale;
    svg.setAttribute('viewBox',[cx-w/2,cy-h/2,w,h].join(' '));
  }
  function fitAll() {
    cx = all.x+all.width/2; cy = all.y+all.height/2;
    scale = base = Math.min(width()/(all.width+12),height()/(all.height+12));
    paint();
  }
  function zoom(factor,x = 0,y = 0) {
    const next = Math.max(base*.65,Math.min(Math.max(55,base),scale*factor));
    cx += x*(1/scale-1/next); cy += y*(1/scale-1/next);
    scale = next;
    paint();
  }
  fitAll();
  const resize = new ResizeObserver(() => {
    if (scale === base) fitAll();
    else paint();
  });
  resize.observe(svg);
  minus.onclick = () => zoom(.7);
  plus.onclick = () => zoom(1/.7);
  fit.onclick = fitAll;
  svg.onwheel = e => {
    e.preventDefault();
    const rect = svg.getBoundingClientRect();
    zoom(Math.exp(-e.deltaY*.0016),e.clientX-rect.left-rect.width/2,e.clientY-rect.top-rect.height/2);
  };
  function selectPart(part, ref, pad, center) {
    active?.group.classList.remove('sch-active');
    active = part;
    const {group,s} = part;
    group.classList.add('sch-active');
    const terminal = s.pins.find(p=>p.number === String(pad));
    marker.setAttribute('visibility',terminal ? 'visible':'hidden');
    if (terminal) {
      marker.setAttribute('cx',terminal.x);
      marker.setAttribute('cy',terminal.y);
    }
    if (center) {
      const b = group.getBBox();
      // Keep the full body and nearby net labels in view for small connectors.
      // Zoom to the pin itself on a large, high-density symbol.
      const detail = terminal && (b.width > 36 || b.height > 31);
      cx = detail ? terminal.x : b.x+b.width/2;
      cy = detail ? terminal.y : b.y+b.height/2;
      scale = Math.max(base,Math.min(22,width()/(detail ? 45 : b.width+36),height()/(detail ? 28 : b.height+15)));
      paint();
    }
    tell(pad && !terminal ? 'Pin '+pad+' is not shown on this symbol.' : '');
    onSelect?.({ref, value:s.value, number:terminal?.number, net:''});
  }
  function setInstance(id) {
    if (!id || id === instanceId) return;
    instanceId = id;
    select.selectedOptions[0].textContent = file.replace(/\.kicad_sch$/i,'');
    parts.forEach(p=>p.update(id));
  }
  function findPart(ref,pad,id) {
    const matches = parts.filter(({s}) => {
      if (id && Object.keys(s.instances).length) return s.instances[id] === ref;
      return s.ref === ref || Object.values(s.instances).includes(ref);
    });
    return matches.find(({s})=>s.pins.some(p=>p.number === String(pad))) || matches[0];
  }
  function instanceOf(part,ref) {
    return Object.keys(part.s.instances).find(id=>part.s.instances[id]===ref);
  }
  function focus(ref,pad) {
    const part = findPart(ref,pad);
    if (!part) return false;
    setInstance(instanceOf(part,ref));
    selectPart(part, ref, pad, true);
    return true;
  }
  function clearSelection() {
    active?.group.classList.remove('sch-active');
    active = null;
    marker.setAttribute('visibility','hidden');
    tell('');
  }
  function focusTarget({ref,number,net,label,x,y,instanceId: id,instanceName}) {
    clearSelection();
    input.value = '';
    input.removeAttribute('aria-invalid');
    const part = ref && findPart(ref,number,id);
    const terminal = part?.s?.pins.find(p=>p.number === String(number));
    const located = Number.isFinite(x) && Number.isFinite(y);
    // A repeated sheet shares symbol geometry but has different references.
    // Resolve the instance before updating both the marker and visible fields.
    setInstance(id || (part && instanceOf(part,ref)));
    if (instanceName) select.selectedOptions[0].textContent = instanceName;
    if (part && (!number || terminal || located)) {
      selectPart(part,ref,number,!located && !terminal);
      if (!located && !terminal) return true;
    } else {
      onSelect?.(null);
      if (ref && !located) return false;
    }
    let point = located ? {x,y} : terminal;
    if (!point) {
      const names = [...data.labels, ...data.sheets.flatMap(sheet=>sheet.pins)];
      point = names.find(p=>p.text === (net || label));
    }
    if (!point) return false;
    cx = point.x; cy = point.y;
    marker.setAttribute('cx',cx);
    marker.setAttribute('cy',cy);
    marker.setAttribute('visibility','visible');
    scale = Math.max(base,Math.min(24,width()/34,height()/22));
    paint();
    return true;
  }
  form.onsubmit = e => {
    e.preventDefault();
    const ref = input.value.trim().toUpperCase();
    if (!ref || focus(ref)) return;
    const next = lookup(refFiles[ref]);
    if (next && next !== file) onSheet(next,ref);
    else {
      input.setAttribute('aria-invalid','true');
      tell('Could not find '+ref+' in this sheet or the PCB references.');
    }
  };
  input.oninput = () => { input.removeAttribute('aria-invalid'); tell(''); };
  let drag;
  svg.onpointerdown = e => {
    if (e.button || !e.isPrimary) return;
    svg.setPointerCapture(e.pointerId);
    drag = {x:e.clientX,y:e.clientY,cx,cy,target:e.target};
  };
  svg.onpointermove = e => {
    if (!drag || !e.isPrimary) return;
    const dx = e.clientX-drag.x, dy = e.clientY-drag.y;
    if (Math.hypot(dx,dy)>3) drag.moved = true;
    if (drag.moved) {
      cx = drag.cx-dx/scale; cy = drag.cy-dy/scale;
      paint();
    }
  };
  svg.onpointercancel = () => drag = null;
  svg.onpointerup = e => {
    if (!drag || !e.isPrimary) return;
    const {target,moved} = drag;
    drag = null;
    if (moved) return;
    const panel = target.closest('[data-sheet]');
    if (panel) {
      const s = data.sheets[panel.dataset.sheet], next = lookup(s.file);
      if (next) onSheet(next, undefined, undefined, s.id);
      else tell('Sheet file unavailable at this commit.');
      return;
    }
    const part = parts[target.closest('[data-part]')?.dataset.part];
    if (part) {
      const ref = part.s.instances[instanceId] || part.s.ref;
      selectPart(part,ref,target.closest('[data-number]')?.dataset.number,false);
    } else {
      clearSelection();
      onSelect?.(null);
    }
  };
  return {focus,focusTarget,destroy() {resize.disconnect();root.remove();}};
}
