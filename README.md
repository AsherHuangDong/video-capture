# Video Capture

A Chrome MV3 extension that discovers media exposed by pages you browse and helps you download media you are authorized to save.

## Current scope (Phase 2)
- Classify direct media files separately from HLS/DASH manifests and common MSE media fragments.
- Collapse repeated fragment requests into one non-downloadable diagnostic entry instead of listing every small chunk.
- Offer download only when a resource is positively classified as a complete media file.

## Earlier scope (Phase 1)
- Detect HTML5 `video` and `source` elements, including dynamically inserted/replaced elements.
- Observe metadata such as title, page URL, media URL, MIME type, duration, dimensions, and whether playback is active.
- Show discovered media in the popup.
- Download ordinary, directly accessible media URLs through Chrome's downloads API.
- Deduplicate discoveries and keep a small per-tab list in extension storage.

## Not in scope
This project does not extract DRM keys, decrypt protected streams, bypass paywalls, defeat access controls, or circumvent a site's download restrictions. DRM/MSE/blob-backed media may be identified as unsupported in a later phase, but protected content will not be decrypted.

## Development
- Node.js 20+
- npm

```bash
npm install
npm run build
```

Load `dist/` in Chrome at `chrome://extensions` with Developer mode enabled using **Load unpacked**.

## Roadmap
1. DOM-based HTML5 discovery and popup download (current).
2. Request metadata and Performance API discovery.
3. Better diagnostics for blob/MSE and adaptive streaming (without DRM circumvention).
4. Download queue, retry handling, and compatibility improvements.
5. Tests, documentation, and Chrome Web Store preparation.

## License
AGPL-3.0-or-later. See [LICENSE](LICENSE).
