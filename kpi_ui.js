/* KPI dashboard section for the Claude CRM (uses computeKpis from kpi_core.js). */
const KPI_UI = { state: '', funnel: 'week', charts: [] };
function kpiStore(k, v) { try { if (v === undefined) return localStorage.getItem('ss_kpi_' + k); localStorage.setItem('ss_kpi_' + k, v); } catch (_) { return null; } }

function kpiData() {
  const extra = S.extra || {};
  const stateOf = id => { const x = extra[id] || {}; const l = S.leadsById[id] || {}; return kpiLeadState(x.state, l.owner); };
  const ad = kpiAdSpend(), wk = kpiWeekKey();
  const spend = ad.days.length ? kpiSpendBetween(ad, wk, S.data.today) : (Number(kpiStore('spend_' + wk)) || null);
  const k = computeKpis(S.data.leads, S.data.acts || [], stateOf, S.data.today, { state: KPI_UI.state, adSpendWeek: spend, targetRows: (typeof D !== 'undefined' && D.targets) || null });
  k.ad = ad;
  return k;
}
/* The "Ad Spend" tab: A:B = date, spend (one row a day); D:E = since-16-Oct figures the morning report writes. */
function kpiAdSpend() {
  const out = { daily: {}, days: [], inc: {}, lastDay: null };
  const rows = (typeof D !== 'undefined' && D.ad) || [];
  const num = v => { const n = Number(String(v == null ? '' : v).replace(/[^\d.\-]/g, '')); return isFinite(n) ? n : 0; };
  rows.slice(1).forEach(r => {
    const d = String(r[0] || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(d)) out.daily[d] = (out.daily[d] || 0) + num(r[1]);
    const key = String(r[3] || '').trim();
    if (key) out.inc[key] = r[4];
  });
  out.days = Object.keys(out.daily).sort();
  out.lastDay = out.days[out.days.length - 1] || null;
  return out;
}
function kpiSpendBetween(ad, a, b) { return ad.days.filter(d => d >= a && d <= b).reduce((t, d) => t + ad.daily[d], 0); }
function kpiIncVal(ad, startsWith) { const k = Object.keys(ad.inc).find(x => x.toLowerCase().startsWith(startsWith.toLowerCase())); return k == null ? null : ad.inc[k]; }
function kpiRs(v) { return v == null || v === '' || !isFinite(Number(String(v).replace(/,/g, ''))) ? '–' : 'Rs. ' + Math.round(Number(String(v).replace(/,/g, ''))).toLocaleString('en-IN'); }
function kpiAdHtml(k) {
  const ad = k.ad, n = k.needles;
  if (!ad.days.length) return '';
  const y = kpiAddDays(k.today, -1);
  const per = [['Yesterday', y, y, null], ['This week', k.weekStart, k.today, k.periods.week], ['This month', k.monthStart, k.today, k.periods.month], ['Since 16 Oct', '2026-10-16', k.today, k.periods.all]];
  const leadsIn = (a, b) => S.data.leads.filter(l => { const c = String(l.created || '').slice(0, 10); return c >= a && c <= b && (!k.state || kpiLeadState((S.extra[l.id] || {}).state, l.owner) === k.state); }).length;
  let h = '<h3 class="kh">Ad spend and returns <span class="sub">(Meta, Namma Bhoomi account · spend up to ' + esc(fmtDate(ad.lastDay, true)) +
    (k.state ? ' · spend is for both states, leads are ' + (k.state === 'TN' ? 'Tamil Nadu' : 'Karnataka') + ' only' : '') + ')</span></h3>' +
    '<div class="tablewrap"><table class="ktbl"><thead><tr><th>Period</th><th class="num">Ad spend</th><th class="num">New leads</th><th class="num">Cost per lead</th><th class="num">Qualified</th><th class="num">Cost per qualified</th></tr></thead><tbody>';
  per.forEach(([label, a, b, P]) => {
    const sp = kpiSpendBetween(ad, a, b), nl = P ? P.newLeads : leadsIn(a, b), q = P ? P.qualified : null;
    h += '<tr><td>' + label + '</td><td class="num">' + kpiRs(sp) + '</td><td class="num">' + nl + '</td><td class="num">' + (nl ? kpiRs(sp / nl) : '–') +
      '</td><td class="num">' + (q == null ? '–' : q) + '</td><td class="num">' + (q ? kpiRs(sp / q) : '–') + '</td></tr>';
  });
  h += '</tbody></table></div>';
  const v = s => kpiIncVal(ad, s);
  if (Object.keys(ad.inc).length) {
    const roas = v('ROAS'), miss = Number(v('Sales with no price')) || 0;
    const card = (label, value, sub) => '<div class="kn"><div class="l">' + esc(label) + '</div><div class="v">' + value + '</div><div class="s">' + sub + '</div></div>';
    h += '<h3 class="kh">Since 16 Oct <span class="sub">(both states · ' + esc(String(v('Updated') || '')) + ')</span></h3><div class="needles inc">' +
      card('Ad spend since 16 Oct', kpiRs(v('Ad spend since')), 'Namma Bhoomi Meta account') +
      card('Revenue', kpiRs(v('Revenue')), 'Selling price from call notes' + (miss ? ' · ' + miss + ' sale with no price in notes' : '')) +
      card('ROAS', roas == null || roas === '' ? '–' : Number(roas).toFixed(2) + 'x', 'Revenue ÷ ad spend') +
      card('Conversions', esc(String(v('Conversions') ?? '–')), (v('Service model') ?? '–') + ' service · ' + (v('Device purchase') ?? '–') + ' device') +
      card('Ad spend per conversion', kpiRs(v('Ad spend per conversion')), 'Spend ÷ conversions') +
      card('Ad spend per priority lead', kpiRs(v('Ad spend per priority')), 'Meta form leads') + '</div>';
  }
  return h;
}
function kpiWeekKey() { const t = S.data.today, d = new Date(t + 'T00:00:00Z').getUTCDay(); return kpiAddDays(t, d === 0 ? -6 : 1 - d); }

