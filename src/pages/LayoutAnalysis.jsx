import { useCallback, useState } from 'react';
import { ENABLE_LAYOUT_V2, ENABLE_LAYOUT_V3 } from '../config/features';
import { songSearchRequest } from '../features/layoutAnalysis/songSearch';
import { useLayoutRun } from '../features/layoutAnalysis/useLayoutRun';
import { readBanner } from '../features/layoutAnalysis/prepareAnalysis';
import CandidateList from '../components/layout-analysis/CandidateList';
import clsx from 'clsx';
import { GEOMETRY_SOURCE_LABEL } from '../features/layoutAnalysis/detector';
import { detectGeometryMultiFrame } from '../features/layoutAnalysis/geometryPipeline';
import { candidateKey, SUPPORTED_DIFFICULTIES } from '../features/layoutAnalysis/candidates';
import { resetAnalysisArtifacts } from '../features/layoutAnalysis/sessionReset';
import { useCandidateSearch } from '../features/layoutAnalysis/useCandidateSearch';
import { describeOcr } from '../features/layoutAnalysis/ocrStatus';
import AnalysisStatus from '../components/layout-analysis/AnalysisStatus';
import ResultPanel from '../components/layout-analysis/ResultPanel';
import MediaSourcePanel from '../components/layout-analysis/MediaSourcePanel';
import GeometryFields from '../components/layout-analysis/GeometryFields';
import { useAnalysisMedia } from '../features/layoutAnalysis/useAnalysisMedia';

const fieldClass = 'w-full border border-line-strong bg-night px-3 py-2 text-sm text-ink outline-none focus:border-accent';
const buttonClass = 'border border-line-strong px-3 py-2 text-xs text-text2 transition hover:border-accent hover:text-ink disabled:cursor-not-allowed disabled:opacity-40';
const errorMessage = (error) => error?.appError?.message || error?.message || String(error);

