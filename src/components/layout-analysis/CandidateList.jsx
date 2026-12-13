import clsx from 'clsx';
import { candidateKey, SUPPORTED_DIFFICULTIES } from '../../features/layoutAnalysis/candidates';

const order = (chart) => SUPPORTED_DIFFICULTIES.indexOf(chart.chartType);

export default function CandidateList({ candidates, selected, onSelect, disabled }) {
  if (!candidates.length) return null;
  return (
    <div className="grid gap-2 md:grid-cols-3" role="radiogroup" aria-label="분석할 채보">
      {candidates.map((song) => {
        const charts = song.charts ? [...song.charts].sort((a, b) => order(a) - order(b)) : [song];
        const active = charts.some((chart) => candidateKey(selected) === candidateKey(chart));
        // Editions with one title and artist share a card; name each chart's edition then.
        const editions = new Set(charts.map((chart) => chart.songKey).filter(Boolean)).size > 1;
        return (
          <section key={song.charts ? song.songKey : candidateKey(song)}
            className={clsx('min-w-0 border bg-panel p-4', active ? 'border-accent' : 'border-line')}>
            <h3 className="break-words text-sm font-medium text-ink">{song.title}</h3>
            <p className="mt-1 break-words text-xs text-muted">{[song.artist, song.version].filter(Boolean).join(' · ')}</p>
            {song.evidence?.length > 0 && <p className="mt-2 text-[11px] text-text2">{song.evidence.join(' · ')}</p>}
            <div className="mt-3 grid gap-1">
              {charts.map((chart) => {
                const checked = candidateKey(selected) === candidateKey(chart);
                const recommended = chart.textageChartKey && song.recommendedTextageChartKey === chart.textageChartKey;
                return (
                  <label key={candidateKey(chart)}
                    className={clsx('flex cursor-pointer items-center gap-2 border px-2 py-2 text-xs',
                      checked ? 'border-accent text-accent' : 'border-line text-text2 hover:border-line-strong')}>
                    <input type="radio" name="layout-analysis-candidate" className="accent-accent"
                      checked={checked} onChange={() => onSelect(chart)} disabled={disabled} />
                    <span className="sr-only">{song.title} </span>
                    <span>{chart.chartType} · ☆{chart.level}</span>
                    {editions && <span className="text-[11px] text-muted">{chart.songKey}</span>}
                    {recommended && <span className="ml-auto text-[11px] text-accent">추천</span>}
                    {!song.charts && Number.isFinite(chart.score) && <span>· {Math.round(chart.score * 100)}%</span>}
                  </label>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
