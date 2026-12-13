import { detectGeometryMultiFrame } from './geometryPipeline.js';
import { recognizeChartText } from './ocr.js';

// Only a side the user picked may hide a badge. The measured playfield can call
// a 2P field 1P, and in single play the active player's slot alone shows one.
export const bannerSide = (geometry) => (geometry?.sideChosen === true ? geometry.side : null);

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
  const ocr = await recognizeChartText(video, progress, media.contentRect, { v2, side: bannerSide(geometry) });
  return { geometry, ocr };
}
