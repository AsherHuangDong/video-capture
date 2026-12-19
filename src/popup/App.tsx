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
      setItems(response?.items ?? []);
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

  return <main>
    <header><div><h1>Video Capture</h1><p>当前页面发现的媒体</p></div><button className="refresh" onClick={() => void refresh()}>刷新</button></header>
    {error && <div className="error">{error}</div>}
    {loading ? <p className="empty">正在扫描…</p> : items.length === 0
      ? <p className="empty">暂未发现可识别的视频。播放视频或刷新页面后再试。</p>
      : <section>{items.map((item) => <article key={item.id}>
          <div className="meta">
            <strong>{item.pageTitle || "未命名页面"}</strong>
            <span>{item.mimeType || "媒体文件"}{item.width && item.height ? ` · ${item.width}×${item.height}` : ""}</span>
            <small title={item.mediaUrl}>{item.mediaUrl}</small>
          </div>
          <button onClick={() => void download(item)}>下载</button>
        </article>)}</section>}
    <footer>仅下载你有权保存且浏览器可直接访问的媒体。</footer>
  </main>;
}
