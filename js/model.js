// Domain model: entries, weekly templates, client groups and their packages (series).
import { toJalali, MONTHS, WEEKDAYS, faDigits, monthRange, shiftMonth } from './jalali.js';
import { store } from './store.js';

export const CATS = {
  client: 'مراجع',
  shift: 'شیفت',
  uni: 'دانشگاه',
  personal: 'شخصی',
};

// Generic quick-add buttons; the user's own frequent titles are learned on top of these.
export const DEFAULT_PRESETS = [
  { title: 'استراحت', cat: 'personal' },
  { title: 'دورهمی', cat: 'personal' },
  { title: 'سفر', cat: 'personal' },
  { title: 'خرید', cat: 'personal' },
];

export const CANCEL_REASONS = ['مراجع نیامد', 'مراجع خبر داد', 'خودم نتوانستم', 'تعطیلی', 'استاد نیامد'];
// Earlier, colloquial wording of the same reasons; stored entries are moved to the new wording once.
export const OLD_REASONS = { 'مراجع نیومد': 'مراجع نیامد', 'خودم نتونستم': 'خودم نتوانستم', 'استاد نیومد': 'استاد نیامد' };

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

// A day is stored as its civil date "YYYY-MM-DD" (Gregorian); times as minutes from midnight.
export const dayKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const fromDayKey = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const minutesNow = (d = new Date()) => d.getHours() * 60 + d.getMinutes();
export const todayKey = () => dayKey(new Date());

// The Iranian week starts on Saturday (getDay() === 6).
export const weekStart = d => addDays(d, -((d.getDay() + 1) % 7));
// Week order Saturday..Friday as getDay() numbers.
export const WEEK_ORDER = [6, 0, 1, 2, 3, 4, 5];
export const EVEN_DAYS = [6, 1, 3]; // شنبه، دوشنبه، چهارشنبه
export const ODD_DAYS = [0, 2, 4];  // یکشنبه، سه‌شنبه، پنجشنبه

