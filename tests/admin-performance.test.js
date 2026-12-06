import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizePerformance } from '../src/performance.js';

test('performance uses the Brasília day and counts quantities across historical item names', () => {
  const order = (createdAt, total, qty, productName) => ({ createdAt, total, items: [{ productId: 'prato', productName, qty }] });
  const now = new Date('2026-12-03T02:00:00Z');
  const orders = [
    order('2026-11-26T02:59:59Z', 50, 30, 'Fora do período'),
    order('2026-11-26T03:00:00Z', 20.10, 2, 'Nome antigo'),
    order('2026-12-02T23:00:00Z', 15.45, 3, 'Nome novo'),
    order('2026-12-03T03:00:00Z', 40, 20, 'Dia seguinte'),
    { ...order('2026-12-02T12:00:00Z', 99, 9, 'Cancelado'), status: 'cancelado' }
  ];
  const report = summarizePerformance(orders, 7, now);
  assert.equal(report.orderCount, 2);
  assert.equal(report.total, 35.55);
  assert.equal(report.average, 17.775);
  assert.deepEqual(report.trend.map(bucket => bucket.orders), [1, 0, 0, 0, 0, 0, 1]);
  assert.equal(report.popular[0].units, 5);
  assert.equal(report.popular[0].name, 'Nome novo');
  assert.equal(summarizePerformance([], 90, now).trend.length, 13);
});
