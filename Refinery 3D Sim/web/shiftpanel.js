import { PUMP_STEPS, shiftSummary, workAllowed } from './shiftwork.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (value) => value.toFixed(1);

export function handoverDetails({ alarms, stopped, trips, permit, pump, duty, chargeRunning }) {
  const alarmList = alarms.slice(0, 5).map(({ prio, tag }) => `P${prio} ${tag}`);
  if (alarms.length > 5) alarmList.push(`+${alarms.length - 5} more`);
  const rows = [
    ['Charge pump', `P-6001${duty || 'A'} · ${chargeRunning ? 'On duty' : 'Stopped'}`],
    ['Standing alarms', alarmList.join(' · ') || 'None'],
    ['Stopped equipment', stopped.join(' · ') || 'None'],
    ['Tripped or out of service', trips.join(' · ') || 'None'],
    ['H-1101 permit', permit?.status || 'None issued'],
  ];
  if (pump) rows.push(['P-6001 exercise', pump.score != null ? `Complete · ${pump.score}/100` : PUMP_STEPS[pump.stage]]);
  return `<dl class="shift-record">${rows.map(([key, value]) => `<div><dt>${key}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>`;
}

export function createShiftPanel({ CDU, getState, getContext, sendWork, openTrend, operatePump, openBriefing }) {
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
    const panelPressure = CDU.pumpPanelPressure(S);
    const duty = S.fv?.duty || 'A';
    const alternate = duty === 'A' ? 'B' : 'A';
    const checked = S.gp?.standbyChecked;
    const standbyReady = checked?.unit === alternate && checked.until > S.t;
    const transfer = S.gp?.pumpTransfer;
    const unavailable = S.gp?.standbyUnavailable?.unit === alternate ? S.gp.standbyUnavailable.reason : '';
    const clear = !permit?.clearancePending?.length;
    const boardReady = reading.running && !S.frozen && S.circ === 'NORMAL' && !S.fv?.bad && reading.discharge >= CDU.PUMP_LOW_BAR;
    const numbers = [fmt(reading.suction), fmt(reading.discharge)];
    const key = JSON.stringify([station, pump?.stage, pump?.unit, pump?.report, permit, ctx, unit,
      numbers, Math.round(reading.suctionValve), Math.round(reading.dischargeValve), reading.running, reading.state, reading.clue, boardReady, fmt(panelPressure), standbyReady, unavailable, transfer, S.gp?.watch?.number]);
    if (lastKey === key) return;
    lastKey = key;
    const action = (op, label) => workAllowed(op, ctx) ? `<button class="btn" type="button" data-work="${op}">${label}</button>` : '';
    const button = (op, label) => `<button class="btn" type="button" data-work="${op}">${label}</button>`;
    const status = pump ? PUMP_STEPS[pump.stage] : 'Start this exercise from CR-101 with the duty pump running at normal pressure.';
    const report = pump?.report;
    const finished = pump && ['complete', 'cancelled'].includes(pump.stage);
    let controls = '';
    if (!station) {
      if ((!pump || finished) && boardReady) {
        controls += action('pumpStart', pump ? 'Start another exercise' : 'Start pump exercise');
        if (workAllowed('pumpStart', ctx)) controls += button('pumpCrossCheck', 'Start pressure cross-check');
      }
      if (standbyReady && S.eq.P6001 && !transfer) controls += action('pumpChangeover', `Transfer duty to P-6001${alternate}`);
      if (pump?.stage === 'alarm') controls += action('pumpDispatch', 'Dispatch field check by radio');
      if (pump?.stage === 'reported') controls += action('pumpAuthorize', 'Authorize simulator repair');
      if (pump?.stage === 'ready') controls += action('pumpVerify', 'Confirm pressure recovery');
      if (ctx.inControl) controls += button('trend', 'Open pump trend');
      if (pump && !finished) controls += action('pumpCancel', 'End exercise');
    } else if (ctx.pump === station) {
      if (pump?.crossCheck && !finished) controls += button('tabletTrend', 'View pump trend on tablet');
      if (station === pump?.unit && pump.stage === 'dispatched' && workAllowed('pumpReport', ctx)) {
        controls += `<label>Field finding <select id="pump-finding">
          <option value="">Select a finding</option>${pump.crossCheck
            ? '<option value="pressureLoss">Genuine discharge pressure loss</option><option value="transmitter">Discharge transmitter reading low</option>'
            : '<option value="strainer">Suction restriction</option><option value="recycle">Recycle valve passing</option>'}</select></label>${action('pumpReport', 'Radio gauge readings and finding')}`;
      }
      if (station === pump?.unit && pump.stage === 'authorized') controls += action('pumpRepair', 'Apply authorized simulator repair');
      if (station === alternate && !transfer) controls += action('pumpCheckStandby', 'Verify standby line-up and radio status');
      if (reading.state === 'Tripped') controls += action('pumpReset', 'Reset tripped pump');
      else if (!transfer && (ctx.solo || ['field', 'engineer', 'hse'].includes(ctx.role))) controls += button('motor', reading.running ? 'Stop local pump' : 'Start local pump');
    }

    let permitControls = '';
    if (clear && (!permit || ['closed', 'expired'].includes(permit.status))) permitControls += action('permitRequest', 'Request access permit');
    if (permit?.status === 'requested') {
      if (permit.crew && !permit.crew.includes(ctx.crewId)) permitControls += action('permitJoin', 'Join inspection crew');
      permitControls += action('permitIssue', ctx.solo ? 'Approve with scripted HSE' : 'Issue access permit');
    }
    if (permit?.status === 'held') { if (clear) permitControls += action('permitResume', 'Lift stop-work hold'); }
    else permitControls += action('permitStop', 'Suspend heater work');
    if (permit?.status === 'active' && permit.inspectedAt != null) permitControls += action('permitClose', 'Sign off and close permit');

    const pressure = station ? `PI-6001S ${fmt(reading.suction)} bar(g) · PI-6001D ${fmt(reading.discharge)} bar(g)` :
      `PT-6001D ${fmt(panelPressure)} bar(g)`;
    const previousFinding = body.querySelector('#pump-finding')?.value;
    body.innerHTML = `
      <section class="shift-work-section">
        <h3>${station ? `P-6001${station} local instruments` : 'Crude charge pump exercise'}</h3>
        <p>${esc(status)}${pump && !station ? ` Assigned station P-6001${pump.unit}.` : ''}</p>
        ${station || ctx.inControl ? `<p class="instrument-reading">P-6001${unit} · ${reading.state} · ${pressure}</p>` : ''}
        ${station ? `<p>Suction block ${Math.round(reading.suctionValve)}% open · Discharge block ${Math.round(reading.dischargeValve)}% open</p><p>${esc(pump?.crossCheck ? 'Compare the local discharge gauge with the DCS transmitter.' : reading.clue)}</p>` : ''}
        ${report && !station ? `<p>Radio report from ${esc(report.by)} · ${esc(report.finding)} · Local discharge ${fmt(report.discharge)} bar(g)${report.panel == null ? '' : ' · DCS ' + fmt(report.panel) + ' bar(g)'}</p>` : ''}
        ${unavailable && (!station || station === alternate) ? `<p>P-6001${alternate} unavailable · ${esc(unavailable)}</p>` : ''}
        ${!station ? `<p>${transfer ? 'Changeover in progress · Starting P-6001' + transfer.to : standbyReady
          ? 'P-6001' + alternate + ' verified by ' + esc(checked.by) : 'P-6001' + alternate + ' requires a local readiness check before changeover.'}</p>` : ''}
        ${pump?.score != null ? `<p>Diagnosis score ${pump.score}/100</p>` : ''}
        <div class="shift-work-actions">${controls}</div>
      </section>
      ${station ? '' : `<section class="shift-work-section">
        <h3>H-1101 permit board</h3>
        <p>Status · ${esc(permit?.status || 'No permit')}${permit?.heldBy ? ' · Held by ' + esc(permit.heldBy) : ''}</p>
        <p>${permit?.inspectedAt != null ? 'First-platform inspection recorded.' : 'The first platform requires an active permit, a harness, and a lifeline clip. Issue and resume permits from CR-101.'}</p>
        ${permit?.area ? `<p>${esc(permit.area)} · ${esc(permit.scope)} · Crew ${esc(Object.values(permit.names || {}).join(', '))}
          ${permit.expiresAt == null ? '' : ' · Expires ' + CDU.fmtT(permit.expiresAt)}</p>` : ''}
        ${clear ? permit?.clearedAt == null ? '' : `<p>Area clear at ${CDU.fmtT(permit.clearedAt)}</p>` :
          '<p>Waiting for crew to clear the platforms and ladder.</p>'}
        <div class="shift-work-actions">${permitControls}</div>
      </section>
      <section class="shift-work-section">
        <h3>Watch ${S.gp?.watch?.number ?? 1}</h3>
        <p>Accept the next watch with the plant and open work carried forward.</p>
        <div class="shift-work-actions">${action('watchStart', 'Accept next watch')}${button('briefing', 'View handover')}</div>
      </section>`}`;
    const finding = body.querySelector('#pump-finding');
    if (finding && previousFinding) finding.value = previousFinding;
  }

  function click(event) {
    const op = event.target.closest('[data-work]')?.dataset.work;
    if (!op) return;
    if (op === 'briefing') openBriefing();
    else if (op === 'pumpCrossCheck') sendWork('pumpStart', { crossCheck: true });
    else if (op === 'trend' || op === 'tabletTrend') openTrend(op === 'tabletTrend');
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