function kpiDashHtml() {
  const k = kpiData(), n = k.needles;
  const pct = v => v == null ? '–' : Math.round(v * 100) + '%';
  const needle = (label, value, sub, tone) => '<div class="kn ' + (tone || '') + '"><div class="l">' + esc(label) + '</div><div class="v">' + value + '</div><div class="s">' + sub + '</div></div>';
  const stName = { '': 'both states', TN: 'Tamil Nadu', KA: 'Karnataka' }[k.state];
  let h = '<section class="kpi-dash">' +
    '<div class="dhead"><div><h2>Soil Spectra KPI dashboard</h2><div class="sub">Live from the CRM · ' + esc(fmtDate(k.today, true)) + ' · week of ' + esc(fmtDate(k.weekStart, true)) +
    ' · day ' + k.dayOfWeek + ' of 6 · ' + esc(stName) + '</div></div>' +
    '<div class="segtabs" role="tablist">' + [['', 'All'], ['TN', 'Tamil Nadu'], ['KA', 'Karnataka']].map(([v, t]) =>
      '<button data-kst="' + v + '" class="' + (k.state === v ? 'on' : '') + '">' + t + '</button>').join('') + '</div></div>';

  h += '<h3 class="kh">The five needles</h3><div class="needles">' +
    needle('Paid devices this week', n.paidWeek + ' / ' + n.paidTarget, k.periods.week.split.purchase + ' bought · ' + k.periods.week.split.rental + ' rented · month to date ' + n.paidMonth, n.paidWeek >= n.paidTarget * k.dayOfWeek / 6 ? 'good' : 'bad') +
    needle('Demos done yesterday', n.demosYesterday, 'Target about ' + n.demosPerDay + ' a day · this week ' + n.demosWeek + ' of ' + n.demosWeekTarget, n.demosYesterday >= n.demosPerDay ? 'good' : 'bad') +
    needle('New leads called within a day', pct(n.calledInADay), 'Leads from the last 7 days (' + n.recentLeads + ') · target 100%', n.calledInADay >= 0.9 ? 'good' : n.calledInADay >= 0.6 ? 'warn' : 'bad') +
    needle('Accepted but unpaid', n.acceptedUnpaid, n.acceptedUnpaid ? 'Oldest ' + n.oldestAccepted + ' days since last contact · ' + n.acceptedOver3 + ' over 3 days' : 'None waiting', n.acceptedOver3 ? 'bad' : 'good') +
    needle('Cost per qualified lead', n.costPerQualified ? 'Rs. ' + Math.round(n.costPerQualified).toLocaleString('en-IN') : '–',
      n.adSpendWeek ? 'Ad spend this week Rs. ' + Math.round(n.adSpendWeek).toLocaleString('en-IN') : 'No ad spend found for this week', '') + '</div>';

  h += '<h3 class="kh">This week against target <span class="sub">(week of ' + esc(fmtDate(k.weekStart, true)) + ')</span></h3><div class="tablewrap"><table class="ktbl"><thead><tr>' +
    '<th>Step</th><th class="num">This week</th><th class="num">Target to date</th><th class="num">Weekly target</th><th>Progress</th><th>Status</th></tr></thead><tbody>' +
    k.rows.map(r => '<tr><td>' + esc(r.label) + '</td><td class="num"><b>' + r.value + '</b></td><td class="num">' + r.toDate + '</td><td class="num">' + r.weekly + '</td>' +
      '<td><div class="kbar"><i class="' + r.tone + '" style="width:' + Math.min(100, Math.round(r.pct * 100)) + '%"></i></div></td><td><span class="badge k-' + r.tone + '">' + r.status + '</span></td></tr>').join('') +
    '</tbody></table><p class="kfoot">Target to date = weekly target × working days elapsed ÷ 6 (Mon to Sat). Green is 100% or more of target to date, amber 70 to 99%, red under 70%. Qualified = reached the commercials stage (a proxy). ' +
      (k.targetsFrom ? 'Targets from the KPI Targets tab, row for the week of ' + esc(fmtDate(k.targetsFrom, true)) + '.' : 'No row in the KPI Targets tab for this week yet, so the standard targets are used.') +
      (k.targetsSummed && k.targetsSummed.length ? ' Demo and paid targets are the total of the ASM and Roji targets.' : '') + '</p></div>';
  h += kpiAdHtml(k);
  h += kpiRentalHtml(k);

  h += '<div class="kgrid"><div><h3 class="kh">Calls and connects per day</h3><div class="chartbox"><canvas id="kCalls" role="img" aria-label="Calls and connects per day"></canvas></div></div>' +
    '<div><h3 class="kh">Pipeline moves per day</h3><div class="chartbox"><canvas id="kMoves" role="img" aria-label="Pipeline moves per day"></canvas></div></div></div>';

  const F = k.funnels[KPI_UI.funnel], max = Math.max(1, F[0].n);
  h += '<div class="dhead" style="margin-top:18px"><h3 class="kh" style="margin:0">Funnel</h3><div class="segtabs">' +
    [['week', 'This week'], ['last7', 'Last 7 days'], ['month', 'This month']].map(([v, t]) => '<button data-kfn="' + v + '" class="' + (KPI_UI.funnel === v ? 'on' : '') + '">' + t + '</button>').join('') +
    '</div></div><div class="tablewrap kfun">' + F.map(r => '<div class="kfr"><span>' + esc(r.label) + '</span><div class="kbar"><i class="good" style="width:' +
      Math.round(r.n / max * 100) + '%"></i></div><b>' + r.n + '</b></div>').join('') + '<p class="kfoot">Leads counted once, at the highest stage they reached in the period.</p></div>';

  h += '<div class="kgrid"><div><h3 class="kh">Backlog: leads nobody has worked</h3><div class="tablewrap"><table class="ktbl"><thead><tr><th>Age of lead</th><th class="num">Uncalled</th></tr></thead><tbody>' +
    k.backlog.map(b => '<tr><td>' + b.label + '</td><td class="num">' + b.n + '</td></tr>').join('') +
    '<tr class="total"><td>Total</td><td class="num">' + k.backlogTotal + '</td></tr><tr><td class="sub">Tamil Nadu / Karnataka / no state</td><td class="num sub">' +
    k.backByState.TN + ' / ' + k.backByState.KA + ' / ' + k.backByState.none + '</td></tr></tbody></table><p class="kfoot">Status blank or Created, with no call logged.</p></div></div>' +
    '<div><h3 class="kh">Accepted but unpaid</h3><div class="tablewrap"><table class="ktbl"><thead><tr><th>Lead</th><th>State</th><th class="num">Days since contact</th></tr></thead><tbody>' +
    (k.accepted.length ? k.accepted.map(a => '<tr><td>' + esc(a.name) + '</td><td>' + esc(a.state) + '</td><td class="num">' + a.days + '</td></tr>').join('')
      : '<tr><td colspan="3" class="sub">No leads waiting to pay.</td></tr>') + '</tbody></table></div>' +
    '</div></div></section>';
  KPI_UI.last = k;
  return h;
}

