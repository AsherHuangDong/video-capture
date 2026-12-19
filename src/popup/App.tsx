import { useEffect, useState } from "react";
import type { DiscoveredMedia } from "../shared/types";

export default function App() {
  const [items, setItems] = useState<DiscoveredMedia[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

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

  async function download(media: DiscoveredMedia) {
    try {
      const result = await chrome.runtime.sendMessage({ type: "DOWNLOAD_MEDIA", media });
      if (!result?.ok) setError(result?.error || "下载启动失败");
    } catch {
      setError("下载启动失败，请检查该媒体链接是否仍然有效。");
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
          {item.downloadable !== true || item.kind !== "file"
            ? <span className="unsupported">{item.kind === "segment" ? "已合并分片，不可单独下载" : item.kind === "hls" || item.kind === "dash" ? "需专用处理" : "类型未确认"}</span>
            : <button onClick={() => void download(item)}>下载</button>}
        </article>)}</section>}
    <footer>仅下载你有权保存且浏览器可直接访问的媒体；加密或受访问控制的内容不会被解密或绕过。</footer>
  </main>;
}
