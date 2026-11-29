/**
 * Plant documents for the fictional CDU Unit 11 training plant, all live from the shared state:
 *  - Plant map (M): areas, equipment, valves, assembly points, you and the crew; click → locate / walk there
 *  - P&ID (P): line-ups with manual valves (live position), control valves and instruments (live PV),
 *    zoom (wheel) / pan (drag) / search by tag; select → highlight the line, locate in the plant
 *  - PFD (O): main streams with live T / P / F, material balance and energy balance (preheat, heater η)
 * Tags are the same as in the 3D plant and the DCS (valve ids from cdubridge, controllers from CDU.CTL).
 */

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (v, d = 0) => (typeof v === 'number' && isFinite(v) ? v.toFixed(d) : '—');

// Plant areas (plan view, metres) for the map
const AREAS = [
  ['Tank farm', -54, -13, -40, 12],
  ['Feed pumps & FV-092', -36, -6, -18, 3],
  ['Preheat & desalting', -26, -8, -7, 9],
  ['Heater H-1101', -4, -6, 3, 0],
  ['Fractionation', 8, -10, 16, 1],
  ['Pipe rack & pump alley', -50, -16.5, 52, -11.5],
  ['Overhead', 18, -6, 28, 0],
  ['Stabilizer', 28, -11, 35, 5],
  ['Rundown', 16, 6.5, 29, 9.5],
  ['Utilities', 40, -31, 58, -3],
  ['Flare', -52, -42, -44, -28],
  ['Buildings (CR / LAB / MCC)', -38, 24, 46, 36],
];
// Emergency assembly points (also signed in the 3D plant)
export const ASSEMBLY_POINTS = [['AP-1', 11, 21], ['AP-2', -46, 18], ['AP-3', 48, -1]];

// ---- P&ID rows: v = manual field valve (cdubridge id), cv = control valve, inst = controller tag,
//      eq = equipment, pump = pump tag, txt = note, end = destination
const PID_ROWS = [
  { title: 'Crude feed', nodes: ['eq:TK-6001', 'v:TKA', 'v:TKB', 'pump:P-6001A', 'v:SUCA', 'v:DISA', 'v:FVIN', 'cv:FV-092|PIC-011', 'v:FVOUT', 'v:FVBYP', 'inst:FIC-069', 'end:cold train'] },
  { title: 'Cold train branch A', nodes: ['txt:split', 'v:CAI', 'eq:E-1101/02', 'v:CAO', 'inst:TDIC-007', 'end:desalters'] },
  { title: 'Cold train branch B', nodes: ['txt:split', 'v:CBI', 'eq:E-1103/04', 'v:CBO', 'end:desalters'] },
  { title: 'Cold train bypass / drain', nodes: ['v:CBY', 'v:CDR', 'end:closed drain'] },
  { title: 'Desalting', nodes: ['cv:PDV-503|PDIC-503', 'eq:D-1101', 'inst:LIC-003', 'cv:PDV-506|PDIC-506', 'eq:D-1102', 'inst:LIC-006', 'pump:P-1118', 'v:P1118S', 'v:P1118D', 'pump:P-1119', 'v:P1119S', 'v:P1119D'] },
  { title: 'Booster & hot train', nodes: ['pump:P-1101A', 'v:P1101S', 'v:P1101D', 'v:HTI', 'eq:E-1105…08', 'v:HTO', 'eq:E-1109/E-1134', 'v:VNT', 'inst:TDIC-015', 'end:H-1101'] },
  { title: 'Hot train bypass / drain', nodes: ['v:HBY', 'v:HDR', 'end:closed drain'] },
  { title: 'Heater & column', nodes: ['eq:H-1101', 'inst:TIC-066', 'inst:AIC-063', 'eq:T-1101', 'inst:TIC-076', 'inst:LIC-007', 'eq:T-1102/03/04', 'inst:LIC-011', 'inst:LIC-013', 'inst:LIC-016'] },
  { title: 'Residue & top PA', nodes: ['pump:P-1106A', 'v:P1106S', 'v:P1106D', 'end:residue to storage', 'pump:P-1102A', 'v:P1102S', 'v:P1102D', 'eq:E-1112', 'end:T-1101 top'] },
  { title: 'Pumparounds', nodes: ['pump:P-1103A', 'v:P1103S', 'v:P1103D', 'inst:UIC-029', 'pump:P-1104A', 'v:P1104S', 'v:P1104D', 'inst:UIC-032', 'pump:P-1105A', 'v:P1105S', 'v:P1105D', 'inst:UIC-031'] },
  { title: 'Side-draw products', nodes: ['pump:P-1107A', 'v:P1107S', 'v:P1107D', 'eq:E-1114', 'pump:P-1112A', 'v:P1112S', 'v:P1112D', 'eq:T-1105', 'pump:P-1113A', 'v:P1113S', 'v:P1113D', 'eq:T-1106', 'inst:PIC-049'] },
  { title: 'Overhead & stabilizer', nodes: ['eq:E-1111', 'eq:D-1103', 'inst:LIC-038', 'inst:PIC-064', 'pump:P-1110', 'v:P1110S', 'v:P1110D', 'eq:T-1107', 'inst:TIC-060', 'inst:PIC-068', 'pump:P-1114', 'v:P1114S', 'v:P1114D', 'pump:P-1115', 'v:P1115S', 'v:P1115D'] },
  { title: 'Utilities', nodes: ['eq:CT-101', 'pump:P-401A', 'v:P401AS', 'v:P401AD', 'pump:P-401B', 'v:P401BS', 'v:P401BD', 'end:CW supply', 'pump:P-1122', 'v:P1122S', 'v:P1122D', 'inst:TIC-111', 'eq:B-101', 'eq:FL-901'] },
];
// tag of a P&ID node → the id the 3D plant uses for locating it
const LOCATE = {
  'P-6001A': 'P-6001', 'P-1101A': 'P-1101', 'E-1101/02': 'E-1101', 'E-1103/04': 'E-1101', 'E-1105…08': 'E-1101', 'E-1109/E-1134': 'E-1101',
  'D-1102': 'D-1101', 'T-1102/03/04': 'T-1102', 'P-1106A': 'P-1102', 'P-1102A': 'P-1102', 'P-1103A': 'P-1102', 'P-1104A': 'P-1102', 'P-1105A': 'P-1102',
  'P-1107A': 'P-1102', 'P-1112A': 'P-1102', 'P-1113A': 'P-1102', 'P-1110': 'P-1110', 'P-1114': 'T-1107', 'P-1115': 'T-1107', 'T-1106': 'T-1105',
  'P-401A': 'CT-101', 'P-401B': 'CT-101', 'P-1122': 'P-1102', 'P-1118': 'P-1101', 'P-1119': 'P-1101', 'FV-092': 'FV-092', 'PDV-503': 'D-1101', 'PDV-506': 'D-1101',
};

