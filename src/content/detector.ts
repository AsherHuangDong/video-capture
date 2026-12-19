import type { DiscoveredMedia } from "../shared/types";
import { classifyMediaResource } from "../shared/media-classifier";

const seen = new Set<string>();

function absoluteUrl(raw: string): string | null {
  try {
    const url = new URL(raw, document.baseURI);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.href;
  } catch {
    return null;
  }
}

function makeId(url: string): string {
  return url;
}

function describe(element: HTMLVideoElement | HTMLSourceElement): DiscoveredMedia | null {
  const video = element instanceof HTMLVideoElement ? element : element.parentElement;
  const rawUrl = element instanceof HTMLSourceElement
    ? element.src
    : (element.currentSrc || element.src);
  const mediaUrl = absoluteUrl(rawUrl);
  if (!mediaUrl || seen.has(makeId(mediaUrl))) return null;
  seen.add(makeId(mediaUrl));

  const type = element instanceof HTMLSourceElement
    ? element.type
    : (element as HTMLVideoElement).getAttribute("type") || "";
  const kind = classifyMediaResource(type, mediaUrl, "media");

  return {
    id: makeId(mediaUrl),
    tabId: -1,
    pageUrl: location.href,
    pageTitle: document.title,
    mediaUrl,
    mimeType: type,
    source: element instanceof HTMLSourceElement ? "source" : "video",
    kind: kind ?? undefined,
    downloadable: kind === "file",
    duration: video instanceof HTMLVideoElement && Number.isFinite(video.duration) ? video.duration : undefined,
    width: video instanceof HTMLVideoElement ? (video.videoWidth || undefined) : undefined,
    height: video instanceof HTMLVideoElement ? (video.videoHeight || undefined) : undefined,
    currentTime: video instanceof HTMLVideoElement ? video.currentTime : undefined,
    paused: video instanceof HTMLVideoElement ? video.paused : undefined,
    discoveredAt: Date.now()
  };
}

function sendMedia(item: DiscoveredMedia | null): void {
  if (item) chrome.runtime.sendMessage({ type: "MEDIA_DISCOVERED", media: item }).catch(() => undefined);
}

function scanVideo(video: HTMLVideoElement): void {
  sendMedia(describe(video));
  video.querySelectorAll("source").forEach((source) => sendMedia(describe(source)));
}

function scanSource(source: HTMLSourceElement): void {
  const parentVideo = source.closest("video");
  if (parentVideo) scanVideo(parentVideo as HTMLVideoElement);
  else sendMedia(describe(source));
}

export function startDetection(): void {
  document.querySelectorAll("video").forEach((video) => scanVideo(video as HTMLVideoElement));

  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      if (mutation.type === "attributes") {
        if (mutation.target instanceof HTMLVideoElement) scanVideo(mutation.target);
        else if (mutation.target instanceof HTMLSourceElement) scanSource(mutation.target);
      }

      mutation.addedNodes.forEach((node) => {
        if (!(node instanceof Element)) return;
        if (node.matches("video")) scanVideo(node as HTMLVideoElement);
        node.querySelectorAll("video").forEach((video) => scanVideo(video as HTMLVideoElement));
        if (node.matches("source")) scanSource(node as HTMLSourceElement);
        node.querySelectorAll("source").forEach((source) => scanSource(source));
      });
    }
  });

  observer.observe(document.documentElement, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["src", "type"]
  });

  document.addEventListener("loadedmetadata", (event) => {
    const target = event.target;
    if (target instanceof HTMLVideoElement) scanVideo(target);
  }, true);
}
