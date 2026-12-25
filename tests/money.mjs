// The day read from money, with made-up data: purchases placed during or after a session, gaps turned into
// suggestions, one accepted and learned. Run: python3 -m http.server 8767 (in the repo), then node tests/money.mjs
let chromium;
try { ({ chromium } = await import('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const URL = process.env.URL || 'http://localhost:8767/', SHOTS = process.env.SHOTS || '';
const T = '2026-01-01T00:00:00.000Z';
const d = new Date(), k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const at = (h, m) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m).toISOString();
const en = (id, s, e, title, cat) => ({ id, kind: 'entry', date: k, start: s, end: e, title, cat, status: 'planned', source: 'manual', history: [], createdAt: T, updatedAt: T });
const items = [en('e1', 450, 510, 'شیفت نمونه', 'shift'), en('e2', 540, 600, 'مراجع نمونه', 'client'), en('e3', 1080, 1140, 'کلاس نمونه', 'uni')];
const tx = (id, h, m, amount, cat, desc) => ({ id, ts: at(h, m), amount, dir: 'out', type: 'expense', cat, desc, cp: null });
const mirror = { cursor: null, tx: Object.fromEntries([
  tx('x0', 8, 30, 12000, 'food', 'صبحانه'), tx('x1', 8, 40, 320000, 'food', 'کافه نمونه'), tx('x2', 9, 20, 60000, 'food', 'آب'), tx('x3', 13, 10, 900000, 'car', 'پمپ بنزین نمونه'),
  tx('x4', 13, 22, 150000, 'car', 'کارواش نمونه'), tx('x5', 20, 30, 450000, 'food', ''), tx('x6', 11, 0, 99000, 'digital', 'اشتراک'),
  tx('x7', 22, 10, 80000, 'car', 'اسنپ'), { ...tx('x8', 23, 10, 50000, 'food', 'شام'), status: 'pending' },
].map(t => [t.id, t])) };
const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), errors = [], fails = [];
const check = (name, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) fails.push(`${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); };
for (const scheme of ['light', 'dark']) {
  const ctx = await b.newContext({ viewport: scheme === 'light' ? { width: 390, height: 844 } : { width: 1024, height: 1366 }, timezoneId: scheme === 'light' ? 'Asia/Tehran' : 'Europe/Berlin', deviceScaleFactor: SHOTS ? 2 : 1, colorScheme: scheme });
  await ctx.route('https://*.supabase.co/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: r.request().url().includes('eco_push') ? '0' : '[]' }));
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await p.goto(URL); await p.waitForTimeout(500);
  await p.evaluate(async ([its, mirror]) => new Promise(res => { const r = indexedDB.open('life-os', 2); r.onsuccess = () => { const tx = r.result.transaction(['items', 'kv'], 'readwrite'); for (const it of its) tx.objectStore('items').put(it); tx.objectStore('kv').put('AAAAA-BBBBB-CCCCC-DDDDD-EEEEE', 'syncKey'); tx.objectStore('kv').put(mirror, 'moneyMirror'); tx.oncomplete = res; }; }), [items, mirror]);
  await p.reload(); await p.waitForTimeout(900);
  if (SHOTS) { await p.evaluate(() => document.querySelector('.ghost')?.scrollIntoView({ block: 'start' })); await p.evaluate(() => scrollBy(0, -260)); await p.waitForTimeout(400); await p.screenshot({ path: `${SHOTS}/money_day_${scheme}.png` }); }
  {
    const r = await p.evaluate(async k => {
      const m = await import('./js/model.js'), { sync } = await import('./js/sync.js');
      const x = m.dayMoney(k, sync.moneyTx());
      return { rows: x.rows.map(r => `${r.id}:${r.near ? r.near.rel + ' ' + r.near.e.title : '-'}`), guesses: x.guesses.map(g => `${g.title}:${g.tx.map(t => t.id).join('+')}`) };
    }, k);
    check('placed', r.rows, ['x0:after شیفت نمونه', 'x1:after شیفت نمونه', 'x2:during مراجع نمونه', 'x3:-', 'x4:-', 'x5:-', 'x7:-']);
    check('gaps', r.guesses, ['صبحانه:x0','صبحانه:x1','سوخت:x3','کارواش:x4','خوراک:x5','رفت‌وآمد:x7']);
    check('no money shown', await p.evaluate(() => { const t = document.querySelector('#app').innerText; return /هزار|میلیون|تومان|غذا|کافه نمونه/.test(t.replace(/کافه نمونه/g, 'PLACE')) || document.querySelectorAll('.mrow').length > 0; }), false);
    check('guess rows', await p.$$eval('.ghost .title', xs => xs.map(x => x.textContent)), ['صبحانه؟','صبحانه؟','سوخت؟','کارواش؟','خوراک؟','رفت‌وآمد؟']);
    await p.click('[data-gyes="tx|x1"]'); await p.waitForTimeout(400);
    const probe = async () => p.evaluate(async k => {
      const m = await import('./js/model.js'), { sync } = await import('./js/sync.js'), { store } = await import('./js/store.js');
      const e = store.all('entry').find(e => e.source === 'money');
      const [yy, mm, dd] = k.split('-').map(Number), next = new Date(Date.UTC(yy, mm - 1, dd + 1)).toISOString().slice(0, 10);
      const base = sync.moneyTx().find(t => t.id === 'x1');
      const future = [
        { ...base, id: 'later-morning', ts: next + 'T08:40:00+03:30' },
        { ...base, id: 'later-night', ts: next + 'T22:40:00+03:30' },
      ];
      const learned = m.dayMoney(next, [...sync.moneyTx(), ...future]).guesses.map(g => [g.title, g.learned, g.end - g.start]);
      return { entry: e ? [e.id, e.title, e.start, e.end, m.minutesOf(e), e.fromTx] : null, learned, left: m.dayMoney(k, sync.moneyTx()).guesses.length };
    }, k);
    check('accepted point and context learning', await probe(), { entry: ['money_x1', 'صبحانه', 520, 520, 0, ['x1']], learned: [['صبحانه', true, 0], ['کافه', false, 0]], left: 5 });
    await p.click('#toast .undo'); await p.waitForTimeout(300);
    check('undo retracts feedback', await probe(), { entry: null, learned: [['کافه', false, 0], ['کافه', false, 0]], left: 6 });
  }
  await ctx.close();
}
await b.close();
const all = [...errors.map(e => `console: ${e}`), ...fails];
console.log(all.length ? `FAILED\n${all.join('\n')}` : 'all checks passed');
process.exit(all.length ? 1 : 0);
