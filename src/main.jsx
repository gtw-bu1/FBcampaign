import OriginalMedia from './OriginalMedia.jsx';
import { makeFeedPayload } from './feed-payload.mjs';
import React,{useState,useRef,useEffect} from 'react';
import{createRoot}from'react-dom/client';
import{initial,parseStyle,replaceOpening,validateActivity,ALWAYS_HASHTAG,OPTIONAL_HASHTAGS,VISUAL_MOODS,composeHashtags}from'./core.mjs';
import{browserStorage,loadSavedStyle,saveStyle}from'./saved-style.mjs';
import EstimatePanel from './EstimatePanel.jsx';
import{releases}from'./changelog.mjs';
import ActivityHistory from './ActivityHistory.jsx';
import { addActivityHistory } from './activity-history.mjs';
const saved=loadSavedStyle(browserStorage());
import{renderGeneratedPoster}from'./canvas.mjs';
import{renderSocialPoster}from'./social-poster.mjs';
import{normalizePosterDesign}from'./poster-design.mjs';
import{inputBounds,defaultInputValue,toUnixSeconds,validateScheduleInput}from'./schedule.mjs';
import './style.css';
// 通知裡的網址要能直接點。2026-11-25:發布成功的網址以純文字顯示,使用者複製不全、
// 點不開,以為沒發布成功(實際上發出去了),又按了一次造成重複貼文。
function NoticeText({ text }) {
  const m = /https:\/\/\S+/.exec(String(text || ''));
  if (!m) return <>{text}</>;
  return <>{text.slice(0, m.index)}<a href={m[0]} target="_blank" rel="noreferrer">{m[0]}</a>{text.slice(m.index + m[0].length)}</>;
}

