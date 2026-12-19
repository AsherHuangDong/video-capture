import type { MediaKind } from "./types";

export function classifyMediaResource(
  mimeType: string,
  mediaUrl: string,
  requestType: string = "media"
): MediaKind | null {
  const normalizedMime = mimeType.split(";")[0]?.trim().toLowerCase() ?? "";
  let pathname = "";
  try {
    pathname = new URL(mediaUrl).pathname.toLowerCase();
  } catch {
    return null;
  }

  // Manifest URLs take precedence over a misleading or generic response MIME type.
  if (/\.m3u8?$/i.test(pathname) || normalizedMime.includes("mpegurl")) return "hls";
  if (/\.mpd$/i.test(pathname) || normalizedMime.includes("dash+xml")) return "dash";

  // These are media fragments, not independently playable video files.
  if (/\.(?:ts|m4s|cmfv|cmfa|ismv|isma|mp2t)$/i.test(pathname)) return "segment";

  if (
    (requestType === "xmlhttprequest" || requestType === "other") &&
    (normalizedMime.startsWith("video/") || normalizedMime.startsWith("audio/"))
  ) {
    // XHR/fetch media responses are commonly MSE fragments. Do not offer them as full-file downloads.
    return "segment";
  }

  if (
    /\.(?:mp4|m4v|webm|mov|ogv|ogg|mp3|m4a|wav|aac)$/i.test(pathname) ||
    normalizedMime.startsWith("video/") ||
    normalizedMime.startsWith("audio/") ||
    normalizedMime === "application/mp4" ||
    normalizedMime === "application/ogg"
  ) {
    return "file";
  }

  return null;
}
