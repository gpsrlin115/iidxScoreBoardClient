import { Navigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useNoteRadar } from '../features/noteRadar/useNoteRadar';
import GrowthCalculator from '../features/noteRadar/growth/GrowthCalculator';
import { hasGrowthSummary } from '../features/noteRadar/growth/model';

export default function NoteRadarGrowth() {
  const { t } = useTranslation();
  const { owner, revision, summary, loading, error, reload } = useNoteRadar();
  if (loading || error || !summary) return null;
  if (!owner || !hasGrowthSummary(summary)) return <Navigate to="/note-radar" replace />;
  if (summary.catalog?.available === false) {
    return <p role="status" className="border-l-2 border-line-strong p-4 text-sm text-text2">
      {t('radarGrowth.errors.GROWTH_CATALOG_UNAVAILABLE')}
    </p>;
  }

  // Discard files, in-flight requests, filters and results together when the source changes.
  const key = JSON.stringify([owner, revision, summary.iidxId, summary.release, summary.importedAt]);
  return <GrowthCalculator key={key} summary={summary} reload={reload} />;
}
