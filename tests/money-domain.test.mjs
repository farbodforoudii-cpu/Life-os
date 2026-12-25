// Focused pure domain regressions. IndexedDB writes are replaced only in this test process.
import test from 'node:test';
import assert from 'node:assert/strict';
import { db } from '../js/db.js';
import { store } from '../js/store.js';
import { dayMoney, moneyEntry, minutesOf, timeRange, usualMinutes, patternTips } from '../js/model.js';
db.putItems = async () => {};
db.set = async () => {};
const k = '2026-12-20';
const at = (date, time) => date + 'T' + time + ':00+03:30';
const tx = (id, time, cat, desc, extra = {}) => ({ id, ts: at(k, time), amount: 1000, dir: 'out', type: 'expense', cat, desc, status: 'ok', ...extra });
const en = (id, start, end, extra = {}) => ({ id, kind: 'entry', date: k, start, end, cat: 'shift', title: 'کلاس نمونه', status: 'planned', source: 'manual', ...extra });
const reset = () => store.remove(...store.everything().filter(e => !e.deleted));
test('half-open boundaries, estimated plans, transaction status, generic vendors, and independent observations', async () => {
  await reset();
  await store.put(en('class', 450, 510), en('estimated', 800, 900, { estimated: true }));
  const rows = [
    tx('end', '08:30', 'food', 'کافه نمونه'),
    tx('during', '08:29', 'food', 'آب'),
    tx('fuel', '13:10', 'car', 'پمپ بنزین نمونه'),
    tx('wash', '13:22', 'car', 'کارواش نمونه'),
    tx('mixed', '13:30', 'food', ''),
    tx('nap', '14:00', 'food', ''), // an estimated plan must not suppress a payment
    tx('generic', '22:30', 'car', 'اسنپ'),
    tx('unknown', '22:32', 'food', 'اسنپ'),
    tx('pending', '23:01', 'food', 'شام', { status: 'pending' }),
    tx('refund', '23:02', 'food', 'شام', { dir: 'in' }),
    tx('transfer', '23:03', 'food', 'شام', { type: 'transfer' }),
    tx('invalid', '23:04', 'food', '', { ts: 'bad' }),
  ];
  const result = dayMoney(k, [...rows, rows[0]]);
  assert.equal(result.rows.find(r => r.id === 'end').near.rel, 'after');
  assert.equal(result.rows.find(r => r.id === 'during').near.rel, 'during');
  assert.equal(result.rows.find(r => r.id === 'nap').near, null);
  assert.deepEqual(result.guesses.map(g => [g.tx[0].id, g.title]), [
    ['end','صبحانه'], ['fuel','سوخت'], ['wash','کارواش'], ['mixed','خوراک'], ['nap','خوراک'], ['generic','رفت‌وآمد'], ['unknown','خوراک'],
  ]);
  assert.ok(result.guesses.every(g => g.tx.length === 1 && g.end === g.start));
});
test('confirmed feedback is scoped by merchant, category, time band and prior date; undo retracts it', async () => {
  await reset();
  const original = tx('learn-original', '08:30', 'food', 'کافه نمونه'), start = dayMoney(k, [original]).guesses[0];
  const event = moneyEntry(k, start, 'صبحانه');
  assert.equal(moneyEntry(k, start).id, event.id);
  assert.equal(minutesOf(event), 0);
  assert.match(timeRange(event), /مدت ثبت نشده/);
  await store.put(event);
  const next = '2026-12-21';
  const after = [
    { ...original, id: 'later-morning', ts: at(next, '08:30') },
    { ...original, id: 'later-night', ts: at(next, '21:00') },
    { ...original, id: 'later-car', ts: at(next, '08:35'), cat: 'car' },
  ];
  const all = [original, ...after];
  assert.deepEqual(dayMoney(next, all).guesses.map(g => [g.title, g.learned]), [['صبحانه',true],['رفت‌وآمد',false],['کافه',false]]);
  assert.equal(dayMoney(k, all).guesses.length, 0);
  await store.remove(event);
  assert.deepEqual(dayMoney(next, all).guesses.map(g => [g.title, g.learned]), [['کافه',false],['رفت‌وآمد',false],['کافه',false]]);
  assert.equal(dayMoney(k, all).guesses.length, 1);
});
test('conflicting confirmed labels abstain and legacy global feedback cannot leak into late meal inference', async () => {
  await reset();
  const a = tx('cf-a','08:00','food','کافه نمونه'), b = tx('cf-b','08:15','food','کافه نمونه');
  const g = dayMoney(k,[a,b]).guesses;
  await store.put(moneyEntry(k,g[0],'صبحانه'),moneyEntry(k,g[1],'قهوه'), { id: 'moneyLearn', kind: 'prefs', byDesc: { 'کافه نمونه': 'صبحانه' } });
  const next = '2026-12-21', c = { ...a, id: 'cf-c', ts: at(next,'08:30') }, d = { ...a, id: 'cf-d', ts: at(next,'22:30') };
  assert.deepEqual(dayMoney(next,[a,b,c,d]).guesses.map(x => [x.title,x.learned]), [['کافه',false],['کافه',false]]);
});
test('Tehran midnight, even with a non-Iran device process timezone', async () => {
  await reset();
  const t = tx('midnight','00:01','food','شام',{ts:'2026-12-19T20:31:00Z'});
  assert.equal(dayMoney('2026-12-19',[t]).guesses.length, 0);
  assert.deepEqual(dayMoney(k,[t]).guesses.map(x => [x.start,x.end]), [[1,1]]);
});
test('point-time payment entries do not generate recurring duration templates', async () => {
  await reset();
  const dates = ['2026-12-06','2026-12-13','2026-12-20'];
  await store.put(...dates.map((date,i)=>en('old-money'+i,480,480,{date,source:'money',cat:'personal',title:'کافه نمونه',fromTx:['old'+i]})));
  assert.equal(patternTips(new Date('2026-12-21T12:00:00+03:30')).length,0);
  assert.ok(usualMinutes({title:'کافه نمونه',cat:'personal'})>0);
});
