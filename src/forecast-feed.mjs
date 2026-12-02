// 活動歷程 → 預估基準。
//
// 2026-12-02 使用者:「活動歷程中的所有貼文成效都會是未來預估的參考材料,
// 按下『更新實際成效』時,同步顯示『成效已更新並納入未來預估的參考依據』」。
//
// 預估面板(EstimatePanel)只看存在瀏覽器裡的基準表(BASE_KEY)。原本「更新實際成效」
// 只把數字寫進活動歷程,基準表沒動,那句提示會是假的。所以按鈕要同時重算基準表,
// 並且只把真的出現在新基準表裡的貼文算成「已納入」。
import { browserStorage } from './saved-style.mjs';

export const BASE_KEY = 'fb_campaign_baseline_v1';
export const ALIAS_KEY = 'fb_campaign_aliases_v1';

export function readStored(key, storage = browserStorage()) {
  try {
    const raw = storage?.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}
export function writeStored(key, value, storage = browserStorage()) {
  try { storage?.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}

// 活動歷程裡哪些貼文真的進了基準表(用貼文編號比對)。
export function includedInBaseline(records, baseline) {
  const ids = new Set((baseline?.activities || []).map((a) => String(a.id || '')).filter(Boolean));
  const included = records.filter((r) => ids.has(String(r.postId || '')));
  return { included: included.length, total: records.length };
}

export function inclusionMessage({ included, total }, baseline) {
  const head = '成效已更新並納入未來預估的參考依據。';
  const base = `預估基準已用粉專最新數字重算（${baseline.activities.length} 則活動）`;
  if (!total) return head + base + '。';
  const rest = total - included;
  return head + base + `，活動歷程 ${total} 則中有 ${included} 則列入參考`
    + (rest ? `；另外 ${rest} 則沒列入，可能是還沒公開（排程中）、文案沒被判讀成有獎勵的互動活動，或已超過 24 個月。` : '。');
}

// 跟預估面板的「更新基準資料」打同一支 API、存同一個位置,品類對照沿用使用者補過的。
export async function refreshBaseline(accessCode = '', fetcher = fetch, storage = browserStorage()) {
  const aliases = readStored(ALIAS_KEY, storage) || [];
  const response = await fetcher('/api/baseline', {
    method: 'POST', credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(accessCode.trim() ? { 'x-access-code': accessCode.trim() } : {}) },
    body: JSON.stringify({ months: 24, aliases })
  });
  const json = await response.json().catch(() => null);
  if (!response.ok || !json?.baseline) throw Error(json?.error || `重算失敗（${response.status}）。`);
  if (!writeStored(BASE_KEY, json.baseline, storage)) throw Error('這台瀏覽器無法儲存新的預估基準。');
  return json.baseline;
}
