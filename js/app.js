import { requestPersistence } from './db.js';
import { store } from './store.js';
import { sync } from './sync.js';
import { faDigits, WEEKDAYS, MONTHS, toJalali, fromJalali, shiftMonth, monthLabel, monthRange } from './jalali.js';
import {
  CATS, CANCEL_REASONS, OLD_REASONS, WEEK_ORDER, EVEN_DAYS, ODD_DAYS, uid, dayKey, fromDayKey, addDays, minutesNow, todayKey,
  weekStart, fmtTime, toMin, toNum, toHHMM, weekdayName, jDayMonth, jMonthYear, daysLabel,
  newEntry, logChange, liveStatus, isActive, byTime, entriesOn, ensureRange, applyTemplate,
  groups, seriesOf, sessionInfo, groupStatus, numberSessions, headcount, lastHeadcount, learnedPresets, isPaid, awaitingPayment,
  owedNow, seriesDue, minutesOf, timeLabel, timeRange, usualMinutes, guessAt, patternTips, dayMoney, moneyEntry, seriesDone, refreshBills, monthStats, monthKeyOf, shiftPay, shiftRate, GORDAN_RE, gordan, gordanMonth, priceRow, priceOf, sessionKind, money, invoiceOf, profile, headcountChoices,
} from './model.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fa = faDigits;
const state = { tab: 0, dayOff: 0, weekOff: 0, mwOpen: new Set(), reportMode: 'month', reportOff: 0, lastNew: null, sheet: null };
const TABS = ['امروز', 'هفته', 'مراجع‌ها', 'گزارش'];
const ICONS = [
  '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 10h18M3 15h18"/>',
  '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5M16 4.5a3.5 3.5 0 0 1 0 7M18.5 14.8c1.6.8 2.6 2.5 3 5.2"/>',
  '<path d="M5 20V11M12 20V5M19 20v-6"/>',
];
const GEAR = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>';
const H0 = 7 * 60, H1 = 24 * 60, END_OF_DAY = 24 * 60 - 1;
const pct = m => (Math.min(Math.max(m, H0), H1) - H0) / (H1 - H0) * 100;
const selDate = () => addDays(new Date(), state.dayOff);

// ---------- small shared pieces ----------
function metaLine(e) {
  const bits = [];
  if (e.groupId && isActive(e)) {
    const info = sessionInfo(e);
    bits.push(info && info.n ? `جلسهٔ ${fa(info.n)} از ${fa(info.size)}` : 'خارج از دوره');
  }
  const hc = headcount(e);
  if (hc != null) bits.push(`${fa(hc)} ${e.cat === 'shift' ? 'شاگرد' : 'نفر'}`);
  else if (e.cat === 'shift' && liveStatus(e) === 'done') bits.push('؟ شاگرد');
  if (!e.groupId && !bits.length) bits.push(CATS[e.cat]);
  if (e.status === 'cancelled' && e.reason) bits.push(e.reason);
  if (e.status === 'moved' && e.movedTo) { const t = store.get(e.movedTo); if (t) bits.push(`منتقل شد به ${weekdayName(fromDayKey(t.date))} ${fmtTime(t.start)}`); }
  if (e.note) bits.push(e.note);
  if (e.cat === 'client' && isActive(e) && liveStatus(e) === 'done' && !isPaid(e)) bits.push('منتظر پرداخت');
  return bits.join('، ');
}

function itemHTML(e, compact = false) {
  const st = liveStatus(e);
  const right = {
    done: '<span class="st">✓</span>',
    now: '<span class="st" style="color:var(--sage)"><i class="pulse"></i>الان</span>',
    cancelled: '<span class="st">لغو</span>',
    moved: '<span class="st">جابه‌جا</span>',
    planned: '',
  }[st];
  return `<button class="item ${st === 'moved' ? 'cancelled' : st} ${compact ? 'compact' : ''} ${e.id === state.lastNew ? 'new' : ''}" data-open="${e.id}">
    <i class="dot" style="background:var(--c-${e.cat})"></i>
    <span class="time ${e.untimed ? 'nt' : ''}">${timeLabel(e)}<small>${e.untimed ? 'بدون ساعت' : e.source === 'money' && e.start === e.end ? 'مدت ثبت نشده' : fmtTime(e.end)}</small></span>
    <span class="txt"><span class="title">${esc(e.title)}</span>${compact ? '' : `<span class="sub">${esc(metaLine(e))}</span>`}</span>${compact ? '' : right}</button>`;
}

const empty = (title, body) => `<div class="card empty"><b>${title}</b>${body}</div>`;

// ---------- screens ----------
function today() {
  const now = new Date(), d = selDate(), k = dayKey(d), isToday = state.dayOff === 0;
  const items = entriesOn(k), m = minutesNow(now);
  const money = sync.state.key ? dayMoney(k, sync.moneyTx()) : { rows: [], guesses: [] };
  const hero = isToday && items.find(e => liveStatus(e, now) === 'now');
  const next = isToday && items.find(e => isActive(e) && e.start > m);
  const strip = Array.from({ length: 9 }, (_, i) => i - 1).map(off => {
    const dd = addDays(now, off);
    const n = entriesOn(dayKey(dd)).filter(isActive).length;
    return `<button class="day ${off === state.dayOff ? 'sel' : ''} ${off === 0 ? 'is-today' : ''}" data-day="${off}"><span>${off === 0 ? 'امروز' : off === 1 ? 'فردا' : off === -1 ? 'دیروز' : weekdayName(dd)}</span><b>${fa(fromJ(dd))}</b><i>${n ? fa(n) : ''}</i></button>`;
  }).join('');
  const heroH = hero ? `<div class="card hero">
      <div class="row"><div><div class="eyebrow" style="color:var(--sage);display:flex;align-items:center;gap:6px"><i class="pulse"></i>الان، تا ${fmtTime(hero.end)}</div>
        <div class="name">${esc(hero.title)}</div><div class="eyebrow">${esc(metaLine(hero))}</div></div>
      ${next ? `<div style="text-align:left"><div class="eyebrow">بعدی</div><div style="font-size:16px;font-weight:700">${esc(next.title)}</div><div class="eyebrow">${fmtTime(next.start)}</div></div>` : ''}</div>
      <div class="track"><i data-w="${Math.round((m - hero.start) / (hero.end - hero.start) * 100)}"></i></div></div>` : '';
  const nc = items.filter(e => !isActive(e)).length;
  const label = isToday ? 'امروز' : state.dayOff === 1 ? 'فردا' : state.dayOff === -1 ? 'دیروز' : '';
  const side = isToday ? entriesOn(dayKey(addDays(now, 1))) : null;
  return `<div class="head"><div><div class="eyebrow">${label ? label + '، ' : ''}${jMonthYear(d)}</div><h1 class="big">${weekdayName(d)} ${jDayMonth(d)}</h1></div>
      <div style="display:flex;align-items:center;gap:10px"><span class="eyebrow" style="text-align:left">${items.length ? `${fa(items.length)} برنامه${nc ? `، ${fa(nc)} لغو` : ''}` : ''}</span>
      <button class="icon-btn" data-act="settings" aria-label="تنظیمات و همگام‌سازی">${GEAR}<i class="sync-dot ${sync.state.status}"></i></button></div></div>
    <div class="days">${strip}</div>
    <div class="cols"><div class="main list stagger">${heroH}${isToday ? dayPath(items, now) + tipsCard() : ''}${items.length || money.guesses.length ? dayList(items, money) : empty(isToday ? 'امروز برنامه‌ای نیست' : 'برای این روز هنوز چیزی نیست', 'با + اضافه کن. برای برنامهٔ ثابت، از تب «هفته» ← «الگوی هفته» استفاده کن.')}</div>
      ${side ? `<aside class="side"><div class="eyebrow" style="margin-bottom:8px">فردا، ${weekdayName(addDays(now, 1))} ${jDayMonth(addDays(now, 1))}</div>
        <div class="list stagger" style="opacity:.85">${side.length ? side.map(e => itemHTML(e, true)).join('') : '<div class="card empty" style="padding:18px">هنوز چیزی نیست</div>'}</div></aside>` : ''}</div>`;
}
const fromJ = d => jDayMonth(d).split(' ')[0];

// Where the day went, read from purchases in «حساب من»: only the guess of what was done is shown (never amounts or
// categories), as a faint row among the day's items, accepted with ✓ or set aside with ✕.
const REL = { during: 'حین', after: 'بعد از', before: 'قبل از' };
function dayList(items, money) {
  return [
    ...items.map(e => ({ at: e.untimed ? -1 : e.start, html: itemHTML(e) + quickCount(e) })),
    ...money.guesses.map(g => ({ at: g.start + 0.5, html: guessRow(g) })),
  ].sort((a, b) => a.at - b.at).map(x => x.html).join('');
}
function guessRow(g) {
  const place = g.tx.map(r => r.desc).find(Boolean);
  const sub = ['احتمالاً', g.near && `${REL[g.near.rel]} برنامهٔ ${esc(g.near.e.title)}`, place && esc(place)].filter(Boolean).join('، ');
  return `<div class="ghost"><button class="gh-main" data-gname="${esc(g.key)}" aria-label="ثبت با عنوان دیگر"><span class="time">${fmtTime(g.start)}</span><span class="txt"><span class="title">${esc(g.title)}؟</span><span class="sub">${sub}</span></span></button>
    <button class="gh-b yes" data-gyes="${esc(g.key)}" aria-label="درست است، ثبت شود">✓</button><button class="gh-b" data-tipno="${esc(g.key)}" aria-label="نه">✕</button></div>`;
}
async function acceptGuess(key, rename) {
  const g = dayMoney(dayKey(selDate()), sync.moneyTx()).guesses.find(x => x.key === key);
  if (!g) return;
  let title = g.title;
  if (rename) { title = (prompt('این‌جا چه کاری بود؟', g.title) || '').trim(); if (!title) return; }
  const e = moneyEntry(dayKey(selDate()), g, title);
  if (store.get(e.id)) return;
  await store.put(e);
  await render(false);
  toast(`ثبت شد: ${title}، ${fmtTime(g.start)}`, async () => { await store.remove(e); render(false); });
}

// What the last four weeks suggest for the weekly pattern; nothing changes until «اعمال».
function tipsCard() {
  const tips = patternTips();
  if (!tips.length) return '';
  const say = x => x.kind === 'add' ? `«${esc(x.title)}»، ${WEEKDAYS[x.wd]}\u200cها ${fmtTime(x.start)} تا ${fmtTime(x.end)}، به الگو اضافه شود؟`
    : x.kind === 'len' ? `«${esc(x.title)}» در الگو ${fa(x.len)} دقیقه شود؟ (${fmtTime(x.start)} تا ${fmtTime(x.end)})`
    : `«${esc(x.title)}» از الگو برداشته شود؟`;
  return `<div class="card tips"><div class="eyebrow">پیشنهاد برای الگوی هفته، از رفتار ۴ هفتهٔ اخیر</div>${tips.map(x => `<div class="tip"><p>${say(x)}<small>${x.why}</small></p>
    <span><button class="chip small sel" data-tip="${esc(x.key)}">اعمال</button><button class="chip small" data-tipno="${esc(x.key)}">نه</button></span></div>`).join('')}</div>`;
}
async function applyTip(key) {
  const x = patternTips().find(t => t.key === key);
  if (!x) return;
  if (x.kind === 'add') {
    // Start after the last hand-made one, so no day gets the same session twice.
    const from = dayKey(addDays(fromDayKey([x.after, todayKey()].sort().pop()), 1));
    const tpl = { id: uid(), kind: 'template', days: [x.wd], start: x.start, end: x.end, title: x.title, cat: x.cat, groupId: x.groupId, from };
    await store.put(tpl);
    toast(`به الگو اضافه شد: ${x.title}، ${WEEKDAYS[x.wd]}\u200cها ${fmtTime(x.start)}`);
  } else {
    const tpl = store.get(x.tplId); if (!tpl) return;
    const before = { end: tpl.end, until: tpl.until };
    if (x.kind === 'len') tpl.end = x.end; else tpl.until = todayKey();
    await store.put(tpl); await applyTemplate(tpl);
    toast(x.kind === 'len' ? `${x.title}: از این به بعد ${fmtTime(x.start)} تا ${fmtTime(x.end)}` : `${x.title} از الگو برداشته شد`, async () => { Object.assign(tpl, before); await store.put(tpl); await applyTemplate(tpl); render(false); });
  }
  await render(false);
}
async function dismissTip(key) {
  const p = store.get('tips') || { id: 'tips', kind: 'prefs', dismissed: {} };
  p.dismissed = { ...p.dismissed, [key]: todayKey() };
  await store.put(p); render(false);
}

// A finished shift asks for its headcount right in the list: one tap on the likely number.
function quickCount(e) {
  if (e.cat !== 'shift' || e.headcount != null || !isActive(e) || e.source === 'import' || state.dayOff > 0) return '';
  const st = liveStatus(e);
  if (st !== 'done' && st !== 'now') return '';
  return `<div class="hcq"><span>چند شاگرد بودند؟</span>${headcountChoices(e).map(n => `<button class="chip small" data-hcq="${e.id}" data-n="${n}">${fa(n)}</button>`).join('')}<button class="chip small ghost" data-open="${e.id}">دیگر</button></div>`;
}
const num = n => `\u2066${money(n)}\u2069`;
const jFull = k => { const d = fromDayKey(k); return `${weekdayName(d)} ${jDayMonth(d)}`; };

// The day as a path from 7 in the morning (right) to midnight (left). It draws itself up to now and each
// stop lights up as the line reaches it: done ones get a tick, the current one pulses, the rest wait hollow.
function dayPath(items, now) {
  if (!items.some(isActive)) return '';
  const W = 340, m = minutesNow(now), X = min => W - 16 - pct(min) / 100 * (W - 32), Y = x => 40 + 11 * Math.sin((W - x) / W * Math.PI * 2.4);
  let d = ''; for (let x = W - 16; x >= 15; x -= 4) d += `${d ? 'L' : 'M'}${x.toFixed(1)} ${Y(x).toFixed(1)}`;
  const live = items.filter(isActive), done = live.filter(e => liveStatus(e, now) === 'done').length;
  const stops = items.map(e => {
    const st0 = liveStatus(e, now), st = st0 === 'moved' ? 'cancelled' : st0, x = X(e.start), y = Y(x), delay = (pct(e.start) / 100 * 1.4).toFixed(2);
    const mark = st === 'done' ? `<path class="dp-tick" d="M${(x - 3.6).toFixed(1)} ${y.toFixed(1)}l2.6 2.6 5-5.2" pathLength="1"/>`
      : st === 'cancelled' ? `<path class="dp-x" d="M${(x - 3).toFixed(1)} ${(y - 3).toFixed(1)}l6 6m0-6l-6 6"/>` : '';
    return `<g class="dp-stop ${st}" style="--d:${delay}s;--c:var(--c-${e.cat})"><circle class="dp-ring" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="8"/><circle class="dp-node" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="8"/>${mark}<title>${esc(e.title)}، ${fmtTime(e.start)}</title></g>`;
  }).join('');
  const nx = X(m), np = pct(m);
  const ticks = [7, 12, 17, 22].map(h => `<text x="${X(h * 60).toFixed(1)}" y="78" text-anchor="middle">${faDigits(h)}</text>`).join('');
  return `<div class="card dpath"><div class="dp-head"><b>مسیر امروز</b><span>${faDigits(done)} از ${faDigits(live.length)} انجام شد</span></div>
    <svg viewBox="0 0 ${W} 84" class="dp-svg"><path class="dp-base" d="${d}"/><path class="dp-prog" d="${d}" pathLength="100" style="--p:${np.toFixed(1)}"/>
      ${stops}<g class="dp-now" style="--d:${(np / 100 * 1.4).toFixed(2)}s"><circle cx="${nx.toFixed(1)}" cy="${Y(nx).toFixed(1)}" r="4"/></g>${ticks}</svg></div>`;
}

