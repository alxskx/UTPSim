import { PUMP_STEPS, shiftSummary, workAllowed } from './shiftwork.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (value) => value.toFixed(1);

export function handoverDetails({ alarms, stopped, trips, permit, pump }) {
  const alarmList = alarms.slice(0, 5).map(({ prio, tag }) => `P${prio} ${tag}`);
  if (alarms.length > 5) alarmList.push(`+${alarms.length - 5} more`);
  const rows = [
    ['Standing alarms', alarmList.join(' · ') || 'None'],
    ['Stopped equipment', stopped.join(' · ') || 'None'],
    ['Tripped or out of service', trips.join(' · ') || 'None'],
    ['H-1101 permit', permit?.status || 'None issued'],
  ];
  if (pump) rows.push(['P-6001 exercise', PUMP_STEPS[pump.stage]]);
  return `<dl class="shift-record">${rows.map(([key, value]) => `<div><dt>${key}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>`;
}

export function createShiftPanel({ CDU, getState, getContext, sendWork, openTrend, operatePump }) {
  let lastKey = '';
  let body;
  function render(container, station) {
    body = container;
    const S = getState();
    if (!S) return;
    const { pump, permit } = shiftSummary(S);
    const ctx = getContext();
    const unit = station || S.fv?.duty || 'A';
    const reading = CDU.pumpReadings(S, unit);
    const boardReady = reading.running && !S.frozen && S.circ === 'NORMAL' && !S.fv?.bad && reading.discharge >= CDU.PUMP_LOW_BAR;
    const numbers = [fmt(reading.suction), fmt(reading.discharge)];
    const key = JSON.stringify([station, pump?.stage, pump?.unit, pump?.report, permit, ctx, unit,
      numbers, Math.round(reading.suctionValve), Math.round(reading.dischargeValve), reading.running, reading.clue, boardReady]);
    if (lastKey === key) return;
    lastKey = key;
    const action = (op, label) => workAllowed(op, ctx) ? `<button class="btn" type="button" data-work="${op}">${label}</button>` : '';
    const button = (op, label) => `<button class="btn" type="button" data-work="${op}">${label}</button>`;
    const status = pump ? PUMP_STEPS[pump.stage] : 'Start this exercise from CR-101 with the duty pump running at normal pressure.';
    const report = pump?.report;
    const finished = pump && ['complete', 'cancelled'].includes(pump.stage);
    let controls = '';
    if (!station) {
      if ((!pump || finished) && boardReady) controls += action('pumpStart', pump ? 'Start another exercise' : 'Start pump exercise');
      if (pump?.stage === 'alarm') controls += action('pumpDispatch', 'Dispatch field check by radio');
      if (pump?.stage === 'reported') controls += action('pumpAuthorize', 'Authorize simulator repair');
      if (pump?.stage === 'ready') controls += action('pumpVerify', 'Confirm pressure recovery');
      if (ctx.inControl) controls += button('trend', 'Open pump trend');
      if (pump && !finished) controls += action('pumpCancel', 'End exercise');
    } else if (ctx.pump === station) {
      if (station === pump?.unit && pump.stage === 'dispatched' && workAllowed('pumpReport', ctx)) {
        controls += `<label>Field finding <select id="pump-finding">
          <option value="">Select a finding</option><option value="strainer">Suction restriction</option>
          <option value="recycle">Recycle valve passing</option></select></label>${action('pumpReport', 'Radio gauge readings and finding')}`;
      }
      if (station === pump?.unit && pump.stage === 'authorized') controls += action('pumpRepair', 'Apply authorized simulator repair');
      if (ctx.solo || ['field', 'engineer', 'hse'].includes(ctx.role)) controls += button('motor', reading.running ? 'Stop local pump' : 'Start local pump');
    }

    let permitControls = '';
    if (!permit || permit.status === 'closed') permitControls += action('permitRequest', 'Request access permit');
    if (permit?.status === 'requested') permitControls += action('permitIssue', ctx.solo ? 'Approve with scripted HSE' : 'Issue access permit');
    if (permit?.status === 'held') permitControls += action('permitResume', 'Lift stop-work hold');
    else permitControls += action('permitStop', 'Suspend heater work');
    if (permit?.status === 'active' && permit.inspectedAt != null) permitControls += action('permitClose', 'Sign off and close permit');

    const previousFinding = body.querySelector('#pump-finding')?.value;
    body.innerHTML = `
      <section class="shift-work-section">
        <h3>${station ? `P-6001${station} local instruments` : 'Crude charge pump exercise'}</h3>
        <p>${esc(status)}${pump && !station ? ` Assigned station P-6001${pump.unit}.` : ''}</p>
        ${station || ctx.inControl ? `<p class="instrument-reading">P-6001${unit} · ${reading.running ? 'Running' : 'Stopped'} · PI-6001S ${fmt(reading.suction)} bar(g) · PI-6001D ${fmt(reading.discharge)} bar(g)</p>` : ''}
        ${station ? `<p>Suction block ${Math.round(reading.suctionValve)}% open · Discharge block ${Math.round(reading.dischargeValve)}% open</p><p>${esc(reading.clue)}</p>` : ''}
        ${report && !station ? `<p>Radio report from ${esc(report.by)} · ${esc(report.finding)} · ${fmt(report.suction)} / ${fmt(report.discharge)} bar(g) suction / discharge</p>` : ''}
        <div class="shift-work-actions">${controls}</div>
      </section>
      ${station ? '' : `<section class="shift-work-section">
        <h3>H-1101 permit board</h3>
        <p>Status · ${esc(permit?.status || 'No permit')}${permit?.heldBy ? ' · Held by ' + esc(permit.heldBy) : ''}</p>
        <p>${permit?.inspectedAt != null ? 'First-platform inspection recorded.' : 'The first platform requires an active permit, a harness, and a lifeline clip. Issue and resume permits from CR-101.'}</p>
        <div class="shift-work-actions">${permitControls}</div>
      </section>`}`;
    const finding = body.querySelector('#pump-finding');
    if (finding && previousFinding) finding.value = previousFinding;
  }

  function click(event) {
    const op = event.target.closest('[data-work]')?.dataset.work;
    if (!op) return;
    if (op === 'trend') openTrend();
    else if (op === 'motor') operatePump();
    else if (op === 'pumpReport') {
      const select = body.querySelector('#pump-finding');
      if (!select.value) { select.focus(); return; }
      if (select.value !== getState()?.gp?.pumpWork?.variant) {
        body.querySelector('[data-finding-feedback]')?.remove();
        const feedback = document.createElement('p');
        feedback.dataset.findingFeedback = '';
        feedback.textContent = 'Check the local indicators and submit the finding again.';
        feedback.setAttribute('role', 'status');
        select.closest('label').after(feedback);
      }
      sendWork(op, { finding: select.value });
    } else sendWork(op);
  }
  return { render, click, reset: () => { lastKey = ''; } };
}
