export const ACTIVITY_HISTORY_KEY = 'fb_campaign_activity_history_v1';

export function loadActivityHistory(storage = typeof window !== 'undefined' ? window.localStorage : null) {
  try {
    const raw = storage?.getItem(ACTIVITY_HISTORY_KEY);
    const value = raw ? JSON.parse(raw) : [];
    return Array.isArray(value) ? value.filter((item) => item && typeof item === 'object').slice(0, 200) : [];
  } catch { return []; }
}

export function saveActivityHistory(records, storage = typeof window !== 'undefined' ? window.localStorage : null) {
  try {
    storage?.setItem(ACTIVITY_HISTORY_KEY, JSON.stringify(records.slice(0, 200)));
    return true;
  } catch { return false; }
}

export function addActivityHistory(record, storage) {
  const current = loadActivityHistory(storage);
  const next = [record, ...current.filter((item) => item.postId !== record.postId)];
  saveActivityHistory(next, storage);
  return next;
}

export function mergeActivityMetrics(records, posts) {
  const byId = new Map((posts || []).map((post) => [String(post.id), post]));
  return records.map((record) => {
    const post = byId.get(String(record.postId));
    if (!post) return record;
    return {
      ...record,
      actual: {
        reactions: post.reactions ?? 0,
        comments: post.comments ?? 0,
        shares: post.shares ?? 0,
        engagement: post.engagement ?? 0,
        reach: post.reach ?? null,
        views: post.views ?? null
      },
      actualUpdatedAt: new Date().toISOString(),
      permalink: post.permalink || record.permalink
    };
  });
}