// 粉專上實際的排程佇列。
// 2026-11-25:使用者排了一則、工具回「已排程」,但 FB 商務管理平台的「規劃工具」
// 不顯示用 API 建的排程貼文,她以為失敗,改成手動發 → 同一個活動發了三次。
// 所以排程狀態要在這個工具自己的畫面上看得到,不要把人推去 FB 的介面確認。
function ScheduleQueue({ accessCode, reloadKey }) {
  const [state, setState] = useState({ phase: 'idle', posts: [], error: '' });

  async function load() {
    setState((s) => ({ ...s, phase: 'loading', error: '' }));
    try {
      const response = await fetch('/api/scheduled-posts', {
        credentials: 'same-origin',
        headers: { ...(accessCode?.trim() ? { 'x-access-code': accessCode.trim() } : {}) }
      });
      const json = await response.json().catch(() => null);
      if (!response.ok) throw Error(json?.error || `讀取失敗（${response.status}）。`);
      setState({ phase: 'done', posts: json.posts || [], error: '' });
    } catch (e) {
      setState({ phase: 'done', posts: [], error: e?.message || '讀取失敗。' });
    }
  }

  useEffect(() => { if (reloadKey) load(); }, [reloadKey]);

  // 只能取消「還沒公開」的排程貼文,後端會再確認一次 is_published。
  async function cancel(post) {
    if (!window.confirm(`確定要取消這則排程嗎？\n\n${post.atText}\n${(post.message || '').slice(0, 60)}\n\n取消後就不會發布了，無法復原。`)) return;
    setState((s) => ({ ...s, phase: 'loading', error: '' }));
    try {
      const response = await fetch('/api/scheduled-posts?id=' + encodeURIComponent(post.id), {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: { ...(accessCode?.trim() ? { 'x-access-code': accessCode.trim() } : {}) }
      });
      const json = await response.json().catch(() => null);
      if (!response.ok) throw Error(json?.error || `取消失敗（${response.status}）。`);
    } catch (e) {
      setState((s) => ({ ...s, phase: 'done', error: e?.message || '取消失敗。' }));
      return;
    }
    load();
  }

  return <div className="queue">
    <div className="queue-head">
      <strong>粉專上的排程佇列</strong>
      <button className="link-btn" onClick={load} disabled={state.phase === 'loading'}>
        {state.phase === 'loading' ? '讀取中…' : '↻ 向 Facebook 查詢'}
      </button>
    </div>
    {state.error && <p className="forecast-warn">{state.error}</p>}
    {state.phase === 'done' && !state.error && state.posts.length === 0 &&
      <p className="muted">Facebook 上目前沒有等待發布的排程貼文。</p>}
    {state.posts.map((p) => <div className="queue-row" key={p.id}>
      {p.picture ? <img src={p.picture} alt=""/> : <div className="queue-noimg">無圖</div>}
      <div>
        <div className="queue-at">{p.atText || '(沒有排程時間)'}{p.overdue && ' ⚠ 時間已過但還沒發出'}</div>
        <div className="queue-text">{(p.message || '(無文字)').replace(/\s+/g, ' ').slice(0, 90)}</div>
        <button className="link-btn" disabled={state.phase === 'loading'} onClick={() => cancel(p)}>取消這則排程</button>
      </div>
    </div>)}
    {state.phase === 'done' && !state.error && state.posts.length > 0 &&
      <p className="muted">這是直接向 Facebook 查到的結果。要改時間或取消，請到粉絲專頁的「專業主控板 → 排程貼文」。</p>}
  </div>;
}
async function makeAssetReference(asset){
 const image=await new Promise((resolve,reject)=>{const im=new Image();im.onload=()=>resolve(im);im.onerror=()=>reject(Error('素材無法讀取，請重新上傳。'));im.src=asset.url;});
 const scan=document.createElement('canvas');scan.width=768;scan.height=768;const scanCtx=scan.getContext('2d',{willReadFrequently:true});
 const initialScale=Math.min(768/image.width,768/image.height);const drawWidth=image.width*initialScale,drawHeight=image.height*initialScale;scanCtx.drawImage(image,(768-drawWidth)/2,(768-drawHeight)/2,drawWidth,drawHeight);
 let left=0,top=0,right=768,bottom=768;
 if(asset.file?.type==='image/png'||asset.file?.type==='image/webp'){
  const pixels=scanCtx.getImageData(0,0,768,768).data;let minX=768,minY=768,maxX=-1,maxY=-1;
  for(let y=0;y<768;y++)for(let x=0;x<768;x++)if(pixels[(y*768+x)*4+3]>24){minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);}
  if(maxX>=minX&&maxY>=minY){left=Math.max(0,minX-12);top=Math.max(0,minY-12);right=Math.min(768,maxX+13);bottom=Math.min(768,maxY+13);}
 }
 const canvas=document.createElement('canvas');canvas.width=768;canvas.height=768;const ctx=canvas.getContext('2d');ctx.fillStyle='#f5f1e9';ctx.fillRect(0,0,768,768);
 const scale=Math.min(730/(right-left),730/(bottom-top));ctx.drawImage(scan,left,top,right-left,bottom-top,(768-(right-left)*scale)/2,(768-(bottom-top)*scale)/2,(right-left)*scale,(bottom-top)*scale);
 let dataUrl=canvas.toDataURL('image/jpeg',.78);if(dataUrl.length>500000)dataUrl=canvas.toDataURL('image/jpeg',.48);if(dataUrl.length>500000)throw Error('角色參考圖過大，請換較小的素材。');return{role:asset.role,label:asset.label,dataUrl};
}
function HistoryPage({onBack}){return <><header><div className="brand"><span className="brand-icon">✳</span><span>好感製作所<small>SOCIAL STUDIO</small></span></div><button className="history-back" onClick={onBack}>← 返回製作工具</button></header><main className="history-page"><div className="eyebrow">SOCIAL STUDIO / RELEASE HISTORY</div><h1>版本更新歷程<span>。</span></h1><p>從 2026／10／12 初版開始，依 GitHub 更新紀錄整理。10／29 前的舊更新按日期彙整。</p><div className="history-list">{releases.map(release=><section className="history-entry" key={release.version}><div><time>{release.date.replaceAll('-','／')}</time><h2>{release.version.startsWith('1.')?`v${release.version}`:release.version}</h2></div><ul>{release.items.map(item=><li key={item}>{item}</li>)}</ul></section>)}</div></main></>;}
function App(){
 const [page,setPage]=useState('studio'),[posterDesign,setPosterDesign]=useState(normalizePosterDesign()),[regenMoods,setRegenMoods]=useState(saved.style.visualMoods||['夢幻光影']),[a,setA]=useState(initial),[style,setStyle]=useState(saved.style),[assets,setAssets]=useState([]),[size,setSize]=useState('1200x1200'),[copy,setCopy]=useState(''),[tab,setTab]=useState('image'),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[ready,setReady]=useState(false),[err,setErr]=useState(''),[concept,setConcept]=useState(''),[references,setReferences]=useState([]),[example,setExample]=useState(saved.example),[drafts,setDrafts]=useState([]),[generatedKey,setGeneratedKey]=useState(''),[accessCode,setAccessCode]=useState(''),[remembered,setRemembered]=useState(false),[posters,setPosters]=useState({}),[previousPosters,setPreviousPosters]=useState({}),[editNotes,setEditNotes]=useState(''),[generationIndex,setGenerationIndex]=useState(saved.generationIndex),[recentOpenings,setRecentOpenings]=useState(saved.recentOpenings),[scheduleAt,setScheduleAt]=useState(''),[queueKey,setQueueKey]=useState(0),[estimateSnapshot,setEstimateSnapshot]=useState(null);
 const [extraPhotos, setExtraPhotos] = useState([]);
 const canvas=useRef(),version=useRef(0),assetRef=useRef([]),referenceRef=useRef([]),uploadLock=useRef(false);const key=JSON.stringify([a,style,example,assets.map(x=>[x.id,x.label,x.role])]),posterDataUrl=posters[size]||'',previousPoster=previousPosters[size]||'';
 useEffect(()=>{if(!saveStyle(browserStorage(),style,example,generationIndex,recentOpenings))setNotice('瀏覽器無法保存文案，請用「匯出規則範本」備份。');},[style,example,generationIndex,recentOpenings]);useEffect(()=>{assetRef.current=assets;},[assets]);useEffect(()=>{referenceRef.current=references;},[references]);useEffect(()=>()=>{assetRef.current.forEach(x=>URL.revokeObjectURL(x.url));referenceRef.current.forEach(x=>URL.revokeObjectURL(x.url));},[]);
 useEffect(()=>{fetch('/api/generate',{credentials:'same-origin'}).then(r=>r.json()).then(x=>setRemembered(!!x.remembered)).catch(()=>{});},[]);
 useEffect(()=>{let cancelled=false;const id=++version.current;setReady(false);setErr('');const temp=document.createElement('canvas');(posterDataUrl?renderGeneratedPoster(temp,size,posterDataUrl):renderSocialPoster(temp,a,assets,style,size,'',posterDesign[size])).then(()=>{if(cancelled||id!==version.current)return;const target=canvas.current;if(target){target.width=temp.width;target.height=temp.height;target.getContext('2d').drawImage(temp,0,0);setReady(true);}}).catch(e=>{if(!cancelled)setErr(e.message);});return()=>{cancelled=true;};},[a,assets,style,size,tab,posterDataUrl,page,posterDesign]);
 function update(k,v){setA(x=>({...x,[k]:v}));}
 async function upload(files,ref=false){if(uploadLock.current)return;uploadLock.current=true;const added=[];let failures=[];try{for(const f of Array.from(files)){if((ref?references.length:assets.length)+added.length>=8){failures.push('最多上傳 8 張圖片');break;}if(!['image/png','image/jpeg','image/webp'].includes(f.type)||f.size>10*1024*1024){failures.push(`${f.name}：僅接受 10 MB 內 PNG/JPG/WebP`);continue;}const url=URL.createObjectURL(f);try{const im=await new Promise((r,j)=>{let i=new Image();i.onload=()=>r(i);i.onerror=j;i.src=url;});if(im.width*im.height>24000000)throw Error();added.push({id:crypto.randomUUID(),file:f,url,label:f.name.replace(/\.[^.]+$/,'' ).slice(0,24),role:'獎勵 ICON'});}catch{URL.revokeObjectURL(url);failures.push(`${f.name}：無法讀取或超過 2400 萬像素`);}}if(ref)setReferences(x=>[...x,...added]);else setAssets(x=>[...x,...added]);setNotice(failures.join('；')||`已加入 ${added.length} 張${ref?'參考圖':'原廠素材'}。`);}finally{uploadLock.current=false;}}
 function remove(id,ref=false){const list=ref?references:assets;URL.revokeObjectURL(list.find(x=>x.id===id).url);(ref?setReferences:setAssets)(list.filter(x=>x.id!==id));}


 function apiStyle(){return {...style,visualMood:(style.visualMoods?.length?style.visualMoods:[style.visualMood]).join('、'),hashtags:composeHashtags(style),examples:style.examples.slice(0,3)};}
 async function callAi(extra){const response=await fetch('/api/generate',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json',...(accessCode.trim()?{'x-access-code':accessCode.trim()}:{})},body:JSON.stringify({activity:a,style:apiStyle(),size,...extra})});const result=await response.json().catch(()=>null);if(!response.ok){if(response.status===401){setRemembered(false);setAccessCode('');}throw Error(result?.error||`AI 服務暫時無法使用（${response.status}）。`);}setRemembered(true);setAccessCode('');return result;}
 async function assetRefs(){const selected=[...assets].sort((x,y)=>(x.role==='角色'?0:x.role==='獎勵 ICON'?1:x.role==='道具'?2:3)-(y.role==='角色'?0:y.role==='獎勵 ICON'?1:y.role==='道具'?2:3)).slice(0,3);return Promise.all(selected.map(makeAssetReference));}
 async function referenceFor(targetSize){const temp=document.createElement('canvas');await renderSocialPoster(temp,a,assets,style,targetSize,'',posterDesign[targetSize]);let dataUrl=temp.toDataURL('image/jpeg',.72);if(dataUrl.length>2800000)dataUrl=temp.toDataURL('image/jpeg',.45);if(dataUrl.length>2800000)throw Error('海報參考圖過大，請減少素材後重試。');return dataUrl;}
 const generationCheckpoint = useRef(null);
 async function generate(){
   const problem = validateActivity(a);
   if (problem) { setNotice(problem); return; }
   if (!accessCode.trim() && !remembered) { setNotice('請先輸入使用密碼。'); return; }
   let run = generationCheckpoint.current;
   if (!run || run.key !== key) {
     run = {key, sizes:[size, size === '1200x1200' ? '1200x628' : '1200x1200'], images:{}, completed:{}};
     generationCheckpoint.current = run;
   }
   let stage = '活動文案';
   setBusy(true);
   try {
     if (!run.idea) {
       setNotice('正在生成活動文案…');
       run.idea = await callAi({action:'prepare-copy'});
       setCopy(run.idea.copy);
       setConcept(run.idea.concept);
       setPosterDesign(normalizePosterDesign(run.idea.posterDesign));
       setDrafts([]); setPreviousPosters({}); setPosters({});
     }
     const references = await assetRefs();
     const character = references.find(ref => ref.role === '角色');
     for (const target of run.sizes) {
       if (run.completed[target]) continue;
       if (!run.images[target]) {
         stage = target + ' 海報生成';
         setNotice('文案已保留，正在生成 ' + target + ' 海報…');
         const image = await callAi({action:'render-size', size:target, posterMode:'full-ai', referencePoster:await referenceFor(target), visualDirection:run.idea.concept, assetReferences:references, outfitLock:!!character});
         if (!image.posterDataUrl) throw Error('圖片回應不完整。');
         run.images[target] = image.posterDataUrl;
       }
       if (character) {
         stage = target + ' 角色服裝比對';
         setNotice('海報已生成，正在核對角色服裝…');
         const img = new Image();
         img.src = run.images[target];
         await img.decode();
         const reduced = document.createElement('canvas');
         const ratio = Math.min(1, 1024 / Math.max(img.width, img.height));
         reduced.width = Math.round(img.width * ratio);
         reduced.height = Math.round(img.height * ratio);
         reduced.getContext('2d').drawImage(img, 0, 0, reduced.width, reduced.height);
         try {
           const check = await callAi({action:'verify-outfit', size:target, referencePoster:reduced.toDataURL('image/jpeg', .85), assetReferences:[character]});
           if (!check.verified) throw Error('服裝比對尚未完成。');
         } catch (error) {
           if (error.message.includes('角色服裝可能與原圖不符')) delete run.images[target];
           throw error;
         }
       }
       const poster = run.images[target];
       setPosters(current => ({...current,[target]:poster}));
       run.completed[target] = true;
       setGeneratedKey(key);
     }
     generationCheckpoint.current = null;
     setTab('image'); setNotice('兩種尺寸的海報與文案都已完成。');
   } catch (error) {
     setNotice(stage + '未完成：' + error.message + ' 再按生成可接續本次進度。');
   } finally { setBusy(false); }
 }
 async function regenerateOpenings(){if(!Object.values(posters).some(Boolean))return;if(!accessCode.trim()&&!remembered){setNotice('請先輸入使用密碼。');return;}setBusy(true);setNotice('AI 正在發想 3 種新開場，原本的圖片會保留。');try{const result=await callAi({action:'copy-alternatives',currentHook:copy.split(/\n\s*\n/)[0]?.replace(/^【[^\n]+】[^\n]*\n/u,'')||''});if(result?.mode!=='live'||!Array.isArray(result.drafts)||result.drafts.length!==3||result.drafts.some(x=>!x.opening))throw Error('AI 開場選項不完整，請重試。');setDrafts(result.drafts);setCopy(current=>replaceOpening(current,result.drafts[0].opening));setTab('copy');setNotice('已換上 3 種 AI 開場；兩張圖片與文案其他段落保持原樣。');}catch(e){setNotice(e.message||'AI 開場生成失敗，請重試。');}finally{setBusy(false);}}
 async function refinePoster(){if(!posters['1200x1200']||!posters['1200x628']||!editNotes.trim())return;if(generatedKey!==key){setNotice('圖片設定已變更，請先重新生成海報。');return;}if(!accessCode.trim()&&!remembered){setNotice('請先輸入使用密碼。');return;}setBusy(true);setNotice('AI 正在同步微調兩種尺寸的圖片，可能需要幾分鐘。');try{const assetReferences=await assetRefs(),updated={};for(const targetSize of ['1200x1200','1200x628']){const temp=document.createElement('canvas');await renderGeneratedPoster(temp,targetSize,posters[targetSize]);let referencePoster=temp.toDataURL('image/jpeg',.78);if(referencePoster.length>2800000)referencePoster=temp.toDataURL('image/jpeg',.5);if(referencePoster.length>2800000)throw Error('目前圖片過大，請重新生成後再試。');const result=await callAi({action:'edit-image',posterMode:'full-ai',size:targetSize,referencePoster,assetReferences,editInstruction:editNotes.trim(),outfitLock:assets.some(x=>x.role==="角色")});if(result?.mode!=='live'||!result.posterDataUrl)throw Error(`${targetSize} 圖片微調結果不完整，請重試。`);updated[targetSize]=result.posterDataUrl;}setPreviousPosters(posters);setPosters(updated);setEditNotes('');setNotice('兩種尺寸已依同一調整要求更新；請切換檢查兩張圖。');}catch(e){setNotice(`兩張圖片都保持原樣：${e.message||'AI 圖片微調失敗，請重試。'}`);}finally{setBusy(false);}}
 async function regenerateImages(){if(!Object.values(posters).some(Boolean))return;if(!accessCode.trim()&&!remembered){setNotice('請先輸入使用密碼。');return;}setBusy(true);setNotice('AI 正在依新氛圍重做兩種尺寸，並檢查角色服裝。');try{const assetReferences=await assetRefs(),updated={};const moodStyle={...apiStyle(),visualMood:regenMoods.length?regenMoods.join('、'):apiStyle().visualMood};for(const targetSize of ['1200x1200','1200x628']){const result=await callAi({action:'generate-size',posterMode:'full-ai',size:targetSize,referencePoster:await referenceFor(targetSize),visualDirection:concept||style.visualNotes||a.name,assetReferences,outfitLock:assets.some(x=>x.role==='角色'),style:moodStyle,freshVariation:true});if(result?.mode!=='live'||!result.posterDataUrl)throw Error(`${targetSize} 圖片未完成，請重試。`);updated[targetSize]=result.posterDataUrl;}setPreviousPosters(posters);setPosters(updated);setGeneratedKey(key);setNotice('兩種尺寸已重新生成，文案保留；請檢查服裝、文字與獎勵。');}catch(e){setNotice(`原本圖片仍保留：${e.message||'重新生成失敗，請重試。'}`);}finally{setBusy(false);}}
 async function forgetDevice(){await fetch('/api/generate',{method:'DELETE',credentials:'same-origin'}).catch(()=>{});setRemembered(false);setAccessCode('');setNotice('已清除這台瀏覽器的登入記憶。');}
 async function clipboard(){try{await navigator.clipboard.writeText(copy);setNotice('文案已複製。');}catch{setNotice('瀏覽器不允許自動複製，請在文案欄全選後手動複製。');}}

 useEffect(() => { setExtraPhotos([]); }, [key]);

 async function publishToFacebook(){if(!ready||!posterDataUrl)return;if(generatedKey!==key){setNotice('圖片設定已變更，請重新生成 AI 海報後再發布。');return;}const error=validateActivity(a);if(error){setNotice(error);return;}if(!copy.trim()){setNotice('沒有文案可以發布，請先生成文案。');return;}let scheduledPublishTime;if(scheduleAt){const problem=validateScheduleInput(scheduleAt);if(problem){setNotice(problem);return;}scheduledPublishTime=toUnixSeconds(scheduleAt);}if(!window.confirm(scheduledPublishTime?`確定要排程在 ${new Date(scheduleAt).toLocaleString('zh-TW')} 發布嗎？在那之前不會公開，可到粉絲專頁的排程清單取消。`:'確定要發布到粉絲專頁嗎？送出後就會公開顯示。'))return;setBusy(true);setNotice('');try{const imageDataUrl=canvas.current.toDataURL('image/jpeg',.92);const payload=await makeFeedPayload(copy,imageDataUrl,extraPhotos,scheduledPublishTime);const response=await fetch('/api/post-to-facebook',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json',...(accessCode.trim()?{'x-access-code':accessCode.trim()}:{})},body:payload});const result=await response.json().catch(()=>null);if(!response.ok){if(response.status===401){setRemembered(false);setAccessCode('');}throw Error(result?.error||`發布失敗（${response.status}）。`);}setRemembered(true);setAccessCode('');setScheduleAt('');setExtraPhotos([]);setNotice(result?.scheduled?'已排程。下面的「粉專上的排程佇列」就是 Facebook 上的實際狀態，請確認它出現在清單裡。':(result?.permalink?`已發布到粉絲專頁，點這個連結看貼文：${result.permalink}`:(result?.message||'已發布到粉絲專頁。')));addActivityHistory({postId:result.postId,permalink:result.permalink||'',message:copy,name:a.name,time:a.time,scheduled:!!result.scheduled,scheduledAt:scheduledPublishTime?new Date(scheduledPublishTime*1000).toISOString():'',createdAt:new Date().toISOString(),estimate:estimateSnapshot?{expected:estimateSnapshot.expected,low:estimateSnapshot.low,high:estimateSnapshot.high}:null});if(result?.scheduled)setQueueKey(k=>k+1);}catch(e){setNotice(e?.message||'發布失敗，請重試。');}finally{setBusy(false);}}
 function download(){if(!ready||!posterDataUrl)return;if(generatedKey!==key){setNotice('圖片設定已變更，請重新生成 AI 海報後下載。');return;}const error=validateActivity(a);if(error){setNotice(error);return;}canvas.current.toBlob(blob=>{if(!blob){setNotice('圖片輸出失敗，請重試。');return;}const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=`${a.name.replace(/[\\/:*?"<>|]/g,'-')}-${size}.png`;link.click();setTimeout(()=>URL.revokeObjectURL(url),3000);setNotice(`已下載 ${size} PNG。`);},'image/png');}
 async function importStyle(e){const file=e.target.files[0];if(!file)return;try{if(file.size>100000)throw Error('JSON 檔案須小於 100 KB。');setStyle(parseStyle(await file.text()));setNotice('已匯入風格規則；文字案例會供 AI 文案參考。');}catch(x){setNotice(`匯入失敗：${x.message}`);}e.target.value='';}
 function exportStyle(){const exportData={...style,examples:[...style.examples,...(example.trim()&&!style.examples.includes(example.trim())?[example.trim()]:[])]};const url=URL.createObjectURL(new Blob([JSON.stringify(exportData,null,2)],{type:'application/json'}));const l=document.createElement('a');l.href=url;l.download='social-style.json';l.click();setTimeout(()=>URL.revokeObjectURL(url),3000);}
 const field=(label,k,placeholder,max=500,multi=false)=><label className="field">{label}{multi?<textarea value={a[k]} maxLength={max} placeholder={placeholder} onChange={e=>update(k,e.target.value)} rows={3}/>:<input value={a[k]} maxLength={max} placeholder={placeholder} onChange={e=>update(k,e.target.value)}/>}</label>;
 return page==="original"?<OriginalMedia activity={a} fields={<>{field("活動名稱","name","",60)}{field("活動時間","time","",100)}{field("活動獎勵","rewards","",180,true)}{field("參加條件","conditions","",1500,true)}</>} callAi={callAi} code={accessCode} setCode={setAccessCode} remembered={remembered} queue={<ScheduleQueue accessCode={accessCode} reloadKey={queueKey}/>} onScheduled={()=>setQueueKey(k=>k+1)} onBack={()=>setPage("studio")}/>:page==="history"?<HistoryPage onBack={()=>setPage("studio")}/>:page==="activity"?<ActivityHistory onBack={()=>setPage("studio")} accessCode={accessCode}/>:<><header><div className="brand"><span className="brand-icon">✳</span><span>好感製作所<small>SOCIAL STUDIO</small></span></div><div className="header-right"><span className="chip">{Object.values(posters).some(Boolean)?'● AI 整張海報':'● 等待 AI 生成'}</span><button className="history-nav" disabled={busy} onClick={()=>setPage("original")}>文案＋既有素材</button><button className="history-nav" onClick={()=>setPage("activity")}>活動歷程</button><button className="history-nav" onClick={()=>setPage("history")}>版本更新 · v{releases[0].version} →</button></div></header><main><div className="intro"><div><div className="eyebrow">一場活動，從好點子到好貼文</div><h1>把活動，變成想參加的理由<span>。</span></h1><p>AI 參考角色原圖，設計人物、背景與文字融合的完整海報。</p></div><div className="hybrid"><span>✦</span><div>AI 完整創作<small>主素材 × 海報設計</small></div></div></div><div className="mode-note"><span>AI</span>填好活動內容後，Gemini 會參考上傳素材，將人物、背景與文字設計為整張海報並生成貼文文案。角色姿勢可能改變；網站會比對主要服裝，但請在發布前親自確認角色服裝、文字與獎勵。成效預估改用粉專過去活動的實際留言數推算（非 AI），初判結果可自行調整；文案開場會有 2–3 句鋪陳。按一次就產出正方形與橫式兩張圖。</div><div className="workspace"><aside><section className="card"><div className="section-title"><span className="step">01</span><h2>告訴我們活動內容</h2><span className="required">必填</span></div>{field('活動名稱','name','例如：週年慶登入送好禮',60)}{field('活動時間','time','例如：2026/10/15 – 2026/10/31',100)}{field('活動獎勵','rewards','每行一個獎勵，記得填寫數量',180,true)}{field('參加條件','conditions','如何參加、資格限制與領取方式',1500,true)}</section><section className="card" onFocusCapture={()=>setTab('image')}><div className="section-title"><span className="step">02</span><h2>圖片創作風格</h2></div><p className="muted">請把主角色圖片標註為「角色」。AI 可調整姿勢並融合場景，但會依原圖保留服裝設計；完成後仍請檢查兩種尺寸。</p>
{field('圖片主標題','headline','例如：中秋好禮、一起帶回家',70,true)}
{field('圖片副標題（選填）','subtitle','例如：限時活動，快來參加',80)}
<div className="field-heading">素材圖片（選填）<span>{assets.length}/8</span></div>
<label className="upload"><span className="upload-icon">＋</span><strong>選擇角色、道具、獎勵或 Logo</strong><small>可多選 · PNG / JPG / WebP · 每張 10 MB 內</small><input aria-label="上傳原廠素材" type="file" accept="image/png,image/jpeg,image/webp" multiple onChange={e=>{upload(e.target.files);e.target.value='';}}/></label><div className="safe">◇ 上傳角色會作為 AI 參考；姿勢可能改變，服裝若比對不符會拒收，仍請人工檢查</div>{assets.map(x=><div className="asset" key={x.id}><img src={x.url} alt={x.label}/><div><input aria-label="素材標註" maxLength={24} value={x.label} onChange={e=>setAssets(v=>v.map(t=>t.id===x.id?{...t,label:e.target.value}:t))}/><select aria-label="素材類型" value={x.role} onChange={e=>setAssets(v=>v.map(t=>t.id===x.id?{...t,role:e.target.value}:t))}>{['角色','道具','獎勵 ICON','Logo'].map(r=><option key={r}>{r}</option>)}</select></div><button aria-label={`移除 ${x.label}`} className="icon-btn" onClick={()=>remove(x.id)}>×</button></div>)}
<p className="muted">沒有上傳素材時，AI 會以活動資訊與圖片想法設計通用主視覺。</p>
<label className="check-row"><input type="checkbox" checked={!!a.showAssetNames} onChange={e=>update('showAssetNames',e.target.checked)}/>在圖片下方顯示素材名稱／檔名</label>
{field('圖片 CTA（選填）','cta','例如：立即參加；留空就不顯示按鈕',24)}
<label className="field">主題色<input aria-label="主題色" type="color" value={style.accent} onChange={e=>setStyle({...style,accent:e.target.value})}/></label>
<div className="mood-picker"><div className="field-heading">圖片氛圍 <small>可複選，第一個勾選的風格決定主色調</small></div><div className="mood-options">{VISUAL_MOODS.map(mood=><label key={mood} className={style.visualMoods?.includes(mood)?'mood-option checked':'mood-option'}><input type="checkbox" checked={!!style.visualMoods?.includes(mood)} onChange={e=>setStyle(current=>({...current,visualMoods:e.target.checked?[...(current.visualMoods||[]),mood]:(current.visualMoods||[]).filter(x=>x!==mood)}))}/>{mood}</label>)}</div></div>
<label className="field">圖片想法（選填）<textarea value={style.visualNotes} maxLength={300} onChange={e=>setStyle({...style,visualNotes:e.target.value})} placeholder="例如：星空、花朵、霓虹光暈"/></label><p className="muted">圖片想法會交給 AI 參考；可以寫想要的構圖、光影與氣氛。</p>
</section><section className="card"><div className="section-title"><span className="step">03</span><h2>文案創作風格</h2></div><label className="field">文案語氣<select value={style.tone} onChange={e=>setStyle({...style,tone:e.target.value})}><option>可愛有鋪陳</option><option>活潑</option><option>沉穩</option>{!['可愛有鋪陳','活潑','沉穩'].includes(style.tone)&&<option>{style.tone}</option>}</select></label><div className="hashtag-picker"><div className="hashtag-heading">貼文 Hashtags</div><div className="fixed-hashtag"><strong>常駐</strong><span>{ALWAYS_HASHTAG}</span></div><div className="hashtag-heading optional-heading">依活動勾選</div><div className="hashtag-options">{OPTIONAL_HASHTAGS.map(tag=><label key={tag} className={style.selectedHashtags?.includes(tag)?'hashtag-option checked':'hashtag-option'}><input type="checkbox" checked={!!style.selectedHashtags?.includes(tag)} onChange={e=>setStyle(current=>({...current,selectedHashtags:e.target.checked?[...new Set([...(current.selectedHashtags||[]),tag])]:(current.selectedHashtags||[]).filter(x=>x!==tag)}))}/>{tag}</label>)}</div></div><label className="field">其他自訂 Hashtags（選填）<input value={style.hashtags} maxLength={200} placeholder="例如：#週年慶 #登入活動" onChange={e=>setStyle({...style,hashtags:e.target.value})}/></label><details><summary>歷史 FB 案例與風格規則 <span>＋</span></summary><p className="muted">匯入 JSON：name、tone、accent、visualMoods、visualNotes、selectedHashtags、hashtags、examples。文字案例會供 AI 參考語氣，並自動保存在這個瀏覽器；FB 參考圖仍只保留在本次頁面。</p><div className="two"><label className="button secondary">匯入 JSON<input type="file" accept="application/json,.json" onChange={importStyle}/></label><button className="secondary" onClick={exportStyle}>匯出規則範本</button></div><p className="muted">貼一次就會自動保存在這個瀏覽器，下次打開仍在；按「保存這篇案例」後可繼續貼下一篇。只參考語氣，不沿用舊活動資訊。</p><label className="field">歷史 FB 文案<textarea value={example} maxLength={3000} onChange={e=>setExample(e.target.value)} placeholder="直接貼上過往文案，產生時就會參考；可再按「加入案例」保存多篇"/></label><button className="secondary" disabled={!example.trim()||style.examples.length>=20} onClick={()=>{setStyle({...style,examples:[...style.examples,example]});setExample('');}}>保存這篇案例（{style.examples.length}/20）</button>{style.examples.map((t,i)=><div className="example" key={i}><p>{t}</p><button className="icon-btn" aria-label={`移除案例 ${i+1}`} onClick={()=>setStyle({...style,examples:style.examples.filter((_,n)=>n!==i)})}>×</button></div>)}<label className="button secondary reference-upload">加入 FB 參考圖<input type="file" multiple accept="image/png,image/jpeg,image/webp" onChange={e=>{upload(e.target.files,true);e.target.value='';}}/></label><div className="references">{references.map(r=><div key={r.id}><img src={r.url} alt={r.label}/><button aria-label={`移除參考圖 ${r.label}`} onClick={()=>remove(r.id,true)}>×</button></div>)}</div><p className="muted">文字案例保存在目前的瀏覽器；換裝置或清除瀏覽器資料會消失，建議匯出 JSON 備份。素材與參考圖重新整理後會清除。</p></details></section>{Object.values(posters).some(Boolean)&&<button className="generate" onClick={regenerateOpenings} disabled={busy}>✦ {busy?'AI 正在發想…':'用 AI 再換 3 種開場（保留圖片）'} <span>→</span></button>}<section className="ai-later"><h2>✦ 啟用 AI 海報與文案</h2><p className="muted">支援 Gemini；需先由網站管理者在 Vercel 設定伺服器端 API Key 與使用密碼。</p>{remembered?<div className="remembered-login"><span>✓ 這台瀏覽器已記住使用密碼（30 天）</span><button className="secondary" onClick={forgetDevice}>忘記這台裝置</button></div>:<label className="field ai-key-field">使用密碼（只需輸入一次）<input type="password" autoComplete="off" value={accessCode} onChange={e=>setAccessCode(e.target.value)} placeholder="輸入網站管理者設定的使用密碼"/><small>這是網站使用密碼，不是 Gemini API Key；登入會保存在這台瀏覽器 30 天。</small></label>}<p className="muted">會產出兩張 AI 圖片，可能需要幾分鐘，也會使用兩次圖片生成額度。</p><button className="generate" onClick={generate} disabled={busy}>✦ {busy?'AI 正在創作…':generationCheckpoint.current?.key===key?'繼續生成未完成的圖文':copy?'重新產生兩種尺寸 AI 海報與文案':'AI 一次生成兩種尺寸海報與文案'} <span>→</span></button></section>{copy&&<p className="muted">重新產生將覆蓋目前的文案編輯。</p>}</aside><article className={tab==='performance'?'preview-column performance-active':'preview-column'}><section className="card preview-card"><div className="preview-header"><div><div className="eyebrow">YOUR CREATIVE CANVAS</div><h2>{tab==='performance'?'讓成效，有跡可循':'讓靈感，準備上場'}</h2></div><span className="live">{tab==='performance'?'● 歷史資料分析':'● 即時預覽'}</span></div><div className="toolbar"><div className="tabs"><button className={tab==='image'?'active':''} onClick={()=>setTab('image')}>圖片預覽</button><button className={tab==='copy'?'active':''} onClick={()=>setTab('copy')}>社群文案</button><button className={tab==='performance'?'active':''} onClick={()=>setTab('performance')}>成效預估</button></div><select className={tab==='image'?'':'hidden'} aria-label="圖片尺寸" value={size} onChange={e=>setSize(e.target.value)}><option value="1200x1200">正方形 · 1200 × 1200</option><option value="1200x628">橫式 · 1200 × 628</option></select></div><div className={tab==='image'?'preview-method':'preview-method hidden'}>{posterDataUrl?'AI 整張海報設計・請檢查服裝與文字':'海報排版預覽・按 AI 生成後呈現成品'}</div>{tab==='image'&&posterDataUrl&&generatedKey!==key&&<p className="stale image-stale">圖片設定已變更；這是先前生成的海報，請重新生成後下載。</p>}<div className={tab==='image'?'canvas-area':'canvas-area hidden'}><canvas ref={canvas} aria-label="社群圖片即時預覽"/>{err&&<div className="error">{err}</div>}</div><div className={tab==='image'&&posterDataUrl?'image-edit':'image-edit hidden'}><label className="field">想調整的地方（交給 AI 微調）<textarea value={editNotes} maxLength={500} onChange={e=>setEditNotes(e.target.value)} placeholder="例如：讓角色更大、標題更華麗，服裝設計保持原樣"/></label><p className="muted">想小改可使用微調；不喜歡整體設計可勾選新氛圍後重新生成。AI 會比對角色服裝，發布前仍請檢查服裝與中文字。</p><button className="generate" disabled={busy||!editNotes.trim()||generatedKey!==key||!ready||!posters["1200x1200"]||!posters["1200x628"]} onClick={refinePoster}>✦ {busy?'AI 正在同步微調…':'用 AI 同步微調兩種尺寸'} <span>→</span></button><div className="regen-mood-picker"><strong>重新產圖的圖片氛圍（可複選）</strong><div className="mood-options">{VISUAL_MOODS.map(mood=><label key={mood} className={regenMoods.includes(mood)?'mood-option checked':'mood-option'}><input type="checkbox" checked={regenMoods.includes(mood)} onChange={e=>setRegenMoods(current=>e.target.checked?[...new Set([...current,mood])]:current.filter(x=>x!==mood))}/>{mood}</label>)}</div></div><button className="secondary image-regenerate" disabled={busy} onClick={regenerateImages}>↻ 重新生成兩種尺寸圖片（保留文案）</button>{previousPoster&&<button className="secondary image-undo" disabled={busy} onClick={()=>{setPosters(previousPosters);setPreviousPosters({});setNotice('兩種尺寸都已恢復微調前的圖片。');}}>復原上一步圖片</button>}</div>{tab==='copy'&&<div className="copy-area"><div className="preview-method copy-method">{Object.values(posters).some(Boolean)?'文案（透過AI生成）・可自行編輯':'文案尚未生成'}</div>{drafts.length>0&&<div className="draft-choices"><strong>挑一個喜歡的開場</strong><div>{drafts.map((draft,i)=><button key={i} className="secondary" onClick={()=>setCopy(current=>replaceOpening(current,draft.opening))}>{draft.title}</button>)}</div><p className="muted">只替換開場；下方活動資訊與兩張圖片都會保留。</p></div>}{generatedKey&&generatedKey!==key&&<p className="stale">活動、風格或案例已變更，圖文尚未更新；可重新產生。</p>}<textarea aria-label="社群文案編輯" value={copy} maxLength={12000} onChange={e=>setCopy(e.target.value)} placeholder="填寫活動資訊後按「AI 生成完整海報與文案」，或在此自行編輯。"/><div className="copy-bottom"><span>{copy.length} 字 · 可直接編輯</span><button className="secondary" disabled={!copy.trim()} onClick={clipboard}>複製文案</button></div></div>}<div className={tab==='performance'?'performance-tab':'performance-tab hidden'}><EstimatePanel activity={a} copy={copy} embedded onEstimate={setEstimateSnapshot}/></div><div className={tab==='performance'?'preview-footer hidden':'preview-footer'}><span>{posterDataUrl?'◇ AI 整張海報・請校對文字與素材':'◇ 海報排版預覽'} <small>PNG 高畫質輸出</small></span><button className="dark" disabled={!ready||!!err||!posterDataUrl||generatedKey!==key} onClick={download}>↓ 下載圖片</button><label className="button secondary">附加圖片<input hidden disabled={busy} type="file" aria-label="附加發布圖片" multiple accept="image/jpeg,image/png" onChange={e=>{
 const files = Array.from(e.target.files || []);
 e.target.value = '';
 if (!files.length) return;
 if (extraPhotos.length + files.length > 9) { setNotice('含主海報在內，每則最多 10 張圖片。'); return; }
 if (files.some(file => !['image/jpeg','image/png'].includes(file.type))) { setNotice('附加圖片只接受 JPEG 或 PNG。'); return; }
 setExtraPhotos([...extraPhotos, ...files]);
}}/></label>{extraPhotos.length > 0 && <div aria-label="附加圖片順序">{extraPhotos.map((file,index)=><span key={index}>{index+2}. {file.name} <button type="button" disabled={busy} aria-label={'移除 '+file.name} onClick={()=>setExtraPhotos(extraPhotos.filter((_,n)=>n!==index))}>移除</button> </span>)}</div>}<label className="schedule-toggle"><input type="checkbox" checked={!!scheduleAt} onChange={e=>setScheduleAt(e.target.checked?defaultInputValue():'')}/>排程發布</label>{!!scheduleAt&&<input className="schedule-time" type="datetime-local" aria-label="排程發布時間" value={scheduleAt} min={inputBounds().min} max={inputBounds().max} onChange={e=>setScheduleAt(e.target.value)}/>}<button className="dark" disabled={busy||!ready||!!err||!posterDataUrl||generatedKey!==key} onClick={publishToFacebook}>{scheduleAt?'⏱ 排程發布到 FB':'⇪ 發布到 FB'}</button></div>{!!scheduleAt&&<p className="muted schedule-hint">排程貼文不會立刻公開；Facebook 規定時間需在 10 分鐘～30 天之間。送出後下面會列出粉專上實際的排程佇列（Facebook 商務管理平台的「規劃工具」不一定顯示用程式排的貼文，以這裡為準）。</p>}<ScheduleQueue accessCode={accessCode} reloadKey={queueKey}/></section><div className="bottom-note"><span>✧</span><div><strong>品牌的樣子，由你決定。</strong><p>{concept||'填好活動資料與圖片想法後，AI 會把角色、背景與文字一起設計成社群圖。'}</p></div></div></article></div><footer>好感製作所 · AI 社群圖文生成器 <span>AI CREATIVE WORKFLOW / MVP 01</span></footer></main>{notice&&<div role="status" className="toast"><span><NoticeText text={notice}/></span><button aria-label="關閉通知" onClick={()=>setNotice('')}>×</button></div>}</>;
}
createRoot(document.getElementById('root')).render(<App/>);


