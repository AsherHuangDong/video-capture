import { useEffect, useState } from "react";
import type { DiscoveredMedia } from "../shared/types";
import { downloadPublicHls } from "../shared/hls-downloader";

export default function App() {
  const [items, setItems] = useState<DiscoveredMedia[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");
  const [progress, setProgress] = useState("");

  async function refresh() {
    setLoading(true);
    setError("");
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) { setItems([]); return; }
      const response = await chrome.runtime.sendMessage({ type: "GET_TAB_MEDIA", tabId: tab.id });
      setItems((response?.items ?? []).filter((item: DiscoveredMedia) => item.downloadable !== undefined || item.kind !== undefined));
    } catch {
      setError("无法读取当前标签页。请刷新网页后重试。");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void refresh(); }, []);

  async function downloadFile(media: DiscoveredMedia) {
    try {
      const result = await chrome.runtime.sendMessage({ type: "DOWNLOAD_MEDIA", media });
      if (!result?.ok) setError(result?.error || "下载启动失败");
    } catch {
      setError("下载启动失败，请检查该媒体链接是否仍然有效。");
    }
  }

  async function downloadHls(media: DiscoveredMedia) {
    setBusyId(media.id);
    setError("");
    setProgress("正在检查公开 HLS 播放列表…");
    try {
      const result = await downloadPublicHls(media.mediaUrl, (done, total) => {
        setProgress(`正在下载分片：${done}/${total}`);
      });
      const objectUrl = URL.createObjectURL(result.blob);
      const anchor = document.createElement("a");
      const baseName = (media.pageTitle || "video").replace(/[\\/:*?"<>|]/g, "_").trim().slice(0, 80) || "video";
      anchor.href = objectUrl;
      anchor.download = `${baseName}.mp4`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
      setProgress(`已准备 ${result.segmentCount} 个分片（${(result.bytes / 1024 / 1024).toFixed(1)} MB）。`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "HLS 下载失败。");
      setProgress("");
    } finally {
      setBusyId("");
    }
  }

  function mediaLabel(item: DiscoveredMedia): string {
    if (item.kind === "hls") return "HLS 流媒体清单";
    if (item.kind === "dash") return "DASH 流媒体清单";
    if (item.kind === "segment") return "流媒体分片（不可单独播放）";
    return item.mimeType || "媒体文件";
  }

  return <main>
    <header><div><h1>Video Capture</h1><p>当前页面发现的媒体</p></div><button className="refresh" onClick={() => void refresh()}>刷新</button></header>
    {error && <div className="error">{error}</div>}
    {progress && <p className="empty">{progress}</p>}
    {loading ? <p className="empty">正在扫描…</p> : items.length === 0
      ? <p className="empty">暂未发现可识别的视频。播放视频或刷新页面后再试。</p>
      : <section>{items.map((item) => <article key={item.id}>
          <div className="meta">
            <strong>{item.pageTitle || "未命名页面"}</strong>
            <span>{mediaLabel(item)}{item.width && item.height ? ` · ${item.width}×${item.height}` : ""}</span>
            {item.kind === "segment"
              ? <small>检测到分段媒体请求，已合并显示，避免误把片段当成完整视频。</small>
              : <small title={item.mediaUrl}>{item.mediaUrl}</small>}
          </div>
          {item.kind === "hls"
            ? <button disabled={busyId !== ""} onClick={() => void downloadHls(item)}>{busyId === item.id ? "处理中…" : "下载 HLS"}</button>
            : item.downloadable === true && item.kind === "file"
              ? <button onClick={() => void downloadFile(item)}>下载</button>
              : <span className="unsupported">{item.kind === "segment" ? "已合并分片，不可单独下载" : item.kind === "dash" ? "DASH 暂不支持" : "类型未确认"}</span>}
        </article>)}</section>}
    <footer>HLS 下载仅支持无需登录凭证、无签名参数、未加密的 VOD；不会读取 Cookie、复用播放凭证或绕过访问控制。</footer>
  </main>;
}
