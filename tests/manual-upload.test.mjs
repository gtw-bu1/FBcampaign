import test from 'node:test';
import assert from 'node:assert/strict';
import {uploadOriginalVideo} from '../src/manual-upload.mjs';

test('原始影片依 Facebook 指定範圍傳送，最後才送出文案', async t=>{
  const original=globalThis.FileReader;
  globalThis.FileReader=class {async readAsDataURL(blob){this.result='data:;base64,'+Buffer.from(await blob.arrayBuffer()).toString('base64');this.onload();}};
  t.after(()=>{if(original) globalThis.FileReader=original;else delete globalThis.FileReader;});
  const calls=[];
  const send=async body=>{
    calls.push(body);
    if(body.videoPhase==='start')return {session:'12',videoId:'34',start:'0',end:'2'};
    if(body.videoPhase==='transfer')return body.offset===0?{start:'2',end:'4'}:{start:'4',end:'4'};
    return {success:true};
  };
  const result=await uploadOriginalVideo(new Blob(['abcd']),'影片文案',send,()=>{});
  assert.deepEqual(calls.map(x=>x.videoPhase),['start','transfer','transfer','finish']);
  assert.deepEqual(calls.slice(1,3).map(x=>Buffer.from(x.chunk,'base64').toString()),['ab','cd']);
  assert.equal(calls[3].message,'影片文案');assert.equal(result.postId,'34');
});

test('Facebook 要求的分段超過本站上限時，切成小段依 Facebook 回報的進度接著傳',async t=>{
  const original=globalThis.FileReader;
  globalThis.FileReader=class {async readAsDataURL(blob){this.result='data:;base64,'+Buffer.from(await blob.arrayBuffer()).toString('base64');this.onload();}};
  t.after(()=>{if(original) globalThis.FileReader=original;else delete globalThis.FileReader;});
  const size=8_000_000, file=new Blob([new Uint8Array(size)]);
  const pieces=[];
  // 模擬 Facebook 一次要 5MB:收到多少就把 start 往前推多少,end 仍是它原本要的 5MB 邊界
  const send=async body=>{
    if(body.videoPhase==='start')return {session:'1',videoId:'2',start:'0',end:'5000000'};
    if(body.videoPhase==='transfer'){
      const len=Buffer.from(body.chunk,'base64').length;pieces.push([body.offset,len]);
      const next=body.offset+len;
      return next>=size?{start:String(size),end:String(size)}:{start:String(next),end:String(Math.min(size,next<5000000?5000000:next+5000000))};
    }
    return {success:true};
  };
  const r=await uploadOriginalVideo(file,'文案',send,()=>{});
  assert.ok(pieces.every(([,len])=>len<=3000000),'每段都不超過 3MB');
  assert.equal(pieces.reduce((s,[,len])=>s+len,0),size,'總共送出整個檔案');
  assert.deepEqual(pieces.map(([o])=>o),[0,3000000,5000000]);
  assert.equal(r.postId,'2');
});

test('Facebook 一直要同一個起點（不收分段）時停下，不送出貼文',async t=>{
  const original=globalThis.FileReader;
  globalThis.FileReader=class {async readAsDataURL(blob){this.result='data:;base64,'+Buffer.from(await blob.arrayBuffer()).toString('base64');this.onload();}};
  t.after(()=>{if(original) globalThis.FileReader=original;else delete globalThis.FileReader;});
  const phases=[];
  const send=async body=>{phases.push(body.videoPhase);return body.videoPhase==='start'?{session:'1',videoId:'2',start:'0',end:'5000000'}:{start:'0',end:'5000000'};};
  await assert.rejects(uploadOriginalVideo(new Blob([new Uint8Array(5000000)]),'文案',send,()=>{}),/沒有接受分段/);
  assert.ok(!phases.includes('finish'));
  assert.ok(phases.filter(p=>p==='transfer').length<=3);
});
