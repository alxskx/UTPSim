/**
 * Procedure & task panel (key T): current procedure / DCS step, the field and engineer tasks it needs,
 * crew tasks assigned from the panel, field reports and engineer recommendations.
 * Difficulty: beginner = full text + 3D marker, intermediate = checklist only, expert = minimal.
 */
import { DIFFICULTIES } from './procedures.js';
import { ROLES } from './roles.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ROLE_BADGE = { field: ['FIELD', '#22c55e'], board: ['PANEL', '#38bdf8'], engineer: ['ENGINEER', '#f97316'], hse: ['HSE', '#16a34a'] };
const KIND_TXT = { open: 'OPEN', close: 'CLOSE', inspect: 'INSPECT', check: 'CHECK' };

export function createTaskPanel({ bridge, sceneCtrl, getRole, getName, isSolo, toast, sendChat, equipmentIds }) {
  const el = document.createElement('div');
  el.id = 'task-panel';
  el.className = 'task-panel hidden';
  document.body.appendChild(el);
  let diff = 'beginner';
  try { diff = localStorage.getItem('cdugame.difficulty') || 'beginner'; } catch { /* private */ }
  if (!DIFFICULTIES[diff]) diff = 'beginner';
  let open = false;
  let lastRender = 0;
  let markerId = null;
  let form = { target: '', kind: 'open', to: 'FIELD', report: '', rec: '' };

  const role = () => getRole();
  const isMine = (t) => {
    if (isSolo()) return true;
    const r = ROLES[role()];
    if (t.role === 'field') return !!r?.field;
    if (t.role === 'engineer') return role() === 'engineer';
    if (t.role === 'board') return !!r?.dcs;
    return true;
  };
  const label = (k) => (bridge.valveLabel(k) !== k ? bridge.valveLabel(k) : k);
  /** Plant tag for display: HV-… / XV-… for field valves, the equipment tag otherwise. */
  const dispTag = (k) => { const m = /((?:HV|XV)-[\w]+)$/.exec(bridge.valveLabel(k) || ''); return m ? m[1] : k; };

  function distTo(id) {
    const p = sceneCtrl.getTargetPosition?.(id);
    const me = sceneCtrl.getEngineerPosition?.();
    if (!p || !me) return '';
    const dx = p.x - me.x, dz = p.z - me.z;
    const d = Math.hypot(dx, dz);
    if (d < 2.5) return 'here';
    const dirs = ['E', 'NE', 'N', 'NW', 'W', 'SW', 'S', 'SE'];
    // plant axes: -z is north on the map
    const a = Math.atan2(-dz, dx);
    return `${Math.round(d)} m ${dirs[((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8]}`;
  }

  function nextTaskForMe(ev) {
    const pool = [...ev.crew.filter((t) => !t.done && (t.to === 'FIELD' || t.to === getName())), ...ev.tasks.filter((t) => t.available && !t.done)];
    return pool.find((t) => isMine({ role: t.crew ? 'field' : t.role }) && t.nextTarget) || null;
  }

  function taskRow(t, { expert, crew = false } = {}) {
    const [bTxt, bCol] = ROLE_BADGE[crew ? 'field' : t.role] || ['CREW', '#94a3b8'];
    const status = t.done ? '<span class="tp-ok">✔ done</span>' : t.available ? '<span class="tp-warn">● to do</span>' : '<span class="tp-muted">locked</span>';
    if (expert) return `<li class="${t.done ? 'done' : ''}"><span class="tp-badge" style="background:${bCol}">${bTxt}</span> ${status}</li>`;
    const tag = t.nextTarget ? `<b class="tp-tag">${esc(dispTag(t.nextTarget))}</b>` : '';
    const where = !t.done && t.nextTarget && diff === 'beginner' ? ` <span class="tp-muted">${esc(distTo(t.nextTarget))}</span>` : '';
    const pre = !crew && t.stepText && !t.done ? `<div class="tp-pre">Needed for DCS step ${t.step + 1}</div>` : '';
    const by = crew ? `<div class="tp-pre">from ${esc(t.by)} → ${esc(t.to)}${t.done && t.doneBy ? ` · done by ${esc(t.doneBy)}` : ''}</div>` : '';
    const confirm = crew && !t.done && isMine({ role: 'field' }) ? ` <button class="btn-mini" data-confirm="${t.id}">Confirm done</button>` : '';
    const remove = crew && (isSolo() || ROLES[role()]?.dcs) ? ` <button class="btn-mini" data-remove="${t.id}">✕</button>` : '';
    return `<li class="${t.done ? 'done' : ''}"><span class="tp-badge" style="background:${bCol}">${bTxt}</span> ${KIND_TXT[t.kind] || ''} ${tag}${where} ${status}${confirm}${remove}<div>${esc(t.text)}</div>${pre}${by}</li>`;
  }

  function render() {
    const ev = bridge.procedure();
    if (!ev) { el.innerHTML = '<div class="tp-head"><b>Procedure</b></div><p>Loading plant…</p>'; return; }
    const expert = diff === 'expert';
    const { P, cur, proc } = ev;
    let h = `<div class="tp-head"><b>Procedure &amp; tasks</b><span class="tp-keys">[T] close</span>
      <select id="tp-diff">${Object.entries(DIFFICULTIES).map(([k, d]) => `<option value="${k}"${k === diff ? ' selected' : ''}>${d.label}</option>`).join('')}</select></div>
      <div class="tp-muted tp-small">${esc(DIFFICULTIES[diff].desc)}</div>`;
    if (!proc || !P) {
      h += '<p class="tp-muted">No start-up or shutdown procedure is running. Pick <b>Full unit start-up</b> or <b>Controlled shutdown</b> in the Shift menu (Esc) to begin a guided procedure. Crew tasks and reports work at any time.</p>';
    } else {
      const n = P.steps.length;
      const done = proc.complete != null;
      const pending = ev.tasks.filter((t) => t.available && !t.done && t.gate);
      h += `<div class="tp-proc"><div><b>${esc(P.title)}</b> · ${done ? 'COMPLETE' : `step ${Math.min(cur + 1, n)} / ${n}`}</div>`;
      if (!done) {
        const step = P.steps[cur];
        h += `<div class="tp-step"><span class="tp-badge" style="background:${ROLE_BADGE.board[1]}">PANEL</span> ${expert ? `DCS step ${cur + 1}` : esc(step[0])}
          <div class="tp-pre">DCS page: ${esc(step[1])}${pending.length ? ` · waiting for ${pending.length} field task(s)` : ''}</div></div>`;
      }
      h += '</div>';
      const now = ev.tasks.filter((t) => t.available && (!t.done || t.step === cur));
      const later = ev.tasks.filter((t) => !t.available).slice(0, expert ? 0 : 4);
      const verif = ev.tasks.filter((t) => t.kind === 'inspect' && t.available && !t.done);
      h += `<div class="tp-sec">Current field / engineer tasks</div><ul class="tp-list">${now.length ? now.map((t) => taskRow(t, { expert })).join('') : '<li class="tp-muted">none — the panel operator can carry on</li>'}</ul>`;
      if (verif.length && !expert) h += `<div class="tp-sec">Outstanding field verification</div><ul class="tp-list">${verif.map((t) => `<li><b class="tp-tag">${esc(t.targets[0])}</b> ${esc(t.text)}</li>`).join('')}</ul>`;
      if (later.length) h += `<div class="tp-sec">Next available</div><ul class="tp-list">${later.map((t) => taskRow(t, { expert })).join('')}</ul>`;
    }
    // crew tasks
    const canAssign = isSolo() || ROLES[role()]?.dcs;
    h += `<div class="tp-sec">Crew tasks</div><ul class="tp-list">${ev.crew.length ? ev.crew.slice(0, 8).map((t) => taskRow(t, { crew: true })).join('') : '<li class="tp-muted">none assigned</li>'}</ul>`;
    if (canAssign) {
      const opts = [...bridge.valveKeys().map((k) => [k, label(k)]), ...equipmentIds.map((k) => [k, k])];
      h += `<div class="tp-form"><select id="tp-kind">${Object.entries(KIND_TXT).map(([k, v]) => `<option value="${k}"${form.kind === k ? ' selected' : ''}>${v}</option>`).join('')}</select>
        <select id="tp-target">${opts.map(([k, v]) => `<option value="${esc(k)}"${form.target === k ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select>
        <button class="btn" id="tp-assign">Assign to field</button></div>`;
    }
    // reports & recommendations
    if (isSolo() || ROLES[role()]?.field) {
      h += `<div class="tp-sec">Report an abnormal condition</div><div class="tp-form"><input id="tp-report" maxlength="160" placeholder="e.g. P-1104A seal leaking, high vibration" value="${esc(form.report)}"><button class="btn" id="tp-send-report">Report</button></div>`;
    }
    if (isSolo() || role() === 'engineer') {
      h += `<div class="tp-sec">Engineer recommendation</div><div class="tp-form"><input id="tp-rec" maxlength="160" placeholder="e.g. Reduce COT 5 °C, clean E-1105 at next turnaround" value="${esc(form.rec)}"><button class="btn" id="tp-send-rec">Post</button></div>`;
    }
    const msgs = [...ev.gp.reports.slice(0, 3).map((r) => ['REPORT', r]), ...ev.gp.recs.slice(0, 3).map((r) => ['REC', r])];
    if (msgs.length) h += `<ul class="tp-list tp-msgs">${msgs.map(([k, r]) => `<li><span class="tp-badge" style="background:${k === 'REPORT' ? '#ef4444' : '#f97316'}">${k}</span> <b>${esc(r.by)}</b>${r.tag ? ` · ${esc(r.tag)}` : ''}: ${esc(r.text)}</li>`).join('')}</ul>`;
    el.innerHTML = h;
    wire();
  }

  function wire() {
    el.querySelector('#tp-diff')?.addEventListener('change', (e) => {
      diff = e.target.value;
      try { localStorage.setItem('cdugame.difficulty', diff); } catch { /* private */ }
      if (isSolo()) bridge.cmd({ type: 'level', v: diff === 'expert' ? 'hard' : 'easy' });
      render();
    });
    const keep = (id, key) => el.querySelector(id)?.addEventListener('input', (e) => { form[key] = e.target.value; });
    keep('#tp-report', 'report');
    keep('#tp-rec', 'rec');
    el.querySelector('#tp-kind')?.addEventListener('change', (e) => { form.kind = e.target.value; });
    el.querySelector('#tp-target')?.addEventListener('change', (e) => { form.target = e.target.value; });
    el.querySelector('#tp-assign')?.addEventListener('click', () => {
      const target = form.target || el.querySelector('#tp-target')?.value;
      if (!target) return;
      bridge.game('assign', { kind: form.kind, target, to: 'FIELD', by: getName() });
      sendChat?.(`[TASK] ${KIND_TXT[form.kind]} ${label(target)}`);
      toast('Task sent to the field operators');
      setTimeout(render, 300);
    });
    el.querySelector('#tp-send-report')?.addEventListener('click', () => {
      const text = form.report.trim();
      if (!text) return;
      const tag = sceneCtrl.getNearbyEquipment?.()?.id || '';
      bridge.game('report', { tag, text, by: getName() });
      sendChat?.(`[FIELD REPORT] ${tag ? `${tag}: ` : ''}${text}`);
      form.report = '';
      toast('Report sent to the panel (DCS alert + journal)');
      setTimeout(render, 300);
    });
    el.querySelector('#tp-send-rec')?.addEventListener('click', () => {
      const text = form.rec.trim();
      if (!text) return;
      bridge.game('rec', { text, by: getName() });
      sendChat?.(`[ENGINEER] ${text}`);
      form.rec = '';
      setTimeout(render, 300);
    });
    for (const b of el.querySelectorAll('[data-confirm]')) b.addEventListener('click', () => { bridge.game('confirm', { id: Number(b.dataset.confirm), by: getName() }); setTimeout(render, 300); });
    for (const b of el.querySelectorAll('[data-remove]')) b.addEventListener('click', () => { bridge.game('removeTask', { id: Number(b.dataset.remove), by: getName() }); setTimeout(render, 300); });
  }

  function update() {
    const now = performance.now();
    if (now - lastRender < 600) return;
    lastRender = now;
    const ev = bridge.procedure();
    // 3D marker (beginner only) on the next task for this player, even with the panel closed
    let want = null;
    if (ev && diff === 'beginner') want = nextTaskForMe(ev)?.nextTarget || null;
    if (want !== markerId) { markerId = want; sceneCtrl.setTaskMarker?.(want); }
    // don't rebuild while the user is typing in a field of the panel
    if (open && !el.contains(document.activeElement)) render();
  }

  return {
    toggle(force) {
      open = typeof force === 'boolean' ? force : !open;
      el.classList.toggle('hidden', !open);
      if (open) render();
      return open;
    },
    isOpen: () => open,
    update,
    difficulty: () => diff,
  };
}