const LayoutAnalysis = () => {
  const [ocr, setOcr] = useState({ titles: [], difficulties: [], artists: [] });
  const [search, setSearch] = useState('');
  const [manualDifficulty, setManualDifficulty] = useState('');
  const [status, setStatus] = useState('로컬 MP4 파일 또는 YouTube 링크를 준비하세요.');
  const { candidates, selected, setCandidates, setSelected, findCandidates: searchCandidates } = useCandidateSearch({ setStatus });
  const [progress, setProgress] = useState(0);
  const [searching, setSearching] = useState(false);
  const [recognizing, setRecognizing] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const { running, result, keptNotes, setResult, setKeptNotes, stopRun, analyze } = useLayoutRun({
    setStatus, setProgress, setCandidates, setSelected, setOcr,
  });
  const [actionNotice, setActionNotice] = useState('');

  const resetAnalysis = useCallback(
    () => {
      resetAnalysisArtifacts({ setResult, setCandidates, setSelected, setKeptNotes });
      setProgress(0);
      setOcr({ titles: [], difficulties: [], artists: [] });
      setManualDifficulty('');
      setActionNotice('');
    },
    [setCandidates, setSelected, setKeptNotes, setResult],
  );

  const media = useAnalysisMedia({ stopRun, resetAnalysis, setStatus,
    setSearch: ENABLE_LAYOUT_V2 || ENABLE_LAYOUT_V3 ? (title) => { if (!title) setSearch(''); } : setSearch });
  const { mode, youtube, size, geometry, setGeometry, activeVideo, stopTab, mediaReady } = media;
  const busy = running || recognizing || detecting || searching || media.connecting;
  const request = (value) => songSearchRequest({
    youtube: mode === 'youtube' ? youtube : null, query: search, difficulty: manualDifficulty, ocr: value,
  });

  const updateGeometry = (value) => {
    // Without version 2 or 3 a measured or edited area leaves the banner reading,
    // the candidates and the last result as they were.
    if (!ENABLE_LAYOUT_V2 && !ENABLE_LAYOUT_V3) {
      setGeometry(value);
      return;
    }
    // The difficulty badge is read from the player's own slot.
    if (value.side !== geometry?.side) {
      setOcr({ titles: [], artists: [], difficulties: [] });
      setCandidates([]);
      setSelected(null);
      setStatus('플레이 방향을 변경했습니다. 곡 정보와 난이도를 다시 확인하세요.');
    }
    setGeometry(value);
    setKeptNotes(null);
    setResult(null);
  };

  const findGeometry = async () => {
    if (!mediaReady) return;
    const current = media.sessionGuard();
    setDetecting(true);
    setActionNotice('');
    setStatus('여러 프레임에서 플레이필드와 판정선을 재는 중입니다…');
    try {
      const measured = await detectGeometryMultiFrame(activeVideo(), { contentRect: media.contentRect, advanced: ENABLE_LAYOUT_V3,
        onProgress: (ratio) => current() && setProgress(Math.round(ratio * 100)) });
      if (!current()) return;
      updateGeometry(measured);
      setStatus('판정선과 노트가 보이는 구간까지 실측했습니다. 좌표를 확인하세요.');
    } catch (error) {
      if (current()) { setStatus(errorMessage(error)); setActionNotice(`영역 실측: ${errorMessage(error)}`); }
    } finally {
      setDetecting(false);
      setProgress(0);
    }
  };

  const runOcr = async () => {
    const video = activeVideo();
    if (!mediaReady || !video) return;
    const current = media.sessionGuard();
    setRecognizing(true);
    setActionNotice('');
    setProgress(0);
    setStatus('곡 제목과 난이도 표시를 브라우저에서 인식하는 중입니다…');
    try {
      const { ocr: value } = await readBanner(media, current, (ratio) => current() && setProgress(ratio * 100), ENABLE_LAYOUT_V2);
      if (!current()) return;
      setOcr(value);
      if (ENABLE_LAYOUT_V2 || ENABLE_LAYOUT_V3) {
        // Song candidates are searched from this reading, never from the box.
        setCandidates([]);
        setSelected(null);
      } else if (!search.trim() && value.titles[0]) setSearch(value.titles[0]);
      const artist = value.artists?.at(-1);
      setStatus(describeOcr(value));
      if (value.difficultyConflict) setActionNotice('난이도 표시가 서로 다릅니다. 난이도를 직접 선택하세요.');
      else if (!value.titles.length && !artist) setActionNotice(ENABLE_LAYOUT_V2
        ? '제목을 확인하지 못했습니다. 후보를 찾거나 곡명을 직접 입력하세요.'
        : '곡·난이도 OCR: 제목을 확인하지 못했습니다. 아래 OCR 원문을 확인하세요.');
    } catch (error) {
      if (current()) { setStatus(errorMessage(error)); setActionNotice(`곡·난이도 OCR: ${errorMessage(error)}`); }
    } finally {
      setRecognizing(false);
      setProgress(0);
    }
  };

  const findCandidates = async () => {
    setSearching(true);
    try {
      await searchCandidates(ENABLE_LAYOUT_V2 ? request(ocr) : {
        videoId: mode === 'youtube' ? youtube?.videoId : null, query: search, titles: ocr.titles,
        difficulties: ocr.difficulties, artists: ocr.artists, difficulty: manualDifficulty || null,
      }, ENABLE_LAYOUT_V2, media.sessionGuard());
    } finally { setSearching(false); }
  };

  const replay = (chart) => analyze(media, { chart, reuse: true });

  const cancel = () => {
    stopRun();
    if (mode === 'youtube') stopTab();
    setStatus('분석을 취소했습니다.');
  };

  return (
    <div className="mx-auto grid w-full max-w-[1320px] gap-5 p-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <section className="grid min-w-0 gap-4">
        <div>
          <p className="font-mono text-[9px] uppercase tracking-[.22em] text-accent">video stays in your browser</p>
          <h1 className="mt-1 text-2xl font-medium text-ink">IIDX 랜덤 배치 분석</h1>
          <p className="mt-2 text-sm text-muted">영상은 브라우저에서 처리합니다. 곡 검색에는 곡 정보 영역의 글자를, 배치 대조에는 노트 시각과 레인 정보를 사용합니다.</p>
        </div>

        <MediaSourcePanel media={media} busy={busy} />

        <div className="flex flex-wrap items-center gap-2 border border-line bg-panel p-4">
          <button className={buttonClass} type="button" onClick={findGeometry} disabled={!mediaReady || busy}>영역 실측</button>
          <button className={buttonClass} type="button" onClick={runOcr} disabled={!mediaReady || busy}>곡·난이도 OCR</button>
          <input className={clsx(fieldClass, 'min-w-[220px] flex-1')} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="곡명 직접 검색" disabled={busy} />
          <select className={fieldClass} value={manualDifficulty} onChange={(event) => setManualDifficulty(event.target.value)} disabled={busy} aria-label="난이도 직접 선택">
            <option value="">난이도 자동</option>
            {SUPPORTED_DIFFICULTIES.map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
          <button className={buttonClass} type="button" onClick={findCandidates} disabled={busy}>채보 후보 찾기</button>
        </div>

        {actionNotice && <p role="alert" className="border-l-2 border-danger px-3 text-xs text-danger">{actionNotice}</p>}
        {!ENABLE_LAYOUT_V2 && mode === 'youtube' && ocr.raw?.length > 0 && <details className="border border-line p-3 text-xs text-text2"><summary>OCR 원문 보기</summary><pre className="mt-2 whitespace-pre-wrap break-all">{ocr.raw.join('\n---\n').slice(0, 2000)}</pre></details>}

        <CandidateList candidates={candidates} selected={selected} onSelect={setSelected} disabled={busy} />

        {ENABLE_LAYOUT_V3 && !running && (
          <div className="flex flex-wrap gap-2">
            <button className={buttonClass} type="button" disabled={busy || !mediaReady}
              onClick={() => analyze(media, { automatic: true, request })}>곡과 배치 자동 분석 · 1회 사용</button>
            {keptNotes && result?.status !== 'NOT_SENT' && <button className={buttonClass} type="button" disabled={busy || !candidateKey(selected)}
              onClick={() => replay(selected)}>선택한 채보로 같은 노트 다시 대조 · 1회 사용</button>}
          </div>
        )}

        <div className="flex items-center gap-3 border border-line bg-panel p-4">
          <AnalysisStatus status={status} progress={progress} />
          {running ? <button className={buttonClass} type="button" onClick={cancel}>취소</button> : <button className={clsx(buttonClass, 'border-accent text-accent')} type="button" onClick={() => analyze(media, { chart: selected })} disabled={!mediaReady || !candidateKey(selected) || !geometry || geometry.source === 'browser-auto-fallback' || busy}>30초 분석</button>}
        </div>

        <ResultPanel
          result={result}
          canRematch={Boolean(keptNotes)}
          onRematch={() => analyze(media, { chart: { textageChartKey: result.suggestedTextageChartKey }, reuse: true, suggested: true })}
          busy={busy}
          observedNotes={keptNotes}
          videoId={mode === 'youtube' ? youtube?.videoId ?? null : null}
        />
      </section>

      <aside className="h-fit border border-line bg-panel p-4 lg:sticky lg:top-20">
        <h2 className="text-sm font-medium text-ink">분석 영역</h2>
        <p className="my-3 text-xs text-muted">SUDDEN+·HIDDEN+·LIFT 수치를 추측하지 않고 실제 보이는 영역과 판정선을 사용합니다.</p>
        {geometry && <p className={clsx('mb-3 font-mono text-[10px]', geometry.source === 'browser-auto-fallback' ? 'text-danger' : 'text-accent')}>
          {GEOMETRY_SOURCE_LABEL[geometry.source] || geometry.source}
        </p>}
        <GeometryFields geometry={geometry} size={size} allowSide={ENABLE_LAYOUT_V2 || ENABLE_LAYOUT_V3} onChange={updateGeometry} disabled={busy} />
        <div className="mt-4 border-l-2 border-accent bg-night p-3 text-[11px] leading-relaxed text-muted">서버 요청에는 영상·Blob·이미지가 포함되지 않습니다. YouTube 공유 트랙은 완료·취소·화면 전환 시 정지됩니다.</div>
      </aside>
    </div>
  );
};

export default LayoutAnalysis;
