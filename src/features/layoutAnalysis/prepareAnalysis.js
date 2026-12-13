import { analysisStartSeconds } from './videoSampling.js';
import { supportsRecordedCapture } from './recordedCapture.js';
import { detectGeometryMultiFrame } from './geometryPipeline.js';
import { recognizeChartText } from './ocr.js';

export function sourceForAnalysis(media, video) {
  if (media.mode === 'youtube') {
    if (typeof globalThis.MediaStreamTrackProcessor !== 'function' && !supportsRecordedCapture()) {
      throw new Error('공유 영상 분석에는 최신 데스크톱 Firefox·Chrome·Edge가 필요합니다.');
    }
    return { source: { kind: 'stream', track: media.streamRef.current?.getVideoTracks()[0] }, durationMs: 30000 };
  }
  if (!('VideoDecoder' in window)) {
    throw new Error('로컬 MP4 분석은 Chrome·Edge 94 이상, Firefox 130 이상, Safari 16.4 이상에서 됩니다.');
  }
  const startSeconds = analysisStartSeconds(video);
  const remaining = video.duration - startSeconds;
  if (remaining < 15) {
    throw new Error('남은 구간이 ' + remaining.toFixed(1) + '초뿐입니다. 최소 15초가 필요합니다. 재생바를 앞쪽으로 옮기세요.');
  }
  return { source: { kind: 'file', file: media.fileRef.current, startSeconds }, durationMs: Math.min(30000, remaining * 1000) };
}

// Only a side the user picked may hide a badge. The measured playfield can call
// a 2P field 1P, and in single play the active player's slot alone shows one.
export const bannerSide = (geometry) => (geometry?.sideChosen === true ? geometry.side : null);

export async function readBanner(media, current, progress, v2, auto = false) {
  const video = media.activeVideo();
  let geometry = media.geometry;
  if (v2 && (geometry?.source === 'browser-auto-fallback' || (auto && geometry?.source !== 'browser-manual'))) {
    try {
      geometry = await detectGeometryMultiFrame(video, { contentRect: media.contentRect, advanced: auto });
      if (current()) media.setGeometry(geometry);
    } catch (error) {
      // The banner can be readable even if the judgement line is hidden.
      if (auto) throw error;
    }
  }
  if (!current()) return {};
  try {
    const ocr = await recognizeChartText(video, progress, media.contentRect, { v2, side: bannerSide(geometry) });
    return { geometry, ocr };
  } catch (error) {
    // Independent rhythm search remains available without the OCR language files.
    if (!auto) throw error;
    return { geometry, ocr: { titles: [], artists: [], difficulties: [] } };
  }
}