function kpiBind(rerender) {
  document.querySelectorAll('[data-kst]').forEach(b => b.onclick = () => { KPI_UI.state = b.dataset.kst; kpiStore('state', KPI_UI.state); rerender(); });
  document.querySelectorAll('[data-kfn]').forEach(b => b.onclick = () => { KPI_UI.funnel = b.dataset.kfn; rerender(); });
  KPI_UI.charts.forEach(c => { try { c.destroy(); } catch (_) {} }); KPI_UI.charts = [];
  if (!window.Chart || !KPI_UI.last) return;
  const css = getComputedStyle(document.documentElement), col = n => css.getPropertyValue(n).trim();
  const D = KPI_UI.last.daily, labels = D.map(d => d.day.slice(8) + '/' + d.day.slice(5, 7));
  const opt = { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } };
  KPI_UI.charts.push(new Chart($('#kCalls'), { type: 'bar', data: { labels, datasets: [
    { label: 'Calls', data: D.map(d => d.calls), backgroundColor: '#9cc8ac' }, { label: 'Connected', data: D.map(d => d.connected), backgroundColor: col('--brand') || '#1f4d36' }] }, options: opt }));
  KPI_UI.charts.push(new Chart($('#kMoves'), { type: 'bar', data: { labels, datasets: [
    { label: 'Qualified', data: D.map(d => d.qualified), backgroundColor: '#9cc8ac' }, { label: 'Demos scheduled', data: D.map(d => d.demosScheduled), backgroundColor: '#d9a03a' },
    { label: 'Demos done', data: D.map(d => d.demosDone), backgroundColor: '#c0632a' }, { label: 'Paid', data: D.map(d => d.paid), backgroundColor: '#7a1f1f' }] }, options: opt }));
}

