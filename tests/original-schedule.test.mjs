import test from 'node:test';
import assert from 'node:assert/strict';
import { uploadVideoPhase } from '../api/_manual-video.mjs';
import { uploadOriginalVideo } from '../src/manual-upload.mjs';
import { refreshBaseline, includedInBaseline, inclusionMessage, BASE_KEY, ALIAS_KEY } from '../src/forecast-feed.mjs';
import { buildBaseline } from '../src/baseline-build.mjs';

const NOW = Date.UTC(2026, 11, 2, 4, 0, 0);
const nowS = Math.floor(NOW / 1000);

function graphStub() {
  const calls = [];
  const fetcher = async (url, opts) => {
    calls.push({ url, opts });
    if (url.includes('/me?')) return { ok: true, json: async () => ({ id: '123' }) };
    return { ok: true, json: async () => ({ success: true }) };
  };
  return { calls, fetcher };
}

async function finishForm(extra) {
  const original = globalThis.fetch;
  const { calls, fetcher } = graphStub();
  globalThis.fetch = fetcher; // resolvePageToken 用全域 fetch
  try {
    await uploadVideoPhase({ videoPhase: 'finish', session: '99', message: '文案', ...extra }, '123', 'PAGE_TOKEN', fetcher, NOW);
  } finally { globalThis.fetch = original; }
  return calls.find((c) => c.url.includes('/videos')).opts.body;
}

test('影片立即發布:published=true,不帶排程參數', async () => {
  const form = await finishForm({});
  assert.equal(form.get('published'), 'true');
  assert.equal(form.get('scheduled_publish_time'), null);
});

test('影片排程:published=false + scheduled_publish_time + SCHEDULED', async () => {
  const at = nowS + 3600;
  const form = await finishForm({ scheduledPublishTime: at });
  assert.equal(form.get('published'), 'false');
  assert.equal(form.get('scheduled_publish_time'), String(at));
  assert.equal(form.get('unpublished_content_type'), 'SCHEDULED');
  assert.equal(form.get('description'), '文案');
});

test('影片排程時間不到 10 分鐘或超過 30 天時,後端拒絕且不打 Facebook', async () => {
  for (const at of [nowS + 300, nowS + 31 * 86400, 1.5]) {
    const { calls, fetcher } = graphStub();
    await assert.rejects(uploadVideoPhase({ videoPhase: 'finish', session: '9', message: 'x', scheduledPublishTime: at }, '1', 't', fetcher, NOW));
    assert.equal(calls.length, 0);
  }
});

test('前端影片排程:finish 帶排程時間,回傳不給 watch 網址', async (t) => {
  const original = globalThis.FileReader;
  globalThis.FileReader = class { async readAsDataURL(b) { this.result = 'data:;base64,' + Buffer.from(await b.arrayBuffer()).toString('base64'); this.onload(); } };
  t.after(() => { if (original) globalThis.FileReader = original; else delete globalThis.FileReader; });
  const calls = [];
  const send = async (body) => {
    calls.push(body);
    if (body.videoPhase === 'start') return { session: '1', videoId: '77', start: '0', end: '2' };
    if (body.videoPhase === 'transfer') return { start: '2', end: '2' };
    return { success: true };
  };
  const at = nowS + 3600;
  const r = await uploadOriginalVideo(new Blob(['ab']), '文', send, () => {}, at, () => NOW);
  assert.equal(calls.at(-1).scheduledPublishTime, at);
  assert.equal(r.scheduled, true);
  assert.equal(r.permalink, '');
});

test('前端影片排程:傳完時已不到 10 分鐘就不送 finish', async (t) => {
  const original = globalThis.FileReader;
  globalThis.FileReader = class { async readAsDataURL(b) { this.result = 'data:;base64,' + Buffer.from(await b.arrayBuffer()).toString('base64'); this.onload(); } };
  t.after(() => { if (original) globalThis.FileReader = original; else delete globalThis.FileReader; });
  const calls = [];
  const send = async (body) => {
    calls.push(body.videoPhase);
    if (body.videoPhase === 'start') return { session: '1', videoId: '77', start: '0', end: '2' };
    return { start: '2', end: '2' };
  };
  await assert.rejects(uploadOriginalVideo(new Blob(['ab']), '文', send, () => {}, nowS + 300, () => NOW), /不到 10 分鐘/);
  assert.ok(!calls.includes('finish'));
});

test('基準表的活動帶貼文編號,活動歷程可以對出哪幾則被納入', () => {
  const msg = '【留言送好禮】\n活動時間:2026/11/01-2026/11/10\n活動獎勵:鑽石 x100\n參加方式:在本貼文留言即可';
  const posts = [
    { id: '1_100', message: msg, createdTime: '2026-11-01T00:00:00+0000', comments: 50 },
    { id: '1_200', message: '今天天氣很好', createdTime: '2026-11-02T00:00:00+0000', comments: 3 }
  ];
  const baseline = buildBaseline(posts);
  assert.deepEqual(baseline.activities.map((a) => a.id), ['1_100']);
  const count = includedInBaseline([{ postId: '1_100' }, { postId: '1_200' }, { postId: '777' }], baseline);
  assert.deepEqual(count, { included: 1, total: 3 });
  const text = inclusionMessage(count, baseline);
  assert.match(text, /^成效已更新並納入未來預估的參考依據。/);
  assert.match(text, /3 則中有 1 則列入參考/);
});

test('重算基準:沿用使用者補的品類對照,存進預估面板讀的同一個位置', async () => {
  const map = new Map([[ALIAS_KEY, JSON.stringify([{ from: '新道具', to: '王牌角色' }])]]);
  const storage = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) };
  let sent;
  const fetcher = async (url, opts) => { sent = { url, opts }; return { ok: true, json: async () => ({ baseline: { activities: [], generatedAt: '2026-12-02' } }) }; };
  await refreshBaseline(' pw ', fetcher, storage);
  assert.equal(sent.url, '/api/baseline');
  assert.equal(sent.opts.headers['x-access-code'], 'pw');
  assert.deepEqual(JSON.parse(sent.opts.body).aliases, [{ from: '新道具', to: '王牌角色' }]);
  assert.equal(JSON.parse(map.get(BASE_KEY)).generatedAt, '2026-12-02');
});

test('重算基準失敗時丟錯,不寫入基準', async () => {
  const map = new Map();
  const storage = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) };
  const fetcher = async () => ({ ok: false, status: 502, json: async () => ({ error: 'Facebook 回應超時' }) });
  await assert.rejects(refreshBaseline('', fetcher, storage), /超時/);
  assert.equal(map.has(BASE_KEY), false);
});
