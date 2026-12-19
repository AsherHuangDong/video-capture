import type { DiscoveredMedia } from "../shared/types";
import { classifyMediaResource } from "../shared/media-classifier";

const STORAGE_KEY = "mediaByTab";
type MediaStore = Record<string, DiscoveredMedia[]>;

// Serialize storage mutations so simultaneous network responses cannot overwrite each other.
let storageQueue: Promise<void> = Promise.resolve();

async function readStore(): Promise<MediaStore> {
  const result = await chrome.storage.local.get(STORAGE_KEY);
  return (result[STORAGE_KEY] as MediaStore | undefined) ?? {};
}

async function saveMedia(media: DiscoveredMedia, tabId?: number): Promise<void> {
  const resolvedTabId = tabId ?? media.tabId;
  if (resolvedTabId < 0) return;

  // Collapse hundreds of MSE/HLS/DASH fragments into one diagnostic row per page.
  const incoming: DiscoveredMedia = media.kind === "segment"
    ? {
        ...media,
        id: `segments:${media.pageUrl}`,
        mediaUrl: `segments:${media.pageUrl}`,
        mimeType: "分段媒体请求",
        downloadable: false
      }
    : media;

  const operation = storageQueue.catch(() => undefined).then(async () => {
    const store = await readStore();
    const key = String(resolvedTabId);
    let items = store[key] ?? [];

    if (
      incoming.kind === "segment" &&
      items.some((item) => item.pageUrl === incoming.pageUrl && (item.kind === "hls" || item.kind === "dash"))
    ) {
      return;
    }

    if (incoming.kind === "hls" || incoming.kind === "dash") {
      items = items.filter((item) => !(item.pageUrl === incoming.pageUrl && item.kind === "segment"));
    }

    const existingIndex = items.findIndex((item) => item.mediaUrl === incoming.mediaUrl);
    if (existingIndex >= 0) {
      const existing = items[existingIndex];
      items[existingIndex] = {
        ...existing,
        ...incoming,
        source: existing.source === "network" ? incoming.source : existing.source,
        pageTitle: existing.pageTitle || incoming.pageTitle,
        tabId: resolvedTabId
      };
    } else {
      items = [{ ...incoming, tabId: resolvedTabId }, ...items].slice(0, 100);
    }

    store[key] = items;
    await chrome.storage.local.set({ [STORAGE_KEY]: store });
  });

  storageQueue = operation;
  await operation;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "MEDIA_DISCOVERED") {
    void saveMedia(message.media as DiscoveredMedia, sender.tab?.id);
    return;
  }

  if (message?.type === "GET_TAB_MEDIA") {
    void readStore().then((store) => sendResponse({ items: store[String(message.tabId)] ?? [] }));
    return true;
  }

  if (message?.type === "DOWNLOAD_MEDIA") {
    const media = message.media as DiscoveredMedia;
    if (media.downloadable === false || media.kind === "hls" || media.kind === "dash") {
      sendResponse({ ok: false, error: "这是 HLS/DASH 流媒体清单，不是可直接下载的单个视频文件。" });
      return;
    }
    void chrome.downloads.download({
      url: media.mediaUrl,
      filename: safeFilename(media.pageTitle, media.mediaUrl, media.mimeType),
      conflictAction: "uniquify",
      saveAs: true
    }).then((downloadId) => sendResponse({ ok: true, downloadId }))
      .catch((error: Error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }
});

// Observe response metadata only; never read request bodies, credentials, or protected stream contents.
chrome.webRequest.onHeadersReceived.addListener((details) => {
  if (details.tabId < 0 || !/^https?:/i.test(details.url)) return;
  const contentTypeHeader = details.responseHeaders?.find(
    (header) => header.name.toLowerCase() === "content-type"
  )?.value;
  const mimeType = contentTypeHeader?.split(";")[0]?.trim().toLowerCase() ?? "";
  const kind = classifyMediaResource(mimeType, details.url, details.type);
  if (!kind) return;

  const tabId = details.tabId;
  void chrome.tabs.get(tabId).then((tab) => {
    const media: DiscoveredMedia = {
      id: details.url,
      tabId,
      pageUrl: tab.url ?? details.initiator ?? details.url,
      pageTitle: tab.title ?? "网页媒体",
      mediaUrl: details.url,
      mimeType,
      source: "network",
      kind,
      downloadable: kind === "file",
      discoveredAt: Date.now()
    };
    return saveMedia(media, tabId);
  }).catch(() => undefined);
}, { urls: ["<all_urls>"], types: ["media", "xmlhttprequest", "other"] }, ["responseHeaders"]);

function safeFilename(title: string, url: string, mimeType: string): string {
  let name = title.replace(/[\\/:*?"<>|]/g, "_").trim().slice(0, 80) || "video";
  try {
    const path = new URL(url).pathname;
    const ext = path.match(/\.[a-zA-Z0-9]{2,5}$/)?.[0];
    if (ext && !name.toLowerCase().endsWith(ext.toLowerCase())) name += ext;
  } catch { /* Keep the fallback name. */ }
  if (!/\\.[a-zA-Z0-9]{2,5}$/.test(name)) {
    const extensions: Record<string, string> = {
      "video/mp4": ".mp4",
      "application/mp4": ".mp4",
      "video/webm": ".webm",
      "audio/webm": ".webm",
      "video/ogg": ".ogv",
      "audio/ogg": ".ogg",
      "audio/mpeg": ".mp3",
      "audio/mp4": ".m4a",
      "audio/aac": ".aac",
      "audio/wav": ".wav"
    };
    name += extensions[mimeType.toLowerCase()] ?? ".mp4";
  }
  return name;
}

chrome.tabs.onRemoved.addListener((tabId) => {
  void readStore().then((store) => {
    delete store[String(tabId)];
    return chrome.storage.local.set({ [STORAGE_KEY]: store });
  });
});
