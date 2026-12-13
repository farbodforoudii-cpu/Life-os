import test from 'node:test';
import assert from 'node:assert/strict';
import { applyGordan } from '../js/model.js';

test('automatic monthly amount follows corrections and withdrawal without repeat writes', () => {
  const g = { paid: {} }, month = '1405-10';
  const apply = amount => applyGordan(g, [{ month, amount }]);
  assert.equal(apply(3000), true);
  assert.equal(apply(3000), false);
  assert.equal(apply(5000), true);
  assert.equal(g.paid[month], 5000);
  assert.equal(apply(0), true);
  assert.equal(g.paid[month], undefined);
  assert.equal(apply(0), false);
});

test('manual, unmarked and invalid updates are protected', () => {
  const month = '1405-10';
  for (const autoPaid of [undefined, {}, { [month]: 4000 }]) {
    const g = { paid: { [month]: 2000 }, autoPaid };
    for (const amount of [0, 5000, NaN, -5]) assert.equal(applyGordan(g, [{ month, amount }]), false);
    assert.equal(g.paid[month], 2000);
  }
});