/* Rentals (refundable Rs. 25,000 deposit) and the 50/100-test packages they buy and recharge. */
function kpiRentalHtml(k) {
  const R = k.rentals, P = k.periods, rs = v => 'Rs. ' + Math.round(v || 0).toLocaleString('en-IN');
  const card = (label, value, sub) => '<div class="kn"><div class="l">' + esc(label) + '</div><div class="v">' + value + '</div><div class="s">' + sub + '</div></div>';
  const pk = x => x.count ? rs(x.amount) : 'Rs. 0';
  const pks = x => x.count + ' package' + (x.count === 1 ? '' : 's') + ' · ' + x.tests + ' tests';
  let h = '<h3 class="kh">Rentals and test packages <span class="sub">(deposits are refundable, so they are not counted as revenue)</span></h3><div class="needles inc">' +
    card('Devices on rental now', R.devices, R.active + ' customer' + (R.active === 1 ? '' : 's')) +
    card('Deposits held', rs(R.deposits), 'Refundable when the device comes back') +
    card('Rentals due a recharge', R.stale.length, 'No test package in over 30 days') +
    card('Test packages this week', pk(P.week.packages), pks(P.week.packages)) +
    card('Test packages this month', pk(P.month.packages), pks(P.month.packages)) +
    card('Test packages since 16 Oct', pk(P.all.packages), pks(P.all.packages)) + '</div>';
  if (R.list.length) {
    h += '<div class="tablewrap" style="margin-top:10px"><table class="ktbl"><thead><tr><th>Rental customer</th><th>Owner</th><th>State</th><th>Rented since</th><th class="num">Devices</th><th>Last test package</th><th class="num">Days since</th></tr></thead><tbody>' +
      R.list.map(r => '<tr><td>' + esc(r.name) + '</td><td>' + esc(String(r.owner).split('@')[0]) + '</td><td>' + esc(r.state) + '</td><td>' + esc(fmtDate(r.since, true)) + '</td><td class="num">' + r.devices +
        '</td><td>' + (r.lastPkg ? esc(fmtDate(r.lastPkg, true)) : 'none yet') + '</td><td class="num"' + (r.days > 30 ? ' style="color:var(--bad-ink);font-weight:700"' : '') + '>' + r.days + '</td></tr>').join('') + '</tbody></table></div>';
  } else h += '<p class="kfoot">No rentals logged yet. When a payment is logged as a Rental, the customer shows here with their test package recharges.</p>';
  return h;
}
