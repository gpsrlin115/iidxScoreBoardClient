import { detectGeometryMultiFrame } from './geometryPipeline.js';
import { recognizeChartText } from './ocr.js';

export async function readBanner(media, current, progress, v2) {
  const video = media.activeVideo();
  let geometry = media.geometry;
  if (v2 && geometry?.source === 'browser-auto-fallback') {
    try {
      geometry = await detectGeometryMultiFrame(video, { contentRect: media.contentRect });
      if (current()) media.setGeometry(geometry);
    } catch {
      // The banner can be readable even if the judgement line is hidden.
    }
  }
  if (!current()) return {};
  const side = geometry?.source === 'browser-auto-fallback' ? null : geometry?.side;
  const ocr = await recognizeChartText(video, progress, media.contentRect, { v2, side });
  return { geometry, ocr };
}
