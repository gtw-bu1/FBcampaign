// 每次經過本站送給 Facebook 的原始位元組上限。base64 後約 4 MB,低於 Vercel 4.5 MB 請求上限,
// 也低於後端 _manual-video.mjs 檢查的 4,400,000 字元。
export const MAX_PIECE = 3_000_000;
// scheduledPublishTime:UNIX 秒數;不給就立即發布。
export async function uploadOriginalVideo(file, message, send, progress, scheduledPublishTime, nowMs = () => Date.now()) {
  const status = await send({videoPhase:'start',size:file.size});
  if (!status.session || !status.videoId) throw Error('Facebook 未建立影片上傳。');
  // 2026-12-02 使用者排程影片時遇到「Facebook 要求的單段超過本站上傳上限」:
  // Facebook 有時一次要好幾 MB,但經過本站伺服器的請求上限約 4.5 MB(base64 後)。
  // 改成把 Facebook 要的範圍切成 MAX_PIECE 的小段送,下一段一律從 Facebook 回報的 start_offset 接著傳。
  // Facebook 沒有往前收(進度卡住)就停下,此時還沒送 finish,粉專上不會出現貼文。
  let range = status;
  let lastStart = -1, stalls = 0;
  while (Number(range.start) < file.size || range.start == null) {
    const start = Number(range.start), end = Number(range.end);
    if (range.start == null || range.end == null || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end <= start || end > file.size) {
      throw Error(`Facebook 回傳的上傳進度異常（${range.start}–${range.end}，檔案 ${file.size} bytes），影片尚未送出。`);
    }
    // 同一個起點連續被要第 3 次,代表 Facebook 不收這種大小的分段,停下來不要無限重送。
    stalls = start === lastStart ? stalls + 1 : 0;
    if (stalls >= 2) throw Error(`Facebook 沒有接受分段（停在第 ${start} bytes），影片尚未送出。請複製文案，至 Meta Business Suite 搭配原影片發布。`);
    lastStart = start;
    const pieceEnd = Math.min(end, start + MAX_PIECE);
    progress(Math.floor(start/file.size*100));
    const url = await readFile(file.slice(start,pieceEnd));
    range = await send({videoPhase:'transfer',session:status.session,offset:start,chunk:url.split(',')[1]});
  }
  if (Number(range.start)!==file.size || Number(range.end)!==file.size) throw Error('Facebook 尚未收齊影片，影片尚未送出。');
  const scheduled = Number.isInteger(scheduledPublishTime);
  // 大影片可能傳很久,送出前再檢一次,避免排程時間已經不到 10 分鐘被 Facebook 拒絕。
  if (scheduled && scheduledPublishTime < Math.floor(nowMs()/1000) + 600) {
    throw Error('影片上傳花了比較久，排程時間已不到 10 分鐘，影片尚未送出。請把時間往後調再送一次。');
  }
  try {
    const result = await send({videoPhase:'finish',session:status.session,message,...(scheduled?{scheduledPublishTime}:{})});
    if (!result.success) throw Error();
  } catch { throw Error(scheduled?'影片排程結果尚未確認，請先按「向 Facebook 查詢」看排程佇列，避免重複排程。':'影片發布結果尚未確認，請先到粉專查看，避免重複發布。'); }
  // 排程的影片還沒公開,watch 網址打不開,不給。
  return {postId:status.videoId,scheduled,permalink:scheduled?'':'https://www.facebook.com/watch/?v='+encodeURIComponent(status.videoId)};
}
export function readFile(file) {
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result);
    reader.onerror=()=>reject(Error('無法讀取素材，請重新選取。'));
    reader.readAsDataURL(file);
  });
}
