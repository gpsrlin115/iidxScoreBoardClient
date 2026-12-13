import { cleanSongSearch } from './songSearch.js';
import { clampObservedNotes } from './observedNotes.js';
import { TEXTAGE_CHART_KEY } from './candidates.js';

const assertObservedNotes = (observedNotes) => {
  if (observedNotes?.schemaVersion !== 'observed-notes-v1') {
    throw new Error('지원하지 않는 노트 이벤트 형식입니다.');
  }
  if (!Array.isArray(observedNotes.events) || observedNotes.events.length > 20_000) {
    throw new Error('노트 이벤트는 20,000개 이하여야 합니다.');
  }
  if (observedNotes.durationMs <= 0 || observedNotes.durationMs > 45_000) {
    throw new Error('분석 구간은 45초 이하여야 합니다.');
  }
};

const cleanGeometry = (geometry) => ({
  x: geometry.x,
  y: geometry.y,
  width: geometry.width,
  height: geometry.height,
  judgementY: geometry.judgementY,
  analysisY: geometry.analysisY,
  visibleTopY: geometry.visibleTopY,
  visibleBottomY: geometry.visibleBottomY,
  laneCenters: geometry.laneCenters || [],
  laneWidths: geometry.laneWidths || [],
  source: geometry.source || 'browser',
  confidence: geometry.confidence ?? 1,
});

export const buildLayoutMatchPayload = ({ inputSource, videoId = null, chartId = null, textageChartKey = null, observedNotes }) => {
  const key = typeof textageChartKey === 'string' && TEXTAGE_CHART_KEY.test(textageChartKey) ? textageChartKey : null;
  const id = Number.isInteger(chartId) && chartId > 0 ? chartId : null;
  // The server accepts exactly one identifier and answers 400 for both or
  // neither, so the same rule is enforced here rather than spending a request.
  if ((key === null) === (id === null)) {
    throw new Error('채보는 textageChartKey 또는 chartId 중 하나로만 지목할 수 있습니다.');
  }
  return {
    inputSource,
    videoId,
    // Only the identifier in use is emitted. The server rejects unknown fields
    // outright and `songKey` is not a request field at all.
    ...(key ? { textageChartKey: key } : { chartId: id }),
    observedNotes: cleanNotes(observedNotes),
  };
};

const cleanNotes = (observedNotes) => {
  const clamped = clampObservedNotes(observedNotes);
  assertObservedNotes(clamped);
  return {
    schemaVersion: clamped.schemaVersion,
    fps: clamped.fps,
    durationMs: clamped.durationMs,
    geometry: cleanGeometry(clamped.geometry),
    stableSegments: (clamped.stableSegments || []).map(({ startMs, endMs }) => ({ startMs, endMs })),
    normalizationProfile: clamped.normalizationProfile || 'BROWSER_H264',
    laneEventCounts: [...clamped.laneEventCounts],
    events: clamped.events.map(({ timeMs, lane, kind = 'tap', quality = 1 }) => ({ timeMs, lane, kind, quality })),
  };
};

export const buildAutoPayload = ({ inputSource, videoId = null, observedNotes, search }) => ({
  inputSource, videoId, observedNotes: cleanNotes(observedNotes), search: search ? cleanSongSearch(search) : null,
});