export const fmtTime = m => faDigits(`${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`);
// Reads a typed number in Persian, Arabic or Latin digits («۱۲»، «١٢»، «12»); empty or invalid gives `fallback`.
export const toNum = (v, fallback = null) => {
  const s = String(v ?? '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\D/g, '');
  return s === '' ? fallback : parseInt(s, 10);
};
export const toMin = v => { const [h, m] = String(v || '0:0').split(':').map(Number); return (h || 0) * 60 + (m || 0); };
export const toHHMM = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
export const weekdayName = d => WEEKDAYS[d.getDay()];
export const jDayMonth = d => { const j = toJalali(d); return `${faDigits(j.jd)} ${MONTHS[j.jm - 1]}`; };
export const jMonthYear = d => { const j = toJalali(d); return `${MONTHS[j.jm - 1]} ${faDigits(j.jy)}`; };
export const daysLabel = days => {
  const s = [...days].sort().join();
  if (s === [...EVEN_DAYS].sort().join()) return 'روزهای زوج';
  if (s === [...ODD_DAYS].sort().join()) return 'روزهای فرد';
  return WEEK_ORDER.filter(d => days.includes(d)).map(d => WEEKDAYS[d]).join('، ');
};

// ---------- entries ----------
export function newEntry(f) {
  return {
    id: uid(), kind: 'entry', status: 'planned', source: 'manual', cat: 'personal', history: [],
    ...f,
  };
}

export function logChange(entry, what) {
  entry.history = entry.history || [];
  entry.history.push({ at: new Date().toISOString(), ...what });
}

// Past planned entries count as done automatically; cancellations and moves are recorded by hand.
export function liveStatus(e, now = new Date()) {
  if (e.status === 'cancelled' || e.status === 'moved') return e.status;
  const today = dayKey(now);
  if (e.date < today) return 'done';
  if (e.date > today) return 'planned';
  const m = minutesNow(now);
  if (e.end <= m) return 'done';
  if (e.start <= m) return 'now';
  return 'planned';
}
// Imported history: `untimed` entries had no hour written (kept in order, never counted as hours);
// `estimated` ones got the usual hour of that session or shift.
export const minutesOf = e => e.untimed ? 0 : e.end - e.start;
export const timeLabel = e => e.untimed ? '—' : (e.estimated ? '≈' : '') + fmtTime(e.start);
export const timeRange = e => e.untimed ? 'ساعت ثبت نشده' : e.source === 'money' && e.start === e.end ? `زمان پرداخت ${fmtTime(e.start)}، مدت ثبت نشده` : `${e.estimated ? 'حدود ' : ''}${fmtTime(e.start)} تا ${fmtTime(e.end)}`;
export const isActive = e => e.status !== 'cancelled' && e.status !== 'moved';
export const byTime = (a, b) => a.date.localeCompare(b.date) || a.start - b.start || a.end - b.end;
export const entriesOn = k => store.all('entry').filter(e => e.date === k).sort(byTime);

// ---------- weekly templates ----------
const tplEntryId = (tpl, k) => `t_${tpl.id}_${k}`;
const tplCovers = (tpl, k, d) => !tpl.deleted && tpl.days.includes(d.getDay()) && k >= tpl.from && (!tpl.until || k <= tpl.until);

function fromTemplate(tpl, k) {
  return newEntry({
    id: tplEntryId(tpl, k), date: k, start: tpl.start, end: tpl.end, title: tpl.title, cat: tpl.cat,
    groupId: tpl.groupId || null, source: 'template', templateId: tpl.id,
  });
}

// Make sure template sessions exist as real entries for every day in [from, to].
// Ids are deterministic, so two devices doing this never duplicate a session.
export async function ensureRange(fromK, toK) {
  const tpls = store.all('template');
  if (!tpls.length) return;
  const created = [];
  for (let d = fromDayKey(fromK); dayKey(d) <= toK; d = addDays(d, 1)) {
    const k = dayKey(d);
    for (const tpl of tpls) {
      if (!tplCovers(tpl, k, d) || store.raw(tplEntryId(tpl, k))) continue;
      created.push(fromTemplate(tpl, k));
    }
  }
  if (created.length) await store.put(...created);
}

// After a template changes: future sessions the user never touched follow it.
export async function applyTemplate(tpl) {
  const today = todayKey();
  const changed = [], removed = [];
  for (const e of store.all('entry')) {
    if (e.templateId !== tpl.id || e.date <= today || (e.history && e.history.length) || e.headcount != null) continue;
    if (!tplCovers(tpl, e.date, fromDayKey(e.date))) { removed.push(e); continue; }
    Object.assign(e, { start: tpl.start, end: tpl.end, title: tpl.title, cat: tpl.cat, groupId: tpl.groupId || null });
    changed.push(e);
  }
  // Sessions the row dropped earlier (an end date that was later moved or removed) come back when it covers them again.
  for (const e of store.everything()) {
    if (!e.deleted || e.kind !== 'entry' || e.templateId !== tpl.id || e.date <= today || (e.history && e.history.length) || !tplCovers(tpl, e.date, fromDayKey(e.date))) continue;
    delete e.deleted; Object.assign(e, { start: tpl.start, end: tpl.end, title: tpl.title, cat: tpl.cat, groupId: tpl.groupId || null });
    changed.push(e);
  }
  if (removed.length) await store.remove(...removed);
  if (changed.length) await store.put(...changed);
}

// ---------- groups & series ----------
export const groups = () => store.all('group').filter(g => !g.archived).sort((a, b) => a.name.localeCompare(b.name, 'fa'));
export const seriesOf = gid => {
  if (!seriesCache.has(gid)) seriesCache.set(gid, store.all('series').filter(s => s.groupId === gid).sort((a, b) => a.start.localeCompare(b.start)));
  return [...seriesCache.get(gid)];
};
// A group's sessions and packages are read many times per screen; both are cached until anything changes.
const sessCache = new Map(), seriesCache = new Map();
store.onChange(() => { sessCache.clear(); seriesCache.clear(); });
export const sessionsOf = gid => {
  if (!sessCache.has(gid)) sessCache.set(gid, store.all('entry').filter(e => e.groupId === gid && isActive(e)).sort(byTime));
  return sessCache.get(gid);
};

// Each session takes the earliest package that has started by its date and still has room.
// Cancelled or moved sessions never use up a package.
const numCache = new Map();
store.onChange(() => numCache.clear());
export function numberSessions(gid) {
  if (!numCache.has(gid)) numCache.set(gid, computeNumbers(gid));
  return numCache.get(gid);
}
function computeNumbers(gid) {
  // `offset` = sessions of a package that happened before the app was used.
  // A session pinned to a package (`seriesId`, e.g. from an invoice) stays there; `outside` keeps it out of all.
  const series = seriesOf(gid).map(s => ({ s, room: s.size - (s.offset || 0), list: [] }));
  const byId = new Map(series.map(x => [x.s.id, x]));
  const sessions = sessionsOf(gid);
  for (const e of sessions) { const x = e.seriesId && byId.get(e.seriesId); if (x) x.room--; }
  const out = new Map();
  for (const e of sessions) {
    let x = e.outside ? null : e.seriesId && byId.get(e.seriesId);
    if (!x && !e.outside) { x = series.find(y => y.s.start <= e.date && y.room > 0); if (x) x.room--; }
    if (x) x.list.push(e); else out.set(e.id, null);
  }
  for (const x of series) x.list.forEach((e, i) => out.set(e.id, { series: x.s, n: (x.s.offset || 0) + i + 1, size: x.s.size }));
  return out;
}

// Sessions held or planned after the last package, that no package holds (and were not set apart by hand):
// the first one is where the next package starts.
export function looseSessions(gid) {
  const ser = seriesOf(gid), nums = numberSessions(gid), last = ser[ser.length - 1];
  // After the last session any earlier package holds.
  let prevEnd = '';
  for (const e of sessionsOf(gid)) { const n = nums.get(e.id); if (n && n.series !== last && e.date > prevEnd) prevEnd = e.date; }
  return sessionsOf(gid).filter(e => !e.outside && nums.get(e.id) === null && e.date >= LINKED_FROM && e.date > prevEnd);
}
// Keeps packages in step with the sessions, so a new package never waits for a tap:
//  - the last package starts after a loose session that came right after the package before it (it was made a
//    day or two late): its start moves back to that session, if the package has room for it;
//  - the last package is full and a session has been held outside every package: the next package is created,
//    same size, starting at that session, unpaid.
export async function syncSeries(now = new Date()) {
  const put = [];
  for (const g of store.all('group').filter(x => !x.archived)) {
    const ser = seriesOf(g.id);
    if (!ser.length) continue;
    const last = ser[ser.length - 1], loose = looseSessions(g.id);
    if (!loose.length) continue;
    const first = loose[0], nums = numberSessions(g.id);
    const used = sessionsOf(g.id).filter(e => nums.get(e.id)?.series === last).length + (last.offset || 0);
    // Moving back only right after a full package (not before a client's first package).
    const prev = ser.length > 1 ? ser[ser.length - 2] : null;
    const prevFull = prev && sessionsOf(g.id).filter(e => nums.get(e.id)?.series === prev).length + (prev.offset || 0) >= prev.size;
    if (last.start > first.date) {
      if (!prevFull) continue;
      const between = loose.filter(e => e.date < last.start).length;
      if (used + between <= last.size) { last.start = first.date; put.push(last); }
    } else if (used >= last.size && liveStatus(first, now) === 'done' && first.date >= last.start) {
      // A package made here and deleted by hand stays deleted.
      if (!store.raw(`auto_${g.id}_${first.date}`)) put.push({ id: `auto_${g.id}_${first.date}`, kind: 'series', groupId: g.id, size: last.size, start: first.date, paid: false, auto: true });
    }
  }
  if (put.length) await store.put(...put);
  return put.length;
}

// A package is finished once all its sessions are behind us.
export function seriesDone(s, now = new Date()) {
  const nums = numberSessions(s.groupId);
  const done = sessionsOf(s.groupId).filter(e => nums.get(e.id)?.series === s && liveStatus(e, now) === 'done').length;
  return (s.offset || 0) + done >= s.size;
}

export function sessionInfo(e) {
  if (!e.groupId) return null;
  return numberSessions(e.groupId).get(e.id) || { series: null, n: null, size: null };
}

// Where a group stands right now.
export function groupStatus(gid, now = new Date()) {
  const nums = numberSessions(gid);
  const sessions = sessionsOf(gid);
  const series = seriesOf(gid);
  const today = dayKey(now);
  const current = [...series].reverse().find(s => s.start <= today) || series[0] || null;
  let done = current ? current.offset || 0 : 0, booked = done;
  for (const e of sessions) {
    const n = nums.get(e.id);
    if (!n || n.series !== current) continue;
    booked++;
    if (liveStatus(e, now) === 'done') done++;
  }
  const next = sessions.find(e => e.date > today || (e.date === today && e.start > minutesNow(now)));
  const last = [...sessions].reverse().find(e => liveStatus(e, now) === 'done');
  const outside = sessions.filter(e => nums.get(e.id) === null && liveStatus(e, now) === 'done').length;
  return { current, done, booked, left: current ? current.size - done : 0, next, last, outside, total: sessions.filter(e => liveStatus(e, now) === 'done').length + series.reduce((s, x) => s + (x.offset || 0), 0) };
}

// A finished client session is paid if its package was paid or it was marked paid on its own.
export function isPaid(e) {
  if (e.paidAt) return true;
  const info = e.groupId ? numberSessions(e.groupId).get(e.id) : null;
  return !!(info && info.series && info.series.paid);
}
export const awaitingPayment = (now = new Date()) =>
  store.all('entry').filter(e => e.cat === 'client' && isActive(e) && liveStatus(e, now) === 'done' && !isPaid(e)).sort(byTime);

// ---------- payments in parts (written by «حساب من») ----------
// A package may be paid in several deposits. Each deposit «حساب من» links to a package is a `part_<its record>`
// row (kind `partpay`: seriesId, amount; amount 0 once unlinked). The package counts as paid when the parts
// reach its value (planned sessions at list price included), to the nearest thousand.
export const partsOf = sid => { const own = store.get(sid)?.partIds || [];
  return store.all('partpay').filter(p => p.amount > 0 && (p.seriesId === sid || own.includes(p.id))); };
export const gotFor = sid => partsOf(sid).reduce((a, p) => a + p.amount, 0);
export function seriesDue(s) {
  const g = store.get(s.groupId), v = invoiceOf(s.id, { project: true });
  if (!v) return { total: 0, got: gotFor(s.id) };
  let total = v.total;
  const row = priceRow(g, todayKey()), each = row && g ? row.by[(g.members || []).length] : null;
  if (v.unplanned && each != null) total += v.unplanned * each;
  return { total, got: gotFor(s.id) };
}
// What is still owed for sessions held: their value, less what already came in parts for their package.
export function owedNow(now = new Date()) {
  const wait = awaitingPayment(now), byGroup = new Map(), bySeries = new Map();
  for (const e of wait) {
    const p = priceOf(e) || 0, sid = e.groupId ? numberSessions(e.groupId).get(e.id)?.series?.id : null;
    if (sid) bySeries.set(sid, (bySeries.get(sid) || 0) + p);
    if (e.groupId) byGroup.set(e.groupId, (byGroup.get(e.groupId) || 0) + p);
  }
  for (const [sid, v] of bySeries) {
    const got = Math.min(v, gotFor(sid)), s = store.get(sid);
    if (got && s) byGroup.set(s.groupId, Math.max(0, byGroup.get(s.groupId) - got));
  }
  return { wait, byGroup, total: [...byGroup.values()].reduce((a, v) => a + v, 0) + wait.filter(e => !e.groupId).reduce((a, e) => a + (priceOf(e) || 0), 0) };
}

// ---------- prices & invoices ----------
// A group's price list has rows that hold from a given day, one price per number of people present.
// A session's own `price` (as billed) wins; otherwise the row in force on its date, for its headcount.
export function priceRow(g, date) {
  return (g && g.prices || []).filter(p => p.from <= date).sort((a, b) => a.from.localeCompare(b.from)).pop() || null;
}
export function priceOf(e) {
  if (e.price != null) return e.price;
  const g = e.groupId && store.get(e.groupId), n = headcount(e), row = priceRow(g, e.date);
  return row && n != null && row.by[n] != null ? row.by[n] : null;
}
export const sessionKind = e => headcount(e) === 1 ? 'خصوصی' : `گروهی${headcount(e) ? `، ${faDigits(headcount(e))} نفر` : ''}`;
export const money = n => n == null ? '—' : Number(n).toLocaleString('fa-IR');
// Every session a package holds, in order, with what it costs.
// With `project`, a package not yet full is completed from the weekly pattern (sessions not in the calendar yet,
// priced from the list): what a proforma for the whole package shows before it is held.
export function invoiceOf(seriesId, { project = false } = {}) {
  const s = store.get(seriesId);
  if (!s) return null;
  const nums = numberSessions(s.groupId);
  const rows = sessionsOf(s.groupId).filter(e => nums.get(e.id)?.series === s).map(e => ({ e, n: nums.get(e.id).n, price: priceOf(e), done: liveStatus(e) === 'done' }));
  let unplanned = 0;
  if (project) {
    const want = s.size - (s.offset || 0), tpls = store.all('template').filter(t => t.groupId === s.groupId && !t.deleted);
    const last = rows.length ? rows[rows.length - 1].e.date : null;
    const from = [last, dayKey(addDays(fromDayKey(s.start), -1)), todayKey()].filter(Boolean).sort().pop();
    let n = rows.length ? rows[rows.length - 1].n : s.offset || 0;
    for (let d = addDays(fromDayKey(from), 1), i = 0; rows.length < want && tpls.length && i < 366; d = addDays(d, 1), i++) {
      const k = dayKey(d);
      for (const tpl of tpls) {
        if (rows.length >= want || !tplCovers(tpl, k, d) || store.raw(tplEntryId(tpl, k))) continue;
        const e = fromTemplate(tpl, k);
        rows.push({ e, n: ++n, price: priceOf(e), done: false, projected: true });
      }
    }
    unplanned = Math.max(0, want - rows.length);
  }
  return { s, g: store.get(s.groupId), rows, total: rows.reduce((a, r) => a + (r.price || 0), 0), missing: rows.filter(r => r.price == null).length,
    pro: rows.some(r => !r.done) || unplanned > 0, projected: rows.filter(r => r.projected).length, unplanned };
}
export const profile = () => store.get('profile') || { id: 'profile', kind: 'profile' };

// ---------- link with «حساب من» ----------
// A finished package leaves a bill (`bill_<package id>`) that «حساب من» shows in its inbox. Money is recorded
// there only when the user confirms; the answer comes back as a payment record (`pay_<package id>`, written by
// «حساب من») and marks the package paid here. Only this app writes bills and packages, only «حساب من» writes
// payments, so the two never overwrite each other.
const BILL_KEYS = ['groupId', 'name', 'total', 'count', 'missing', 'from', 'to', 'period', 'paid', 'ahead', 'got'];
const periodOf = rows => {
  const ms = [...new Set(rows.map(r => jMonthYear(fromDayKey(r.e.date))))];
  return ms.length > 1 ? `${ms[0].split(' ')[0]}–${ms[ms.length - 1]}` : ms[0] || '';
};
// ---------- shared monthly report ----------
// Each app publishes a summary of its own month: this one `month_<YYYY-MM>` (hours, sessions, value of the sessions
// held), «حساب من» `money_<YYYY-MM>` (work income received). Both apps show the same card from the two.
export const monthKeyOf = k => { const j = toJalali(fromDayKey(k)); return `${j.jy}-${String(j.jm).padStart(2, '0')}`; };
const MONTH_KEYS = ['workMin', 'clientMin', 'shiftMin', 'estMin', 'sessions', 'shifts', 'earned', 'unpriced', 'shiftEarned', 'uniMin', 'personalMin',
  'fcValue', 'fcSessions', 'fcShifts', 'fcPlanned', 'fcUnpriced', 'fcShiftsUnpriced'];

// Gordan pays per student: each attendee of a Gordan shift counts at an average share (180,000 by default, editable),
// and what Gordan actually paid for each month is written down next to it (it pays around the 17th of the next month).
export const GORDAN_RE = /گردان/;
export const gordan = () => store.get('gordan') || { id: 'gordan', kind: 'gordanpay', perHead: 180000, paid: {} };
const usualShiftHeads = title => {
  const xs = store.all('entry').filter(e => e.title === title && e.headcount != null).sort(byTime).slice(-10);
  return xs.length ? xs.reduce((s, e) => s + e.headcount, 0) / xs.length : null;
};
// Students of Gordan shifts in a month: counted ones, and an estimate for uncounted shifts from that shift's average.
export function gordanMonth(k, now = new Date()) {
  const { start, end } = monthRange(k), a = dayKey(start), b = dayKey(end);
  const xs = store.all('entry').filter(e => e.cat === 'shift' && GORDAN_RE.test(e.title) && isActive(e) && e.date >= a && e.date < b && ['done', 'now'].includes(liveStatus(e, now)));
  const known = xs.filter(e => e.headcount != null), heads = known.reduce((s, e) => s + e.headcount, 0);
  let est = heads;
  for (const e of xs) if (e.headcount == null) est += usualShiftHeads(e.title) || 0;
  // A month counted from Gordan's own figures (total students of both branches) wins over the shifts' counts.
  const total = gordan().heads?.[k];
  if (total != null) return { shifts: xs.length, counted: xs.length, heads: total, est: total, paid: gordan().paid[k] ?? null, total: true };
  return { shifts: xs.length, counted: known.length, heads, est: Math.round(est), paid: gordan().paid[k] ?? null };
}

// What a shift pays, per shift title (optional; entered on the clients page). Missing = not counted as income.
export const shiftPay = () => store.get('shiftpay') || { id: 'shiftpay', kind: 'shiftpay', by: {} };
export const shiftRate = title => shiftPay().by[title] ?? null;
// One shift's income: Gordan by its students (counted, else the usual count) × the average share; others by their pay.
export function shiftIncome(title, heads) {
  if (GORDAN_RE.test(title)) { const n = heads ?? usualShiftHeads(title); return n != null ? n * gordan().perHead : null; }
  return shiftRate(title);
}
// The usual number of people in a group's session: the most common of its last eight, else all members.
function usualHeadcount(gid) {
  const c = new Map();
  for (const e of sessionsOf(gid).filter(x => liveStatus(x) === 'done').slice(-8)) { const n = headcount(e); if (n != null) c.set(n, (c.get(n) || 0) + 1); }
  if (c.size) return [...c].sort((a, b) => b[1] - a[1])[0][0];
  const g = store.get(gid); return g && g.members && g.members.length ? g.members.length : null;
}

// The month ahead if the weekly pattern holds: sessions and shifts already held, plus what is planned for the rest
// of the month — entries already on the calendar and pattern days not created yet. Each planned session is priced
// from its group's list for the usual number of people; a shift by its pay, when entered.
export function monthForecast(k, now = new Date()) {
  const { start, end } = monthRange(k), a = dayKey(start), b = dayKey(end), today = dayKey(now);
  const f = { planned: 0, sessions: 0, shifts: 0, unpriced: 0, shiftsUnpriced: 0 };
  const add = (cat, groupId, title, date, n) => {
    if (cat === 'client') {
      f.sessions++;
      const g = groupId && store.get(groupId), row = priceRow(g, date), hc = n ?? (groupId ? usualHeadcount(groupId) : null);
      const p = row && hc != null ? row.by[hc] : null;
      if (p == null) f.unpriced++; else f.planned += p;
    } else if (cat === 'shift') { f.shifts++; const p = shiftIncome(title, n); if (p == null) f.shiftsUnpriced++; else f.planned += p; }
  };
  for (const e of store.all('entry')) {
    if (e.date < a || e.date >= b || !isActive(e) || liveStatus(e, now) !== 'planned') continue;
    add(e.cat, e.groupId, e.title, e.date, e.headcount ?? null);
  }
  for (let d = addDays(fromDayKey(today), 1); dayKey(d) < b; d = addDays(d, 1)) {
    const k2 = dayKey(d);
    if (k2 < a) continue;
    for (const tpl of store.all('template')) if (tplCovers(tpl, k2, d) && !store.raw(tplEntryId(tpl, k2))) add(tpl.cat, tpl.groupId, tpl.title, k2, tpl.cat === 'shift' ? tpl.headcount : null);
  }
  return f;
}
export function monthStats(now = new Date()) {
  const out = {};
  for (const e of store.all('entry')) {
    if (!isActive(e) || (e.cat !== 'client' && e.cat !== 'shift')) continue;
    const st = liveStatus(e, now);
    if (st !== 'done' && st !== 'now') continue;
    const k = monthKeyOf(e.date), m = out[k] || (out[k] = { workMin: 0, clientMin: 0, shiftMin: 0, estMin: 0, sessions: 0, shifts: 0, earned: 0, unpriced: 0, shiftEarned: 0 });
    const min = minutesOf(e);
    m.workMin += min; if (e.estimated) m.estMin += min;
    let v = null;
    if (e.cat === 'client') { m.clientMin += min; m.sessions++; v = priceOf(e); if (v == null) m.unpriced++; else m.earned += v; }
    else { m.shiftMin += min; m.shifts++; v = shiftIncome(e.title, e.headcount ?? null); m.shiftEarned += v || 0; }
    // Per source (a client group, a shift place): minutes, value and how many of its blocks had no price.
    const g = e.groupId && store.get(e.groupId), name = g ? g.name : e.title || CATS[e.cat];
    const src = m.src || (m.src = {}), x = src[name] || (src[name] = { cat: e.cat, min: 0, value: 0, n: 0, unpriced: 0 });
    x.min += min; x.n++; if (v == null) x.unpriced++; else x.value += v;
  }
  // Time with no income, for the same picture: classes and personal blocks held (minutes).
  for (const e of store.all('entry')) {
    if (!isActive(e) || (e.cat !== 'uni' && e.cat !== 'personal') || e.untimed) continue;
    const st = liveStatus(e, now);
    if (st !== 'done' && st !== 'now') continue;
    const m = out[monthKeyOf(e.date)];
    if (m) m[e.cat === 'uni' ? 'uniMin' : 'personalMin'] = (m[e.cat === 'uni' ? 'uniMin' : 'personalMin'] || 0) + minutesOf(e);
  }
  // The running month also carries its forecast: held so far + planned for the rest.
  const cur = monthKeyOf(dayKey(now)), m = out[cur] || (out[cur] = { workMin: 0, clientMin: 0, shiftMin: 0, estMin: 0, sessions: 0, shifts: 0, earned: 0, unpriced: 0, shiftEarned: 0 });
  const fc = monthForecast(cur, now);
  Object.assign(m, { fcPlanned: fc.planned, fcValue: m.earned + m.shiftEarned + fc.planned, fcSessions: fc.sessions, fcShifts: fc.shifts, fcUnpriced: fc.unpriced, fcShiftsUnpriced: fc.shiftsUnpriced });
  return out;
}
// ---------- money ahead, for «حساب من» ----------
// When this month's work turns into money, from whom and how much, up to the end of the running month.
//  A client pays a package on the day of its last session (every bill so far was paid that day or the next),
//  or on its first session when the last package was paid ahead.
//  After the current package, the weekly pattern continues: packages of the same size, priced from the group's
//  list for its members, until the month ends.
//  Gordan pays a month's students around the 18th of the next month (students × average share).
export const GORDAN_DAY = 18;
export function cashPlan(now = new Date()) {
  const today = dayKey(now), k = monthKeyOf(today), { start, end } = monthRange(k), stop = dayKey(end);
  const items = [];
  for (const g of groups()) {
    const tpls = store.all('template').filter(t => t.groupId === g.id && !t.deleted && t.cat === 'client');
    const ser = seriesOf(g.id), nums = numberSessions(g.id);
    if (!ser.length) continue;
    const last = ser[ser.length - 1];
    const paidAhead = s => { const b = store.get(`bill_${s.id}`); return !!(b && b.ahead); };
    const habitAhead = [...ser].reverse().filter(s => s.paid).slice(0, 1).some(paidAhead);
    let lastEnd = null;
    for (const s of ser) {
      const v = invoiceOf(s.id, { project: true });
      if (!v || !v.rows.length) continue;
      const to = v.rows[v.rows.length - 1].e.date;
      if (s === last) lastEnd = v.unplanned ? null : to;
      if (s.paid || to < LINKED_FROM) continue;
      const left = v.rows.filter(r => !r.done).length, late = !left && !v.unplanned;
      let total = v.total, count = v.rows.length;
      const row = priceRow(g, today), each = row && row.by[(g.members || []).length];
      if (v.unplanned && each != null) { total += v.unplanned * each; count += v.unplanned; }
      const date = late ? today : v.unplanned ? null : to, got = gotFor(s.id);
      if ((date && date >= stop) || total - got < 1000) continue;
      items.push({ date, name: g.name, g: g.id, amount: total - got, got, total, type: 'package', sessions: count, left: left + v.unplanned, late, missing: v.missing });
    }
    // The pattern after the current package: next packages of the same size, until the month ends.
    if (!lastEnd || !tpls.length || lastEnd >= stop) continue;
    let n = 0, sum = 0, first = null, firstLeft = 0;
    const size = last.size;
    for (let d = addDays(fromDayKey(lastEnd), 1); dayKey(d) < stop; d = addDays(d, 1)) {
      const key = dayKey(d);
      const day = [];
      for (const e of sessionsOf(g.id)) if (e.date === key && nums.get(e.id) === null) day.push(e);
      for (const tpl of tpls) if (tplCovers(tpl, key, d) && !store.raw(tplEntryId(tpl, key))) day.push(fromTemplate(tpl, key));
      for (const e of day) {
        if (!n) { first = key; firstLeft = 0; }
        n++; sum += priceOf(e) || 0;
        if (liveStatus(e, now) !== 'done') firstLeft++;
        if (habitAhead && n === 1) {
          const row = priceRow(g, key), each = row && row.by[(g.members || []).length];
          if (each != null) items.push({ date: key < today ? today : key, name: g.name, g: g.id, amount: each * size, type: 'renew', sessions: size, ahead: true, late: key < today });
        }
        if (n === size) {
          if (!habitAhead) items.push({ date: key < today ? today : key, name: g.name, g: g.id, amount: sum, type: 'renew', sessions: size, left: firstLeft, from: first, late: key < today });
          n = 0; sum = 0;
        }
      }
    }
  }
  // Gordan: last month's students, paid around the 18th of this month (once written down in «گردان», it is done).
  const prev = shiftMonth(k, -1), G = gordan();
  if (G.paid[prev] == null) {
    const gm = gordanMonth(prev, now), heads = gm.est;
    if (heads) {
      const due = dayKey(addDays(start, GORDAN_DAY - 1));
      items.push({ date: due < today ? today : due, name: 'گردان', amount: Math.round(heads * G.perHead), type: 'gordan', heads, counted: gm.total || gm.counted === gm.shifts, month: prev, late: due < today });
    }
  }
  // This month's Gordan students, for the next month (shown apart: it is not this month's cash).
  const gc = gordanMonth(k, now);
  const later = [];
  const gPlanned = store.all('template').filter(t => t.cat === 'shift' && GORDAN_RE.test(t.title) && !t.deleted);
  let headsAhead = 0;
  for (let d = addDays(fromDayKey(today), 1); dayKey(d) < stop; d = addDays(d, 1)) {
    const key = dayKey(d);
    for (const tpl of gPlanned) if (tplCovers(tpl, key, d) && !store.raw(tplEntryId(tpl, key))) headsAhead += usualShiftHeads(tpl.title) || 0;
  }
  const gEst = Math.round(gc.est + headsAhead);
  if (gEst) later.push({ date: dayKey(addDays(monthRange(shiftMonth(k, 1)).start, GORDAN_DAY - 1)), name: 'گردان', amount: Math.round(gEst * G.perHead), type: 'gordan', heads: gEst, month: k });
  items.sort((a, b) => (a.date || '9').localeCompare(b.date || '9') || b.amount - a.amount);
  return { month: k, at: today, items, later, perHead: G.perHead };
}

export const LINKED_FROM = '2026-10-26';
function monthRows(now) {
  const rows = [];
  for (const [k, m] of Object.entries(monthStats(now))) {
    const id = `month_${k}`, old = store.get(id);
    if (old && MONTH_KEYS.every(f => old[f] === m[f]) && JSON.stringify(old.src ?? null) === JSON.stringify(m.src ?? null)) continue;
    rows.push({ ...(old || { id, kind: 'monthsum', month: k }), ...m });
  }
  // Only from the day the two apps were linked (1405/08/04): older unpaid sessions are settled history, not money ahead.
  const open = awaitingPayment(now).filter(e => e.date >= LINKED_FROM), st = { open: open.reduce((s, e) => s + (priceOf(e) || 0), 0), openSessions: open.length };
  // Packages a deposit can go to, per client: every unpaid one that has started or starts within two weeks.
  const soon = dayKey(addDays(now, 14));
  st.pk = groups().flatMap(g => {
    const ser = seriesOf(g.id), members = g.members || [];
    const list = ser.filter(x => !x.paid && x.start <= soon).map(x => {
      const d = seriesDue(x); return { s: x.id, g: g.id, name: g.name, members, start: x.start, size: x.size, total: d.total, got: d.got };
    });
    // Still coming (a session in the last three weeks or one planned) and nothing owed: the next package, to pay ahead.
    const last = ser[ser.length - 1], gs = groupStatus(g.id, now);
    const coming = gs.next || (gs.last && gs.last.date >= dayKey(addDays(now, -21)));
    if (!list.length && last && coming) {
      const row = priceRow(g, todayKey()), each = row && row.by[members.length];
      if (each != null) list.push({ s: `next:${g.id}`, g: g.id, name: g.name, members, start: gs.next ? gs.next.date : todayKey(), size: last.size, total: each * last.size, got: 0, next: true });
    }
    return list;
  });
  // For «حساب من»: what each client owes (held, unpaid sessions) and which packages are about to need renewing,
  // with the next package's value at today's price for the group's size.
  const by = new Map();
  for (const e of open) {
    const g = e.groupId && store.get(e.groupId);
    if (!g) continue;
    const x = by.get(g.id) || { g: g.id, name: g.name, n: 0, amount: 0, since: e.date };
    x.n++; x.amount += priceOf(e) || 0; if (e.date < x.since) x.since = e.date;
    by.set(g.id, x);
  }
  // Less what already came in parts for those packages.
  const perSeries = new Map();
  for (const e of open) { const sid = e.groupId && numberSessions(e.groupId).get(e.id)?.series?.id; if (sid) perSeries.set(sid, (perSeries.get(sid) || 0) + (priceOf(e) || 0)); }
  for (const [sid, v] of perSeries) { const x = by.get(store.get(sid)?.groupId); if (x) x.amount -= Math.min(v, gotFor(sid)); }
  st.byGroup = [...by.values()].filter(x => x.amount > 0).sort((a, b) => b.amount - a.amount);
  st.open = st.byGroup.reduce((a, x) => a + x.amount, 0);
  st.renew = groups().map(g => {
    const gs = groupStatus(g.id, now), cur = gs.current;
    if (!cur || gs.left > 1) return null;
    // Only clients still coming: a session in the last 3 weeks or one planned.
    const recent = gs.next || (gs.last && gs.last.date >= dayKey(addDays(now, -21)));
    if (!recent) return null;
    const row = priceRow(g, todayKey()), each = row && row.by[(g.members || []).length];
    return { g: g.id, name: g.name, left: Math.max(0, gs.left), size: cur.size, next: each != null ? each * cur.size : null };
  }).filter(Boolean);
  const old = store.get('life_status'), same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  const plan = cashPlan(now), oldPlan = store.get('life_plan');
  if (!oldPlan || !same(oldPlan.items, plan.items) || oldPlan.month !== plan.month || !same(oldPlan.later, plan.later))
    rows.push({ ...(oldPlan || { id: 'life_plan', kind: 'lifeplan' }), ...plan });
  if (!old || old.open !== st.open || old.openSessions !== st.openSessions || !same(old.byGroup, st.byGroup) || !same(old.renew, st.renew) || !same(old.pk, st.pk))
    rows.push({ ...(old || { id: 'life_status', kind: 'lifestatus' }), ...st });
  return rows;
}

let billing = false;
export async function refreshBills(now = new Date()) {
  if (billing) return;
  billing = true;
  try {
    await syncSeries(now);
    const put = [];
    for (const p of store.all('payment')) {
      const s = store.get(p.seriesId);
      if (!s) continue;
      if (applyReceipt(s, p)) put.push(s);
    }
    // Gordan's money that «حساب من» saw arrive closes its month here, unless an amount was already written by hand.
    const G = gordan();
    const gNew = applyGordan(G, store.all('gordanpaid'));
    if (gNew) put.push(store.get('gordan') ? G : { ...G, id: 'gordan', kind: 'gordanpay' });
    // A deposit for a client's next package (none exists yet, `next:<group>`): it goes to the client's first
    // unpaid package if one has appeared since, else a new package is made for it (same size as the last,
    // starting at the next session), so paying ahead never waits for a tap here.
    for (const p of store.all('partpay').filter(x => String(x.seriesId).startsWith('next:') && x.amount > 0)) {
      const gid = p.seriesId.slice(5), ser = seriesOf(gid);
      if (ser.some(x => (x.partIds || []).includes(p.id))) continue;
      const open = ser.filter(x => !x.paid).sort((a, b) => a.start.localeCompare(b.start))[0];
      if (open) { open.partIds = [...(open.partIds || []), p.id]; put.push(open); continue; }
      const last = ser[ser.length - 1];
      if (!last || !store.get(gid)) continue;
      const nxt = sessionsOf(gid).find(e => e.date > todayKey()) || null;
      put.push({ id: `next_${gid}_${p.txId || p.id}`, kind: 'series', groupId: gid, size: last.size, start: nxt ? nxt.date : todayKey(), paid: false, partIds: [p.id] });
    }
    if (put.length) { await store.put(...put); put.length = 0; }
    // Paid in parts: closed once the parts reach the package's value; reopened if a part is taken back.
    for (const sr of store.all('series')) {
      if (!partsOf(sr.id).length && !sr.byParts) continue;
      const d = seriesDue(sr), full = d.total > 0 && d.got >= d.total - 1000;
      if (!sr.paid && full) { Object.assign(sr, { paid: true, paidVia: 'hesab', paidAt: now.toISOString(), byParts: true }); put.push(sr); }
      else if (sr.paid && sr.byParts && !full) { sr.paid = false; delete sr.paidVia; delete sr.paidAt; delete sr.byParts; put.push(sr); }
    }
    if (put.length) await store.put(...put);
    const bills = [];
    for (const s of store.all('series')) {
      const g = store.get(s.groupId), id = `bill_${s.id}`, old = store.get(id);
      // Paid here before the package ended (paid in advance): «حساب من» must hear of it too, with the whole
      // package's value (planned sessions included), so it can link the deposit or record the income.
      const ahead = s.paid && s.paidVia !== 'hesab' && !seriesDone(s, now);
      if (!g || (!old && !ahead && (s.paid || !seriesDone(s, now)))) continue;
      const v = invoiceOf(s.id, { project: ahead || (!!old && old.ahead && !seriesDone(s, now)) });
      // Paid ahead with sessions not yet planned: the rest of the package at today's price for the group's size.
      let total = v.total, count = v.rows.length;
      if (ahead) {
        const left = Math.max(0, s.size - (s.offset || 0) - v.rows.length), row = priceRow(g, todayKey()), n = (g.members || []).length;
        const each = row && row.by[n] != null ? row.by[n] : null;
        if (left && each != null) { total += left * each; count += left; }
      }
      const want = { groupId: g.id, name: g.name, total, count, missing: v.missing,
        from: v.rows[0]?.e.date || s.start, to: v.rows[v.rows.length - 1]?.e.date || s.start, period: periodOf(v.rows), paid: !!s.paid,
        ahead: ahead || (!!old?.ahead && !seriesDone(s, now)), got: gotFor(s.id) };
      if (old && BILL_KEYS.every(k => old[k] === want[k])) continue;
      bills.push({ ...(old || { id, kind: 'bill', seriesId: s.id, issuedAt: now.toISOString() }), ...want });
    }
    for (const b of store.all('bill')) if (!store.get(b.seriesId)) { b.deleted = true; bills.push(b); }
    bills.push(...monthRows(now));
    if (bills.length) await store.put(...bills);
  } finally {
    billing = false;
  }
}

// Who is expected: all members minus those marked absent; a manual count wins.
export function headcount(e) {
  if (e.headcount != null) return e.headcount;
  const g = e.groupId && store.get(e.groupId);
  if (g && g.members && g.members.length) return g.members.length - (e.absent || []).length;
  return null;
}

// For shifts the usual count is whatever the last session of the same title had.
export function lastHeadcount(title, beforeKey) {
  const prev = store.all('entry').filter(x => x.title === title && x.headcount != null && x.date < beforeKey).sort(byTime).pop();
  return prev ? prev.headcount : null;
}

// One-tap counts for a shift: the counts it usually has (most frequent of the last ten), else around the
// weekly pattern's usual count, else a plain small range.
export function headcountChoices(e) {
  const prev = store.all('entry').filter(x => x.title === e.title && x.id !== e.id && x.headcount != null && x.date <= e.date).sort(byTime).slice(-10);
  if (prev.length) {
    const c = new Map(); for (const x of prev) c.set(x.headcount, (c.get(x.headcount) || 0) + 1);
    const top = [...c].sort((a, b) => b[1] - a[1]).map(x => x[0]);
    return [...new Set([...top.slice(0, 3), top[0] - 1, top[0] + 1])].filter(n => n > 0).slice(0, 5).sort((a, b) => a - b);
  }
  const usual = e.templateId && store.get(e.templateId)?.headcount;
  return usual ? [usual - 1, usual, usual + 1].filter(n => n > 0) : [2, 3, 4, 5, 6];
}

// How long a new item usually lasts: the most common length of earlier timed items with the same client
// or title, then the weekly pattern, then a plain default per category.
const DEFAULT_MINUTES = { client: 90, shift: 90, uni: 60, personal: 60 };
// The usual length is what the last few times actually took (the most frequent of the last six, ties to the newest),
// so a change of habit shows up within a week instead of being outvoted by months of history.
export function usualMinutes({ title, cat, groupId }) {
  const same = x => (groupId ? x.groupId === groupId : x.title === title), today = todayKey();
  const xs = store.all('entry').filter(e => same(e) && isActive(e) && !e.untimed && e.source !== 'money' && e.end > e.start && e.date <= today).sort(byTime).slice(-6);
  if (xs.length) {
    const c = new Map(); xs.forEach((e, i) => { const m = e.end - e.start, v = c.get(m) || { n: 0, last: 0 }; c.set(m, { n: v.n + 1, last: i }); });
    return [...c].sort((a, b) => b[1].n - a[1].n || b[1].last - a[1].last)[0][0];
  }
  const tpl = store.all('template').find(x => !x.deleted && same(x));
  return tpl ? tpl.end - tpl.start : DEFAULT_MINUTES[cat] || 60;
}

// ---------- learning from what was actually done ----------
// A past day counts less the older it is: this week ≈ 1, a month ago ≈ 0.37, three months ago ≈ 0.04.
const ageWeight = (k, now = new Date()) => Math.exp(-Math.max(0, (fromDayKey(dayKey(now)) - fromDayKey(k)) / 864e5) / 28);
// What usually happens on this weekday around this minute, best first. Every past session counts (typed, from the
// weekly pattern, client sessions), weighted by how recent and how close in time it was.
export function guessAt(date, minute, now = new Date()) {
  const wd = fromDayKey(date).getDay(), today = dayKey(now), since = dayKey(addDays(now, -120));
  const taken = entriesOn(date).filter(e => isActive(e) && Math.abs(e.start - minute) < 30);
  const m = new Map();
  for (const e of store.all('entry')) {
    if (!isActive(e) || e.untimed || e.source === 'money' || e.date > today || e.date < since || fromDayKey(e.date).getDay() !== wd) continue;
    const gap = Math.abs(e.start - minute);
    if (gap > 30) continue;
    const key = e.groupId || e.title;
    if (taken.some(x => (x.groupId || x.title) === key)) continue;
    const c = m.get(key) || { title: e.groupId ? (store.get(e.groupId)?.name || e.title) : e.title, cat: e.cat, groupId: e.groupId || null, score: 0, weeks: new Set(), starts: [] };
    c.score += ageWeight(e.date, now) * (1 - gap / 45);
    c.weeks.add(e.date); c.starts.push(e.start);
    m.set(key, c);
  }
  const out = [...m.values()].map(c => ({ ...c, times: c.weeks.size })).sort((a, b) => b.score - a.score);
  // Confident: seen at least twice lately and clearly ahead of the next guess.
  if (out[0]) out[0].sure = out[0].score >= 0.9 && out[0].times >= 2 && (!out[1] || out[0].score >= 2 * out[1].score);
  return out;
}

// Suggestions for the weekly pattern, read from the last four weeks. Nothing changes until the user taps «اعمال».
export function patternTips(now = new Date()) {
  const today = dayKey(now), since = dayKey(addDays(now, -28)), tips = [];
  const live = store.all('template').filter(t => !t.deleted && (!t.until || t.until >= today));
  const weekOf = k => dayKey(addDays(fromDayKey(k), -((fromDayKey(k).getDay() + 1) % 7)));
  // 1) The same thing typed by hand on the same weekday and time in three of the last four weeks.
  const rep = new Map();
  for (const e of store.all('entry')) {
    if (!isActive(e) || e.untimed || e.templateId || (e.source === 'import' || e.source === 'money') || e.movedFrom || e.date < since || e.date > today) continue;
    const wd = fromDayKey(e.date).getDay(), slot = Math.round(e.start / 15) * 15, key = `${e.groupId || e.title}|${wd}|${slot}`;
    const r = rep.get(key) || { title: e.title, cat: e.cat, groupId: e.groupId || null, wd, starts: [], weeks: new Set(), last: e.date };
    r.starts.push(e.start); r.weeks.add(weekOf(e.date)); if (e.date > r.last) r.last = e.date;
    rep.set(key, r);
  }
  for (const r of rep.values()) {
    if (r.weeks.size < 3) continue;
    const start = r.starts.sort((a, b) => a - b)[r.starts.length >> 1];
    if (live.some(t => t.days.includes(r.wd) && (t.groupId ? t.groupId === r.groupId : t.title === r.title) && Math.abs(t.start - start) <= 20)) continue;
    const mins = usualMinutes(r);
    tips.push({ key: `add|${r.groupId || r.title}|${r.wd}|${start}`, kind: 'add', title: r.title, cat: r.cat, groupId: r.groupId, wd: r.wd, start, end: Math.min(start + mins, 24 * 60 - 1), after: r.last,
      why: `در ${faDigits(r.weeks.size)} هفته از ۴ هفتهٔ اخیر، همین ساعت را دستی اضافه کرده‌اید.` });
  }
  // 2) A pattern row whose sessions keep being given another length.
  for (const t of live) {
    const xs = store.all('entry').filter(e => e.templateId === t.id && isActive(e) && !e.untimed && e.date <= today && e.date >= since).sort(byTime).slice(-4);
    if (xs.length < 3) continue;
    const c = new Map(); for (const e of xs) c.set(e.end - e.start, (c.get(e.end - e.start) || 0) + 1);
    const [len, n] = [...c].sort((a, b) => b[1] - a[1])[0];
    if (n < 3 || len === t.end - t.start) continue;
    tips.push({ key: `len|${t.id}|${len}`, kind: 'len', tplId: t.id, title: t.title, cat: t.cat, start: t.start, end: Math.min(t.start + len, 24 * 60 - 1), from: t.end - t.start, len,
      why: `${faDigits(n)} جلسه از ۴ جلسهٔ آخر ${faDigits(len)} دقیقه بود، نه ${faDigits(t.end - t.start)} دقیقه.` });
  }
  // 3) A pattern row cancelled or moved the last three times.
  for (const t of live) {
    if (t.until) continue;
    const xs = store.all('entry').filter(e => e.templateId === t.id && e.date <= today).sort(byTime).slice(-3);
    if (xs.length < 3 || xs.some(isActive)) continue;
    tips.push({ key: `end|${t.id}|${xs[2].date}`, kind: 'end', tplId: t.id, title: t.title, cat: t.cat, why: 'سه بار آخر لغو یا جابه‌جا شد.' });
  }
  const off = store.get('tips')?.dismissed || {};
  return tips.filter(x => !off[x.key]);
}

export function learnedPresets(limit = 10, ctx = null) {
  // What was actually done in the last three months (typed, imported or from the weekly pattern), recent weeks first.
  const counts = new Map(), since = dayKey(addDays(new Date(), -90)), today = todayKey();
  for (const e of store.all('entry')) {
    if (e.groupId || e.movedFrom || !isActive(e) || e.date < since || e.date > today) continue;
    const c = counts.get(e.title) || { title: e.title, cat: e.cat, n: 0, fit: 0 };
    c.n += ageWeight(e.date);
    if (ctx && fromDayKey(e.date).getDay() === ctx.weekday) c.fit += e.untimed || Math.abs(e.start - ctx.minute) <= 120 ? 1 : 0;
    counts.set(e.title, c);
  }
  const taken = new Set(ctx ? entriesOn(ctx.date).filter(isActive).map(e => e.title) : []);
  const learned = [...counts.values()].filter(p => !taken.has(p.title)).sort((a, b) => b.fit - a.fit || b.n - a.n);
  learned.forEach((p, i) => { p.suggested = i < 3 && p.fit >= 2; });
  const seen = new Set(learned.map(p => p.title));
  return [...learned, ...DEFAULT_PRESETS.filter(p => !seen.has(p.title))].slice(0, limit);
}

// ---------- the day, read from money ----------
// Spending recorded in «حساب من» has a time but no place. Placed next to what was done that day it says roughly where
// the day went: during a session, right after one, or in a gap that was never written down. Gaps become suggestions
// only; nothing is added until the user taps «ثبت».
export const MONEY_CATS = { food: 'غذا', personal: 'شخصی', home: 'خانه', car: 'ماشین و رفت‌وآمد', weekend: 'تفریح و سفر', health: 'سلامت و ورزش', education: 'آموزش', gift: 'هدیه', other: 'سایر' };
// Not events of the day (subscriptions, bank fees) or not for this screen.
const MONEY_SKIP = new Set(['digital', 'fees', 'habits']);
const partOfDay = m => m < 11 * 60 ? 'morning' : m < 16 * 60 ? 'midday' : m < 19 * 60 ? 'afternoon' : 'night';
const CAT_GUESS = { car: 'رفت‌وآمد', home: 'خرید خانه', personal: 'خرید شخصی', health: 'سلامت', weekend: 'تفریح', gift: 'خرید هدیه', education: 'آموزش', other: 'خرید' };
const normDesc = s => String(s || '').replace(/[‌\s]+/g, ' ').trim().toLowerCase();
const genericDesc = s => !s || /^(اسنپ|snapp|تپسی|tapsi|خرید|پرداخت|کارت به کارت|فروشگاه)(\s*\d+)?$/i.test(s);
const iranTime = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran', calendar: 'gregory', numberingSystem: 'latn', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
// The bank timestamp is Tehran civil time; never derive it from a travelling device's time zone.
function paymentTime(ts) {
  const d = new Date(ts);
  if (!ts || !Number.isFinite(d.getTime())) return null;
  const p = Object.fromEntries(iranTime.formatToParts(d).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, min: +p.hour * 60 + +p.minute };
}
const eligibleMoney = t => t.id && t.ts && t.dir === 'out' && t.type === 'expense' &&
  Number.isFinite(t.amount) && t.amount > 0 && !MONEY_SKIP.has(t.cat) &&
  !['pending', 'void', 'deleted'].includes(t.status);
const feedbackKey = (r, min) => JSON.stringify([normDesc(r.desc || r.cp), r.cat || 'other', partOfDay(min)]);
// Learn only from still-active accepted entries and the corresponding observed transaction.
// Recompute the index from the mirror; undo/delete retracts feedback and old unscoped preferences do not train it.
function confirmedMoneyFeedback(txs) {
  const byId = new Map(txs.filter(eligibleMoney).map(t => [t.id, t])), feedback = new Map();
  for (const e of store.all('entry')) {
    if (!isActive(e) || e.source !== 'money' || !e.title || e.fromTx?.length !== 1) continue;
    const t = byId.get(e.fromTx[0]), p = t && paymentTime(t.ts);
    if (!p || genericDesc(normDesc(t.desc || t.cp))) continue;
    const key = feedbackKey(t, p.min), list = feedback.get(key) || [];
    list.push({ ...p, title: e.title }); feedback.set(key, list);
  }
  return feedback;
}
function learnedTitle(r, feedback, date) {
  if (genericDesc(normDesc(r.desc))) return null;
  const titles = new Set((feedback.get(feedbackKey(r, r.min)) || [])
    .filter(x => x.date < date || (x.date === date && x.min < r.min)).map(x => x.title));
  return titles.size === 1 ? [...titles][0] : null;
}
function likelyTitle(r) {
  const desc = normDesc(r.desc);
  if (r.cat === 'food') {
    // Explicit meal words are evidence; a generic provider or the hour alone isn't.
    const named = ['صبحانه', 'ناهار', 'شام', 'کافه'].find(x => desc.includes(x));
    if (named === 'کافه' && r.min < 11 * 60 && r.near?.rel === 'after') return 'صبحانه';
    return named || 'خوراک';
  }
  if (r.cat === 'car') {
    if (desc.includes('بنزین') || desc.includes('پمپ بنزین')) return 'سوخت';
    if (desc.includes('کارواش')) return 'کارواش';
  }
  return CAT_GUESS[r.cat] || 'خرید';
}

export function dayMoney(k, txs) {
  const items = entriesOn(k).filter(e => isActive(e) && !e.untimed && !e.estimated && !e.fromTx && e.end > e.start);
  const used = new Set(store.all('entry').flatMap(e => e.fromTx || []));
  const off = store.get('tips')?.dismissed || {};
  const rows = [], feedback = confirmedMoneyFeedback(txs), seen = new Set();
  for (const t of txs) {
    if (!eligibleMoney(t) || seen.has(t.id)) continue;
    seen.add(t.id);
    const p = paymentTime(t.ts);
    if (!p || p.date !== k) continue;
    const min = p.min;
    // Half-open intervals: a payment at the end is after the session, not during it.
    let near = null;
    for (const e of items) {
      const rel = min >= e.start && min < e.end ? 'during' : min >= e.end && min - e.end <= 45 ? 'after' : min < e.start && e.start - min <= 30 ? 'before' : null;
      if (!rel) continue;
      const gap = rel === 'during' ? 0 : rel === 'after' ? min - e.end : e.start - min;
      if (!near || gap < near.gap || (gap === near.gap && rel === 'during')) near = { e, rel, gap };
    }
    rows.push({ id: t.id, min, amount: t.amount, cat: t.cat || 'other', label: MONEY_CATS[t.cat] || 'خرج', desc: t.desc || t.cp || '', near, used: used.has(t.id) });
  }
  rows.sort((a, b) => a.min - b.min || String(a.id).localeCompare(String(b.id)));
  // A payment is one observation. Close timestamps don't prove a common stop or an activity duration.
  const guesses = [];
  for (const r of rows) {
    if (r.used || r.near?.rel === 'during' || off[`tx|${r.id}`]) continue;
    const learned = learnedTitle(r, feedback, k);
    guesses.push({ key: `tx|${r.id}`, title: learned || likelyTitle(r), start: r.min, end: r.min, tx: [r], learned: !!learned, near: r.near });
  }
  return { rows, guesses };
}

// A deterministic entry ID makes the same accepted payment converge across devices.
export const moneyEntry = (date, g, title = g.title) => newEntry({
  id: `money_${encodeURIComponent(String(g.tx[0].id))}`, date, start: g.start, end: g.start,
  title, cat: 'personal', source: 'money', fromTx: [g.tx[0].id],
});

// Legacy values have no provenance. Preserve them until explicitly released.
export function applyGordan(g, rows) {
  let changed = false;
  for (const { month, amount } of rows) {
    if (!month || !Number.isFinite(amount) || amount < 0) continue;
    if (g.paid[month] != null && g.autoPaid?.[month] !== g.paid[month]) continue;
    if ((g.paid[month] ?? 0) === amount) continue;
    g.autoPaid = { ...g.autoPaid };
    if (amount) g.paid[month] = g.autoPaid[month] = amount;
    else { delete g.paid[month]; delete g.autoPaid[month]; }
    changed = true;
  }
  return changed;
}


// Match an atomic reversal to the exact receipt. Legacy responses keep their previous behavior.
export function applyReceipt(series, payment) {
  if (payment.how === 'tx' || payment.how === 'existing') {
    if (series.paid) return false;
    Object.assign(series, { paid: true, paidAt: payment.at, paidVia: 'hesab' });
    if (payment.atomic) series.paidTx = payment.txId;
    return true;
  }
  if (payment.how !== 'undo' || !series.paid || series.byParts || series.paidVia !== 'hesab' ||
      series.paidAt > payment.at || (payment.atomic && series.paidTx !== payment.txId)) return false;
  series.paid = false;
  delete series.paidAt;
  delete series.paidVia;
  delete series.paidTx;
  return true;
}