function week() {
  const now = new Date(), s = addDays(weekStart(now), state.weekOff * 7);
  const days = Array.from({ length: 7 }, (_, i) => addDays(s, i));
  const todayK = dayKey(now), m = minutesNow(now);
  const all = days.flatMap(d => entriesOn(dayKey(d)));
  const ok = c => all.filter(e => e.cat === c && isActive(e)).length;
  const sum = `${fa(ok('client'))} جلسه، ${fa(ok('shift'))} شیفت، ${fa(ok('uni'))} کلاس، ${fa(all.filter(e => !isActive(e)).length)} لغو`;
  const label = state.weekOff === 0 ? 'این هفته' : state.weekOff === -1 ? 'هفتهٔ قبل' : state.weekOff === 1 ? 'هفتهٔ بعد' : 'هفته';

  let ax = ''; for (let h = 7; h <= 24; h++) ax += `<span style="right:${pct(h * 60)}%">${fa(h)}</span>`;
  let grid = ''; for (let h = 8; h < 24; h++) grid += `<i class="gridline" style="right:${pct(h * 60)}%"></i>`;
  const table = days.map((d, ri) => {
    const k = dayKey(d), items = entriesOn(k), isT = k === todayK;
    const blocks = items.map(e => `<button class="blk ${isActive(e) ? '' : 'cancelled'} ${e.untimed ? 'untimed' : ''}" data-open="${e.id}" title="${esc(e.title)}، ${timeRange(e)}"
      style="--mark:var(--c-${e.cat});background:var(--t-${e.cat});right:calc(${pct(e.start)}% + 2px);width:${e.end === e.start ? '8px' : `calc(${pct(e.end) - pct(e.start)}% - 4px)`};animation-delay:${ri * 45}ms"><span>${esc(e.title)}</span><small>${timeLabel(e)}${headcount(e) != null ? `، ${fa(headcount(e))} نفر` : ''}</small></button>`).join('');
    return `<div class="wk-row ${isT ? 'today' : ''}"><div class="wk-day"><b>${weekdayName(d)}</b><span>${jDayMonth(d)}${isT ? '، امروز' : ''}</span></div>
      <div class="wk-track">${grid}${items.length ? blocks : '<div class="free">آزاد</div>'}${isT ? `<i class="nowline" style="right:${pct(m)}%"></i>` : ''}</div></div>`;
  }).join('');

  let mwa = ''; [7, 11, 15, 19, 24].forEach(h => mwa += `<span style="position:absolute;right:${pct(h * 60)}%;transform:translateX(50%)">${fa(h)}</span>`);
  const mini = days.map((d, ri) => {
    const k = dayKey(d), items = entriesOn(k), isT = k === todayK;
    return `<button class="mw-row ${isT ? 'today' : ''}" data-mw="${ri}"><span class="mw-day"><b>${weekdayName(d)}</b><span>${jDayMonth(d)}</span></span>
      <span class="mw-track">${items.map(e => `<i class="mw-seg" style="right:${pct(e.start)}%;width:${e.end === e.start ? '4px' : `calc(${pct(e.end) - pct(e.start)}% - 2px)`};background:var(--c-${e.cat});${isActive(e) ? (e.untimed ? 'opacity:.45;' : '') : 'opacity:.25;'}animation-delay:${ri * 50}ms"></i>`).join('')}${isT ? `<i class="nowline" style="right:${pct(m)}%"></i>` : ''}</span>
      <span class="mw-n">${items.length ? fa(items.length) : 'آزاد'}</span></button>
      <div class="mw-open ${state.mwOpen.has(k) ? 'on' : ''}" data-mwopen="${ri}" data-mwk="${k}"><div>${items.map(e => `<button class="mw-li ${isActive(e) ? '' : 'cancelled'}" data-open="${e.id}"><i class="dot" style="background:var(--c-${e.cat})"></i><b>${timeLabel(e)}</b><span>${esc(e.title)}</span></button>`).join('')}<div style="height:6px"></div></div></div>`;
  }).join('');

  return `<div class="head"><div><div class="eyebrow">${jDayMonth(days[0])} تا ${jDayMonth(days[6])}</div><h1 class="big">${label}</h1></div>
      <div style="display:flex;flex-direction:column;align-items:flex-end;gap:8px"><div class="wnav"><button data-wk="-1" aria-label="هفتهٔ قبل">→</button><button data-wk="0">امروز</button><button data-wk="1" aria-label="هفتهٔ بعد">←</button><button data-act="templates" class="accent">الگوی هفته</button></div><div class="eyebrow">${sum}</div></div></div>
    <div class="wide-only"><div class="card wk"><div class="axis">${ax}</div>${table}</div>
      <div class="legend">${Object.entries(CATS).map(([c, l]) => `<span><i style="background:var(--c-${c})"></i>${l}</span>`).join('')}</div></div>
    <div class="narrow-only"><div class="eyebrow" style="font-weight:500;font-size:12px;margin:-8px 0 10px">روی هر روز بزن تا باز شود؛ با چرخاندن گوشی، جدول کامل نمایش داده می‌شود.</div>
      <div class="mw-axis"><span style="width:62px"></span><span style="position:relative;flex:1;height:14px">${mwa}</span><span style="width:30px"></span></div>
      <div class="card mw">${mini}</div></div>
    ${store.all('template').length ? '' : `<div class="card empty" style="margin-top:14px"><b>هنوز الگوی هفته نداری</b>«الگوی هفته» را بزن و برنامهٔ ثابتت را یک بار وارد کن؛ از آن به بعد هر هفته خودکار پر می‌شود.</div>`}`;
}

