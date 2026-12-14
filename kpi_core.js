/* Soil Spectra KPI dashboard — numbers shared by the Claude CRM dashboard and the daily report email.
   Input: leads (from webPayload_), activities, a lead-id → state map, today's date key.
   Weeks run Monday to Saturday (6 working days). */

const KPI_TARGETS = {          // weekly targets
  newLeads: 263, calls: 527, connected: 237, qualified: 28, demosScheduled: 23, demosDone: 13, paid: 5
};
// Funnel order used by this dashboard: info shared → commercials → demo scheduled → demo done → accepted → paid.
const KPI_STAGE = {
  'INFORMATION SHARED': 1, 'ASSIGNED TO ASM': 1,
  'COMMERCIALS SHARED': 2, 'NEGOTIATION': 2, 'QUOTE SHARED': 2, 'COMMERCIAL REJECTED': 2,
  'DEMO SCHEDULED': 3, 'DEMO COMPLETED': 4, 'COMMERCIAL ACCEPTED': 5,
  'PAYMENT COMPLETED': 6, 'CLOSED - WON - ACTIVATED': 6
};
const KPI_FUNNEL = [['Leads touched', -2], ['Connected', -1], ['Info shared or beyond', 1], ['Commercials or beyond', 2],
  ['Demo scheduled or beyond', 3], ['Demo done or beyond', 4], ['Accepted or beyond', 5], ['Paid', 6]];

// Weekly targets from the "KPI Targets" sheet tab: row 1 headers, then one row per week (Monday date, then the 7 targets).
// Uses the latest row whose Monday is on or before weekStart; a blank cell keeps that target from the earlier rows/defaults.
const KPI_TARGET_COLS = ['newLeads', 'calls', 'connected', 'qualified', 'demosScheduled', 'demosDone', 'paid'];
function kpiPickTargets(rows, weekStart) {
  const T = Object.assign({}, KPI_TARGETS); let from = '';
  const ok = (rows || []).slice(1).map(r => [String(r[0] || '').trim().slice(0, 10), r])
    .filter(([d]) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= weekStart).sort((a, b) => a[0] < b[0] ? -1 : 1);
  ok.forEach(([d, r]) => { if (KPI_TARGET_COLS.every((k, i) => String(r[i + 1] == null ? '' : r[i + 1]).trim() === '')) return;
    KPI_TARGET_COLS.forEach((k, i) => { const v = Number(String(r[i + 1] == null ? '' : r[i + 1]).replace(/[^\d.]/g, '')); if (String(r[i + 1] || '').trim() !== '' && isFinite(v)) T[k] = v; }); from = d; });
  // Person targets (columns K:P = week, person, demos scheduled, demos done, paid devices, leads brought in).
  // Team demos and paid = the sum of the people's targets, wherever at least one person has that target set.
  const per = {};
  (rows || []).slice(1).map(r => [String(r[10] || '').trim().slice(0, 10), String(r[11] || '').trim().toLowerCase(), r])
    .filter(([d, n]) => /^\d{4}-\d{2}-\d{2}$/.test(d) && n && d <= weekStart).sort((a, b) => a[0] < b[0] ? -1 : 1)
    .forEach(([d, n, r]) => { const P = per[n] = per[n] || {}; ['demosScheduled', 'demosDone', 'paid'].forEach((k, i) => {
      const raw = String(r[12 + i] == null ? '' : r[12 + i]).trim(), v = Number(raw.replace(/[^\d.]/g, '')); if (raw !== '' && isFinite(v)) P[k] = v; }); });
  const summed = [];
  ['demosScheduled', 'demosDone', 'paid'].forEach(k => { const vals = Object.keys(per).map(n => per[n][k]).filter(v => v != null);
    if (vals.length) { T[k] = vals.reduce((a, b) => a + b, 0); summed.push(k); } });
  return { targets: T, from, summed };
}

