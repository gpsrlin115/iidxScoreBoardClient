import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CATEGORIES } from '../model.js';
import { RadarButton } from '../RadarUi';
import GrowthChart from './GrowthChart';
import { matchingCharts } from './model.js';

const all = { category: '', level: '', record: '', search: '' };
const control = 'min-h-11 min-w-0 rounded border border-line-strong bg-panel px-3 text-sm text-ink focus-visible:outline-accent';

function GrowthFilters({ categories, filters, setFilters, filtered }) {
  const { t } = useTranslation();
  const update = (key) => (event) => setFilters({ ...filters, [key]: event.target.value });
  return <div className="grid grid-cols-2 gap-2 md:grid-cols-[minmax(160px,2fr)_1fr_1fr_1.2fr_auto]">
    <input type="search" value={filters.search} onChange={update('search')} autoComplete="off"
      aria-label={t('radarGrowth.search')} placeholder={t('radarGrowth.search')}
      className={control + ' col-span-2 max-md:text-base md:col-span-1'} />
    <select value={filters.category} onChange={update('category')} aria-label={t('radarGrowth.category')} className={control}>
      <option value="">{t('radarGrowth.allCategories')}</option>
      {categories.map((key) => <option key={key} value={key}>{t('radarGrowth.attributes.' + key)}</option>)}
    </select>
    <select value={filters.level} onChange={update('level')} aria-label={t('radarGrowth.level')} className={control}>
      <option value="">{t('radarGrowth.allLevels')}</option>
      {[12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((level) => <option key={level} value={level}>☆{level}</option>)}
    </select>
    <select value={filters.record} onChange={update('record')} aria-label={t('radarGrowth.record')} className={control}>
      <option value="">{t('radarGrowth.allRecords')}</option>
      <option value="present">{t('radarGrowth.present')}</option>
      <option value="absent">{t('radarGrowth.absent')}</option>
    </select>
    <RadarButton disabled={!filtered} onClick={() => setFilters(all)}>{t('radarGrowth.clearFilters')}</RadarButton>
  </div>;
}

export default function GrowthResults({ data, hasPrevious, headingRef, editFiles }) {
  const { t } = useTranslation();
  const { sections, matchedCharts, scoredCharts, previousCharts, sampleCount, skippedCategories } = data;
  const [active, setActive] = useState(() => sections.find((s) => s.charts.length)?.type ?? sections[0].type);
  const [filters, setFilters] = useState(all);
  const filtered = Object.values(filters).some(Boolean);
  const { charts } = sections.find((s) => s.type === active);
  const noHistory = active === 'REPLAY' && !hasPrevious;
  const rows = noHistory ? [] : matchingCharts(charts, filters);
  const categories = CATEGORIES.filter((c) => !skippedCategories.includes(c));
  const message = noHistory ? 'noHistory' : !charts.length ? 'noCharts' : 'noMatches';

  return <section aria-labelledby="growth-title" className="space-y-3 sm:space-y-4">
    <div className="space-y-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="growth-title" ref={headingRef} tabIndex={-1} className="scroll-mt-24 text-lg text-ink focus:outline-none">
          {t('radarGrowth.results')}
        </h2>
        {editFiles && <RadarButton aria-expanded="false" aria-controls="growth-files" onClick={editFiles}>
          {t('radarGrowth.editFiles')}
        </RadarButton>}
      </div>
      <p className="text-xs leading-5 text-muted">
        {t('radarGrowth.counts', { matchedCharts, scoredCharts })}
        {hasPrevious && ' ' + t('radarGrowth.previousCount', { previousCharts })}
      </p>
      {!!skippedCategories.length && <p role="status" className="text-sm leading-6 text-text2">
        {t('radarGrowth.skipped', { names: skippedCategories.map((k) => t('radarGrowth.attributes.' + k)).join(', ') })}
      </p>}
    </div>
    <div className="grid grid-cols-3 gap-2" role="group" aria-label={t('radarGrowth.chooseType')}>
      {sections.map(({ type, charts: list }) => <button key={type} type="button" aria-pressed={type === active}
        className={'min-w-0 rounded border px-1 py-3 text-center text-sm leading-5 [overflow-wrap:anywhere] focus-visible:outline-accent sm:px-4 sm:text-left sm:text-base ' +
          (type === active ? 'border-accent bg-accent/10 text-ink' : 'border-line bg-surface text-muted hover:border-accent')}
        onClick={() => setActive(type)}>
        <span className="block font-medium">{t('radarGrowth.types.' + type)}</span>
        <span className={'mt-1 block text-xs ' + (type === active ? 'text-accent' : 'text-muted')}>
          {type === 'REPLAY' && !hasPrevious ? t('radarGrowth.needPrevious') : t('radarGrowth.total', { size: list.length })}
        </span>
      </button>)}
    </div>
    {!noHistory && <p className="text-sm leading-6 text-text2">
      {t('radarGrowth.descriptions.' + active)}
      {active === 'NEW' && !hasPrevious && ' ' + t('radarGrowth.missingHistory')}
    </p>}
    {!noHistory && <>
      <details className="space-y-1 text-xs leading-5 text-muted">
        <summary className="min-h-11 cursor-pointer py-3 text-sm text-text2 focus-visible:outline-accent">
          {t('radarGrowth.method')}
        </summary>
        <p>{t('radarGrowth.order')}</p>
        <p>{t('radarGrowth.averaging')}</p>
        <p>{sampleCount ? t('radarGrowth.uncertainty', { sampleCount }) : t('radarGrowth.noSample')}</p>
      </details>
      <GrowthFilters categories={categories} filters={filters} setFilters={setFilters} filtered={filtered} />
    </>}
    <div role="status" aria-live="polite" className="text-sm leading-6 text-text2">
      {!rows.length ? t('radarGrowth.' + message)
        : t('radarGrowth.shown', { type: t('radarGrowth.types.' + active), size: rows.length })}
    </div>
    {!!rows.length && <ol className="space-y-3">
      {rows.map((row) => <GrowthChart key={active + '-' + row.chart.chartId + '-' + filters.category}
        row={row} type={active} singleCategory={!!filters.category} />)}
    </ol>}
  </section>;
}