let gordanHTML = '';
// A small ring: how far a package has come (done of size), the count in its centre.
function ring(done, size, px = 54) {
  const r = 22, c = 2 * Math.PI * r, p = size ? Math.min(1, done / size) : 0, full = size && done >= size;
  return `<svg class="ring ${full ? 'full' : ''}" viewBox="0 0 54 54" width="${px}" height="${px}" aria-hidden="true"><circle class="rg-bg" cx="27" cy="27" r="${r}"/>
    <circle class="rg-fg" cx="27" cy="27" r="${r}" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${(c * (1 - p)).toFixed(1)}" style="--c:${c.toFixed(1)}"/>
    <text x="27" y="27">${size ? `${fa(done)}/${fa(size)}` : '—'}</text></svg>`;
}
// Jalali date as typed («۱۴۰۵/۷/۱۸») to a stored day, and back.
const jDateOf = k => { const j = toJalali(fromDayKey(k)); return `${fa(j.jy)}/${fa(j.jm)}/${fa(j.jd)}`; };
function parseJDate(v) {
  const m = String(v || '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
  return m ? dayKey(fromJalali(+m[1], +m[2], +m[3])) : null;
}
// The price a group's next session would have: today's list, for its usual number of people.
function groupPriceNow(g) {
  const row = priceRow(g, todayKey());
  if (!row) return null;
  const ns = Object.keys(row.by).map(Number), m = (g.members || []).length;
  const n = ns.includes(m) ? m : ns.sort((a, b) => b - a)[0];
  return { n, v: row.by[n], row };
}

function clients() {
  const list = groups(), now = new Date(), k = monthKeyOf(dayKey(now)), M = monthStats(now)[k] || {};
  const OW = owedNow(now), wait = OW.wait, owed = OW.total, owedBy = OW.byGroup;
  const ready = list.flatMap(g => seriesOf(g.id)).filter(x => !x.paid && seriesDone(x)).map(x => invoiceOf(x.id));
  const top = `<div class="ct-tiles stagger">
      <div class="ct"><span>مراجع فعال</span><b>${fa(list.length)}</b><em>${fa(list.reduce((a, g) => a + (g.members || []).length, 0))} نفر</em></div>
      <div class="ct"><span>جلسه در ${monthLabel(k).split(' ')[0]}</span><b>${fa(M.sessions || 0)}</b><em>${M.fcSessions ? `${fa(M.fcSessions)} جلسهٔ دیگر در برنامه` : 'تا امروز'}</em></div>
      <div class="ct ${owed ? 'warn' : ''}"><span>طلب باز</span><b>${owed ? short(owed) : '—'}</b><em>${wait.length ? `${fa(wait.length)} جلسهٔ پرداخت‌نشده` : 'همه تسویه است'}</em></div></div>`;
  const readyH = ready.length ? `<div class="card inv-ready stagger"><div class="eyebrow">دوره تمام شد؛ فاکتور آماده است</div>${ready.map(v => `<button class="inv-row" data-act="invoice" data-id="${v.s.id}"><b>${esc(v.g.name)}</b><span>${fa(v.rows.length)} جلسه${v.total ? `، ${short(v.total)} تومان` : ''}</span><em>دیدن فاکتور</em></button>`).join('')}</div>` : '';
  const cards = list.map(g => {
    const st = groupStatus(g.id), cur = st.current, size = cur ? cur.size : 0, pn = groupPriceNow(g), o = owedBy.get(g.id) || 0;
    const state = !cur ? 'دوره تعریف نشده' : st.left <= 0 ? 'دوره تمام شد؛ وقت تمدید' : st.left === 1 ? '۱ جلسه مانده؛ وقت تمدید' : `${fa(st.left)} جلسه مانده`;
    return `<button class="cl2 ${cur && st.left <= 1 ? 'warn' : ''}" data-act="group" data-id="${g.id}">
      ${ring(st.done, size)}
      <span class="cl2-txt"><b>${esc(g.name)}</b><small>${state}${st.next ? `، بعدی ${weekdayName(fromDayKey(st.next.date))} ${fmtTime(st.next.start)}` : ''}</small>
        <span class="cl2-pills">${pn ? `<i class="pl">${short(pn.v)} هر جلسه${Object.keys(pn.row.by).length > 1 ? `، ${pn.n === 1 ? 'خصوصی' : `${fa(pn.n)} نفر`}` : ''}</i>` : '<i class="pl dim">قیمت وارد نشده</i>'}${o ? `<i class="pl r">${short(o)} پرداخت نشده</i>` : cur && cur.paid ? '<i class="pl g">پرداخت شده</i>' : ''}</span></span>
      <span class="cl2-go" aria-hidden="true">‹</span></button>`;
  }).join('');
  // Shifts: Gordan by students × average share, with what Gordan really paid per month; others by a pay per shift.
  const titles = [...new Set(store.all('template').filter(t => t.cat === 'shift' && !t.until).map(t => t.title))];
  const G = gordan(), mName = x => monthLabel(x).split(' ')[0];
  // Every month Gordan has figures for (students or pay), newest first, back to the first one; at least the last three.
  const gKeys = Object.keys({ ...(G.heads || {}), ...(G.paid || {}) }).sort();
  const gBack = gKeys.length ? Math.max(2, [...Array(24).keys()].find(i => shiftMonth(k, -i) <= gKeys[0]) ?? 2) : 2;
  const gRows = titles.some(x => GORDAN_RE.test(x)) ? [...Array(gBack + 1).keys()].map(i => -i).map(d => { const mk = shiftMonth(k, d), gm = gordanMonth(mk, now);
    return `<button class="sh-row" data-act="gordan-paid" data-m="${mk}"><span><b>${monthLabel(mk)}${d === 0 ? ' <span class="soft">تا امروز</span>' : ''}</b><small>${!gm.counted && d < 0 ? 'تعداد شاگردهای این ماه ثبت نشده است' : `${fa(gm.est)} شاگرد${gm.shifts > gm.counted && !gm.total ? ` (${fa(gm.shifts - gm.counted)} شیفت با میانگین)` : ''}${gm.paid && gm.est ? `، حقوق ${short(gm.paid)} ÷ ${fa(gm.est)} = ${short(gm.paid / gm.est)} هر نفر` : `، پیش‌بینی ${short(gm.est * G.perHead)}`}`}</small></span><i class="pl ${gm.paid ? 'g' : 'dim'}">${gm.paid ? `حقوق ${short(gm.paid)}` : d === 0 ? `واریز حدود ۱۷ ${mName(shiftMonth(mk, 1))}` : d === -1 ? `واریز حدود ۱۷ ${mName(k)}` : 'حقوق را بنویسید'}</i></button>`; }).join('') : '';
  const others = titles.filter(x => !GORDAN_RE.test(x)).map(t => {
    const n = store.all('entry').filter(e => e.title === t && isActive(e) && monthKeyOf(e.date) === k && ['done', 'now'].includes(liveStatus(e, now))).length, r = shiftRate(t);
    return `<button class="sh-row" data-act="shift-pay" data-t="${esc(t)}"><span><b>${esc(t)}</b><small>${fa(n)} شیفت در ${mName(k)}</small></span><i class="pl ${r == null ? 'dim' : ''}">${r == null ? 'مبلغ وارد نشده' : `${short(r)} هر شیفت`}</i></button>`;
  }).join('');
  // Gordan opens as its own page; here only a one-line summary: the salary on its way (last month's).
  const due = gordanMonth(shiftMonth(k, -1), now);
  gordanHTML = gRows ? `<p class="hint">پیش‌بینی = تعداد شاگردها × ${short(G.perHead)}. روی هر ماه بزنید و حقوق همان ماه را بنویسید؛ گردان آن را حدود ۱۷ و ۱۸ ماه بعد واریز می‌کند.</p>
    <button class="wide-btn ghost" data-act="gordan-rate">سهم هر شاگرد: ${short(G.perHead)}</button><div class="gp-list">${gRows}</div>` : '';
  const gordanH = gRows ? `<button class="cl2 gd-open" data-act="gordan-open"><span class="cl2-txt"><b>گردان</b><small>${due.paid ? `حقوق ${mName(shiftMonth(k, -1))}: ${short(due.paid)}` : `حقوق ${mName(shiftMonth(k, -1))}، حدود ۱۷ ${mName(k)}: پیش‌بینی ${short(due.est * G.perHead)}`}</small>
      <span class="cl2-pills"><i class="pl">${short(G.perHead)} هر شاگرد</i></span></span><span class="cl2-go" aria-hidden="true">‹</span></button>` : '';
  const shiftsH = gordanH + (others ? `<div class="card sh-card"><div class="sh-card-h"><b>شیفت‌های دیگر</b></div>${others}</div>` : '');
  return `<div class="head"><div><div class="eyebrow">دوره‌ها، جلسه‌ها و پرداخت‌ها</div><h1 class="big">مراجع‌ها</h1></div>
      <button class="pill-btn" data-act="group-new">+ مراجع جدید</button></div>
    ${top}${readyH}${list.length ? `<div class="cl2-list stagger">${cards}</div>` : empty('هنوز مراجعی ثبت نشده', '«مراجع جدید» را بزن: نام گروه، اعضا و تعداد جلسه‌های دوره. شمارهٔ جلسه‌ها از آن به بعد خودکار حساب می‌شود.')}${shiftsH}`;
}

// ---------- report ----------
// Read top to bottom: one sentence of what happened, three numbers with the same point of the period before,
// then the trend period by period, then who and where. Month or week; ‹ › walks back in time.
const short = n => n >= 1e6 ? `⁦${fa(Math.round(n / 1e5) / 10).replace('.', '٫')}⁩ میلیون` : n >= 1e3 ? `⁦${fa(Math.round(n / 1e3))}⁩ هزار` : `⁦${fa(Math.round(n))}⁩`;
const hrs = min => '⁦' + fa(Math.round(min / 6) / 10).replace('.', '٫') + '⁩';

// A period: its first day, the day after it, how many days it has, and its name.
function period(mode, off, now = new Date()) {
  if (mode === 'week') {
    const s = addDays(weekStart(now), off * 7);
    return { key: dayKey(s), from: s, to: addDays(s, 7), days: 7, name: off === 0 ? 'این هفته' : off === -1 ? 'هفتهٔ قبل' : `هفتهٔ ${jDayMonth(s)}`, short: jDayMonth(s) };
  }
  const k = shiftMonth(monthKeyOf(dayKey(now)), off), { start, end } = monthRange(k);
  return { key: k, from: start, to: end, days: Math.round((end - start) / 864e5), name: monthLabel(k), short: monthLabel(k).split(' ')[0] };
}

// Everything that counts, inside [from, upTo) and not after now.
function periodStats(from, upTo, now = new Date()) {
  const a = dayKey(from), b = dayKey(upTo), s = { workMin: 0, clientMin: 0, shiftMin: 0, estMin: 0, sessions: 0, shifts: 0, earned: 0, unpriced: 0, cancelled: 0, groups: new Map(), shiftsBy: new Map() };
  for (const e of store.all('entry')) {
    if (e.date < a || e.date >= b) continue;
    if (e.status === 'cancelled' && (e.cat === 'client' || e.cat === 'shift')) { s.cancelled++; continue; }
    if (!isActive(e) || (e.cat !== 'client' && e.cat !== 'shift')) continue;
    const st = liveStatus(e, now);
    if (st !== 'done' && st !== 'now') continue;
    const min = minutesOf(e);
    s.workMin += min; if (e.estimated) s.estMin += min;
    if (e.cat === 'client') {
      s.clientMin += min; s.sessions++;
      const p = priceOf(e); if (p == null) s.unpriced++; else s.earned += p;
      const key = e.groupId || e.title, g = s.groups.get(key) || { name: e.groupId ? store.get(e.groupId)?.name || e.title : e.title, n: 0, value: 0, unpaid: 0 };
      g.n++; g.value += p || 0; if (!isPaid(e)) g.unpaid++; s.groups.set(key, g);
    } else {
      s.shiftMin += min; s.shifts++;
      const x = s.shiftsBy.get(e.title) || { n: 0, min: 0, ppl: 0, known: 0 };
      x.n++; x.min += min; if (e.headcount != null) { x.ppl += e.headcount; x.known++; } s.shiftsBy.set(e.title, x);
    }
  }
  return s;
}

// «↑ ۳» / «↓ ۲» / «همان» against the earlier figure.
function delta(now, before, fmt) {
  const d = now - before;
  if (Math.abs(d) < 1e-9) return '<span class="dl">همان</span>';
  return `<span class="dl ${d > 0 ? 'up' : 'down'}">${d > 0 ? '↑' : '↓'} ${fmt(Math.abs(d))}</span>`;
}

function report() {
  const now = new Date(), mode = state.reportMode || 'month', off = state.reportOff || 0;
  const P = period(mode, off, now), Q = period(mode, off - 1, now);
  const running = now >= P.from && now < P.to;
  // Elapsed days of a running period; the period before is cut at the same point so the comparison is fair.
  const elapsed = running ? Math.floor((fromDayKey(dayKey(now)) - P.from) / 864e5) + 1 : P.days;
  const S = periodStats(P.from, P.to, now);
  const Qcut = running ? addDays(Q.from, Math.min(elapsed, Q.days)) : Q.to;
  const R = periodStats(Q.from, Qcut, now);
  const unit = mode === 'week' ? 'هفته' : 'ماه';
  const same = running ? (mode === 'week' ? `${Q.name} تا ${weekdayName(addDays(Q.from, elapsed - 1))}` : `۱ تا ${fa(Math.min(elapsed, Q.days))} ${Q.short}`) : Q.name;

  const seg = `<div class="seg">${[['month', 'ماه'], ['week', 'هفته']].map(([v, l]) => `<button class="${mode === v ? 'on' : ''}" data-rmode="${v}">${l}</button>`).join('')}</div>`;
  const nav = `<div class="rnav"><button data-roff="-1" aria-label="${unit} قبل">→</button><b>${P.name}</b><button data-roff="1" ${off >= 0 ? 'disabled' : ''} aria-label="${unit} بعد">←</button></div>`;
  const head = `<div class="head"><div><div class="eyebrow">${running ? `تا امروز، روز ${fa(elapsed)} از ${fa(P.days)}` : 'کامل'}</div><h1 class="big">گزارش</h1></div>${seg}</div>${nav}`;

  // 1) The period in one sentence.
  const diffH = (S.workMin - R.workMin) / 60;
  const story = S.workMin || S.sessions
    ? `${P.name}${running ? ' تا امروز' : ''}: ${hrs(S.workMin)} ساعت کار، ${fa(S.sessions)} جلسهٔ مراجع و ${fa(S.shifts)} شیفت. ${R.workMin ? `نسبت به ${same}، ${Math.abs(diffH) < .5 ? 'تقریباً همان‌قدر کار کرده‌ای' : `${hrs(Math.abs(diffH) * 60)} ساعت ${diffH > 0 ? 'بیشتر' : 'کمتر'}`}.` : ''}`
    : `${P.name} هنوز جلسه یا شیفتی ثبت نشده است.`;

  // 2) Three numbers, each with the same point of the period before.
  const tile = (label, val, unitTxt, cmp, note) => `<div class="rt"><span>${label}</span><b>${val}<small>${unitTxt}</small></b>${cmp}<em>${note}</em></div>`;
  const tiles = `<div class="rtiles stagger">
    ${tile('ساعت کار', `${S.estMin ? '≈' : ''}${hrs(S.workMin)}`, 'ساعت', delta(S.workMin / 60, R.workMin / 60, v => `${hrs(v * 60)} ساعت`), `جلسه ${hrs(S.clientMin)} + شیفت ${hrs(S.shiftMin)}`)}
    ${tile('جلسهٔ مراجع', fa(S.sessions), 'جلسه', delta(S.sessions, R.sessions, v => `${fa(v)} جلسه`), `${fa(S.shifts)} شیفت${S.cancelled ? `، ${fa(S.cancelled)} لغو` : ''}`)}
    ${tile('درآمد جلسه‌ها', S.earned >= 1e6 ? `\u2066${fa(Math.round(S.earned / 1e5) / 10).replace('.', '٫')}\u2069` : short(S.earned), S.earned >= 1e6 ? 'میلیون تومان' : 'تومان', delta(S.earned, R.earned, v => short(v)), `مجموع مبلغ جلسه‌های برگزارشده${S.unpriced ? `؛ ${fa(S.unpriced)} جلسه بدون قیمت` : ''}`)}
  </div><p class="rhint">کنار هر عدد: تفاوت با ${same}.</p>`;

  // 3) The trend: the last 8 periods, hours (sessions + shifts) and income, each with one sentence that reads it.
  const N = 8, list = Array.from({ length: N }, (_, i) => period(mode, off - (N - 1) + i, now)).map(p => ({ p, s: periodStats(p.from, p.to, now) }));
  const full = list.filter(x => !(now >= x.p.from && now < x.p.to) && x.s.workMin > 0);
  const avgH = full.length ? full.reduce((a, x) => a + x.s.workMin, 0) / full.length / 60 : 0;
  const avgE = full.length ? full.reduce((a, x) => a + x.s.earned, 0) / full.length : 0;
  const paceH = running && elapsed ? S.workMin / 60 / elapsed * P.days : null;
  const paceE = running && elapsed ? S.earned / elapsed * P.days : null;
  const maxH = Math.max(1, ...list.map(x => x.s.workMin / 60), paceH || 0), maxE = Math.max(1, ...list.map(x => x.s.earned), paceE || 0);
  const bars = (val, max, fmt, extra) => `<div class="rchart">${list.map((x, i) => {
    const v = val(x.s), on = x.p.key === P.key, live = now >= x.p.from && now < x.p.to;
    return `<div class="rcol ${on ? 'on' : ''} ${live ? 'live' : ''}"><small>${v ? fmt(v) : '—'}</small><div class="rbar" style="animation-delay:${(.15 + i * .05).toFixed(2)}s">${extra(x, max)}</div><span>${x.p.short}</span></div>`;
  }).join('')}</div>`;
  const hoursBars = bars(s => s.workMin / 60, maxH, v => fa(Math.round(v)), (x, max) =>
    `<i class="c" style="height:${(x.s.clientMin / 60 / max * 100).toFixed(1)}%"></i><i class="s" style="height:${(x.s.shiftMin / 60 / max * 100).toFixed(1)}%"></i>`);
  const moneyBars = bars(s => s.earned, maxE, v => fa(Math.round(v / 1e6)), (x, max) => `<i class="m" style="height:${(x.s.earned / max * 100).toFixed(1)}%"></i>`);
  const best = list.reduce((a, x) => x.s.workMin > (a?.s.workMin || 0) ? x : a, null);
  const readH = !full.length ? '' : `میانگین ${fa(full.length)} ${unit} کامل اخیر: ${hrs(avgH * 60)} ساعت. ${best ? `بیشترین: ${best.p.name} با ${hrs(best.s.workMin)} ساعت. ` : ''}${paceH != null ? `اگر به همین روال ادامه دهی، ${P.name} حدود ${hrs(paceH * 60)} ساعت می‌شود (= ${hrs(S.workMin)} ساعت تا امروز ÷ ${fa(elapsed)} روز × ${fa(P.days)} روز).` : ''}`;
  const FC = running && mode === 'month' ? monthStats(now)[P.key] : null;
  const fcLine = FC && FC.fcValue ? `پیش‌بینی ${P.name} از روی برنامهٔ ثابت: ${short(FC.fcValue)} تومان (= تا امروز ${short(FC.fcValue - FC.fcPlanned)} + ${fa(FC.fcSessions)} جلسه${FC.fcShifts ? ` و ${fa(FC.fcShifts)} شیفت` : ''} باقی‌مانده ${short(FC.fcPlanned)})${FC.fcUnpriced || FC.fcShiftsUnpriced ? `؛ ${FC.fcUnpriced ? `${fa(FC.fcUnpriced)} جلسه` : ''}${FC.fcUnpriced && FC.fcShiftsUnpriced ? ' و ' : ''}${FC.fcShiftsUnpriced ? `${fa(FC.fcShiftsUnpriced)} شیفت` : ''} بدون مبلغ حساب نشده` : ''}.` : '';
  const readE = !full.length ? fcLine : `میانگین ${unit}‌های کامل: ${short(avgE)} تومان. ${fcLine || (paceE != null ? `با همین روال، ${P.name} حدود ${short(paceE)} تومان می‌شود.` : '')} درآمد هر ساعت جلسه: ${S.clientMin ? `${short(S.earned / (S.clientMin / 60))} تومان (= درآمد جلسه‌ها ÷ ${hrs(S.clientMin)} ساعت جلسه)` : '—'}.`;
  const trend = `<div class="card rcard"><h3>ساعت کار، ${unit} به ${unit} <small>(عدد بالای ستون: ساعت)</small></h3>${hoursBars}
      <div class="rleg"><span><i style="background:var(--c-client)"></i>جلسهٔ مراجع</span><span><i style="background:var(--c-shift)"></i>شیفت</span></div><p class="rread">${readH}</p></div>
    <div class="card rcard"><h3>درآمد جلسه‌ها، ${unit} به ${unit} <small>(عدد بالای ستون: میلیون تومان)</small></h3>${moneyBars}<p class="rread">${readE}</p></div>`;

  // 4) Who: clients of this period; shifts with their students; what is still owed.
  const gl = [...S.groups.values()].sort((a, b) => b.n - a.n), gmax = Math.max(1, ...gl.map(g => g.n));
  const clientsH = gl.length ? gl.map(g => `<div class="rrow2"><div class="rr-top"><b>${esc(g.name)}</b><span>${fa(g.n)} جلسه${g.value ? `، ${short(g.value)} تومان` : ''}</span></div><div class="rr-bar"><i style="width:${(g.n / gmax * 100).toFixed(0)}%"></i></div>${g.unpaid ? `<em class="unpaid">${fa(g.unpaid)} جلسه پرداخت نشده</em>` : ''}</div>`).join('') : '<p class="rhint">جلسه‌ای در این بازه نیست.</p>';
  const sl = [...S.shiftsBy.entries()];
  const shiftsH = sl.length ? sl.map(([t, x]) => `<div class="rrow2"><div class="rr-top"><b>${esc(t)}</b><span>${fa(x.n)} شیفت، ${hrs(x.min)} ساعت</span></div><em>${x.known ? `میانگین ${fa(Math.round(x.ppl / x.known * 10) / 10).replace('.', '٫')} شاگرد (از ${fa(x.known)} شیفت با تعداد ثبت‌شده)` : 'تعداد شاگردها ثبت نشده'}</em></div>`).join('') : '<p class="rhint">شیفتی در این بازه نیست.</p>';
  const OW = owedNow(now), wait = OW.wait, owed = OW.total;
  const money = mode === 'month' ? store.get(`money_${P.key}`) : null;
  const owedH = `<div class="card rcard"><h3>پرداخت‌ها</h3>
    <div class="rrow2"><div class="rr-top"><b>طلب باز</b><span>${owed ? `${short(owed)} تومان` : 'هیچ'}</span></div><em>${wait.length ? `${fa(wait.length)} جلسهٔ برگزارشده که هنوز پرداخت نشده (همهٔ زمان‌ها)` : 'همهٔ جلسه‌های برگزارشده پرداخت شده‌اند'}</em></div>
    ${money ? `<div class="rrow2"><div class="rr-top"><b>دریافتی کاری ${P.short}</b><span>${short(money.work)} تومان</span></div><em>از «حساب من»، با پول دیررسیدهٔ همین ماه</em></div>` : ''}</div>`;

  return head + `<div class="rstory card">${story}</div>${tiles}${trend}
    <div class="grid2"><div class="card rcard"><h3>مراجع‌ها در ${P.name}</h3>${clientsH}</div><div class="card rcard"><h3>شیفت‌ها در ${P.name}</h3>${shiftsH}</div></div>
    ${owedH}${S.estMin ? '<p class="rhint">«≈»: بخشی از ساعت‌ها از سوابق قدیمی تخمین زده شده است (ساعت معمول همان جلسه یا شیفت).</p>' : ''}`;
}

const SCREENS = [today, week, clients, report];

// ---------- render ----------
let lastHTML = '', lastTab = -1;
async function render(animate = true) {
  // Template sessions are created on demand for whatever range the screens show.
  const now = new Date();
  const ws = addDays(weekStart(now), state.weekOff * 7);
  const from = [dayKey(addDays(now, -1)), dayKey(ws)].sort()[0];
  const to = [dayKey(addDays(now, 8)), dayKey(addDays(ws, 6))].sort()[1];
  await ensureRange(from, to);
  const app = $('#app');
  const html = SCREENS[state.tab]();
  // Background redraws (clock, sync, store) must be invisible: nothing changed → touch nothing.
  if (!animate && html === lastHTML && lastTab === state.tab) return;
  const y = scrollY;
  app.innerHTML = `<div class="${animate ? 'scr' : 'calm'}">${html}</div>`;
  lastHTML = html; lastTab = state.tab;
  if (!animate && scrollY !== y) scrollTo(0, y);
  $('#fab').hidden = state.tab > 1;
  document.querySelectorAll('.tab').forEach((b, i) => b.classList.toggle('on', i === state.tab));
  movePill();
  requestAnimationFrame(() => requestAnimationFrame(() => {
    app.querySelectorAll('.hero .track i').forEach(e => { if (!animate) e.style.transition = 'none'; e.style.width = e.dataset.w + '%'; });
    app.querySelectorAll('[data-count]').forEach(el => animate ? countUp(el) : (el.textContent = fa(el.dataset.count)));
    const sel = app.querySelector('.day.sel'); if (sel && animate) sel.scrollIntoView({ inline: 'center', block: 'nearest' });
  }));
}

function renderTabs() {
  $('#tabs').innerHTML = '<i class="pill"></i>' + TABS.map((l, i) =>
    `<button class="tab" data-tab="${i}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[i]}</svg>${l}</button>`).join('');
}

function movePill() {
  const bar = $('#tabs'), btn = bar.querySelectorAll('.tab')[state.tab], p = bar.querySelector('.pill');
  if (!btn || !p) return;
  const br = bar.getBoundingClientRect(), r = btn.getBoundingClientRect();
  p.style.right = (br.right - r.right) + 'px';
  p.style.width = r.width + 'px';
}

// Numbers roll in like an odometer, each digit on its own strip.
const DIG = '۰۱۲۳۴۵۶۷۸۹';
function countUp(el) {
  const text = fa(+el.dataset.count);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = text; return; }
  el.innerHTML = [...text].map(ch => `<span class="odo"><span class="odo-w">${ch}</span><span class="odo-strip" data-d="${DIG.indexOf(ch)}">${[...DIG].map(d => `<span>${d}</span>`).join('')}</span></span>`).join('');
  requestAnimationFrame(() => requestAnimationFrame(() => el.querySelectorAll('.odo-strip').forEach((st, i) => {
    st.style.transitionDelay = `${150 + i * 70}ms`; st.style.transform = `translateY(${-st.dataset.d * 10}%)`;
  })));
}

