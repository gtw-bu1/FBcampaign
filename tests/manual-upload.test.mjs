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

test('分段超過傳輸上限時停止，保留文案',async()=>{
  const send=async()=>({session:'1',videoId:'2',start:'0',end:'5000000'});
  await assert.rejects(uploadOriginalVideo({size:5000000},'文案',send,()=>{}),/單段/);
});
