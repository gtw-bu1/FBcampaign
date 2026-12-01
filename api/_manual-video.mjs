import { resolvePageToken } from './_pagetoken.mjs';

export async function uploadVideoPhase(body, pageId, rawToken, fetcher = fetch) {
  const phase = body.videoPhase;
  const form = new FormData();
  form.set('upload_phase', phase);
  if (phase === 'start') {
    if (!Number.isSafeInteger(body.size) || body.size <= 0 || body.size > 4294967295) throw new Error('影片大小不支援。');
    form.set('file_size', String(body.size));
  } else {
    if (!/^\d{1,32}$/.test(String(body.session || ''))) throw new Error('影片上傳編號無效。');
    form.set('upload_session_id', body.session);
    if (phase === 'transfer') {
      if (!Number.isSafeInteger(body.offset) || body.offset < 0 || typeof body.chunk !== 'string' || !body.chunk.length || body.chunk.length > 4400000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(body.chunk)) throw new Error('影片分段格式不正確。');
      form.set('start_offset', String(body.offset));
      form.set('video_file_chunk', new Blob([Buffer.from(body.chunk,'base64')]), 'chunk.mp4');
    } else if (phase === 'finish' && typeof body.message === 'string' && body.message.trim() && body.message.length <= 12000) {
      form.set('description', body.message);
      form.set('published','true');
    } else throw new Error('影片送出資料不完整。');
  }
  const {token} = await resolvePageToken(rawToken,pageId);
  const response = await fetcher('https://graph-video.facebook.com/v27.0/'+pageId+'/videos', {
    method:'POST', headers:{Authorization:'Bearer '+token}, body:form, signal:AbortSignal.timeout(90000)
  });
  const data = await response.json();
  if (!response.ok || data.error) throw new Error('Facebook 未接受影片上傳（'+(data.error?.code ?? response.status)+'）。');
  if (phase === 'finish' && data.success !== true) throw new Error('Facebook 尚未確認影片送出。');
  return {session:data.upload_session_id, videoId:data.video_id, start:data.start_offset, end:data.end_offset, success:data.success};
}
