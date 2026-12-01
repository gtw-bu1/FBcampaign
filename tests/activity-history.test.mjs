import test from 'node:test';
import assert from 'node:assert/strict';
import { addActivityHistory, loadActivityHistory, mergeActivityMetrics, saveActivityHistory } from '../src/activity-history.mjs';

function storage() {
  const map = new Map();
  return { getItem: (k) => map.get(k) || null, setItem: (k, v) => map.set(k, v) };
}

test('活動歷程會保存發布紀錄並以同一貼文編號去重', () => {
  const s = storage();
  addActivityHistory({ postId: '1', message: '舊' }, s);
  addActivityHistory({ postId: '1', message: '新' }, s);
  assert.deepEqual(loadActivityHistory(s).map((x) => x.message), ['新']);
});

test('活動歷程可把 Facebook 實際成效合併回紀錄', () => {
  const s = storage();
  saveActivityHistory([{ postId: '1', estimate: { expected: 20 } }, { postId: '2' }], s);
  const next = mergeActivityMetrics(loadActivityHistory(s), [{ id: '1', reactions: 3, comments: 4, shares: 2, engagement: 9, reach: 100, views: 120 }]);
  assert.equal(next[0].actual.engagement, 9);
  assert.equal(next[0].actual.reach, 100);
  assert.equal(next[1].actual, undefined);
});

