export interface DiscoveredMedia {
  id: string;
  tabId: number;
  pageUrl: string;
  pageTitle: string;
  mediaUrl: string;
  mimeType: string;
  source: "video" | "source";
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
