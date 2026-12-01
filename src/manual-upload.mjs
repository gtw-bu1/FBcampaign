export async function uploadOriginalVideo(file, message, send, progress) {
  const status = await send({videoPhase:'start',size:file.size});
  if (!status.session || !status.videoId) throw Error('Facebook 未建立影片上傳。');
  let range = status;
  let sent = 0;
  while (sent < file.size) {
    const start = Number(range.start), end = Number(range.end);
    if (range.start == null || range.end == null || start !== sent || !Number.isSafeInteger(end) || end <= start || end > file.size) throw Error('Facebook 回傳的上傳進度異常。');
    if (end-start > 3300000) throw Error('Facebook 要求的單段超過本站上傳上限。請複製文案，至 Meta Business Suite 搭配原影片發布。');
    progress(Math.floor(start/file.size*100));
    const url = await readFile(file.slice(start,end));
    range = await send({videoPhase:'transfer',session:status.session,offset:start,chunk:url.split(',')[1]});
    sent=end;
  }
  if (Number(range.start)!==sent || Number(range.end)!==sent) throw Error('Facebook 尚未收齊影片。');
  try {
    const result = await send({videoPhase:'finish',session:status.session,message});
    if (!result.success) throw Error();
  } catch { throw Error('影片發布結果尚未確認，請先到粉專查看，避免重複發布。'); }
  return {postId:status.videoId,permalink:'https://www.facebook.com/watch/?v='+encodeURIComponent(status.videoId)};
}
export function readFile(file) {
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result);
    reader.onerror=()=>reject(Error('無法讀取素材，請重新選取。'));
    reader.readAsDataURL(file);
  });
}
