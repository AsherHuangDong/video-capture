export interface HlsDownloadResult {
  blob: Blob;
  segmentCount: number;
  bytes: number;
}

const MAX_TOTAL_BYTES = 512 * 1024 * 1024;
const MAX_PLAYLIST_CHARS = 2 * 1024 * 1024;

function safePublicUrl(raw: string, base: string): URL {
  const url = new URL(raw, base);
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error("播放列表包含不支持的资源协议。");
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error("该播放列表包含签名参数或凭证参数。为避免复用受访问控制的播放凭证，暂不下载。");
  }
  return url;
}

async function fetchText(url: URL): Promise<string> {
  const response = await fetch(url.href, {
    method: "GET",
    credentials: "omit",
    cache: "no-store",
    redirect: "error",
    referrerPolicy: "no-referrer"
  });
  if (!response.ok) throw new Error(`读取播放列表失败：HTTP ${response.status}`);
  const text = await response.text();
  if (text.length > MAX_PLAYLIST_CHARS) throw new Error("播放列表过大，已停止处理。");
  return text;
}

function resolveMediaPlaylist(text: string, base: URL): URL {
  if (!text.startsWith("#EXTM3U")) throw new Error("响应不是有效的 HLS 播放列表。");
  if (/#EXT-X-(?:SESSION-)?KEY\b/i.test(text)) {
    throw new Error("检测到加密 HLS（EXT-X-KEY），不会尝试解密或绕过保护。");
  }
  if (/#EXT-X-MEDIA:\s*TYPE=AUDIO[^\n]*URI=/i.test(text)) {
    throw new Error("该 HLS 使用独立音频轨道，当前版本暂不支持音视频合并。");
  }

  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const variants: Array<{ url: URL; bandwidth: number }> = [];
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].startsWith("#EXT-X-STREAM-INF:")) continue;
    const bandwidth = Number(lines[i].match(/(?:AVERAGE-)?BANDWIDTH=(\d+)/i)?.[1] ?? 0);
    const next = lines.slice(i + 1).find((line) => !line.startsWith("#"));
    if (next) variants.push({ url: safePublicUrl(next, base.href), bandwidth });
  }
  if (variants.length) {
    variants.sort((a, b) => b.bandwidth - a.bandwidth);
    return variants[0].url;
  }
  return base;
}

export async function downloadPublicHls(
  manifestUrl: string,
  onProgress: (completed: number, total: number) => void
): Promise<HlsDownloadResult> {
  const manifest = safePublicUrl(manifestUrl, location.href);
  const masterText = await fetchText(manifest);
  const mediaUrl = resolveMediaPlaylist(masterText, manifest);
  const playlistText = mediaUrl.href === manifest.href ? masterText : await fetchText(mediaUrl);

  if (!playlistText.startsWith("#EXTM3U") || !/#EXT-X-ENDLIST\b/.test(playlistText)) {
    throw new Error("当前只支持完整的 HLS VOD 播放列表（需要 EXT-X-ENDLIST）。");
  }
  if (/#EXT-X-(?:SESSION-)?KEY\b/i.test(playlistText)) {
    throw new Error("检测到加密 HLS（EXT-X-KEY），不会尝试解密或绕过保护。");
  }
  if (/#EXT-X-BYTERANGE\b/i.test(playlistText)) {
    throw new Error("该播放列表使用 BYTERANGE 分段，当前版本暂不支持。");
  }
  if (/#EXT-X-MEDIA:\s*TYPE=AUDIO[^\n]*URI=/i.test(playlistText)) {
    throw new Error("该 HLS 使用独立音频轨道，当前版本暂不支持音视频合并。");
  }

  const lines = playlistText.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const parts: BlobPart[] = [];
  const mapLine = lines.find((line) => line.startsWith("#EXT-X-MAP:"));
  if (mapLine) {
    const mapUri = mapLine.match(/URI="([^"]+)"/i)?.[1];
    if (!mapUri) throw new Error("无法解析 HLS 初始化片段。");
    const initUrl = safePublicUrl(mapUri, mediaUrl.href);
    const initResponse = await fetch(initUrl.href, { credentials: "omit", cache: "no-store", redirect: "error", referrerPolicy: "no-referrer" });
    if (!initResponse.ok) throw new Error(`读取初始化片段失败：HTTP ${initResponse.status}`);
    const initBlob = await initResponse.blob();
    parts.push(initBlob);
  }

  const segmentUrls = lines.filter((line) => !line.startsWith("#")).map((line) => safePublicUrl(line, mediaUrl.href));
  if (!segmentUrls.length) throw new Error("播放列表中没有媒体分片。");
  onProgress(0, segmentUrls.length);

  let totalBytes = parts.reduce((sum, part) => sum + (part instanceof Blob ? part.size : part.byteLength), 0);
  for (let i = 0; i < segmentUrls.length; i++) {
    const response = await fetch(segmentUrls[i].href, {
      credentials: "omit",
      cache: "no-store",
      redirect: "error",
      referrerPolicy: "no-referrer"
    });
    if (!response.ok) throw new Error(`下载第 ${i + 1} 个分片失败：HTTP ${response.status}`);
    const blob = await response.blob();
    totalBytes += blob.size;
    if (totalBytes > MAX_TOTAL_BYTES) throw new Error("媒体超过当前版本 512 MB 的安全处理上限。");
    parts.push(blob);
    onProgress(i + 1, segmentUrls.length);
  }

  return { blob: new Blob(parts, { type: "video/mp4" }), segmentCount: segmentUrls.length, bytes: totalBytes };
}