// Saved: a black pill grows from the top, draws a tick, says what happened, then shows a second line.
function island(a, as, right, b, bv) {
  document.querySelector('.island')?.remove();
  const el = document.createElement('div');
  el.className = 'island';
  el.innerHTML = `<svg class="is-tick" viewBox="0 0 52 52"><circle cx="26" cy="26" r="23" pathLength="1"/><path d="M16 27l7 7 14-15" pathLength="1"/></svg>
    <div class="is-txt"><div class="is-a"><b>${esc(a)}</b><small>${esc(as)}</small></div><div class="is-b"><small>${esc(b)}</small><b>${esc(bv)}</b></div></div><b class="is-r">${esc(right)}</b>`;
  document.body.appendChild(el);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('open')));
  setTimeout(() => el.classList.add('two'), reduced ? 0 : 1300);
  setTimeout(() => el.classList.add('close'), 3400);
  setTimeout(() => el.remove(), 4000);
  el.onclick = () => el.classList.add('close');
}

// ---------- toast ----------
let toastTimer;
function toast(msg, undo) {
  const t = $('#toast');
  t.querySelector('.msg').textContent = msg;
  t.querySelector('.undo').hidden = !undo;
  t._undo = undo;
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), 3500);
}

// ---------- sheets ----------
// One bottom sheet (a centred card on iPad) whose content depends on what was opened.
function openSheet(kind, data = {}) {
  state.sheet = { kind, ...data };
  $('#sheet').dataset.kind = kind;
  renderSheet();
  $('#sheet').classList.add('on');
  $('#scrim').classList.add('on');
  $('#fab').classList.toggle('open', kind === 'add');
}
function closeSheet() {
  state.sheet = null;
  $('#sheet').classList.remove('on');
  $('#scrim').classList.remove('on');
  $('#fab').classList.remove('open');
}
const sheetHead = (title, extra = '') => `<div class="grab"></div><div class="sh-head"><b>${title}</b><span style="display:flex;align-items:center;gap:10px">${extra}<button class="close" data-act="close" aria-label="بستن"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></span></div>`;
const dayChips = (sel, attr = 'data-pickday') => `<div class="chips">${Array.from({ length: 8 }, (_, i) => i - 1).map(off => { const d = addDays(new Date(), off); return `<button class="chip ${off === sel ? 'sel' : ''}" ${attr}="${off}">${off === 0 ? 'امروز' : off === 1 ? 'فردا' : off === -1 ? 'دیروز' : weekdayName(d)} <span class="soft">${jDayMonth(d)}</span></button>`; }).join('')}</div>`;
const catChips = sel => `<div class="chips">${Object.entries(CATS).map(([c, l]) => `<button class="chip ${sel === c ? 'sel' : ''}" data-pickcat="${c}"><i class="dot" style="background:var(--c-${c})"></i>${l}</button>`).join('')}</div>`;
// With `auto`, the end stays «usual length» until it is changed by hand.
const timeInputs = (s, e, auto = false) => `<div class="times"><label>شروع<input type="time" id="fStart" value="${toHHMM(s)}"></label><label>پایان<input type="time" id="fEnd" value="${auto ? '' : toHHMM(e)}"${auto ? ' data-auto="1"' : ''}></label></div>${auto ? '<div class="eyebrow" id="autoHint">اگر پایان خالی بماند، مدت معمول همان کار در نظر گرفته می‌شود.</div>' : ''}`;

