import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDateTime } from '../../../i18n/format.js';
import { RadarButton } from '../RadarUi';
import { fileIssue } from './files.js';
import { requestIssue, responseIssue } from './model.js';
import { growthApi } from './api.js';
import GrowthResults from './GrowthResults';

function FilePicker({ name, files, onChange }) {
  const { t } = useTranslation();
  const previous = name === 'previous';
  const input = useRef(null);
  const label = t('radarGrowth.' + name);
  const clear = () => {
    input.current.value = '';
    onChange([]);
    input.current.focus();
  };
  return <div className="min-w-0 space-y-2">
    <div className="flex items-center justify-between gap-2">
      <label htmlFor={'growth-' + name} className="text-sm text-ink">{label}</label>
      <span className="shrink-0 text-xs text-muted">{t(previous ? 'radarGrowth.optional' : 'radarGrowth.required')}</span>
    </div>
    <div className="flex items-center gap-2">
      <input ref={input} id={'growth-' + name} name={name} type="file" multiple={previous} accept=".csv" required={!previous}
        aria-describedby="growth-files-help" autoComplete="off"
        onChange={(event) => onChange(Array.from(event.currentTarget.files ?? []))}
        className="min-h-11 min-w-0 flex-1 truncate rounded border border-line-strong bg-panel px-2 py-2 text-sm text-muted file:mr-3 file:cursor-pointer file:border-0 file:bg-transparent file:text-sm file:text-ink focus-visible:outline-accent" />
      {!!files.length && <button type="button" className="min-h-11 shrink-0 px-2 text-xs text-text2 underline focus-visible:outline-accent"
        aria-label={t('radarGrowth.clearFiles', { label })} onClick={clear}>{t('radarGrowth.clear')}</button>}
    </div>
  </div>;
}

export default function GrowthCalculator({ summary, reload }) {
  const { t } = useTranslation();
  const [current, setCurrent] = useState([]);
  const [previous, setPrevious] = useState([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [result, setResult] = useState(null);
  const [open, setOpen] = useState(true);
  const pending = useRef(null);
  const results = useRef(null);
  const form = useRef(null);
  const selected = Boolean(current.length || previous.length);
  const issue = fileIssue(current[0], previous, summary.iidxId);
  const problem = selected && issue ? issue : message;

  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    if (!result) return;
    const target = open ? form.current : results.current;
    const focus = open ? form.current?.elements.namedItem('current') : target;
    focus?.focus({ preventScroll: true });
    target?.scrollIntoView?.({ block: 'start', behavior: 'instant' });
  }, [result, open]);

  function cancel() {
    pending.current?.abort();
    pending.current = null;
    setBusy(false);
    setMessage('');
    setResult(null);
  }

  function change(setter, files) {
    cancel();
    setter(files);
  }

  async function calculate(event) {
    event.preventDefault();
    if (issue || pending.current) return;
    const request = new AbortController();
    pending.current = request;
    setResult(null);
    setMessage('');
    setBusy(true);
    try {
      const response = await growthApi.calculate(current[0], previous, request.signal);
      if (request.signal.aborted || request !== pending.current) return;
      const invalid = responseIssue(response, summary);
      if (invalid) setMessage(invalid);
      else {
        setResult(response);
        setOpen(false);
      }
    } catch (error) {
      if (!request.signal.aborted && request === pending.current) setMessage(requestIssue(error));
    } finally {
      if (!request.signal.aborted && request === pending.current) {
        pending.current = null;
        setBusy(false);
      }
    }
  }

  return <div className="space-y-5">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-xl text-ink">{t('radarGrowth.heading')}</h1>
        <p className="mt-1 text-xs leading-5 text-muted">
          {t('radarGrowth.imported', { date: formatDateTime(summary.importedAt) })}
        </p>
      </div>
    </header>
    <form id="growth-files" ref={form} hidden={!open} onSubmit={calculate} autoComplete="off"
      className="scroll-mt-20 space-y-5 rounded border border-line bg-surface p-4 sm:p-6">
      <div className="space-y-2 text-sm leading-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base text-ink">{t('radarGrowth.formTitle')}</h2>
          {result && <RadarButton aria-expanded="true" aria-controls="growth-files" onClick={() => setOpen(false)}>
            {t('radarGrowth.hideFiles')}
          </RadarButton>}
        </div>
        <p className="text-text2">{t('radarGrowth.explain')}</p>
        <p className="text-muted">{t('radarGrowth.privacy')}</p>
      </div>
      <div className="grid gap-5 md:grid-cols-2">
        <FilePicker name="current" files={current} onChange={(files) => change(setCurrent, files)} />
        <FilePicker name="previous" files={previous} onChange={(files) => change(setPrevious, files)} />
      </div>
      <div id="growth-files-help" className="space-y-1 text-xs leading-5 text-muted">
        <p>{t('radarGrowth.filesHelp')}</p>
        <p className="break-words">{t('radarGrowth.nameHelp')}</p>
        <p>{t('radarGrowth.historyHelp')}</p>
        <p>{t('radarGrowth.recentPlays')}</p>
      </div>
      {problem && <div role="alert" className="space-y-2 border-l-2 border-danger pl-3 text-sm leading-6 text-ink">
        <p>{t('radarGrowth.errors.' + problem)}</p>
        {['outdated', 'GROWTH_OFFICIAL_REQUIRED'].includes(problem)
          && <RadarButton onClick={reload}>{t('radarGrowth.refresh')}</RadarButton>}
      </div>}
      <div className="flex flex-wrap items-center gap-3">
        <RadarButton type="submit" primary disabled={busy || !!issue}>{t('radarGrowth.calculate')}</RadarButton>
        {busy ? <>
          <p role="status" className="text-sm text-text2">{t('radarGrowth.calculating')}</p>
          <RadarButton onClick={cancel}>{t('radarGrowth.cancel')}</RadarButton>
        </> : selected && <RadarButton onClick={() => {
          cancel();
          form.current.reset();
          setCurrent([]);
          setPrevious([]);
        }}>{t('radarGrowth.reset')}</RadarButton>}
      </div>
    </form>
    {result && <GrowthResults data={result} hasPrevious={previous.length > 0} headingRef={results}
      editFiles={open ? null : () => setOpen(true)} />}
  </div>;
}
