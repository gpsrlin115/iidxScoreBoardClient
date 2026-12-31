import { useTranslation } from 'react-i18next';
import { increase, percent } from './model.js';

function Goal({ chart, attribute, type }) {
  const { t } = useTranslation();
  const { currentExScore, previousExScore } = chart;
  const { firstExScore, targetExScore, category } = attribute;
  const from = currentExScore > 0;
  const reference = type === 'REPLAY' ? previousExScore : targetExScore;
  const gap = reference - firstExScore;
  const lower = type === 'REPLAY' ? 'belowRecord' : 'belowTarget';
  const name = t('radarGrowth.attributes.' + category);
  const change = <span className="font-num tnum text-sm text-ink">{increase(attribute.increase, t)}</span>;
  if (targetExScore === firstExScore && gap <= 0) {
    return <p className="text-sm leading-6 text-ink">
      {t(from ? 'radarGrowth.direct' : 'radarGrowth.goal', {
        currentExScore, targetExScore, points: targetExScore - currentExScore, attribute: name,
      })}{' '}{change}
    </p>;
  }
  return <div className="space-y-1">
    <p className="text-sm leading-6 text-ink">
      {t(from ? 'radarGrowth.firstFromCurrent' : 'radarGrowth.first', {
        currentExScore, firstExScore, attribute: name,
      })}
    </p>
    {from && <p className="text-xs leading-5 text-text2">
      {t('radarGrowth.raiseBy', { points: firstExScore - currentExScore })}
    </p>}
    {type !== 'SMALL' && gap > 0 && <p className="text-xs leading-5 text-text2">
      {t('radarGrowth.' + lower, { gap, reference })}
    </p>}
    <p className="text-xs leading-5 text-muted">
      {t('radarGrowth.goal', { targetExScore, attribute: name })}{' '}{change}
    </p>
  </div>;
}

function Stat({ label, children }) {
  return <div className="min-w-0">
    <dt className="text-xs leading-5 text-muted">{label}</dt>
    <dd className="mt-1 text-lg leading-6 text-ink">{children}</dd>
  </div>;
}

const knownIssues = ['NO_TIER', 'TOO_FEW_SONGS', 'NO_COMPARISONS'];

function Estimates({ stats, issue }) {
  const { t } = useTranslation();
  const border = 'border-line max-lg:border-t max-lg:pt-3 lg:border-l lg:pl-4';
  if (stats.chance == null && stats.expectedIncrease == null) {
    const reason = knownIssues.includes(issue) ? issue : 'UNKNOWN';
    return <p className={border + ' text-sm leading-6 text-text2'}>
      {t('radarGrowth.estimateIssue.' + reason)}
    </p>;
  }
  return <dl className={border + ' grid grid-cols-2 gap-3'}>
    <Stat label={t('radarGrowth.chance')}>
      <span className={stats.chance == null ? 'text-sm' : 'font-num tnum'}>{percent(stats.chance, t)}</span>
    </Stat>
    <Stat label={t('radarGrowth.expected')}>
      <span className={stats.expectedIncrease == null ? 'text-sm' : 'font-num tnum'}>
        {increase(stats.expectedIncrease, t)}
      </span>
    </Stat>
  </dl>;
}

export default function GrowthChart({ row, type, singleCategory }) {
  const { t } = useTranslation();
  const { rank, chart, attributes, stats } = row;
  const { previousExScore, predictedExScore, belowPreviousChance, belowPreviousIncrease } = chart;
  const partial = type === 'REPLAY' && !singleCategory && belowPreviousChance != null && belowPreviousIncrease != null;
  return <li className="rounded border border-line bg-surface p-4 sm:p-5" value={rank}>
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_minmax(14rem,0.8fr)]">
      <div className="flex min-w-0 items-start gap-3">
        <span className="font-num tnum min-w-6 text-lg text-muted">{rank}</span>
        <div className="min-w-0 space-y-1">
          <h3 className="text-base leading-6 text-ink [overflow-wrap:anywhere]" dir="auto">{chart.title}</h3>
          <p className="font-mono text-xs leading-5 text-muted">☆{chart.level} · {chart.chartType}</p>
          {!chart.currentExScore && <p className="text-xs leading-5 text-text2">{t('radarGrowth.absent')}</p>}
          {type === 'REPLAY' && previousExScore > 0 && <p className="text-xs leading-5 text-text2">
            {t('radarGrowth.prior', { previousExScore })}
          </p>}
          {predictedExScore != null && <p className="text-xs leading-5 text-text2">
            {t('radarGrowth.predicted', { predictedExScore })}
          </p>}
        </div>
      </div>
      <div className="space-y-2">
        {attributes.map((attribute) => <Goal key={attribute.category} chart={chart} attribute={attribute} type={type} />)}
      </div>
      <Estimates stats={stats} issue={chart.estimateIssue} />
    </div>
    {partial && <p className="mt-3 border-t border-line pt-3 text-xs leading-5 text-text2">
      {t('radarGrowth.partial', {
        chance: percent(belowPreviousChance, t), increase: increase(belowPreviousIncrease, t),
      })}
    </p>}
  </li>;
}