// Paid, not paid, or paid in parts so far («۱۲ از ۳۲ م رسیده»: deposits «حساب من» linked to this package ÷ its value).
const paidChip = x => {
  if (x.paid) return `<button class="chip small sel" data-paid="${x.id}">پرداخت شده</button>`;
  const d = seriesDue(x);
  return d.got ? `<button class="chip small part-chip" data-paid="${x.id}">${short(d.got)} از ${short(d.total)} رسیده</button>`
    : `<button class="chip small warn-chip" data-paid="${x.id}">پرداخت نشده</button>`;
};
const SHEETS = {
  add(s) {
    const now = new Date(), isToday = s.dayOff === 0, m = minutesNow(now);
    const d = addDays(now, s.dayOff);
    const start = s.start ?? (isToday ? Math.floor(m / 5) * 5 : 9 * 60);
    const end = s.end ?? Math.min(start + 60, END_OF_DAY);
    const gs = groups();
    const guesses = guessAt(dayKey(d), start).filter(g => g.score >= 0.25).slice(0, 3), best = guesses[0]?.sure ? guesses[0] : null;
    const guessed = new Set(guesses.map(g => g.title));
    const rest = learnedPresets(12, { weekday: d.getDay(), minute: start, date: dayKey(d) }).filter(p => !guessed.has(p.title));
    const pick = p => p.groupId ? `data-quickgroup="${p.groupId}"` : `data-quick="${esc(p.title)}" data-cat="${p.cat}"`;
    const chip = p => `<button class="chip ${p.score ? 'sug' : ''}" ${pick(p)}><i class="dot" style="background:var(--c-${p.cat})"></i>${esc(p.title)}</button>`;
    const sug = best ? guesses.slice(1) : guesses;
    const len = best ? usualMinutes(best) : 0;
    return sheetHead('افزودن', `<span class="eyebrow">${isToday ? `الان ${fmtTime(m)}` : ''}</span>`) + `
      ${dayChips(s.dayOff)}
      ${timeInputs(start, end, s.end == null)}
      ${best ? `<button class="guess" ${pick(best)}><i class="dot" style="background:var(--c-${best.cat})"></i><span><b>${esc(best.title)}</b><small>${fmtTime(start)} تا ${fmtTime(Math.min(start + len, END_OF_DAY))}؛ ${fa(best.times)} ${weekdayName(d)} اخیر همین ساعت</small></span><em>ثبت</em></button>` : ''}
      ${sug.length ? `<div class="eyebrow">${best ? 'یا' : `معمولاً ${weekdayName(d)}\u200cها حدود این ساعت`}</div><div class="chips">${sug.map(chip).join('')}</div>` : ''}
      <div class="eyebrow">یک لمس، ثبت</div>
      <div class="chips">${rest.map(chip).join('')}</div>
      ${gs.length ? `<div class="eyebrow">جلسهٔ مراجع (مثلاً جبرانی)</div><div class="chips">${gs.map(g => `<button class="chip" data-quickgroup="${g.id}"><i class="dot" style="background:var(--c-client)"></i>${esc(g.name)}</button>`).join('')}</div>` : ''}
      <div class="eyebrow">چیز جدید</div>
      ${catChips(s.cat || 'personal')}
      <form class="inp" data-form="typed"><label for="typedIn" class="sr">عنوان</label><input id="typedIn" type="text" placeholder="مثلاً «دندانپزشکی» یا «خونه دیباجی»" autocomplete="off" enterkeyhint="done"><button type="submit">ثبت</button></form>`;
  },

  item(s) {
    const e = store.get(s.id);
    if (!e) return sheetHead('پیدا نشد');
    const st = liveStatus(e), d = fromDayKey(e.date);
    const g = e.groupId && store.get(e.groupId);
    const info = g ? sessionInfo(e) : null;
    const hc = headcount(e);
    const absent = new Set(e.absent || []);
    const stateLine = { done: 'انجام شد', now: 'الان در جریانه', planned: 'برنامه‌ریزی‌شده', cancelled: `لغو شد${e.reason ? `، ${e.reason}` : ''}`, moved: 'جابه‌جا شد' }[st];
    let body = `<div class="it-head"><i class="dot" style="background:var(--c-${e.cat});width:12px;height:12px;border-radius:6px"></i>
      <div><div class="it-title">${esc(e.title)}</div><div class="eyebrow">${weekdayName(d)} ${jDayMonth(d)}، ${timeRange(e)}، ${stateLine}</div>
      ${info ? `<div class="eyebrow" style="color:var(--sage)">${info.n ? `جلسهٔ ${fa(info.n)} از ${fa(info.size)}` : 'خارج از دوره؛ دورهٔ جدید لازم است'}</div>` : ''}</div></div>`;
    if (g && g.members && g.members.length) {
      body += `<div class="eyebrow">حاضرها (${fa(hc)} از ${fa(g.members.length)})؛ روی غایب‌ها بزن</div>
        <div class="chips">${g.members.map(n => `<button class="chip ${absent.has(n) ? 'off' : 'sel'}" data-absent="${esc(n)}">${esc(n)}</button>`).join('')}</div>`;
    } else if (e.cat === 'shift' || e.cat === 'client') {
      const guess = hc ?? lastHeadcount(e.title, e.date) ?? (e.templateId && store.get(e.templateId)?.headcount) ?? null;
      body += `<div class="eyebrow">تعداد ${e.cat === 'shift' ? 'شاگردها' : 'نفرات'}${hc == null && guess != null ? ` (دفعهٔ قبل ${fa(guess)})` : ''}</div>
        <div class="stepper"><button data-hc="-1" aria-label="کمتر">−</button><b>${hc == null ? '؟' : fa(hc)}</b><button data-hc="1" aria-label="بیشتر">+</button></div>
        <div class="chips">${headcountChoices(e).map(n => `<button class="chip small ${hc === n ? 'sel' : ''}" data-hcset="${n}">${fa(n)}</button>`).join('')}</div>`;
    }
    if (e.cat === 'client' && isActive(e)) {
      const pr = priceOf(e);
      body += pr != null ? `<div class="price-line"><span>مبلغ این جلسه</span><b>${num(pr)} تومان</b><button class="chip small" data-act="row-price" data-id="${e.id}">تغییر مبلغ</button><em>${e.price != null ? 'ثبت‌شده برای همین جلسه' : `از فهرست قیمت، ${sessionKind(e)}`}</em></div>`
        : g ? `<button class="wide-btn ghost" data-act="prices" data-id="${g.id}">قیمت وارد نشده؛ بزن تا وارد کنی</button>` : '';
    }
    if (e.cat === 'client' && isActive(e) && st === 'done') {
      const series = info && info.series;
      body += series && series.paid ? '<p class="hint">مبلغ این جلسه با دوره پرداخت شده است.</p>'
        : `<button class="wide-btn ${e.paidAt ? 'ghost' : ''}" data-act="toggle-paid">${e.paidAt ? 'پرداخت ثبت شده؛ برداشتن' : 'مبلغ این جلسه رسید'}</button>`;
    }
    if (isActive(e)) {
      body += `<div class="eyebrow">لغو شد؟ دلیلش را انتخاب کن</div>
        <div class="chips">${CANCEL_REASONS.filter(r => e.cat === 'uni' ? r !== 'مراجع نیامد' && r !== 'مراجع خبر داد' : r !== 'استاد نیامد').map(r => `<button class="chip cancel-chip" data-cancel="${r}">${r}</button>`).join('')}<button class="chip cancel-chip" data-cancel="">بدون دلیل</button></div>
        <div class="eyebrow">جابه‌جا شد؟ روز جدید</div>${dayChips(null, 'data-moveday')}`;
    } else {
      body += `<button class="wide-btn" data-act="restore">بازگرداندن به برنامه</button>`;
      if (e.movedTo) body += `<button class="wide-btn ghost" data-open="${e.movedTo}">دیدن جلسهٔ جدید</button>`;
    }
    body += `<details class="more"><summary>ویرایش</summary>
      <label class="fld">عنوان<input id="fTitle" value="${esc(e.title)}"></label>
      ${timeInputs(e.start, e.end)}
      ${catChips(e.cat)}
      <label class="fld">یادداشت<input id="fNote" value="${esc(e.note || '')}" placeholder="اختیاری"></label>
      ${e.cat === 'client' ? `<label class="fld">مبلغ همین جلسه به تومان (خالی = از فهرست قیمت)<input id="fPrice" type="text" inputmode="numeric" autocomplete="off" value="${e.price != null ? money(e.price) : ''}"></label>` : ''}
      <button class="wide-btn" data-act="save-item">ذخیره</button>
      <button class="wide-btn danger" data-act="delete-item">پاک کردن</button></details>`;
    return sheetHead(CATS[e.cat]) + body;
  },

  templates() {
    const tpls = store.all('template').filter(t => !t.until || t.until >= todayKey()).sort((a, b) => a.start - b.start || daysLabel(a.days).localeCompare(daysLabel(b.days), 'fa'));
    const rows = WEEK_ORDER.map(dn => {
      const xs = tpls.filter(t => t.days.includes(dn));
      return `<div class="tp-day"><b>${WEEKDAYS[dn]}</b>${xs.length ? xs.map(t => `<button class="tp-row" data-act="tpl" data-id="${t.id}"><i class="dot" style="background:var(--c-${t.cat})"></i><span class="tp-time">${fmtTime(t.start)}–${fmtTime(t.end)}</span><span>${esc(t.title)}${t.until ? `<small class="soft"> تا ${jDayMonth(fromDayKey(t.until))}</small>` : ''}</span>${t.headcount ? `<em>${fa(t.headcount)} نفر</em>` : ''}</button>`).join('') : '<span class="soft" style="font-size:13px">آزاد</span>'}</div>`;
    }).join('');
    return sheetHead('الگوی هفته', '<button class="pill-btn" data-act="tpl-new">+ ردیف</button>') +
      `<p class="hint">برنامهٔ ثابت را یک بار این‌جا وارد کن. هر ردیف می‌تواند چند روز داشته باشد (مثلاً زوج‌ها ۷:۳۰). از امروز به بعد هر هفته خودکار پر می‌شود؛ روزهای گذشته دست نمی‌خورند.</p>${rows}`;
  },

  tpl(s) {
    const t = s.id ? store.get(s.id) : { days: s.days || EVEN_DAYS, start: 7 * 60 + 30, end: 9 * 60, title: '', cat: 'client', groupId: null, headcount: null };
    const draft = state.sheet.draft || (state.sheet.draft = { days: [...t.days], cat: t.cat, groupId: t.groupId || null });
    const gs = groups();
    return sheetHead(s.id ? 'ویرایش ردیف' : 'ردیف جدید') + `
      <div class="eyebrow">روزها</div>
      <div class="chips"><button class="chip ${sameDays(draft.days, EVEN_DAYS) ? 'sel' : ''}" data-days="even">زوج (شنبه، دوشنبه، چهارشنبه)</button><button class="chip ${sameDays(draft.days, ODD_DAYS) ? 'sel' : ''}" data-days="odd">فرد (یکشنبه، سه‌شنبه، پنجشنبه)</button></div>
      <div class="chips">${WEEK_ORDER.map(d => `<button class="chip small ${draft.days.includes(d) ? 'sel' : ''}" data-dayt="${d}">${WEEKDAYS[d]}</button>`).join('')}</div>
      ${timeInputs(t.start, t.end)}
      <div class="eyebrow">نوع</div>${catChips(draft.cat)}
      ${draft.cat === 'client' ? `<div class="eyebrow">کدوم مراجع؟</div><div class="chips">${gs.map(g => `<button class="chip ${draft.groupId === g.id ? 'sel' : ''}" data-tplgroup="${g.id}">${esc(g.name)}</button>`).join('')}<button class="chip" data-act="group-new" data-back="tpl">+ مراجع جدید</button></div>` : ''}
      <label class="fld">عنوان${draft.cat === 'client' ? ' (اگر خالی بماند، نام مراجع)' : ''}<input id="fTitle" value="${esc(t.title)}" placeholder="${draft.cat === 'shift' ? 'مثلاً گردان فرشته' : draft.cat === 'uni' ? 'مثلاً تفسیر قرآن' : ''}"></label>
      ${draft.cat === 'shift' ? `<label class="fld">تعداد معمول شاگردها (اختیاری)<input id="fHead" type="text" inputmode="numeric" autocomplete="off" value="${t.headcount != null ? fa(t.headcount) : ''}"></label>` : ''}
      <button class="wide-btn" data-act="save-tpl">ذخیره</button>
      ${s.id ? `<div class="eyebrow">${t.until ? `آخرین جلسه: ${jFull(t.until)}` : 'دورهٔ این کار تمام می‌شود؟ آخرین هفته را انتخاب کن'}</div>
      <div class="chips">${[0, 1, 2, 3].map(w => { const k = lastInWeek(t, w); return k ? `<button class="chip small ${t.until === k ? 'sel' : ''}" data-until="${k}">${w === 0 ? 'همین هفته' : w === 1 ? 'هفتهٔ بعد' : `${fa(w)} هفتهٔ دیگر`}<span class="soft"> ${jDayMonth(fromDayKey(k))}</span></button>` : ''; }).join('')}${t.until ? '<button class="chip small" data-until="">بدون پایان</button>' : ''}</div>
      <button class="wide-btn danger" data-act="delete-tpl">حذف از الگو (از امروز به بعد)</button>` : ''}`;
  },

  group(s) {
    const g = store.get(s.id);
    if (!g) return sheetHead('پیدا نشد');
    const st = groupStatus(g.id), cur = st.current, nums = numberSessions(g.id);
    const series = seriesOf(g.id).reverse();
    const hist = store.all('entry').filter(e => e.groupId === g.id && e.date <= todayKey()).sort(byTime).reverse().slice(0, 10);
    const vc = cur ? invoiceOf(cur.id) : null, doneVal = vc ? vc.rows.filter(r => r.done).reduce((a, r) => a + (r.price || 0), 0) : 0;
    const row = priceRow(g, todayKey());
    const period = v => { const ms = [...new Set(v.rows.map(r => monthLabel(monthKeyOf(r.e.date)).split(' ')[0]))]; return ms.length ? (ms.length > 1 ? `${ms[0]}–${ms[ms.length - 1]}` : ms[0]) : jDayMonth(fromDayKey(v.s.start)); };
    return sheetHead(esc(g.name), `<button class="pill-btn" data-act="group-edit">ویرایش</button>`) + `
      <div class="chips">${(g.members || []).map(m => `<span class="chip small static">${esc(m)}</span>`).join('')}${g.place ? `<span class="chip small static soft">${esc(g.place)}</span>` : ''}</div>
      ${cur ? `<div class="gp-hero"><div class="gp-ring">${ring(st.done, cur.size, 92)}</div><div class="gp-txt">
          <span class="eyebrow">دورهٔ فعلی، از ${jFull(cur.start)}</span>
          <b>${st.left <= 0 ? 'دوره تمام شد' : `${fa(st.left)} جلسه مانده`}</b>
          <small>${st.next ? `جلسهٔ بعد: ${weekdayName(fromDayKey(st.next.date))} ${fmtTime(st.next.start)}` : 'جلسهٔ بعدی در برنامه نیست'}</small>
          <small>تا امروز ${short(doneVal)} تومان${vc && vc.total > doneVal ? `، کل دوره حدود ${short(vc.total)}` : ''}</small>
          <span class="gp-acts">${paidChip(cur)}<button class="chip small" data-act="invoice" data-id="${cur.id}">${seriesDone(cur) ? 'فاکتور' : 'پیش‌فاکتور'}</button><button class="chip small" data-act="series-edit" data-id="${cur.id}">ویرایش دوره</button></span></div></div>` : '<button class="wide-btn" data-act="series-new">شروع نخستین دوره</button>'}
      <div class="sh-sub"><b>قیمت هر جلسه</b><button class="pill-btn" data-act="prices" data-id="${g.id}">تغییر قیمت</button></div>
      ${row ? `<div class="gp-prices">${Object.entries(row.by).map(([n, v]) => `<div><span>${n === '1' ? 'خصوصی' : `${fa(n)} نفر`}</span><b>${short(v)}</b></div>`).join('')}</div><p class="hint">از ${jFull(row.from)}، به تومان. مبلغ هر جلسه با تعداد حاضران همان جلسه حساب می‌شود.</p>` : `<button class="wide-btn ghost" data-act="prices" data-id="${g.id}">قیمت وارد نشده؛ بزن تا وارد کنی</button>`}
      <div class="sh-sub"><b>دوره‌ها</b><button class="pill-btn" data-act="series-new">+ دورهٔ جدید</button></div>
      <div class="gp-list">${series.length ? series.map(x => { const v = invoiceOf(x.id); return `<div class="gp-sr">
        <button class="gp-sr-main" data-act="series-edit" data-id="${x.id}"><b>${period(v)}</b><small>${fa(v.rows.length)} از ${fa(x.size)} جلسه${v.total ? `، ${short(v.total)} تومان` : ''}</small></button>
        <button class="chip small" data-act="invoice" data-id="${x.id}">${seriesDone(x) ? 'فاکتور' : 'پیش‌فاکتور'}</button>${paidChip(x)}</div>`; }).join('') : '<p class="hint">هنوز دوره‌ای نیست.</p>'}</div>
      <div class="sh-sub"><b>جلسه‌های اخیر</b></div>
      <div class="gp-list">${hist.length ? hist.map(e => { const n = nums.get(e.id), p = priceOf(e); return `<button class="gp-hs ${isActive(e) ? '' : 'cancelled'}" data-open="${e.id}"><b>${isActive(e) ? (n ? fa(n.n) : '–') : '✕'}</b><span>${jFull(e.date)}<small>${isActive(e) ? sessionKind(e) : (e.reason || 'لغو')}</small></span><em>${isActive(e) && p != null ? short(p) : ''}</em></button>`; }).join('') : '<p class="hint">هنوز جلسه‌ای ثبت نشده.</p>'}</div>`;
  },

  groupEdit(s) {
    const g = s.id ? store.get(s.id) : { name: '', members: [], place: '' };
    return sheetHead(s.id ? 'ویرایش مراجع' : 'مراجع جدید') + `
      <label class="fld">اسم گروه<input id="fName" value="${esc(g.name)}" placeholder="مثلاً خانوادهٔ رضایی"></label>
      <label class="fld">اعضا (با ویرگول جدا کن)<input id="fMembers" value="${esc((g.members || []).join('، '))}" placeholder="علی، سارا"></label>
      <label class="fld">محل جلسه‌ها (اختیاری)<input id="fPlace" value="${esc(g.place || '')}"></label>
      <div class="eyebrow">برای فاکتور (اختیاری)</div>
      <label class="fld">نام روی فاکتور<input id="fInvName" value="${esc(g.invoiceName || '')}" placeholder="${esc(g.name || '')}"></label>
      <label class="fld">شمارهٔ تماس<input id="fPhone" dir="ltr" inputmode="tel" value="${esc(g.phone || '')}"></label>
      <label class="fld">نشانی<input id="fAddress" value="${esc(g.address || '')}"></label>
      ${s.id ? '' : `<label class="fld">تعداد جلسه‌های دورهٔ فعلی<input id="fSize" type="text" inputmode="numeric" autocomplete="off" value="۸"></label>
      <label class="fld">چند جلسه از این دوره تا امروز رفته؟ (برای شروع وسط دوره)<input id="fDone" type="text" inputmode="numeric" autocomplete="off" value="۰"></label>
      <label class="chk"><input type="checkbox" id="fPaid"> این دوره پرداخت شده</label>`}
      <button class="wide-btn" data-act="save-group">ذخیره</button>
      ${s.id ? '<button class="wide-btn danger" data-act="archive-group">بایگانی (دیگه نشون داده نشه)</button>' : ''}`;
  },

  seriesNew(s) {
    if (s.id) {
      const x = store.get(s.id);
      return sheetHead('ویرایش دوره') + `
      <label class="fld">تاریخ شروع (شمسی، مثلاً ۱۴۰۵/۷/۱۸)<input id="fSStart" type="text" inputmode="numeric" autocomplete="off" value="${jDateOf(x.start)}"></label>
      <label class="fld">تعداد جلسه‌ها<input id="fSize" type="text" inputmode="numeric" autocomplete="off" value="${fa(x.size)}"></label>
      <label class="fld">جلسه‌هایی که پیش از ثبت در اپ برگزار شد<input id="fOffset" type="text" inputmode="numeric" autocomplete="off" value="${fa(x.offset || 0)}"></label>
      <label class="chk"><input type="checkbox" id="fPaid" ${x.paid ? 'checked' : ''}> پرداخت شده</label>
      <button class="wide-btn" data-act="save-series">ذخیره</button>
      <button class="wide-btn danger" data-act="delete-series">حذف این دوره</button>`;
    }
    const last = seriesOf(s.groupId).pop();
    return sheetHead('دورهٔ جدید') + `
      <label class="fld">تعداد جلسه‌ها<input id="fSize" type="text" inputmode="numeric" autocomplete="off" value="${fa(last ? last.size : 8)}"></label>
      <div class="eyebrow">از کِی شروع می‌شود؟</div>${dayChips(0)}
      <label class="chk"><input type="checkbox" id="fPaid"> پرداخت شده</label>
      <button class="wide-btn" data-act="save-series">ذخیره</button>`;
  },

  prices(s) {
    const g = store.get(s.id);
    const row = priceRow(g, todayKey()), max = Math.max(1, (g.members || []).length);
    // A missing count is suggested from the largest one entered, per person: price ÷ people × people.
    const ref = row ? Object.entries(row.by).map(([n, v]) => [+n, v]).filter(([n]) => n > 1).sort((a, b) => b[0] - a[0])[0] : null;
    const fields = Array.from({ length: max }, (_, i) => i + 1).map(n => {
      const v = row?.by[n];
      const sug = v == null && ref && n > 1 && n !== ref[0] ? Math.round(ref[1] / ref[0] * n / 1000) * 1000 : null;
      return `<label class="fld">${n === 1 ? 'یک نفر (خصوصی)' : `${fa(n)} نفر`}<input id="fP${n}" type="text" inputmode="numeric" autocomplete="off" value="${v != null ? money(v) : ''}" placeholder="تومان"></label>
        ${sug ? `<button class="chip small sug" data-sugp="${n}" data-v="${sug}">پیشنهاد ${num(sug)} = ${num(ref[1])} ÷ ${fa(ref[0])} × ${fa(n)}</button>` : ''}`;
    }).join('');
    const ss = seriesOf(g.id), cur = groupStatus(g.id).current, prev = cur ? ss[ss.indexOf(cur) - 1] : null;
    const from = s.from || (row ? todayKey() : (cur?.start || todayKey()));
    const opt = (k, l) => `<button class="chip small ${from === k ? 'sel' : ''}" data-pfrom="${k}">${l}</button>`;
    return sheetHead(`قیمت هر جلسه، ${esc(g.name)}`) + `
      <p class="hint">مبلغ یک جلسه بر اساس تعداد حاضران همان جلسه.</p>
      ${fields}
      <div class="eyebrow">از چه تاریخی؟</div>
      <div class="chips">${opt(todayKey(), 'از امروز')}${cur ? opt(cur.start, `از شروع دورهٔ فعلی، ${jDayMonth(fromDayKey(cur.start))}`) : ''}${prev ? opt(prev.start, `از دورهٔ قبل، ${jDayMonth(fromDayKey(prev.start))}`) : ''}</div>
      <label class="fld">یا تاریخ دلخواه (شمسی)<input id="fPFrom" type="text" inputmode="numeric" autocomplete="off" value="${jDateOf(from)}"></label>
      <p class="hint">جلسه‌های پرداخت‌نشده از این تاریخ به بعد با قیمت تازه حساب می‌شوند. دوره‌های پرداخت‌شده دست نمی‌خورند.</p>
      <button class="wide-btn" data-act="save-prices" data-id="${g.id}">ذخیره</button>
      ${(g.prices || []).length > 1 ? `<details class="more"><summary>قیمت‌های قبلی</summary>${[...g.prices].reverse().map(r => `<p class="hint">از ${jFull(r.from)}: ${Object.entries(r.by).map(([n, v]) => `${n === '1' ? 'خصوصی' : `${fa(n)} نفر`} ${num(v)}`).join('، ')}</p>`).join('')}</details>` : ''}`;
  },

  invoice(s) {
    const v = invoiceOf(s.id, { project: true });
    if (!v) return sheetHead('پیدا نشد');
    const left = v.rows.filter(r => !r.done).length;
    const lang = v.g.invoiceLang === 'en' ? 'en' : 'fa';
    return sheetHead(v.pro ? 'پیش‌فاکتور' : 'فاکتور', `<div class="seg"><button class="${lang === 'fa' ? 'on' : ''}" data-invlang="fa">فارسی</button><button class="${lang === 'en' ? 'on' : ''}" data-invlang="en">English</button></div>`) + `
      <div class="inv-prev"><img id="invImg" alt="پیش‌نمایش فاکتور"></div>
      <div class="sh-sub"><b>مبلغ هر جلسه</b><span class="eyebrow">${v.projected === v.rows.length ? 'از فهرست قیمت؛ با «تغییر قیمت» عوض می‌شود' : 'روی هر جلسهٔ ثبت‌شده بزنید تا مبلغش را عوض کنید'}</span></div>
      <div class="gp-list">${v.rows.map(r => r.projected
        ? `<div class="gp-hs proj"><b>${fa(r.n)}</b><span>${jFull(r.e.date)}<small>${sessionKind(r.e)}، پیش‌بینی از برنامهٔ هفتگی</small></span><em>${r.price != null ? short(r.price) : 'بدون قیمت'}</em></div>`
        : `<button class="gp-hs" data-act="row-price" data-id="${r.e.id}"><b>${fa(r.n)}</b><span>${jFull(r.e.date)}<small>${sessionKind(r.e)}${r.e.price != null ? '، مبلغ جداگانهٔ همین جلسه' : '، از فهرست قیمت'}</small></span><em>${r.price != null ? short(r.price) : 'بدون قیمت'}</em></button>`).join('')}</div>
      ${v.missing ? `<button class="wide-btn ghost" data-act="prices" data-id="${v.g.id}">${fa(v.missing)} جلسه قیمت ندارد؛ بزن تا وارد کنی</button>` : ''}
      ${v.unplanned ? `<p class="hint warn">${fa(v.unplanned)} جلسه از ${fa(v.s.size)} جلسهٔ دوره در برنامهٔ هفتگی جا ندارد و در جمع نیامده است.</p>` : ''}
      <p class="hint">جمع = مجموع مبلغ ${fa(v.rows.length)} جلسهٔ این دوره. مبلغ هر جلسه از فهرست قیمت مراجع و بر اساس تعداد حاضران همان جلسه است، مگر برای آن جلسه مبلغ جداگانه ثبت شده باشد.${left ? ` ${fa(left)} جلسه هنوز برگزار نشده است${v.projected ? `؛ تاریخ ${fa(v.projected)} جلسه از برنامهٔ هفتگی پیش‌بینی شده و ممکن است جابه‌جا شود` : ''}.` : ''}</p>
      <button class="wide-btn" data-act="inv-image" data-id="${v.s.id}">ارسال تصویر ${v.pro ? 'پیش‌فاکتور' : 'فاکتور'}</button>
      <button class="wide-btn ghost" data-act="inv-text" data-id="${v.s.id}">کپی متن ${v.pro ? 'پیش‌فاکتور' : 'فاکتور'}</button>
      <button class="wide-btn ${v.s.paid ? 'ghost' : ''}" data-paid="${v.s.id}">${v.s.paid ? 'پرداخت ثبت شده؛ برداشتن' : 'مبلغ این دوره رسید'}</button>
      <div class="chips"><button class="chip small" data-act="group-edit" data-id="${v.g.id}">اطلاعات تماس مراجع</button><button class="chip small" data-act="profile">اطلاعات پرداخت شما</button></div>`;
  },

  gordanInfo() { return sheetHead('گردان') + (gordanHTML || '<p class="hint">شیفت گردانی در برنامه نیست.</p>'); },

  profile() {
    const pr = profile();
    return sheetHead('اطلاعات پرداخت روی فاکتور') + `
      <p class="hint">پایین هر فاکتور نوشته می‌شود. فقط روی دستگاه‌های شما و فضای همگام‌سازی خودتان نگه داشته می‌شود.</p>
      <label class="fld">نام<input id="fPName" value="${esc(pr.name || '')}"></label>
      <label class="fld">نام به انگلیسی (برای فاکتور انگلیسی)<input id="fPNameEn" dir="ltr" value="${esc(pr.nameEn || '')}"></label>
      <label class="fld">شمارهٔ کارت<input id="fPCard" dir="ltr" inputmode="numeric" value="${esc(pr.card || '')}"></label>
      <label class="fld">شمارهٔ شبا<input id="fPIban" dir="ltr" autocapitalize="characters" value="${esc(pr.iban || '')}"></label>
      <button class="wide-btn" data-act="save-profile">ذخیره</button>`;
  },

  settings() {
    const st = sync.state;
    const statusText = { off: 'خاموش', idle: st.lastSync ? `همگام، ${new Date(st.lastSync).toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' })}` : 'آماده', syncing: 'در حال همگام‌سازی…', error: 'خطا', offline: 'آفلاین؛ بعداً همگام می‌شود' }[st.status];
    const dirty = store.dirtyItems().length;
    return sheetHead('تنظیمات') + `
      <div class="sh-sub"><b>همگام‌سازی آیفون، آیپد و «حساب من»</b><span class="sync-badge ${st.status}">${statusText}</span></div>
      ${st.error ? `<p class="err">${esc(st.error)}</p>` : ''}
      ${st.key ? `<p class="hint">${dirty ? `${fa(dirty)} تغییر در انتظار ارسال. ` : ''}برای افزودن دستگاه دیگر یا «حساب من»: «کپی کد» را بزنید و آن‌جا «چسباندن کد». کد را مانند رمز نگه دارید.</p>
        <button class="wide-btn ghost" data-act="sync-copy" style="gap:12px">کپی کد برای دستگاه دیگر<span class="soft" dir="ltr">${esc(st.key.slice(0, 5))}-•••••</span></button>
        <button class="wide-btn" data-act="sync-now">همگام‌سازی اکنون</button>
        <button class="wide-btn danger" data-act="sign-out">خاموش کردن روی این دستگاه</button>`
      : `<p class="hint">بدون ایمیل و رمز. اگر در «حساب من» یا دستگاه دیگری همگام‌سازی روشن است، کد را از آن‌جا کپی کنید و این‌جا «چسباندن کد» را بزنید؛ وگرنه «روشن کردن» یک کد تازه می‌سازد.</p>
        <label class="fld">کد همگام‌سازی<input id="syncCode" dir="ltr" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="XXXXX-XXXXX-XXXXX-XXXXX-XXXXX"></label>
        <button class="wide-btn" data-act="sync-paste">چسباندن کد و اتصال</button>
        <button class="wide-btn ghost" data-act="sync-new">روشن کردن همگام‌سازی (نخستین دستگاه)</button>`}
      <div class="sh-sub"><b>فاکتور</b></div>
      <button class="wide-btn ghost" data-act="profile">اطلاعات پرداخت روی فاکتور</button>
      <div class="sh-sub"><b>پشتیبان و سوابق</b></div>
      <button class="wide-btn ghost" data-act="export">گرفتن فایل پشتیبان</button>
      <label class="wide-btn ghost file">بازکردن فایل پشتیبان یا سوابق<input type="file" id="importFile" accept="application/json,.json"></label>
      <p class="hint">فایل سوابق (مثلاً تقویم ۱۴۰۵ که از Keynote تبدیل شده) هم از همین‌جا وارد می‌شود. چیزی حذف نمی‌شود؛ فقط اضافه یا به‌روز می‌شود.</p>`;
  },
};
// The group's prices in force today, or a quiet nudge to enter them.
function priceList(g) {
  const row = priceRow(g, todayKey());
  if (!row) return `<button class="wide-btn ghost" data-act="prices" data-id="${g.id}">قیمت وارد نشده؛ بزن تا وارد کنی</button>`;
  return `<div class="chips">${Object.entries(row.by).map(([n, v]) => `<span class="chip small static">${n === '1' ? 'خصوصی' : `${fa(n)} نفر`}: ${num(v)}</span>`).join('')}</div><p class="hint">از ${jFull(row.from)}، به تومان</p>`;
}

