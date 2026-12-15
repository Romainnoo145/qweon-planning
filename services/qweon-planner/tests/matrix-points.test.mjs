import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MatrixPoints } from '../src/matrix-points.ts';
import { roadMatrix } from '../src/providers.ts';
import { assertLimits } from '../src/optimizer.ts';

test('matrix reuses coordinates at six decimals, never order identifiers', () => {
  const points = new MatrixPoints();
  assert.equal(points.index([3.25, 50.92]), 0);
  assert.equal(points.index([3.25000001, 50.92000001]), 0);
  assert.equal(points.index([3.25001, 50.92]), 1);
  assert.deepEqual(points.points, [[3.25, 50.92], [3.25001, 50.92]]);
});

test('one location has a local zero matrix', async () => {
  const result = await roadMatrix([{lng: 3.25, lat: 50.92}], { fetchFn: () => assert.fail('no provider call') });
  assert.deepEqual(result, {durations: [[0]], distances: [[0]]});
});

test('60/6 and 100/10 fit, 101/10 and 100/11 fail', () => {
  assert.doesNotThrow(() => assertLimits(60, 6));
  assert.doesNotThrow(() => assertLimits(100, 10));
  assert.throws(() => assertLimits(101, 10), e => e.code === 'LIMIT_ORDERS');
  assert.throws(() => assertLimits(100, 11), e => e.code === 'LIMIT_VANS');
});
