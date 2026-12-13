import { useCallback, useRef, useState } from 'react';
import { layoutAnalysisApi } from '../../api/layoutAnalysis';
import { ENABLE_BAND_FUSION } from '../../config/features';
import { chartIdentity } from './candidates';
import { describeMatch, selectionAfterRematch } from './matchResult';
import { extractionProblem } from './observedNotes';
import { startAnalysis } from './analysisRun';
import { readBanner, sourceForAnalysis } from './prepareAnalysis';
import { checkedAutoResult, repeatedLaneProblem } from './analysisQuality';

const PREPARE = '영상, 분석 영역과 정확한 채보를 모두 준비하세요.';

export function useLayoutRun({ setStatus, setProgress, setCandidates, setSelected, setOcr }) {
  const token = useRef(null);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState(null);
  const [keptNotes, setKeptNotes] = useState(null);

  const stopRun = useCallback(() => {
    token.current?.cancel?.();
    token.current = null;
    setRunning(false);
  }, []);

  const analyze = async (media, { chart, automatic = false, reuse = false, suggested = false, request }) => {
    if (token.current || (!automatic && !chartIdentity(chart))) return;
    const job = {};
    token.current = job;
    const valid = media.sessionGuard();
    const current = () => token.current === job && valid();
    const { mode, youtube } = media;
    const shared = mode === 'youtube';
    let capturing = false;
    setRunning(true);
    setProgress(0);
    try {
      let observedNotes = keptNotes;
      let search;
      if (!reuse) {
        const video = media.activeVideo();
        if (!media.mediaReady || !video) throw new Error(automatic ? '영상을 준비하세요.' : PREPARE);
        let geometry = media.geometry;
        if (automatic) {
          setStatus('플레이필드와 곡 정보를 확인하고 있습니다…');
          const prepared = await readBanner(media, current, () => {}, true, true);
          if (!current()) return;
          geometry = prepared.geometry;
          setOcr(prepared.ocr);
          search = request(prepared.ocr);
        }
        if (!geometry) throw new Error(automatic ? '분석 영역을 먼저 실측하거나 보정하세요.' : PREPARE);
        if (geometry.source === 'browser-auto-fallback') {
          throw new Error(automatic ? '분석 영역을 먼저 실측하거나 보정하세요.'
            : '자동 검출하거나 좌표 하나를 수정해 플레이필드 영역을 확인하세요.');
        }
        const { source, durationMs } = sourceForAnalysis(media, video);
        setResult(null);
        setKeptNotes(null);
        setStatus(!shared
          ? `${Math.round(source.startSeconds)}초부터 ${Math.round(durationMs / 1000)}초 구간을 파일에서 바로 읽는 중입니다. 다른 창을 봐도 됩니다…`
          : media.needsPlayerWindow ? '공유 영상을 30초간 수집한 뒤 분석합니다. 영상 공유 창의 재생을 유지하세요…'
            : '영상은 브라우저에 둔 채 노트 이벤트를 추출하는 중입니다…');
        capturing = true;
        const run = startAnalysis({ source, durationMs, geometry, width: video.videoWidth, height: video.videoHeight,
          fusion: automatic && ENABLE_BAND_FUSION, onProgress: ratio => current() && setProgress(ratio * 100) });
        job.cancel = run.cancel;
        observedNotes = await run.result;
        if (!current()) return;
        // Kept even when the capture is refused: the result panel shows the capture
        // measurements and offers the diagnostics file for exactly that case.
        setKeptNotes(observedNotes);
        const problem = (automatic && repeatedLaneProblem(observedNotes)) || extractionProblem(observedNotes);
        if (problem) {
          setResult({ status: 'NOT_SENT', clientProblem: problem });
          setStatus(problem);
          return;
        }
      }
      if (!observedNotes) return;
      const input = { inputSource: shared ? 'YOUTUBE_TAB' : 'LOCAL_FILE',
        videoId: shared ? youtube?.videoId : null, observedNotes };
      setStatus(automatic ? '곡, 난이도와 구간별 배치를 대조하고 있습니다…'
        : suggested ? '제안된 채보로 다시 대조하는 중입니다…' : '5,040개 배열 후보를 비교하는 중입니다…');
      const match = automatic ? checkedAutoResult(await layoutAnalysisApi.analyze({ ...input, search }), observedNotes.geometry)
        : await layoutAnalysisApi.match({ ...input, ...chartIdentity(chart) });
      if (!current()) return;
      if (automatic) {
        setCandidates(match.songs || []);
        setSelected(match.status === 'MATCHED' ? selectionAfterRematch(match) : null);
      } else if (reuse) setSelected((previous) => selectionAfterRematch(match) ?? previous);
      setResult(match);
      setProgress(100);
      setStatus(describeMatch(match));
    } catch (error) {
      if (current() && error?.name !== 'AbortError') setStatus(error?.appError?.message || error.message);
    } finally {
      if (token.current === job) {
        stopRun();
        if (valid() && shared && capturing) media.stopTab();
      }
    }
  };

  return { running, result, keptNotes, setResult, setKeptNotes, stopRun, analyze };
}