function kpiAddDays(k, n) { const d = new Date(k + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function kpiDiff(a, b) { return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000); }
function kpiStateCode(s) {
  s = String(s || '').toLowerCase();
  if (/tamil|^tn$/.test(s)) return 'TN';
  if (/karnataka|^ka$/.test(s)) return 'KA';
  return '';
}
// State of a lead: its State column, else the state its owner covers (Mourian and the ASMs = TN, Roji = KA).
const KPI_OWNER_STATE = { 'mourian@bharatmandi.com': 'TN', 'pravin@bharatmandi.com': 'TN', 'kishore@bharatmandi.com': 'TN',
  'santhosh@bharatmandi.com': 'TN', 'rojireddy@bharatmandi.com': 'KA' };
function kpiLeadState(stateText, owner) { return kpiStateCode(stateText) || KPI_OWNER_STATE[String(owner || '').toLowerCase()] || ''; }

/**
 * @param leads   [{id, name, created, status, called, lastContact}]
 * @param acts    [{lead, date, outcome, status, devices}]
 * @param stateOf id → 'Tamil Nadu' / 'Karnataka' / ''
 * @param today   'YYYY-MM-DD'
 * @param opts    {state: '' | 'TN' | 'KA', adSpendWeek: number|null}
 */
function computeKpis(leads, acts, stateOf, today, opts) {
  opts = opts || {};
  const st = opts.state || '';
  const inState = id => !st || kpiStateCode(stateOf(id)) === st;
  const L = leads.filter(l => inState(l.id));
  const byId = {}; L.forEach(l => byId[l.id] = l);
  const A = acts.filter(a => byId[a.lead]);

  const dow = new Date(today + 'T00:00:00Z').getUTCDay();          // 0 Sun … 6 Sat
  const weekStart = kpiAddDays(today, dow === 0 ? -6 : 1 - dow);  // Monday
  const TP = kpiPickTargets(opts.targetRows, weekStart), KT = TP.targets;
  const dayOfWeek = Math.min(6, kpiDiff(weekStart, today) + 1);    // Sunday counts as day 6
  const yesterday = kpiAddDays(today, -1);
  const monthStart = today.slice(0, 8) + '01';
  const in_ = (k, a, b) => !!k && k >= a && k <= b;
  const conn = a => a.outcome === 'CALLED AND CONNECTED';
  const stage = s => KPI_STAGE[s] || 0;
  const uniq = (list, f) => new Set(list.filter(f).map(a => a.lead)).size;
  const PAID = s => stage(s) === 6;
  // devices paid in a period: latest paid entry per lead in the period (devices, or 1 if not recorded)
  // Paid = a lead reaching Payment completed / Closed-won for the FIRST time in the period (a later activity
  // on an already-paid lead, e.g. a test package recharge, is not a new sale). Devices come from the entry
  // that recorded the deal (latest paid entry with devices or a deal type, up to the period end), else 1.
  const hasDeal = a => !!a.dealType || Number(a.devices) > 0;
  const paidEntries = (a0, b0) => {
    const out = {};
    A.forEach(a => { if (in_(a.date, a0, b0) && a.moveTo && a.prev < 6 && a.moveTo >= 6) out[a.lead] = out[a.lead] || a; });
    A.forEach(a => { if (out[a.lead] && PAID(a.status) && a.date <= b0 && hasDeal(a)) { const p = out[a.lead];
      if (!hasDeal(p) || a.date >= p.date) out[a.lead] = a; } });
    return out;
  };
  const paidDevices = (a0, b0) => Object.values(paidEntries(a0, b0)).reduce((t, a) => t + (Number(a.devices) > 0 ? Number(a.devices) : 1), 0);

  // A "move" = an activity that takes the lead to a stage it had not reached before (first time only).
  const seq = A.slice().sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : (a.row || 0) - (b.row || 0));
  const reached = {};
  seq.forEach(a => { const s0 = reached[a.lead] || 0, s1 = stage(a.status); a.moveTo = s1 > s0 ? s1 : 0; a.prev = s0; if (s1 > s0) reached[a.lead] = s1; });
  const movedInto = (a, s) => a.moveTo && a.prev < s && a.moveTo >= s;   // crossed into stage s (or beyond) with this activity
  const W = A.filter(a => in_(a.date, weekStart, today));
  // Sales value in a period: latest paid entry per lead × devices × price per device (only where both were logged)
  const salesValue = (a0, b0) => {
    const per = paidEntries(a0, b0);   // first-time payments in the period
    // fallback when devices/price were not logged: the last price quoted to that lead, less discount
    const quoted = {};
    A.forEach(a => { const pq = Number(a.price); if (pq > 0 && (!quoted[a.lead] || a.date >= quoted[a.lead].date)) quoted[a.lead] = { date: a.date, v: pq - (Number(a.discount) || 0) }; });
    let value = 0, priced = 0, unpriced = 0;
    Object.values(per).forEach(a => { const d = Number(a.devices), u = Number(a.unitPrice);
      if (a.dealType === 'Rental') return;   // rentals have no sale value (deposit is refundable); their income is test packages
      if (d > 0 && u > 0) { value += d * u; priced++; }
      else if (quoted[a.lead]) { value += quoted[a.lead].v; priced++; }
      else unpriced++; });
    return { value, priced, unpriced };
  };
  // Purchase vs rental devices paid in a period (latest paid entry per lead).
  const paidSplit = (a0, b0) => {
    const out = { purchase: 0, rental: 0 };
    Object.values(paidEntries(a0, b0)).forEach(a => { out[a.dealType === 'Rental' ? 'rental' : 'purchase'] += Number(a.devices) > 0 ? Number(a.devices) : 1; });
    return out;
  };
  // Test packages collected in a period (first package with a rental, and recharges).
  const packages = (a0, b0) => {
    const P = A.filter(a => Number(a.pkgTests) > 0 && in_(a.date, a0, b0));
    return { count: P.length, tests: P.reduce((t, a) => t + Number(a.pkgTests), 0), amount: P.reduce((t, a) => t + (Number(a.pkgAmount) || 0), 0) };
  };
  // Leads on rental now: the latest sale entry is a rental. Flag those with no package collected in 30+ days.
  const lastSaleOf = {}, lastPkgOf = {};
  A.forEach(a => {
    if (PAID(a.status) && (a.dealType || Number(a.devices) > 0) && (!lastSaleOf[a.lead] || a.date >= lastSaleOf[a.lead].date)) lastSaleOf[a.lead] = a;
    if (Number(a.pkgTests) > 0 && (!lastPkgOf[a.lead] || a.date >= lastPkgOf[a.lead])) lastPkgOf[a.lead] = a.date;
  });
  const rentalList = Object.values(lastSaleOf).filter(a => a.dealType === 'Rental').map(a => {
    const l = byId[a.lead] || {}, since = lastPkgOf[a.lead] || a.date;
    return { id: a.lead, name: l.name || '(no name)', owner: l.owner || '', state: kpiStateCode(stateOf(a.lead)) || '—', since: a.date,
      devices: Number(a.devices) > 0 ? Number(a.devices) : 1, deposit: Number(a.deposit) || 0, lastPkg: lastPkgOf[a.lead] || '', days: kpiDiff(since, today) };
  }).sort((a, b) => b.days - a.days);
  const week = {
    newLeads: L.filter(l => in_(l.created, weekStart, today)).length,
    calls: W.length,
    connected: W.filter(conn).length,
    qualified: uniq(W, a => movedInto(a, 2)),
    demosScheduled: uniq(W, a => movedInto(a, 3)),
    demosDone: uniq(W, a => movedInto(a, 4)),
    paid: paidDevices(weekStart, today)
  };
  const rows = [['New leads', 'newLeads'], ['Calls made', 'calls'], ['Connected', 'connected'], ['Qualified (commercials stage)', 'qualified'],
    ['Demos scheduled', 'demosScheduled'], ['Demos done', 'demosDone'], ['Paid devices', 'paid']].map(([label, k]) => {
    const toDate = Math.round(KT[k] * dayOfWeek / 6);
    const pct = toDate ? week[k] / toDate : 1;
    return { label, value: week[k], toDate, weekly: KT[k], pct, status: pct >= 1 ? 'On track' : pct >= 0.7 ? 'At risk' : 'Off track',
      tone: pct >= 1 ? 'good' : pct >= 0.7 ? 'warn' : 'bad' };
  });

  // New leads called within a day (leads from the last 7 days)
  const firstCall = {};
  A.forEach(a => { if (!firstCall[a.lead] || a.date < firstCall[a.lead]) firstCall[a.lead] = a.date; });
  const recent = L.filter(l => in_(l.created, kpiAddDays(today, -6), today));
  const fast = recent.filter(l => firstCall[l.id] && kpiDiff(l.created, firstCall[l.id]) <= 1).length;

  // Accepted but unpaid
  const accepted = L.filter(l => l.status === 'COMMERCIAL ACCEPTED').map(l => ({
    name: l.name || '(no name)', state: kpiStateCode(stateOf(l.id)) || '—',
    days: l.lastContact ? kpiDiff(l.lastContact, today) : (l.created ? kpiDiff(l.created, today) : 0)
  })).sort((a, b) => b.days - a.days);

  // Backlog: nobody has worked the lead
  const back = L.filter(l => (!l.status || l.status === 'CREATED') && !l.called && !firstCall[l.id]);
  const age = l => l.created ? kpiDiff(l.created, today) : 9999;
  const backlog = [['Today', x => x === 0], ['1 to 3 days', x => x >= 1 && x <= 3], ['4 to 7 days', x => x >= 4 && x <= 7],
    ['8 to 30 days', x => x >= 8 && x <= 30], ['Older than 30 days', x => x > 30]].map(([label, f]) => ({ label, n: back.filter(l => f(age(l))).length }));
  const backByState = { TN: 0, KA: 0, none: 0 };
  back.forEach(l => { const c = kpiStateCode(stateOf(l.id)); backByState[c || 'none']++; });

  // Daily series, last 14 days
  const days = []; for (let i = 13; i >= 0; i--) days.push(kpiAddDays(today, -i));
  const daily = days.map(k => {
    const D = A.filter(a => a.date === k);
    return { day: k, calls: D.length, connected: D.filter(conn).length, qualified: uniq(D, a => movedInto(a, 2)),
      demosScheduled: uniq(D, a => movedInto(a, 3)), demosDone: uniq(D, a => movedInto(a, 4)), paid: uniq(D, a => movedInto(a, 6)) };
  });

  // Funnel: each lead counted once at the highest stage logged in the period
  const funnel = (a0, b0) => {
    const P = A.filter(a => in_(a.date, a0, b0)), top = {}, touched = new Set(), connected = new Set();
    P.forEach(a => { touched.add(a.lead); if (conn(a)) connected.add(a.lead); top[a.lead] = Math.max(top[a.lead] || 0, a.moveTo || 0); });
    return KPI_FUNNEL.map(([label, s]) => ({ label, n: s === -2 ? touched.size : s === -1 ? connected.size : Object.values(top).filter(v => v >= s).length }));
  };

  const periods = { week: [weekStart, today], month: [monthStart, today], all: ['2026-10-16', today] };
  const spendBlock = {};
  Object.keys(periods).forEach(p => { const [a0, b0] = periods[p];
    spendBlock[p] = { newLeads: L.filter(l => in_(l.created, a0, b0)).length, qualified: uniq(A, a => in_(a.date, a0, b0) && movedInto(a, 2)),
      paid: paidDevices(a0, b0), sales: salesValue(a0, b0), split: paidSplit(a0, b0), packages: packages(a0, b0) };
    spendBlock[p].revenue = spendBlock[p].sales.value + spendBlock[p].packages.amount; });
  const rentals = { list: rentalList, active: rentalList.length, devices: rentalList.reduce((t, r) => t + r.devices, 0),
    deposits: rentalList.reduce((t, r) => t + r.deposit, 0), stale: rentalList.filter(r => r.days > 30) };
  return {
    today, weekStart, monthStart, dayOfWeek, yesterday, state: st, periods: spendBlock, rentals, targets: KT, targetsFrom: TP.from, targetsSummed: TP.summed,
    needles: {
      paidWeek: week.paid, paidTarget: KT.paid, paidMonth: paidDevices(monthStart, today),
      // the dashboard shows yesterday; the morning email (endOfDay) reports on its own report day
      demosYesterday: uniq(A, a => a.date === (opts.endOfDay ? today : yesterday) && movedInto(a, 4)),
      demosPerDay: Math.round(KT.demosDone / 6 * 10) / 10, demosWeek: week.demosDone, demosWeekTarget: KT.demosDone,
      calledInADay: recent.length ? fast / recent.length : null, recentLeads: recent.length,
      acceptedUnpaid: accepted.length, oldestAccepted: accepted.length ? accepted[0].days : 0, acceptedOver3: accepted.filter(a => a.days > 3).length,
      costPerQualified: opts.adSpendWeek > 0 && week.qualified ? opts.adSpendWeek / week.qualified : null, adSpendWeek: opts.adSpendWeek || null
    },
    rows, daily,
    funnels: { week: funnel(weekStart, today), last7: funnel(kpiAddDays(today, -6), today), month: funnel(monthStart, today) },
    backlog, backlogTotal: back.length, backByState, accepted
  };
}

if (typeof module !== 'undefined') module.exports = { computeKpis, KPI_TARGETS, kpiPickTargets, kpiStateCode, kpiLeadState, kpiAddDays };