// ---------- invoice ----------
// One language per invoice, Persian or English (chosen per client), drawn as an image: what is previewed is what is sent.
const EN_MONTHS = ['Farvardin', 'Ordibehesht', 'Khordad', 'Tir', 'Mordad', 'Shahrivar', 'Mehr', 'Aban', 'Azar', 'Dey', 'Bahman', 'Esfand'];
const EN_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const INV = {
  fa: { title: 'فاکتور جلسه‌های تمرین', pro: 'پیش‌فاکتور جلسه‌های تمرین', proNote: 'تاریخ‌ها بر اساس برنامهٔ هفتگی',  n: 'جلسه', date: 'تاریخ', kind: 'نوع', amount: 'مبلغ (تومان)', total: 'جمع', unit: 'تومان', paid: 'پرداخت شد', card: 'شمارهٔ کارت', iban: 'شمارهٔ شبا', to: 'به نام' },
  en: { title: 'Training invoice', pro: 'Proforma invoice, training sessions', proNote: 'Dates follow the weekly schedule',  n: '#', date: 'Date', kind: 'Session', amount: 'Amount (Toman)', total: 'Total', unit: 'Toman', paid: 'Paid', card: 'Card number', iban: 'IBAN', to: 'Payable to' },
};
function invoiceParts(v) {
  const lang = v.g.invoiceLang === 'en' ? 'en' : 'fa', en = lang === 'en', pr = profile();
  const d = n => en ? String(n) : fa(n);
  const amount = n => n == null ? '—' : en ? Number(n).toLocaleString('en-US') : money(n);
  const jd = k => { const x = fromDayKey(k), j = toJalali(x); return en ? `${EN_DAYS[x.getDay()]} ${j.jd} ${EN_MONTHS[j.jm - 1]}` : `${weekdayName(x)} ${jDayMonth(x)}`; };
  const months = [...new Map(v.rows.map(r => { const j = toJalali(fromDayKey(r.e.date)); return [`${j.jy}-${j.jm}`, j]; })).values()];
  const mName = j => en ? EN_MONTHS[j.jm - 1] : MONTHS[j.jm - 1];
  const period = months.length ? `${mName(months[0])}${months.length > 1 ? `–${mName(months[months.length - 1])}` : ''} ${d(months[months.length - 1].jy)}` : '';
  const kind = e => { const h = headcount(e); return h === 1 ? (en ? 'Private' : 'خصوصی') : en ? `Group${h ? ` (${h})` : ''}` : `گروهی${h ? `، ${fa(h)} نفر` : ''}`; };
  return {
    lang, L: INV[lang], pro: v.pro, heading: v.pro ? INV[lang].pro : INV[lang].title, note: v.projected ? INV[lang].proNote : '', name: en ? (v.g.invoiceName || v.g.name) : v.g.name, period,
    rows: v.rows.map(r => ({ n: d(r.n), date: jd(r.e.date), kind: kind(r.e), amount: amount(r.price), done: r.done })),
    total: amount(v.total), paid: v.s.paid,
    payee: en ? (pr.nameEn || '') : (pr.name || ''),
    card: pr.card ? (en ? pr.card : fa(pr.card)) : '', iban: pr.iban ? (en ? pr.iban : pr.iban.replace(/\d/g, c => fa(c))) : '',
  };
}

function invoiceText(v) {
  const x = invoiceParts(v), L = x.L, sep = x.lang === 'en' ? ', ' : '، ';
  return [`${x.heading}${sep}${x.name}`, x.period, ...(x.note ? [x.note] : []), '',
    ...x.rows.map(r => `${r.n}. ${r.date}${sep}${r.kind}${sep}${r.amount}`), '',
    `${L.total}: ${x.total} ${L.unit}`,
    ...(x.card || x.iban ? ['', x.payee ? `${L.to} ${x.payee}` : '', x.card ? `${L.card}: ${x.card}` : '', x.iban ? `${L.iban}: ${x.iban}` : ''].filter((s, i) => i === 0 || s) : [])].join('\n');
}

async function invoiceImage(v) {
  try { await Promise.all(['400 28px Vazirmatn', '600 28px Vazirmatn', '800 28px Vazirmatn'].map(f => document.fonts.load(f))); } catch { /* system font */ }
  const x = invoiceParts(v), L = x.L, rtl = x.lang === 'fa';
  const W = 1080, P = 84, RH = 82;
  const c = document.createElement('canvas'); c.width = W; c.height = 900 + x.rows.length * RH;
  const g = c.getContext('2d');
  const C = { ink: '#1F2421', muted: '#7A7F79', sep: '#E7E7E2', sage: '#5E8A66' };
  g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, W, c.height);
  g.direction = rtl ? 'rtl' : 'ltr'; g.textBaseline = 'middle';
  const at = off => rtl ? W - P - off : P + off, end = rtl ? P : W - P;
  const text = (s, px, py, size, weight, color, align = 'start') => { g.font = `${weight} ${size}px Vazirmatn, sans-serif`; g.fillStyle = color; g.textAlign = align; g.fillText(s, px, py); };
  const line = (py, w, color) => { g.strokeStyle = color; g.lineWidth = w; g.beginPath(); g.moveTo(P, py); g.lineTo(W - P, py); g.stroke(); };
  let y = P + 10;
  text(x.heading, at(0), y, 26, 600, C.muted); y += 70;
  text(x.name, at(0), y, 56, 800, C.ink); y += 62;
  text(x.period, at(0), y, 30, 400, C.muted);
  if (x.note) { y += 46; text(x.note, at(0), y, 24, 400, C.muted); }
  y += 90;
  const cols = [0, 90, 470];
  [L.n, L.date, L.kind].forEach((h, i) => text(h, at(cols[i]), y, 24, 600, C.muted));
  text(L.amount, end, y, 24, 600, C.muted, 'end');
  y += 34; line(y, 2, C.sep);
  for (const r of x.rows) {
    const my = y + RH / 2, col = r.done || x.pro ? C.ink : C.muted;
    text(r.n, at(cols[0]), my, 26, 600, C.muted);
    text(r.date, at(cols[1]), my, 30, 400, col);
    text(r.kind, at(cols[2]), my, 28, 400, C.muted);
    text(r.amount, end, my, 30, 600, col, 'end');
    y += RH; line(y, 1, C.sep);
  }
  y += 14; line(y, 3, C.ink); y += 56;
  text(L.total, at(0), y, 34, 800, C.ink);
  text(`${x.total} ${L.unit}`, end, y, 40, 800, C.ink, 'end');
  if (x.paid) { y += 66; text(`${L.paid} ✓`, at(0), y, 30, 700, C.sage); }
  if (x.card || x.iban) {
    y += 90; line(y, 1, C.sep); y += 58;
    if (x.payee) { text(`${L.to} ${x.payee}`, at(0), y, 28, 600, C.ink); y += 64; }
    // Bank numbers always read left to right, in either language.
    const num = (s, py, size, weight) => { g.direction = 'ltr'; text(s, at(0), py, size, weight, C.ink, rtl ? 'right' : 'left'); g.direction = rtl ? 'rtl' : 'ltr'; };
    if (x.card) { text(L.card, at(0), y, 24, 400, C.muted); y += 50; num(x.card, y, 40, 700); y += 70; }
    if (x.iban) { text(L.iban, at(0), y, 24, 400, C.muted); y += 46; num(x.iban, y, 30, 600); }
  }
  const out = document.createElement('canvas'); out.width = W; out.height = Math.ceil(y + P);
  out.getContext('2d').drawImage(c, 0, 0);
  return new Promise(res => out.toBlob(res, 'image/png'));
}

