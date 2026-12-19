export type MediaSource = "video" | "source" | "network";
export type MediaKind = "file" | "hls" | "dash" | "segment";

export interface DiscoveredMedia {
  id: string;
  tabId: number;
  pageUrl: string;
  pageTitle: string;
  mediaUrl: string;
  mimeType: string;
  source: MediaSource;
  kind?: MediaKind;
  downloadable?: boolean;
  duration?: number;
  width?: number;
  height?: number;
  currentTime?: number;
  paused?: boolean;
  discoveredAt: number;
}

export type RuntimeMessage =
  | { type: "MEDIA_DISCOVERED"; media: DiscoveredMedia }
  | { type: "GET_TAB_MEDIA"; tabId: number }
  | { type: "DOWNLOAD_MEDIA"; media: DiscoveredMedia };
