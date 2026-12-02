import React, { useEffect, useState } from 'react';
import { loadActivityHistory, mergeActivityMetrics, saveActivityHistory } from './activity-history.mjs';
import { refreshBaseline, includedInBaseline, inclusionMessage } from './forecast-feed.mjs';

const fmt = (value) => value == null || value === '' ? '—' : new Intl.NumberFormat('zh-TW').format(value);
const dateText = (value) => value ? new Date(value).toLocaleString('zh-TW') : '—';

export default function ActivityHistory({ onBack, accessCode = '' }) {
  const [records, setRecords] = useState(() => loadActivityHistory());
  const [state, setState] = useState('idle');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [code, setCode] = useState('');

  useEffect(() => { setRecords(loadActivityHistory()); }, []);

  async function refresh() {
    setState('loading'); setError(''); setNotice('');
    const pass = (code || accessCode).trim();
    try {
      const response = await fetch('/api/page-insights?limit=100&insights=1', {
        credentials: 'same-origin',
        headers: pass ? { 'x-access-code': pass } : {}
      });
      const json = await response.json().catch(() => null);
      if (!response.ok) throw Error(json?.error || `更新失敗（${response.status}）。`);
      const next = mergeActivityMetrics(loadActivityHistory(), json.posts || []);
      saveActivityHistory(next); setRecords(next);
    } catch (e) { setError(e.message || '更新失敗。'); setState('done'); return; }
    // 實際成效寫好後,用粉專最新貼文重算預估基準;重算成功才說「已納入」。
    try {
      const baseline = await refreshBaseline(pass);
      setNotice(inclusionMessage(includedInBaseline(loadActivityHistory(), baseline), baseline));
    } catch (e) {
      setError('實際成效已更新，但預估基準沒有重算成功，這次還沒納入未來預估：' + (e.message || '請再按一次。'));
    }
    setState('done');
  }

  function remove(postId) {
    const next = records.filter((item) => item.postId !== postId);
    saveActivityHistory(next); setRecords(next);
  }

  return <>
    <header><div className="brand"><span className="brand-icon">✳</span><span>好感製作所<small>SOCIAL STUDIO</small></span></div>
      <button className="history-back" onClick={onBack}>← 返回製作工具</button></header>
    <main className="history-page activity-history-page">
      <div className="eyebrow">SOCIAL STUDIO / ACTIVITY HISTORY</div>
      <h1>活動歷程<span>。</span></h1>
      <p>這裡記錄從小工具送出的貼文，以及發布前的預估和 Facebook 回傳的實際互動成效。</p>
      <div className="activity-actions"><button className="secondary" onClick={refresh} disabled={state === 'loading'}>{state === 'loading' ? '更新中（約半分鐘）…' : '↻ 更新實際成效'}</button>{!accessCode && <input className="activity-code" type="password" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} placeholder="使用密碼（需要時填寫）" />}<span className="muted">資料保存在這台瀏覽器；實際數字來自粉專貼文。</span></div>
      {notice && <p className="activity-included" role="status">✓ {notice}</p>}
      {error && <p className="forecast-warn">{error}</p>}
      {!records.length && <section className="activity-empty">尚未有透過這個小工具發布的紀錄。成功發布後會自動出現在這裡。</section>}
      <div className="activity-list">{records.map((record) => <article className="activity-entry" key={record.postId}>
        <div className="activity-entry-head"><div><time>{dateText(record.createdAt)}</time><h2>{record.name || '未命名活動'}</h2></div><span className={record.scheduled ? 'activity-badge scheduled' : 'activity-badge'}>{record.scheduled ? '排程發布' : '立刻發布'}</span></div>
        <p className="activity-copy">{record.message || '（沒有文字）'}</p>
        <div className="activity-grid"><div><strong>預估留言</strong><span>{fmt(record.estimate?.expected)}（{fmt(record.estimate?.low)}–{fmt(record.estimate?.high)}）</span></div><div><strong>實際互動</strong><span>{record.actual ? `${fmt(record.actual.engagement)}（留言 ${fmt(record.actual.comments)}）` : '尚未更新'}</span></div><div><strong>發布時間</strong><span>{record.scheduledAt ? dateText(record.scheduledAt) : dateText(record.createdAt)}</span></div><div><strong>最後更新</strong><span>{dateText(record.actualUpdatedAt)}</span></div></div>
        <div className="activity-footer">{record.permalink && <a href={record.permalink} target="_blank" rel="noreferrer">查看 Facebook 貼文 ↗</a>}<button className="link-btn" onClick={() => remove(record.postId)}>移除這筆本機紀錄</button></div>
      </article>)}</div>
    </main>
  </>;
}

