import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import StackedBar from '../common/StackedBar';
import SongTile from './SongTile';
import TierSongChip from './TierSongChip';
import { buildClearStack, isClearTypeCleared } from '../../utils/clearTypes';
import { flareSky } from '../background/starfieldBus';
import { measureTierSongLabels } from '../../utils/tierSongLayout';

// Some legacy entries have neither a chart id nor a difficulty. Include the
// row and position to distinguish repeats without putting scores in history.
const songKey = (tier, song, index) => JSON.stringify([
  song.level, song.playStyle, tier, index, song.chartId, song.title, song.difficulty,
]);

const InteractiveTierRows = (props) => {
  const location = useLocation();
  const navigate = useNavigate();
  const readyLocation = useRef(location);

  // Consume each entry once until the router commits the next one. This also
  // keeps the handlers stable for the hundreds of unchanged song buttons.
  useLayoutEffect(() => {
    readyLocation.current = location;
  }, [location]);

  const openDialog = useCallback((key, { level, playStyle }) => {
    const current = readyLocation.current;
    if (!current) return;
    readyLocation.current = null;
    const { pathname, search, hash, state } = current;
    navigate({ pathname, search, hash }, {
      state: { ...state, tierSong: { key, level, playStyle } },
      replace: Boolean(state?.tierSong),
      preventScrollReset: true,
    });
  }, [navigate]);

  const closeDialog = useCallback(() => {
    if (!readyLocation.current?.state?.tierSong) return;
    readyLocation.current = null;
    navigate(-1);
  }, [navigate]);

  return (
    <TierGrid
      {...props}
      selectedKey={location.state?.tierSong?.key}
      onOpen={openDialog}
      onClose={closeDialog}
    />
  );
};

const TierRows = (props) => (
  props.readOnly ? <TierGrid {...props} /> : <InteractiveTierRows {...props} />
);

/**
 * One row per tier: a sticky left-hand label/stats column next to the
 * tier's wrapped song chips.
 *
 * `top-16` is a fixed contract with TopBar.jsx's `h-16` (64px) height — this
 * column settles directly under the sticky top bar. Changing TopBar's
 * height without updating this offset reopens a gap or overlap here.
 */
const TierGrid = ({ tiers, dense, readOnly, exportImage = false, selectedKey, onOpen, onClose }) => {
  const tableRef = useRef(null);

  // Forward may have replaced the entire table or dismissed a share dialog.
  // Give the focus trap the restored tile as its return target before it mounts.
  useLayoutEffect(() => {
    if (selectedKey) {
      tableRef.current?.querySelector('button[aria-expanded="true"]')?.focus({ preventScroll: true });
    }
  }, [selectedKey]);

  useEffect(() => {
    const table = tableRef.current;
    if (exportImage || !table) return undefined;

    let frame;
    let active = true;
    const measure = () => {
      if (active) measureTierSongLabels(table, window.matchMedia('(min-width: 768px)').matches);
    };
    const scheduleMeasure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(scheduleMeasure);
    observer?.observe(table);
    window.addEventListener('resize', scheduleMeasure);
    document.fonts?.addEventListener('loadingdone', scheduleMeasure);
    document.fonts?.ready.then(scheduleMeasure);
    scheduleMeasure();

    return () => {
      active = false;
      cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener('resize', scheduleMeasure);
      document.fonts?.removeEventListener('loadingdone', scheduleMeasure);
    };
  }, [tiers, dense, exportImage]);

  return (
    <div ref={tableRef} data-tier-rows={exportImage || undefined}>
      {tiers.map(({ tier, songs }) => {
        const clearedCount = songs.filter((song) => isClearTypeCleared(song.clearType)).length;
        const pct = songs.length > 0 ? Math.round((clearedCount / songs.length) * 100) : 0;

        const segments = buildClearStack(songs).map((segment) => ({
          key: segment.key,
          pct: segment.pct,
          background: segment.solid,
          opacity: segment.key === 'NO_PLAY' ? 0.35 : 1,
          title: `${segment.label} ${segment.count}곡`,
        }));

        return (
          <div
            key={tier}
            className="grid grid-cols-[104px_minmax(0,1fr)] gap-[18px] border-b border-line-weak py-[14px]"
            onMouseEnter={readOnly ? undefined : flareSky}
          >
            <div className={readOnly ? 'self-start' : 'sticky top-16 self-start'}>
              <div
                className="font-num text-[19px] font-semibold text-ink"
                style={exportImage ? { fontFamily: "var(--tier-export-font, 'Space Grotesk', 'IBM Plex Sans JP', 'Gothic A1', sans-serif)" } : undefined}
              >
                {tier}
              </div>
              <div className="font-num tnum text-[12px] text-muted">
                {clearedCount}/{songs.length} · {pct}%
              </div>
              <StackedBar segments={segments} height={5} rounded className="mt-[6px]" />
            </div>

            <div className="flex flex-wrap content-start" style={{ gap: dense ? 2 : 4 }}>
              {songs.map((song, index) => {
                const key = songKey(tier, song, index);
                return readOnly ? (
                  <TierSongChip key={key} song={song} dense={dense} exportImage={exportImage} />
                ) : (
                  <SongTile
                    key={key}
                    song={song}
                    dense={dense}
                    songKey={key}
                    isDialogOpen={selectedKey === key}
                    onOpen={onOpen}
                    onClose={onClose}
                  />
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
};

export default TierRows;