export function createPlantDocs({ bridge, sceneCtrl, equipment, getPlayers }) {
  const root = document.createElement('div');
  root.className = 'docs-overlay hidden';
  root.innerHTML = `
    <div class="docs-card">
      <div class="docs-head">
        <button class="docs-tab" data-tab="map">Plant map <kbd>M</kbd></button>
        <button class="docs-tab" data-tab="pid">P&amp;ID <kbd>P</kbd></button>
        <button class="docs-tab" data-tab="pfd">PFD <kbd>O</kbd></button>
        <input class="docs-search" placeholder="Search tag… (e.g. HV-1101AI, P-1104, TIC-066)">
        <button class="docs-close" title="Close (Esc)">✕</button>
      </div>
      <div class="docs-body">
        <div class="docs-view" data-view="map"><canvas class="docs-canvas"></canvas></div>
        <div class="docs-view" data-view="pid"><svg class="docs-svg pid-svg"></svg></div>
        <div class="docs-view" data-view="pfd"><svg class="docs-svg pfd-svg" viewBox="0 0 1200 520"></svg><div class="pfd-tables"></div></div>
        <div class="docs-info hidden"></div>
      </div>
      <div class="docs-foot">Fictional CDU Unit 11 training plant — not an approved document for any real refinery.</div>
    </div>`;
  document.body.appendChild(root);
  const $ = (s) => root.querySelector(s);
  const canvas = $('.docs-canvas');
  const pidSvg = $('.pid-svg');
  const pfdSvg = $('.pfd-svg');
  const info = $('.docs-info');
  let tab = 'map';
  let open = false;
  let sel = null;
  let search = '';
  let lastUpd = 0;

  const S = () => bridge.view()?.S;
  const pct = (k) => { const s = S(); return s?.fv?.pct?.[k] ?? (s?.fv?.[k] ? 100 : 0); };
  const valveCol = (k) => { const p = pct(k); return p >= 95 ? '#22c55e' : p <= 5 ? '#ef4444' : '#f59e0b'; };
  const vLabel = (k) => bridge.valveLabel(k);
  const vTag = (k) => { const m = /(HV-[\w]+|XV-[\w]+)$/.exec(vLabel(k)); return m ? m[1] : k; };
  const valveIds = () => bridge.valveKeys();

  // ---------------- selection info / actions
  function locateId(id) {
    if (valveIds().includes(id)) return id;
    return LOCATE[id] || (equipment[id] ? id : null);
  }
  function showInfo(id) {
    sel = id;
    const s = S();
    let html = '';
    if (valveIds().includes(id)) {
      const p = Math.round(pct(id));
      html = `<b>${esc(vTag(id))}</b><div>${esc(vLabel(id))}</div><div>Position: <b style="color:${valveCol(id)}">${p}%</b> (${s?.fv?.[id] ? 'commanded OPEN' : 'commanded SHUT'})</div>`;
    } else if (s?.ctl?.[id]) {
      const c = s.ctl[id], d = window.CDU?.CTL?.[id] || {};
      html = `<b>${esc(id)}</b><div>${esc(d.d || '')}</div><div>PV <b>${fmt(c.pv, d.dec ?? 1)}</b> ${esc(d.u || '')} · SP ${fmt(c.sp, d.dec ?? 1)} · OP ${fmt(c.op, 0)} % · ${esc(c.mode)}</div>`;
    } else {
      const m = equipment[LOCATE[id] || id];
      html = `<b>${esc(id)}</b><div>${esc(m?.name || '')}</div><div class="tp-muted">${esc(m?.role || '')}</div>`;
    }
    const loc = locateId(id);
    if (loc && sceneCtrl.getTargetPosition?.(loc)) {
      html += `<div class="docs-actions"><button class="btn" data-act="mark">Show marker in plant</button><button class="btn" data-act="walk">Walk there</button><button class="btn" data-act="map">On map</button></div>`;
    }
    info.innerHTML = `<button class="docs-close info-x" title="Close">✕</button>${html}`;
    info.classList.remove('hidden');
    info.querySelector('.info-x').addEventListener('click', () => { info.classList.add('hidden'); sel = null; refresh(); });
    info.querySelector('[data-act="mark"]')?.addEventListener('click', () => { sceneCtrl.setTaskMarker(loc); });
    info.querySelector('[data-act="walk"]')?.addEventListener('click', () => {
      const p = sceneCtrl.getTargetPosition(loc);
      sceneCtrl.setTaskMarker(loc);
      sceneCtrl.walkTo?.({ x: p.x, z: p.z + 0.8 });
      toggle(null, false);
    });
    info.querySelector('[data-act="map"]')?.addEventListener('click', () => { mapFocus(loc); setTab('map'); });
    if (tab === 'pid') renderPid();
  }

  // ---------------- MAP
  let mapView = null;   // { cx, cz, scale }
  let obstacles = null;
  function mapFocus(id) {
    const p = sceneCtrl.getTargetPosition?.(id);
    if (p && mapView) { mapView.cx = p.x; mapView.cz = p.z; mapView.scale = Math.max(mapView.scale, 9); }
  }
  function drawMap() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    const g = canvas.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!mapView) mapView = { cx: 0, cz: -2, scale: Math.min(w / 125, h / 85) };
    const { cx, cz, scale } = mapView;
    const X = (x) => (x - cx) * scale + w / 2, Y = (z) => (z - cz) * scale + h / 2;
    g.fillStyle = '#0b1522'; g.fillRect(0, 0, w, h);
    // grid 10 m
    g.strokeStyle = 'rgba(148,163,184,0.08)'; g.lineWidth = 1;
    for (let x = -100; x <= 100; x += 10) { g.beginPath(); g.moveTo(X(x), 0); g.lineTo(X(x), h); g.stroke(); }
    for (let z = -100; z <= 100; z += 10) { g.beginPath(); g.moveTo(0, Y(z)); g.lineTo(w, Y(z)); g.stroke(); }
    // areas
    g.font = '600 11px system-ui'; g.textBaseline = 'top';
    for (const [name, x0, z0, x1, z1] of AREAS) {
      g.fillStyle = 'rgba(56,189,248,0.06)'; g.fillRect(X(x0), Y(z0), (x1 - x0) * scale, (z1 - z0) * scale);
      g.strokeStyle = 'rgba(56,189,248,0.35)'; g.setLineDash([4, 3]); g.strokeRect(X(x0), Y(z0), (x1 - x0) * scale, (z1 - z0) * scale); g.setLineDash([]);
      g.fillStyle = 'rgba(186,230,253,0.85)'; g.fillText(name, X(x0) + 3, Y(z0) + 2);
    }
    // obstacles (ground level)
    if (!obstacles) obstacles = sceneCtrl.getMapObstacles?.() || [];
    g.fillStyle = 'rgba(148,163,184,0.35)';
    for (const o of obstacles) {
      if (o.b) g.fillRect(X(o.b[0]), Y(o.b[1]), Math.max(1, (o.b[2] - o.b[0]) * scale), Math.max(1, (o.b[3] - o.b[1]) * scale));
      else { g.beginPath(); g.arc(X(o.c[0]), Y(o.c[1]), Math.max(1, o.c[2] * scale), 0, Math.PI * 2); g.fill(); }
    }
    // assembly points
    for (const [name, x, z] of ASSEMBLY_POINTS) {
      g.fillStyle = '#16a34a'; g.fillRect(X(x) - 7, Y(z) - 7, 14, 14);
      g.fillStyle = '#fff'; g.font = '700 9px system-ui'; g.textBaseline = 'middle'; g.textAlign = 'center'; g.fillText('AP', X(x), Y(z));
      g.textAlign = 'left'; g.fillStyle = '#86efac'; g.fillText(name, X(x) + 9, Y(z));
    }
    // items
    const items = sceneCtrl.getMapItems?.() || [];
    const q = search.trim().toUpperCase();
    g.textBaseline = 'middle';
    for (const it of items) {
      const isValve = it.kind === 'valve';
      const label = isValve ? vTag(it.id) : it.id;
      const hit = q && (label.toUpperCase().includes(q) || it.id.toUpperCase().includes(q));
      if (isValve) {
        if (scale < 5 && !hit && sel !== it.id) continue;
        g.fillStyle = valveCol(it.id);
        g.beginPath(); g.arc(X(it.x), Y(it.z), hit || sel === it.id ? 5 : 3, 0, Math.PI * 2); g.fill();
        if (scale >= 9 || hit || sel === it.id) { g.fillStyle = '#fde68a'; g.font = '10px Consolas, monospace'; g.fillText(label, X(it.x) + 5, Y(it.z)); }
      } else if (equipment[it.id] || it.kind === 'room') {
        g.fillStyle = hit || sel === it.id ? '#facc15' : '#38bdf8';
        g.fillRect(X(it.x) - 4, Y(it.z) - 4, 8, 8);
        g.fillStyle = '#e2e8f0'; g.font = '600 10px system-ui'; g.fillText(it.id, X(it.x) + 6, Y(it.z));
      }
    }
    // crew + me
    for (const pl of getPlayers?.() || []) {
      if (!pl.pose) continue;
      g.fillStyle = pl.color || '#a78bfa';
      g.beginPath(); g.arc(X(pl.pose.x), Y(pl.pose.z), 5, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ddd6fe'; g.font = '600 10px system-ui'; g.fillText(pl.callsign || '', X(pl.pose.x) + 7, Y(pl.pose.z));
    }
    const me = sceneCtrl.getEngineerPosition?.();
    const pose = sceneCtrl.getEngineerPose?.();
    if (me) {
      const a = pose?.rotY ?? 0;
      g.save(); g.translate(X(me.x), Y(me.z)); g.rotate(-a + Math.PI);
      g.fillStyle = '#facc15'; g.strokeStyle = '#000'; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(0, -9); g.lineTo(6, 7); g.lineTo(0, 3); g.lineTo(-6, 7); g.closePath(); g.fill(); g.stroke();
      g.restore();
      g.fillStyle = '#fef08a'; g.font = '700 11px system-ui'; g.fillText('YOU', X(me.x) + 10, Y(me.z));
    }
    // north arrow + scale
    g.fillStyle = '#e2e8f0'; g.font = '700 12px system-ui'; g.textAlign = 'center'; g.fillText('N ↑', w - 24, 16); g.textAlign = 'left';
    g.fillRect(12, h - 14, 10 * scale, 2); g.font = '10px system-ui'; g.fillText('10 m', 14, h - 22);
  }
  // map interaction: wheel zoom, drag pan, click select
  let drag = null;
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); if (mapView) mapView.scale = Math.min(40, Math.max(2, mapView.scale * (e.deltaY < 0 ? 1.2 : 1 / 1.2))); drawMap(); }, { passive: false });
  canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, moved: false }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag || !mapView) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
    mapView.cx -= dx / mapView.scale; mapView.cz -= dy / mapView.scale;
    drag.x = e.clientX; drag.y = e.clientY;
    drawMap();
  });
  canvas.addEventListener('pointerup', (e) => {
    const d = drag; drag = null;
    if (!d || d.moved || !mapView) return;
    const r = canvas.getBoundingClientRect();
    const x = (e.clientX - r.left - r.width / 2) / mapView.scale + mapView.cx;
    const z = (e.clientY - r.top - r.height / 2) / mapView.scale + mapView.cz;
    let best = null, bd = 12 / mapView.scale + 0.6;
    for (const it of sceneCtrl.getMapItems?.() || []) {
      if (it.kind === 'valve' && mapView.scale < 5) continue;
      const dd = Math.hypot(it.x - x, it.z - z);
      if (dd < bd) { bd = dd; best = it; }
    }
    if (best) showInfo(best.id);
    drawMap();
  });

  // ---------------- P&ID
  const NODE_W = { eq: 92, pump: 60, v: 54, cv: 66, inst: 58, txt: 40, end: 96 };
  let pidVB = null;
  let pidLayout = null;
  function layoutPid() {
    const rows = [];
    let y = 40;
    for (const row of PID_ROWS) {
      let x = 150;
      const nodes = row.nodes.map((n) => {
        const [type, rest] = n.split(':');
        const [id, ctl] = rest.split('|');
        const node = { type, id, ctl, x, y };
        x += NODE_W[type] + 18;
        return node;
      });
      rows.push({ title: row.title, y, nodes, x1: x });
      y += 78;
    }
    pidLayout = { rows, w: Math.max(...rows.map((r) => r.x1)) + 40, h: y };
  }
  function nodeText(n) {
    if (n.type === 'v') return vTag(n.id);
    return n.id;
  }
  function renderPid() {
    if (!pidLayout) layoutPid();
    const s = S();
    const q = search.trim().toUpperCase();
    if (!pidVB) pidVB = { x: 0, y: 0, w: pidLayout.w, h: pidLayout.h };
    pidSvg.setAttribute('viewBox', `${pidVB.x} ${pidVB.y} ${pidVB.w} ${pidVB.h}`);
    let g = '';
    for (const row of pidLayout.rows) {
      const rowSel = row.nodes.some((n) => n.id === sel);
      g += `<text x="10" y="${row.y + 4}" class="pid-row">${esc(row.title)}</text>`;
      g += `<line x1="140" y1="${row.y}" x2="${row.x1 - 10}" y2="${row.y}" class="pid-line${rowSel ? ' sel' : ''}"/>`;
      for (const n of row.nodes) {
        const hit = q && (nodeText(n).toUpperCase().includes(q) || n.id.toUpperCase().includes(q) || (n.ctl || '').toUpperCase().includes(q));
        const cls = `pid-node${hit ? ' hit' : ''}${sel === n.id || sel === n.ctl ? ' sel' : ''}`;
        const cx = n.x + NODE_W[n.type] / 2, cy = row.y;
        let shape = '';
        if (n.type === 'eq') shape = `<rect x="${n.x}" y="${cy - 17}" width="${NODE_W.eq}" height="34" rx="6" class="pid-eq"/><text x="${cx}" y="${cy + 4}" class="pid-t">${esc(n.id)}</text>`;
        else if (n.type === 'pump') {
          const key = n.id.replace('P-', 'P').replace(/A$/, '');
          const run = s?.eq?.[key];
          shape = `<circle cx="${cx}" cy="${cy}" r="15" class="pid-pump" style="fill:${run ? '#14532d' : '#1e293b'}"/><path d="M${cx - 9} ${cy + 9} L${cx + 15} ${cy}" class="pid-pl"/><text x="${cx}" y="${cy + 30}" class="pid-t">${esc(n.id)}${run ? ' ▶' : ''}</text>`;
        } else if (n.type === 'v') {
          const col = valveCol(n.id);
          shape = `<path d="M${cx - 12} ${cy - 8} L${cx + 12} ${cy + 8} L${cx + 12} ${cy - 8} L${cx - 12} ${cy + 8} Z" style="fill:${col}" class="pid-v"/><text x="${cx}" y="${cy - 13}" class="pid-t small">${esc(vTag(n.id))}</text><text x="${cx}" y="${cy + 21}" class="pid-t small">${Math.round(pct(n.id))}%</text>`;
        } else if (n.type === 'cv') {
          const c = s?.ctl?.[n.ctl];
          shape = `<path d="M${cx - 12} ${cy - 8} L${cx + 12} ${cy + 8} L${cx + 12} ${cy - 8} L${cx - 12} ${cy + 8} Z" class="pid-cv"/><path d="M${cx - 9} ${cy - 14} A9 9 0 0 1 ${cx + 9} ${cy - 14} Z" class="pid-cv"/><line x1="${cx}" y1="${cy - 14}" x2="${cx}" y2="${cy}" class="pid-pl"/><text x="${cx}" y="${cy - 19}" class="pid-t small">${esc(n.id)}</text><text x="${cx}" y="${cy + 21}" class="pid-t small">${c ? `${fmt(c.op, 0)}% ${c.mode}` : ''}</text>`;
        } else if (n.type === 'inst') {
          const c = s?.ctl?.[n.id], d = window.CDU?.CTL?.[n.id] || {};
          shape = `<line x1="${cx}" y1="${cy - 4}" x2="${cx}" y2="${cy - 14}" class="pid-dash"/><circle cx="${cx}" cy="${cy - 28}" r="15" class="pid-inst"/><text x="${cx}" y="${cy - 25}" class="pid-t small">${esc(n.id)}</text><text x="${cx}" y="${cy + 14}" class="pid-t small live">${c ? `${fmt(c.pv, d.dec ?? 1)} ${esc(d.u || '')}` : ''}</text>`;
        } else if (n.type === 'txt') shape = `<text x="${cx}" y="${cy - 6}" class="pid-t small">${esc(n.id)}</text>`;
        else if (n.type === 'end') shape = `<path d="M${n.x} ${cy - 9} L${n.x + NODE_W.end - 12} ${cy - 9} L${n.x + NODE_W.end} ${cy} L${n.x + NODE_W.end - 12} ${cy + 9} L${n.x} ${cy + 9} Z" class="pid-end"/><text x="${cx - 4}" y="${cy + 4}" class="pid-t small">${esc(n.id)}</text>`;
        g += `<g class="${cls}" data-id="${esc(n.type === 'cv' ? n.ctl || n.id : n.id)}" data-node="${esc(n.id)}">${shape}</g>`;
      }
    }
    pidSvg.innerHTML = g;
  }
  pidSvg.addEventListener('click', (e) => {
    const gEl = e.target.closest('g[data-id]');
    if (!gEl || pidDrag?.moved) return;
    const node = gEl.dataset.node, id = gEl.dataset.id;
    showInfo(window.CDU?.CTL?.[id] ? id : node);
  });
  let pidDrag = null;
  pidSvg.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (!pidVB) return;
    const r = pidSvg.getBoundingClientRect();
    const fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
    const k = e.deltaY < 0 ? 0.85 : 1 / 0.85;
    const nw = Math.min(pidLayout.w * 1.5, Math.max(200, pidVB.w * k)), nh = nw * (pidVB.h / pidVB.w);
    pidVB.x += (pidVB.w - nw) * fx; pidVB.y += (pidVB.h - nh) * fy; pidVB.w = nw; pidVB.h = nh;
    renderPid();
  }, { passive: false });
  pidSvg.addEventListener('pointerdown', (e) => { pidDrag = { x: e.clientX, y: e.clientY, moved: false }; });
  pidSvg.addEventListener('pointermove', (e) => {
    if (!pidDrag || !pidVB || e.buttons !== 1) return;
    const r = pidSvg.getBoundingClientRect();
    const dx = (e.clientX - pidDrag.x) * pidVB.w / r.width, dy = (e.clientY - pidDrag.y) * pidVB.h / r.height;
    if (Math.abs(dx) + Math.abs(dy) > 2) pidDrag.moved = true;
    pidVB.x -= dx; pidVB.y -= dy; pidDrag.x = e.clientX; pidDrag.y = e.clientY;
    renderPid();
  });
  pidSvg.addEventListener('pointerup', () => { setTimeout(() => { pidDrag = null; }, 0); });
  function pidFocus() {
    const q = search.trim().toUpperCase();
    if (!q || !pidLayout) return;
    for (const row of pidLayout.rows) for (const n of row.nodes) {
      if (nodeText(n).toUpperCase().includes(q) || n.id.toUpperCase().includes(q) || (n.ctl || '').toUpperCase().includes(q)) {
        pidVB = { x: n.x - 300, y: row.y - 150, w: 800, h: 800 * (pidLayout.h / pidLayout.w) };
        return;
      }
    }
  }

  // ---------------- PFD (live)
  function renderPfd() {
    const s = S();
    if (!s) return;
    const p = s.p;
    const box = (x, y, w, h, t, sub = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" class="pfd-box"/><text x="${x + w / 2}" y="${y + 20}" class="pfd-t">${esc(t)}</text><text x="${x + w / 2}" y="${y + 38}" class="pfd-s">${sub}</text>`;
    const arrow = (x1, y1, x2, y2, lbl) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="pfd-l" marker-end="url(#ah)"/><text x="${(x1 + x2) / 2}" y="${(y1 + y2) / 2 - 6}" class="pfd-v">${lbl}</text>`;
    let g = '<defs><marker id="ah" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0 0 L8 4 L0 8 Z" fill="#7dd3fc"/></marker></defs>';
    g += box(20, 200, 120, 60, 'TK-6001', `${fmt(p.Fin)} t/h`);
    g += arrow(140, 230, 200, 230, `${fmt(p.Fin)} t/h · 50 °C`);
    g += box(200, 190, 140, 80, 'Cold train', `E-1101…04 · ${fmt(p.Qcold, 1)} MW`);
    g += arrow(340, 230, 400, 230, `${fmt(p.Tcold)} °C`);
    g += box(400, 190, 120, 80, 'Desalters', `${fmt(p.Tdes)} °C · salt ${fmt(p.salt, 1)}`);
    g += arrow(520, 230, 580, 230, `${fmt(p.F)} t/h`);
    g += box(580, 190, 140, 80, 'Hot train', `E-1105…34 · ${fmt(p.Qhot, 1)} MW`);
    g += arrow(720, 230, 770, 230, `${fmt(p.Thot)} °C`);
    g += box(770, 180, 130, 100, 'H-1101', `COT ${fmt(p.COT)} °C · η ${fmt((p.eta || 0) * 100)}%`);
    g += arrow(900, 230, 960, 230, `${fmt(p.COT)} °C`);
    g += `<rect x="960" y="40" width="90" height="420" rx="40" class="pfd-box"/><text x="1005" y="70" class="pfd-t">T-1101</text><text x="1005" y="90" class="pfd-s">${fmt(p.Ptop, 2)} kg/cm²g</text><text x="1005" y="250" class="pfd-s">bottom ${fmt(p.Tbot)} °C</text>`;
    const prods = [['Off gas / LPG', p.Flpg, 1], ['Naphtha', p.Fnap, 0], ['Kerosene', p.Fkero, 0], ['LGO', p.Flgo, 0], ['HGO', p.Fhgo, 0], ['Residue', p.FresProd, 0]];
    prods.forEach(([n, f, d], i) => { const y = 70 + i * 72; g += arrow(1050, y, 1120, y, ''); g += `<text x="1124" y="${y + 4}" class="pfd-p">${n}</text><text x="1124" y="${y + 20}" class="pfd-s left">${fmt(f, d)} t/h</text>`; });
    g += `<text x="1005" y="120" class="pfd-s">top ${fmt(p.Ttop)} °C</text>`;
    g += `<text x="20" y="40" class="pfd-h">PFD — CDU Unit 11 (live)</text><text x="20" y="60" class="pfd-s left">Charge ${fmt(p.F)} t/h · heater inlet ${fmt(p.Tin)} °C · O₂ ${fmt(p.O2, 1)} % · stack ${fmt(p.Tstack)} °C</text>`;
    pfdSvg.innerHTML = g;
    // balances
    const out = (p.Flpg || 0) + (p.Fnap || 0) + (p.Fkero || 0) + (p.Flgo || 0) + (p.Fhgo || 0) + (p.FresProd || 0);
    const closure = p.F > 1 ? (out / p.F) * 100 : 0;
    const rec = (p.Qcold || 0) + (p.Qhot || 0);
    const absorbed = p.Qabs || 0, fired = p.Qfired || 0;
    $('.pfd-tables').innerHTML = `
      <table class="pfd-tab"><tr><th colspan="2">Material balance (t/h)</th></tr>
        <tr><td>Crude charge</td><td>${fmt(p.F)}</td></tr>
        ${prods.map(([n, f, d]) => `<tr><td>${n}</td><td>${fmt(f, d)}</td></tr>`).join('')}
        <tr><td><b>Products total</b></td><td><b>${fmt(out)}</b></td></tr>
        <tr><td>Closure</td><td>${fmt(closure, 1)} %</td></tr></table>
      <table class="pfd-tab"><tr><th colspan="2">Energy balance (MW)</th></tr>
        <tr><td>Cold train recovery</td><td>${fmt(p.Qcold, 1)}</td></tr>
        <tr><td>Hot train recovery</td><td>${fmt(p.Qhot, 1)}</td></tr>
        <tr><td><b>Preheat recovered</b></td><td><b>${fmt(rec, 1)}</b></td></tr>
        <tr><td>Heater fired duty</td><td>${fmt(fired, 1)}</td></tr>
        <tr><td>Heater absorbed duty</td><td>${fmt(absorbed, 1)}</td></tr>
        <tr><td>Furnace efficiency η</td><td>${fmt((p.eta || 0) * 100, 1)} %</td></tr>
        <tr><td>Pumparounds (top / kero / LGO / HGO)</td><td>${fmt(p.Qtpa, 1)} / ${fmt(p.QkPA, 1)} / ${fmt(p.QlPA, 1)} / ${fmt(p.QhPA, 1)}</td></tr></table>
      <table class="pfd-tab"><tr><th colspan="2">Engineer checks</th></tr>
        <tr><td>Preheat in service (cold / hot)</td><td>${fmt((p.fxCold ?? 1) * 100)} % / ${fmt((p.fxHot ?? 1) * 100)} %</td></tr>
        <tr><td>Preheat fouling</td><td>${fmt(p.foulPre, 1)} %</td></tr>
        <tr><td>Heater coil coke</td><td>${fmt(p.coke, 2)}</td></tr>
        <tr><td>Max tube skin</td><td>${fmt(p.skinMax)} °C</td></tr>
        <tr><td>Desalted salt / BS&amp;W</td><td>${fmt(p.salt, 1)} PTB / ${fmt(p.bsw, 2)} %</td></tr>
        <tr><td colspan="2"><a href="dcs/manual.html" target="_blank" rel="noopener">Operating manual &amp; process notes ↗</a> · DCS trends: press Q</td></tr></table>`;
  }

  // ---------------- tabs / open
  function setTab(t) {
    tab = t;
    for (const b of root.querySelectorAll('.docs-tab')) b.classList.toggle('active', b.dataset.tab === t);
    for (const v of root.querySelectorAll('.docs-view')) v.classList.toggle('hidden', v.dataset.view !== t);
    refresh(true);
  }
  function refresh() {
    if (!open) return;
    if (tab === 'map') drawMap();
    else if (tab === 'pid') renderPid();
    else renderPfd();
  }
  function toggle(t, force) {
    const want = typeof force === 'boolean' ? force : !(open && (t == null || t === tab));
    open = want;
    root.classList.toggle('hidden', !open);
    if (open && t) setTab(t);
    else if (open) setTab(tab);
    return open;
  }
  for (const b of root.querySelectorAll('.docs-tab')) b.addEventListener('click', () => setTab(b.dataset.tab));
  $('.docs-close').addEventListener('click', () => toggle(null, false));
  const sInput = $('.docs-search');
  sInput.addEventListener('input', () => { search = sInput.value; if (tab === 'pid') pidFocus(); refresh(); });
  sInput.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); toggle(null, false); } });
  window.addEventListener('keydown', (e) => { if (open && e.key === 'Escape') { toggle(null, false); } });
  window.addEventListener('resize', () => refresh());

  return {
    toggle,
    isOpen: () => open,
    update() {
      if (!open) return;
      const now = performance.now();
      if (now - lastUpd < 500) return;
      lastUpd = now;
      refresh();
    },
  };
}
