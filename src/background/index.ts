import type { DiscoveredMedia } from "../shared/types";

const STORAGE_KEY = "mediaByTab";

type MediaStore = Record<string, DiscoveredMedia[]>;

async function readStore(): Promise<MediaStore> {
  const result = await chrome.storage.local.get(STORAGE_KEY);
  return (result[STORAGE_KEY] as MediaStore | undefined) ?? {};
}

async function saveMedia(media: DiscoveredMedia, tabId?: number): Promise<void> {
  const resolvedTabId = tabId ?? media.tabId;
  if (resolvedTabId < 0) return;
  const store = await readStore();
  const key = String(resolvedTabId);
  const items = store[key] ?? [];
  if (!items.some((item) => item.mediaUrl === media.mediaUrl)) {
    store[key] = [ { ...media, tabId: resolvedTabId }, ...items ].slice(0, 100);
    await chrome.storage.local.set({ [STORAGE_KEY]: store });
  }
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
    void chrome.downloads.download({
      url: media.mediaUrl,
      filename: safeFilename(media.pageTitle, media.mediaUrl),
      conflictAction: "uniquify",
      saveAs: true
    }).then((downloadId) => sendResponse({ ok: true, downloadId }))
      .catch((error: Error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }
});

function safeFilename(title: string, url: string): string {
  let name = title.replace(/[\\/:*?"<>|]/g, "_").trim().slice(0, 80) || "video";
  try {
    const path = new URL(url).pathname;
    const ext = path.match(/\.[a-zA-Z0-9]{2,5}$/)?.[0];
    if (ext && !name.toLowerCase().endsWith(ext.toLowerCase())) name += ext;
  } catch { /* Keep the fallback name. */ }
  return name;
}

chrome.tabs.onRemoved.addListener((tabId) => {
  void readStore().then((store) => {
    delete store[String(tabId)];
    return chrome.storage.local.set({ [STORAGE_KEY]: store });
  });
});
