import test from 'node:test';
import assert from 'node:assert/strict';
import { createRateLimiter } from '../rate-limit.js';
import { canAddComparison, createComparisonList } from '../public/comparison-list.js';

test('Скользящее окно принимает M запросов, отклоняет M+1 и освобождает место на границе', () => {
  let now = 0;
  const limiter = createRateLimiter(2, 10, () => now);
  assert.equal(limiter.allow('a').allowed, true);
  now = 1000;
  assert.equal(limiter.allow('a').allowed, true);
  assert.deepEqual(limiter.allow('a'), { allowed: false, retry_after: 9 });
  assert.equal(limiter.allow('b').allowed, true);
  now = 9999;
  assert.deepEqual(limiter.allow('a'), { allowed: false, retry_after: 1 });
  now = 10000;
  assert.equal(limiter.allow('a').allowed, true);
  assert.equal(limiter.allow('a').allowed, false);
  now = 30000;
  assert.equal(limiter.allow('a').allowed, true);
});

test('Сравнение сохраняет порядок и переживает попытку добавить шестую игру', () => {
  const list = createComparisonList();
  for (const id of [4, 2, 1, 5, 3]) list.add(id);
  assert.deepEqual(list.add(4), [4, 2, 1, 5, 3]);
  assert.throws(() => list.add(6), { code: 'COMPARISON_LIMIT' });
  assert.deepEqual(list.list(), [4, 2, 1, 5, 3]);
  assert.deepEqual(list.toggle(2), [4, 1, 5, 3]);
  list.remove(4);
  assert.deepEqual(list.toggle(2), [1, 5, 3, 2]);
  assert.equal(canAddComparison([4, 2, 1, 5, 3], 6), false);
  assert.equal(canAddComparison([4, 2, 1, 5, 3], 4), true);
});