// The invoice sheet previews the very image that will be sent.
let invUrl;
async function fillInvoicePreview(id) {
  const img = $('#invImg'); if (!img) return;
  const blob = await invoiceImage(invoiceOf(id, { project: true }));
  if (invUrl) URL.revokeObjectURL(invUrl);
  invUrl = URL.createObjectURL(blob);
  if ($('#invImg')) $('#invImg').src = invUrl;
}

async function shareFile(blob, name) {
  const file = new File([blob], name, { type: blob.type });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// The last day of a pattern row in the week `w` weeks from now (weeks start on Saturday).
function lastInWeek(t, w) {
  const s0 = addDays(weekStart(new Date()), w * 7);
  let last = null;
  for (let i = 0; i < 7; i++) { const d = addDays(s0, i), k = dayKey(d); if (t.days.includes(d.getDay()) && k >= todayKey() && k >= t.from) last = k; }
  return last;
}
const sameDays = (a, b) => a.length === b.length && b.every(d => a.includes(d));

function renderSheet() {
  if (!state.sheet) return;
  const fn = SHEETS[state.sheet.kind];
  $('#sheet').innerHTML = fn(state.sheet);
  if (state.sheet.kind === 'invoice') fillInvoicePreview(state.sheet.id);
}

// ---------- actions ----------
async function addEntry(f) {
  const s = state.sheet;
  const k = dayKey(addDays(new Date(), s.dayOff));
  let start = toMin($('#fStart').value), end = toMin($('#fEnd').value);
  if ($('#fEnd').dataset.auto || !$('#fEnd').value || end <= start) end = Math.min(start + usualMinutes(f), END_OF_DAY);
  const e = newEntry({ date: k, start, end, ...f });
  await store.put(e);
  state.lastNew = e.id;
  closeSheet();
  if (state.tab > 1) state.tab = 0;
  state.dayOff = s.dayOff;
  await render(false);
  setTimeout(() => { state.lastNew = null; }, 700);
  island(e.title, CATS[e.cat], fmtTime(e.start), s.dayOff === 0 ? 'امروز' : weekdayName(fromDayKey(k)), `${fa(entriesOn(k).filter(isActive).length)} برنامه`);
  toast(`ثبت شد: ${e.title}، ${s.dayOff === 0 ? '' : weekdayName(fromDayKey(k)) + ' '}${fmtTime(e.start)} تا ${fmtTime(e.end)}`, async () => { await store.remove(e); render(false); });
}

async function updateItem(e, fn, msg, undoFn) {
  const before = JSON.parse(JSON.stringify(e));
  fn(e);
  await store.put(e);
  await render(false);
  if (state.sheet) renderSheet();
  if (msg) toast(msg, async () => { Object.assign(e, before); await store.put(e); if (undoFn) await undoFn(); await render(false); if (state.sheet) renderSheet(); });
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); }
  catch { prompt('کد را کپی کنید:', text); }
}

