export const readableArea = (geometry, width, height) => {
  const visible = geometry.visibleBottomY - geometry.visibleTopY;
  return geometry.width >= width * 0.10 && visible > 0
    && geometry.width * visible >= width * height * 0.016;
};

export const sameField = (a, b) => {
  const width = Math.min(a.width, b.width);
  const span = Math.min(a.visibleBottomY - a.visibleTopY, b.visibleBottomY - b.visibleTopY);
  const shared = Math.min(a.visibleBottomY, b.visibleBottomY) - Math.max(a.visibleTopY, b.visibleTopY);
  return a.side === b.side && Math.abs(a.x - b.x) < width * 0.08
    && Math.abs(a.width - b.width) < width * 0.09
    && Math.abs(a.judgementY - b.judgementY) < width * 0.08 && shared >= span * 0.6;
};

// Three neighbouring lanes with virtually the same complete onset sequence are
// typical of reading the judgement effect; a few dense chords are legitimate.
export function repeatedLaneProblem({ events }) {
  const lanes = Array.from({ length: 8 }, () => new Set());
  for (const { lane, timeMs } of events) lanes[lane]?.add(Math.round(timeMs));
  for (let i = 0; i <= 5; i++) {
    const [a, b, c] = lanes.slice(i, i + 3);
    if (Math.min(a.size, b.size, c.size) < 16) continue;
    const common = [...a].filter(time => b.has(time) && c.has(time)).length;
    if (common / Math.max(a.size, b.size, c.size) >= 0.9) {
      return '이웃한 세 레인의 노트가 거의 같은 시각에 반복됩니다. 플레이필드와 판정선을 다시 실측하거나 직접 보정하세요.';
    }
  }
  return null;
}

// A positive rhythm match must agree with the independently measured scratch side.
export function checkedAutoResult(match, geometry) {
  if (match?.status !== 'MATCHED') return match;
  const layout = match.candidates?.[0]?.playedLaneSources;
  const unverified = match.reference?.verified !== true || !match.chart?.textageChartKey;
  const sideConflict = !['P1', 'P2'].includes(geometry?.side) || geometry.side !== match.side;
  const incomplete = match.diagnostics?.comparisonComplete !== true || match.diagnostics?.segmentAgreement !== true
    || typeof layout !== 'string' || !/^[1-7]{7}$/.test(layout) || new Set(layout).size !== 7;
  if (!match.reason && !unverified && !sideConflict && !incomplete) return match;
  return { status: 'AMBIGUOUS', songs: match.songs || [], candidates: [],
    reason: match.reason || (unverified ? 'REFERENCE_UNVERIFIED' : sideConflict ? 'SIDE_CONFLICT' : 'INSUFFICIENT_EVIDENCE') };
}
