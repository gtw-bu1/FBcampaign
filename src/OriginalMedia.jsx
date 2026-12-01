import React,{useEffect,useState} from 'react';
import {readFile,uploadOriginalVideo} from './manual-upload.mjs';
import {addActivityHistory} from './activity-history.mjs';
import EstimatePanel from './EstimatePanel.jsx';

export default function OriginalMedia({activity,fields,callAi,code,setCode,remembered,onBack}) {
  const [file,setFile]=useState(null), [preview,setPreview]=useState(''), [copy,setCopy]=useState('');
  const [busy,setBusy]=useState(false), [note,setNote]=useState(''), [estimate,setEstimate]=useState(null);
  useEffect(()=>{
    if(!file){setPreview('');return;}
    const url=URL.createObjectURL(file);setPreview(url);
    return ()=>URL.revokeObjectURL(url);
  },[file]);
  async function generateCopy(){
    setBusy(true);setNote('正在撰寫文案…');
    try { const result=await callAi({action:'prepare-copy'});setCopy(result.copy);setNote('文案已完成，可以直接編輯。'); }
    catch(error){setNote(error.message);} finally{setBusy(false);}
  }
  async function send(body){
    const response=await fetch('/api/post-to-facebook',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json',...(code.trim()?{'x-access-code':code.trim()}:{})},body:JSON.stringify(body)});
    const data=await response.json().catch(()=>null);
    if(!response.ok || !data)throw Error(data?.error || '上傳失敗（'+response.status+'）。');
    return data;
  }
  async function publish(){
    if(!file || !copy.trim() || !window.confirm('立即將這份原始素材和文案發布到正式粉專？'))return;
    setBusy(true);setNote('正在上傳原始素材…');
    try {
      const video=file.type==='video/mp4';
      const result=video?await uploadOriginalVideo(file,copy,send,p=>setNote('影片上傳中 '+p+'%')):await send({message:copy,imageDataUrl:await readFile(file)});
      addActivityHistory({postId:result.postId,permalink:result.permalink,message:copy,name:activity.name,time:activity.time,createdAt:new Date().toISOString(),estimate:estimate&&{expected:estimate.expected,low:estimate.low,high:estimate.high}});
      setNote(video?'影片已送交 Facebook 處理，可在活動歷程開啟影片。':'已發布，可在活動歷程查看貼文。');setFile(null);
    }catch(error){setNote(error.message);}finally{setBusy(false);}
  }
  return <main className="history-page"><button className="history-back" disabled={busy} onClick={onBack}>← 返回製作工具</button><h1>文案＋既有素材</h1>
    <fieldset disabled={busy} className="card">{fields}
    {!remembered&&<label className="field">使用密碼<input type="password" value={code} onChange={e=>setCode(e.target.value)}/></label>}
    <button className="secondary" onClick={generateCopy}>只生成文案</button>
    <label className="field">貼文文案<textarea value={copy} maxLength={12000} rows={7} placeholder="可自行輸入，或使用上方的活動資料生成文案" onChange={e=>setCopy(e.target.value)}/></label>
    <label className="field">上傳原廠影片或圖片<input type="file" accept="video/mp4,image/jpeg,image/png" onChange={e=>{
      const next=e.target.files?.[0];e.target.value='';if(!next)return;
      if(!['video/mp4','image/jpeg','image/png'].includes(next.type)||!next.size||(next.type!=='video/mp4'&&next.size>3300000)){setNote('請選擇 MP4 影片，或 3.3 MB 以內的 JPG、PNG 圖片。');return;}
      setFile(next);setNote('');
    }}/></label>
    {file&&<><p>{file.name}</p>{file.type==='video/mp4'?<video src={preview} controls style={{maxWidth:'100%',maxHeight:360}}/>:<img src={preview} alt="待發布原圖" style={{maxWidth:'100%',maxHeight:360}}/>}</>}
    <p><button className="dark" disabled={!file||!copy.trim()} onClick={publish}>立即發布到 FB</button></p></fieldset>
    <p role="status">{note}</p><EstimatePanel activity={activity} copy={copy} embedded onEstimate={setEstimate}/></main>;
}
