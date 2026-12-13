import { laneLayout, sanitizeGeometry } from '../../features/layoutAnalysis/detector';

const GeometryFields = ({ geometry, size, onChange, disabled, allowSide = false }) => {
  if (!geometry) return null;
  const fields = [['X', 'x'], ['Y', 'y'], ['폭', 'width'], ['높이', 'height'],
    ['가시 상단', 'visibleTopY'], ['가시 하단', 'visibleBottomY'], ['판정선', 'judgementY']];
  return <div className="grid grid-cols-2 gap-2">
    {allowSide && geometry.source !== 'browser-auto-fallback' && <label className="col-span-2 grid gap-1 text-[11px] text-label">
      플레이 방향
      <select className="w-full border border-line-strong bg-night px-3 py-2 text-sm text-ink"
        disabled={disabled} value={geometry.side} onChange={({ target }) => onChange({
          ...geometry, ...laneLayout(target.value), side: target.value, sideChosen: true, source: 'browser-manual', confidence: 1,
        })}>
        <option value="P1">1P · 왼쪽 스크래치</option>
        <option value="P2">2P · 오른쪽 스크래치</option>
      </select>
    </label>}
    {fields.map(([label, key]) => <label key={key} className="grid gap-1 text-[11px] text-label">
      {label}
      <input className="w-full border border-line-strong bg-night px-3 py-2 text-sm text-ink outline-none focus:border-accent" type="number"
        value={geometry[key]} disabled={disabled}
        onChange={(event) => onChange(sanitizeGeometry({ ...geometry, [key]: Number(event.target.value),
          source: 'browser-manual', confidence: 1 }, size.width, size.height))} />
    </label>)}
  </div>;
};

export default GeometryFields;
