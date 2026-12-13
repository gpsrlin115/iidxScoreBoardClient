// Estimate travel in local windows, without chart timing or an assumed scroll
// speed. A simultaneous flash across rows cannot vote for positive travel.
const MAX_LAG = 450;
const WINDOW_MS = 4000;
const median = values => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];

function estimateDelay(events, other, direction, tolerance) {
  const differences = [];
  const byLane = Array.from({ length: 8 }, () => []);
  for (const event of other) byLane[event.lane].push(event.timeMs);
  for (const event of events) {
    for (const time of byLane[event.lane]) {
      const lag = direction * (time - event.timeMs);
      if (lag > tolerance * 0.65 && lag <= MAX_LAG) differences.push(lag);
    }
  }
  if (!differences.length) return null;
  differences.sort((a, b) => a - b);
  let first = 0, peak = [];
  for (let end = 0; end < differences.length; end++) {
    while (differences[end] - differences[first] > 1.6 * tolerance) first++;
    if (end - first + 1 > peak.length) peak = differences.slice(first, end + 1);
  }
  if (peak.length < Math.max(5, events.length * 0.35)) return null;
  // Require actual one-to-one support across multiple lanes, not a dense jack.
  const delay = median(peak) * direction;
  const lanes = new Set();
  let support = 0;
  for (const event of events) {
    const times = byLane[event.lane];
    const i = times.findIndex(time => Math.abs(time - event.timeMs - delay) <= tolerance);
    if (i >= 0) {
      lanes.add(event.lane);
      times.splice(i, 1);
      support++;
    }
  }
  return support >= Math.max(5, events.length * 0.35) && lanes.size >= 3 ? delay : null;
}

const between = (events, start, end) => events.filter(e => e.timeMs >= start && e.timeMs < end);

function mergeWindow(bands, best, start, end, tolerance) {
  const base = between(best.events, start, end);
  if (base.length < 6) return null;
  const aligned = [];
  for (const band of bands) {
    const dy = band.bandY - best.bandY;
    if (!dy) continue;
    const events = between(band.events, start - MAX_LAG, end + MAX_LAG);
    const delay = estimateDelay(base, events, Math.sign(dy), tolerance);
    if (delay !== null) aligned.push({ dy, delay, events, slope: delay / dy });
  }
  if (aligned.length < 2) return null;
  const slope = median(aligned.map(item => item.slope));
  const usable = aligned.filter(item => Math.abs(item.delay - slope * item.dy) <= tolerance * 1.5);
  if (usable.length < 2) return null;
  const lanes = Array.from({ length: 8 }, () => []);
  for (const { dy, delay, events } of [...usable, { dy: 0, delay: 0, events: base }]) {
    for (const event of events) {
      const time = event.timeMs - delay;
      if (time >= start && time < end) lanes[event.lane].push({ dy, time, event });
    }
  }
  const result = [];
  for (const points of lanes) {
    points.sort((a, b) => a.time - b.time);
    let group = [];
    function flush() {
      if (group.length < 2) return;
      const anchor = group.find(p => p.dy === 0) || group[0];
      const timeMs = median(group.map(p => p.time));
      result.push({ ...anchor.event, timeMs, quality: Math.min(1, group.length / (usable.length + 1)) });
    }
    for (const point of points) {
      if (group.length && point.time - group[0].time > 1.5 * tolerance) { flush(); group = []; }
      if (!group.some(p => p.dy === point.dy)) group.push(point);
    }
    flush();
  }
  if (result.length < base.length * 0.65 || result.length > base.length * 1.6) return null;
  return result;
}

export function fuseBands(bands, best, segments) {
  if (bands.length < 3 || !best.fps) return best;
  const tolerance = Math.min(36, Math.max(10, 1100 / best.fps));
  const cuts = new Set([0, best.durationMs + 0.001]);
  for (const segment of segments) {
    for (const point of [segment.startMs, segment.endMs]) {
      if (point > 0 && point < best.durationMs) cuts.add(point);
    }
  }
  const boundaries = [...cuts].sort((a, b) => a - b);
  const events = [];
  let fusedWindows = 0;
  for (let i = 1; i < boundaries.length; i++) {
    for (let start = boundaries[i - 1]; start < boundaries[i]; start += WINDOW_MS) {
      const end = Math.min(start + WINDOW_MS, boundaries[i]);
      const merged = mergeWindow(bands, best, start, end, tolerance);
      if (merged) fusedWindows++;
      events.push(...(merged || between(best.events, start, end)));
    }
  }
  if (!fusedWindows) return best;
  events.sort((a, b) => a.timeMs - b.timeMs || a.lane - b.lane);
  const laneEventCounts = Array(8).fill(0);
  for (const event of events) laneEventCounts[event.lane]++;
  if (laneEventCounts.some((n, i) => n < 2 && best.laneEventCounts[i] >= 2)) return best;
  return { ...best, events, laneEventCounts, fusedWindows };
}