async function exportBackup() {
  const data = { app: 'life-os', version: 1, exportedAt: new Date().toISOString(), items: store.everything() };
  const name = `life-os-${dayKey(new Date())}.json`;
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const file = new File([blob], name, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

async function importFile(file) {
  try {
    const data = JSON.parse(await file.text());
    const list = Array.isArray(data) ? data : data.items;
    if (!Array.isArray(list)) throw new Error('format');
    const valid = list.filter(it => it && it.id && it.kind && it.updatedAt);
    const n = await store.merge(valid);
    // Imported records must also reach the server.
    if (n) await store.put(...valid.filter(it => store.raw(it.id) === it));
    toast(`${fa(n)} مورد وارد شد`);
    await render(false);
    renderSheet();
  } catch {
    toast('فایل خوانده نشد');
  }
}

// ---------- events ----------
document.addEventListener('click', async ev => {
  const t = ev.target;
  const s = state.sheet;
  const tab = t.closest('.tab');
  if (tab) { const i = +tab.dataset.tab; if (i !== state.tab) { state.tab = i; render(); } else { state.dayOff = 0; state.weekOff = 0; render(); } return; }
  if (t.closest('#fab')) { if (s && s.kind === 'add') closeSheet(); else openSheet('add', { dayOff: state.tab === 0 ? state.dayOff : 0 }); return; }
  if (t.closest('#scrim') || t.closest('[data-act="close"]')) { closeSheet(); return; }
  if (t.closest('.undo')) { const to = $('#toast'); to._undo && to._undo(); to.classList.remove('on'); return; }

  const day = t.closest('[data-day]'); if (day) { state.dayOff = +day.dataset.day; render(); return; }
  const wk = t.closest('[data-wk]'); if (wk) { const d = +wk.dataset.wk; state.weekOff = d === 0 ? 0 : state.weekOff + d; render(); return; }
  const mw = t.closest('[data-mw]'); if (mw) { const o = document.querySelector(`[data-mwopen="${mw.dataset.mw}"]`); const on = o.classList.toggle('on'); state.mwOpen[on ? 'add' : 'delete'](o.dataset.mwk); return; }
  const rm = t.closest('[data-rmode]'); if (rm) { state.reportMode = rm.dataset.rmode; state.reportOff = 0; render(); return; }
  const ro = t.closest('[data-roff]'); if (ro && !ro.disabled) { state.reportOff = Math.min(0, state.reportOff + +ro.dataset.roff); render(); return; }
  const open = t.closest('[data-open]'); if (open) { openSheet('item', { id: open.dataset.open }); return; }
  const tip = t.closest('[data-tip]'); if (tip) { await applyTip(tip.dataset.tip); return; }
  const gy = t.closest('[data-gyes]'); if (gy) { await acceptGuess(gy.dataset.gyes, false); return; }
  const gn = t.closest('[data-gname]'); if (gn) { await acceptGuess(gn.dataset.gname, true); return; }
  const tipNo = t.closest('[data-tipno]'); if (tipNo) { await dismissTip(tipNo.dataset.tipno); return; }

  const act = t.closest('[data-act]')?.dataset.act;
  if (act === 'settings') { openSheet('settings'); sync.run(); return; }
  if (act === 'templates') { openSheet('templates'); return; }
  if (act === 'tpl-new') { openSheet('tpl', {}); return; }
  if (act === 'tpl') { openSheet('tpl', { id: t.closest('[data-act]').dataset.id }); return; }
  if (act === 'group') { openSheet('group', { id: t.closest('[data-act]').dataset.id }); return; }
  if (act === 'group-new') { openSheet('groupEdit', { back: t.closest('[data-act]').dataset.back ? { ...s } : null }); return; }
  if (act === 'group-edit') { openSheet('groupEdit', { id: t.closest('[data-act]').dataset.id || s.id }); return; }
  if (act === 'series-new') { openSheet('seriesNew', { groupId: s.id, dayOff: 0 }); return; }
  if (act === 'series-edit') { openSheet('seriesNew', { groupId: s.id, id: t.closest('[data-act]').dataset.id }); return; }
  if (act === 'export') { exportBackup(); return; }
  if (act === 'sync-now') { await sync.run(); renderSheet(); return; }
  if (act === 'sign-out') { if (!confirm('همگام‌سازی روی این دستگاه خاموش شود؟ داده‌های این دستگاه می‌مانند.')) return; await sync.signOut(); renderSheet(); return; }
  if (act === 'sync-copy') { await copyText(sync.state.key); toast('کد کپی شد'); return; }
  if (act === 'sync-new') {
    try { const code = await sync.create(); await copyText(code); toast('همگام‌سازی روشن شد و کد کپی شد'); await render(false); }
    catch (e) { sync.state.error = e.message; }
    renderSheet(); return;
  }
  if (act === 'sync-paste') {
    const box = $('#syncCode');
    // An empty box reads the clipboard (iOS shows its «Paste» bubble); a typed code is used as is.
    if (!box.value.trim()) { try { box.value = await navigator.clipboard.readText(); } catch { toast('کد را در کادر بچسبانید و دوباره بزنید'); return; } }
    try { await sync.join(box.value); toast('به همگام‌سازی وصل شد'); await render(false); }
    catch (e) { sync.state.error = e.message; }
    renderSheet(); return;
  }

  const hq = t.closest('[data-hcq]');
  if (hq) {
    const e = store.get(hq.dataset.hcq), n = +hq.dataset.n;
    e.headcount = n; logChange(e, { headcount: n }); await store.put(e); await render(false);
    toast(`ثبت شد: ${fa(n)} شاگرد، ${e.title}`, async () => { e.headcount = null; await store.put(e); render(false); });
    return;
  }
  if (act === 'prices') { openSheet('prices', { id: t.closest('[data-act]').dataset.id, back: s ? { ...s } : null }); return; }
  if (act === 'row-price') {
    const e = store.get(t.closest('[data-act]').dataset.id), pr = priceOf(e);
    const v = prompt(`مبلغ جلسهٔ ${jFull(e.date)} به تومان\n(خالی = از فهرست قیمت مراجع)`, pr != null ? money(pr) : '');
    if (v === null) return;
    e.price = toNum(v); logChange(e, { price: e.price });
    await store.put(e); await render(false); renderSheet();
    toast(e.price != null ? `مبلغ این جلسه: ${money(e.price)} تومان` : 'مبلغ از فهرست قیمت گرفته می‌شود'); return;
  }
  if (act === 'gordan-open') { openSheet('gordanInfo'); return; }
  if (act === 'gordan-rate' || act === 'gordan-paid') {
    const G = { ...gordan(), paid: { ...gordan().paid } }, mk = t.closest('[data-act]').dataset.m;
    const v = act === 'gordan-rate' ? prompt('سهم شما از هر شاگرد در هر جلسه، به تومان', money(G.perHead))
      : prompt(`حقوق ${monthLabel(mk)} (که ماه بعد واریز می‌شود) چقدر بود؟ (تومان، خالی = پاک شود)`, G.paid[mk] ? money(G.paid[mk]) : '');
    if (v === null) return;
    const n = toNum(v);
    if (act === 'gordan-rate') { if (!n) return; G.perHead = n; } else if (n) G.paid[mk] = n; else delete G.paid[mk];
    if (act === 'gordan-paid') { G.autoPaid = { ...G.autoPaid }; delete G.autoPaid[mk]; }
    await store.put(G); await render(false); if (state.sheet?.kind === 'gordanInfo') renderSheet(); toast('ذخیره شد'); return;
  }
  if (act === 'shift-pay') {
    const title = t.closest('[data-act]').dataset.t, cur = shiftRate(title);
    const v = prompt(`مبلغ هر شیفت «${title}» به تومان (خالی = حساب نشود)`, cur != null ? money(cur) : '');
    if (v === null) return;
    const sp = shiftPay(); sp.by = { ...sp.by }; const n = toNum(v);
    if (n) sp.by[title] = n; else delete sp.by[title];
    await store.put(sp); await render(false); toast(n ? `${title}: ${money(n)} تومان هر شیفت` : 'مبلغ برداشته شد'); return;
  }
  if (act === 'invoice') { openSheet('invoice', { id: t.closest('[data-act]').dataset.id }); return; }
  if (act === 'profile') { openSheet('profile', { back: s ? { ...s } : null }); return; }
  if (act === 'inv-image') { const v = invoiceOf(t.closest('[data-act]').dataset.id, { project: true }); await shareFile(await invoiceImage(v), `${v.g.invoiceLang === 'en' ? (v.pro ? 'Proforma' : 'Invoice') : (v.pro ? 'پیش‌فاکتور' : 'فاکتور')} ${v.g.invoiceLang === 'en' ? (v.g.invoiceName || v.g.name) : v.g.name}.png`); return; }
  if (act === 'inv-text') { const v = invoiceOf(t.closest('[data-act]').dataset.id, { project: true }); await copyText(invoiceText(v)); toast(`متن ${v.pro ? 'پیش‌فاکتور' : 'فاکتور'} کپی شد`); return; }

  if (!s) return;

  if (s.kind === 'prices') {
    const pf = t.closest('[data-pfrom]'); if (pf) { $('#fPFrom').value = jDateOf(pf.dataset.pfrom); pf.parentNode.querySelectorAll('.chip').forEach(c => c.classList.toggle('sel', c === pf)); return; }
    const sg = t.closest('[data-sugp]'); if (sg) { $(`#fP${sg.dataset.sugp}`).value = money(+sg.dataset.v); sg.remove(); return; }
    if (act === 'save-prices') {
      const g = store.get(s.id), by = {};
      for (let n = 1; $(`#fP${n}`); n++) { const v = toNum($(`#fP${n}`).value); if (v) by[n] = v; }
      const from = parseJDate($('#fPFrom').value);
      if (!from) { toast('تاریخ را مثل ۱۴۰۵/۷/۱۸ بنویسید'); return; }
      // The new row replaces every row from that day on; unpaid sessions from then on drop their old billed price.
      g.prices = [...(g.prices || []).filter(r => r.from < from), { from, by }];
      const redo = store.all('entry').filter(e => e.groupId === g.id && e.date >= from && e.price != null && !isPaid(e));
      for (const e of redo) { e.price = null; logChange(e, { price: 'list' }); }
      await store.put(g, ...redo); await render(false);
      toast(`قیمت از ${jDayMonth(fromDayKey(from))} اعمال شد${redo.length ? `؛ ${fa(redo.length)} جلسه به‌روز شد` : ''}`);
      if (s.back) openSheet(s.back.kind, s.back); else closeSheet();
      return;
    }
  }
  if (s.kind === 'profile' && act === 'save-profile') {
    const pr = profile();
    Object.assign(pr, { name: $('#fPName').value.trim() || null, nameEn: $('#fPNameEn').value.trim() || null, card: $('#fPCard').value.replace(/[^\d۰-۹ -]/g, '').trim() || null, iban: $('#fPIban').value.trim().toUpperCase() || null });
    await store.put(pr); toast('ذخیره شد');
    if (s.back) openSheet(s.back.kind, s.back); else closeSheet();
    return;
  }
  if (s.kind === 'invoice') {
    const il = t.closest('[data-invlang]');
    if (il) { const g = invoiceOf(s.id).g; g.invoiceLang = il.dataset.invlang; await store.put(g); renderSheet(); return; }
    const pd = t.closest('[data-paid]');
    if (pd) { const x = store.get(pd.dataset.paid); x.paid = !x.paid; delete x.paidVia; delete x.paidAt; delete x.paidTx; delete x.byParts; await store.put(x); renderSheet(); await render(false); if (x.paid) island('پرداخت ثبت شد', store.get(x.groupId).name, '', 'دوره', 'تسویه شد'); return; }
  }

  // add sheet
  if (s.kind === 'add') {
    const pd = t.closest('[data-pickday]'); if (pd) { s.dayOff = +pd.dataset.pickday; s.start = toMin($('#fStart').value); s.end = $('#fEnd').dataset.auto ? null : toMin($('#fEnd').value); renderSheet(); return; }
    const pc = t.closest('[data-pickcat]'); if (pc) { s.cat = pc.dataset.pickcat; pc.parentNode.querySelectorAll('.chip').forEach(c => c.classList.toggle('sel', c === pc)); return; }
    const q = t.closest('[data-quick]'); if (q) { addEntry({ title: q.dataset.quick, cat: q.dataset.cat }); return; }
    const qg = t.closest('[data-quickgroup]'); if (qg) { const g = store.get(qg.dataset.quickgroup); addEntry({ title: g.name, cat: 'client', groupId: g.id }); return; }
  }

  // item sheet
  if (s.kind === 'item') {
    const e = store.get(s.id); if (!e) return;
    const ab = t.closest('[data-absent]');
    if (ab) { const n = ab.dataset.absent; await updateItem(e, x => { const set = new Set(x.absent || []); set.has(n) ? set.delete(n) : set.add(n); x.absent = [...set]; x.headcount = null; logChange(x, { absent: x.absent }); }); return; }
    const hc = t.closest('[data-hc]');
    if (hc) { await updateItem(e, x => { const cur = headcount(x) ?? lastHeadcount(x.title, x.date) ?? 0; x.headcount = Math.max(0, cur + +hc.dataset.hc); logChange(x, { headcount: x.headcount }); }); return; }
    const hs = t.closest('[data-hcset]');
    if (hs) { await updateItem(e, x => { x.headcount = +hs.dataset.hcset; logChange(x, { headcount: x.headcount }); }); return; }
    const cc = t.closest('[data-cancel]');
    if (cc) { await updateItem(e, x => { x.status = 'cancelled'; x.reason = cc.dataset.cancel || null; logChange(x, { status: 'cancelled', reason: x.reason }); }, `لغو شد: ${e.title}`); closeSheet(); return; }
    const md = t.closest('[data-moveday]');
    if (md) {
      const k = dayKey(addDays(new Date(), +md.dataset.moveday));
      const moved = newEntry({ date: k, start: e.start, end: e.end, title: e.title, cat: e.cat, groupId: e.groupId || null, movedFrom: e.id, absent: e.absent, note: e.note });
      await store.put(moved);
      await updateItem(e, x => { x.status = 'moved'; x.movedTo = moved.id; logChange(x, { status: 'moved', to: k }); }, `منتقل شد به ${weekdayName(fromDayKey(k))}`, async () => { await store.remove(moved); });
      openSheet('item', { id: moved.id });
      return;
    }
    if (act === 'toggle-paid') {
      const was = !!e.paidAt, btn = t.closest('[data-act="toggle-paid"]');
      if (!was && btn) { btn.classList.add('ok'); btn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 12.5l4 4 8-9" pathLength="1"/></svg>'; await new Promise(r => setTimeout(r, 600)); }
      await updateItem(e, x => { x.paidAt = was ? null : new Date().toISOString(); logChange(x, { paid: !was }); }, was ? `پرداخت ${e.title} برداشته شد` : `پرداخت ${e.title} ثبت شد`);
      if (!was) { const left = awaitingPayment().length; island('پرداخت ثبت شد', e.title, '', 'منتظر پرداخت', left ? `${fa(left)} جلسه` : 'همه تسویه شد'); }
      return;
    }
    if (act === 'restore') {
      const target = e.movedTo && store.get(e.movedTo);
      await updateItem(e, x => { x.status = 'planned'; x.reason = null; x.movedTo = null; logChange(x, { status: 'planned' }); });
      if (target) await store.remove(target);
      await render(false); renderSheet();
      return;
    }
    const pc = t.closest('[data-pickcat]'); if (pc) { pc.parentNode.querySelectorAll('.chip').forEach(c => c.classList.toggle('sel', c === pc)); s.cat = pc.dataset.pickcat; return; }
    if (act === 'save-item') {
      const start = toMin($('#fStart').value), rawEnd = toMin($('#fEnd').value);
      const end = e.source === 'money' && e.start === e.end && start === e.start && rawEnd === e.end ? rawEnd : Math.max(rawEnd, start + 5);
      await updateItem(e, x => { x.title = $('#fTitle').value.trim() || x.title; if (start !== x.start || end !== x.end) { delete x.untimed; delete x.estimated; } x.start = start; x.end = end; x.cat = s.cat || x.cat; x.note = $('#fNote').value.trim() || null; if ($('#fPrice')) x.price = toNum($('#fPrice').value); logChange(x, { edit: true }); });
      toast('ذخیره شد'); closeSheet(); return;
    }
    if (act === 'delete-item') {
      if (!confirm(`«${e.title}» کامل حذف شود؟ (برای لغو، از دکمه‌های لغو استفاده کن)`)) return;
      await store.remove(e); closeSheet(); await render(false);
      toast(`حذف شد: ${e.title}`, async () => { e.deleted = false; await store.put(e); render(false); });
      return;
    }
  }

  // template row editor
  if (s.kind === 'tpl') {
    const d = s.draft;
    const keep = () => { s.keep = { title: $('#fTitle').value, start: $('#fStart').value, end: $('#fEnd').value, head: $('#fHead')?.value }; };
    const restore = () => { if (!s.keep) return; $('#fTitle').value = s.keep.title; $('#fStart').value = s.keep.start; $('#fEnd').value = s.keep.end; if ($('#fHead') && s.keep.head != null) $('#fHead').value = s.keep.head; };
    const dd = t.closest('[data-days]'); if (dd) { keep(); d.days = dd.dataset.days === 'even' ? [...EVEN_DAYS] : [...ODD_DAYS]; renderSheet(); restore(); return; }
    const dt = t.closest('[data-dayt]'); if (dt) { keep(); const n = +dt.dataset.dayt; d.days = d.days.includes(n) ? d.days.filter(x => x !== n) : [...d.days, n]; renderSheet(); restore(); return; }
    const pc = t.closest('[data-pickcat]'); if (pc) { keep(); d.cat = pc.dataset.pickcat; renderSheet(); restore(); return; }
    const tg = t.closest('[data-tplgroup]'); if (tg) { keep(); d.groupId = tg.dataset.tplgroup; renderSheet(); restore(); return; }
    const un = t.closest('[data-until]');
    if (un && s.id) {
      const tpl = store.get(s.id), before = tpl.until;
      tpl.until = un.dataset.until || null; if (!tpl.until) delete tpl.until;
      await store.put(tpl); await applyTemplate(tpl); await render(false); keep(); renderSheet(); restore();
      toast(tpl.until ? `«${tpl.title}» بعد از ${jFull(tpl.until)} در برنامه نمی‌آید` : `«${tpl.title}» دوباره بی‌پایان شد`, async () => { tpl.until = before; await store.put(tpl); await applyTemplate(tpl); render(false); });
      return;
    }
    if (act === 'save-tpl') {
      if (!d.days.length) { toast('حداقل یک روز انتخاب کن'); return; }
      const g = d.cat === 'client' && d.groupId ? store.get(d.groupId) : null;
      const title = $('#fTitle').value.trim() || (g ? g.name : '');
      if (!title) { toast('عنوان را بنویس'); return; }
      const start = toMin($('#fStart').value), end = Math.max(toMin($('#fEnd').value), start + 15);
      const tpl = s.id ? store.get(s.id) : { id: uid(), kind: 'template', from: todayKey() };
      Object.assign(tpl, { days: [...d.days], start, end, title, cat: d.cat, groupId: d.cat === 'client' ? d.groupId : null, headcount: $('#fHead') ? toNum($('#fHead').value) : null });
      await store.put(tpl);
      if (s.id) await applyTemplate(tpl);
      openSheet('templates');
      await render(false);
      toast(`${title}، ${daysLabel(tpl.days)} ${fmtTime(start)}`);
      return;
    }
    if (act === 'delete-tpl') {
      const tpl = store.get(s.id);
      if (!confirm(`«${tpl.title}» از الگو حذف شود؟ جلسه‌های گذشته می‌مانند.`)) return;
      tpl.until = dayKey(addDays(new Date(), 0));
      await store.put(tpl);
      await applyTemplate(tpl);
      openSheet('templates'); await render(false);
      return;
    }
  }

  if (s.kind === 'group') {
    const pd = t.closest('[data-paid]');
    if (pd) { const x = store.get(pd.dataset.paid); x.paid = !x.paid; delete x.paidVia; delete x.paidAt; delete x.paidTx; delete x.byParts; await store.put(x); renderSheet(); await render(false); return; }
  }

  if (s.kind === 'groupEdit' && act === 'save-group') {
    const name = $('#fName').value.trim();
    if (!name) { toast('نام را بنویس'); return; }
    const members = $('#fMembers').value.split(/[,،]/).map(x => x.trim()).filter(Boolean);
    const g = s.id ? store.get(s.id) : { id: uid(), kind: 'group' };
    Object.assign(g, { name, members, place: $('#fPlace').value.trim() || null, invoiceName: $('#fInvName').value.trim() || null, phone: $('#fPhone').value.trim() || null, address: $('#fAddress').value.trim() || null });
    await store.put(g);
    if (!s.id) {
      const size = Math.max(1, toNum($('#fSize').value, 8)), doneBefore = Math.max(0, toNum($('#fDone').value, 0));
      // Starting mid-package: shrink the first package so numbering continues from where it is.
      await store.put({ id: uid(), kind: 'series', groupId: g.id, size, start: todayKey(), paid: $('#fPaid').checked, offset: doneBefore });
    }
    await render(false);
    if (s.back) { openSheet(s.back.kind, { ...s.back, draft: { ...s.back.draft, cat: 'client', groupId: g.id } }); return; }
    openSheet('group', { id: g.id });
    return;
  }
  if (s.kind === 'groupEdit' && act === 'archive-group') {
    const g = store.get(s.id);
    if (!confirm(`«${g.name}» بایگانی شود؟ سابقه‌اش می‌ماند.`)) return;
    g.archived = true; await store.put(g); closeSheet(); await render(false); return;
  }

  if (s.kind === 'seriesNew') {
    const pd = t.closest('[data-pickday]'); if (pd) { s.dayOff = +pd.dataset.pickday; pd.parentNode.querySelectorAll('.chip').forEach(c => c.classList.toggle('sel', c === pd)); return; }
    if (act === 'save-series') {
      const size = Math.max(1, toNum($('#fSize').value, 8));
      if (s.id) {
        const x = store.get(s.id);
        const start = parseJDate($('#fSStart').value);
        if (!start) { toast('تاریخ را مثل ۱۴۰۵/۷/۱۸ بنویسید'); return; }
        Object.assign(x, { size, start, paid: $('#fPaid').checked, offset: Math.min(size, Math.max(0, toNum($('#fOffset').value, 0))) });
        await store.put(x);
      } else await store.put({ id: uid(), kind: 'series', groupId: s.groupId, size, start: dayKey(addDays(new Date(), s.dayOff)), paid: $('#fPaid').checked });
      openSheet('group', { id: s.groupId }); await render(false); return;
    }
    if (act === 'delete-series') {
      const x = store.get(s.id);
      if (!confirm('این دوره حذف شود؟ جلسه‌ها می‌مانند و دوباره شماره‌گذاری می‌شوند.')) return;
      await store.remove(x); openSheet('group', { id: s.groupId }); await render(false); return;
    }
  }
});

document.addEventListener('submit', async ev => {
  const f = ev.target.dataset.form;
  if (!f) return;
  ev.preventDefault();
  if (f === 'typed') {
    const title = $('#typedIn').value.trim();
    if (title) addEntry({ title, cat: state.sheet.cat || 'personal' });
  }
});

document.addEventListener('change', ev => {
  if (ev.target.id === 'importFile' && ev.target.files[0]) importFile(ev.target.files[0]);
});
let rerank;
document.addEventListener('input', ev => {
  if (ev.target.id === 'fStart' && state.sheet?.kind === 'add' && ev.target.value) {
    clearTimeout(rerank);
    rerank = setTimeout(() => { const s = state.sheet; if (s?.kind !== 'add') return; s.start = toMin($('#fStart').value); s.end = $('#fEnd').dataset.auto ? null : toMin($('#fEnd').value); renderSheet(); }, 350);
  }
  if (ev.target.id === 'fEnd' && ev.target.dataset.auto && ev.target.value) { delete ev.target.dataset.auto; $('#autoHint')?.remove(); }
});
document.addEventListener('keydown', ev => { if (ev.key === 'Escape') closeSheet(); });
addEventListener('resize', movePill);

// Keep "now" honest: refresh every minute and when the app comes back.
setInterval(() => { if (!state.sheet && state.tab < 2) render(false); }, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && !state.sheet) render(false); });
// Remote changes arriving from sync redraw what is on screen.
let redraw;
store.onChange(() => { clearTimeout(redraw); redraw = setTimeout(() => { render(false); }, 150); clearTimeout(billTimer); billTimer = setTimeout(refreshBills, 3000); });
// Finished packages become bills for «حساب من»; checked again whenever the app comes back.
let billTimer;
document.addEventListener('visibilitychange', () => { if (!document.hidden) { clearTimeout(billTimer); billTimer = setTimeout(refreshBills, 3000); } });
sync.onMoney(() => { if (!state.sheet && state.tab === 0) render(false); });
sync.onChange(() => { const dot = document.querySelector('.sync-dot'); if (dot) dot.className = `sync-dot ${sync.state.status}`; if (state.sheet?.kind === 'settings') renderSheet(); });

// A new release takes over by itself: the app checks for one whenever it comes back, and reloads once
// it is installed (waiting while a sheet is open so nothing typed is lost).
function setupUpdates() {
  if (!('serviceWorker' in navigator)) return;
  let reloading = false;
  const swap = () => { if (reloading) return; if (!state.sheet) { reloading = true; location.reload(); } else setTimeout(swap, 4000); };
  if (navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', swap);
  navigator.serviceWorker.register('sw.js').then(reg => {
    const check = () => { if (navigator.onLine) reg.update().catch(() => {}); };
    addEventListener('online', check);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
    check();
  }).catch(() => {});
}

// ---------- boot ----------
(async function boot() {
  renderTabs();
  try { await store.load(); } catch { /* start empty */ }
  // One-time: cancel reasons written in the earlier colloquial wording take the refined one.
  const oldR = store.all('entry').filter(e => OLD_REASONS[e.reason]);
  for (const e of oldR) e.reason = OLD_REASONS[e.reason];
  if (oldR.length) await store.put(...oldR);
  await sync.init();
  await render();
  requestPersistence();
  // Bills are written after the first pull, so a payment answered in «حساب من» is seen first.
  sync.run().then(() => refreshBills());
  setupUpdates();
})();
