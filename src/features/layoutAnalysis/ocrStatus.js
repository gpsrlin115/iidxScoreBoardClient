export const describeOcr = (value) => {
  const artist = value.artists?.at(-1);
  if (value.evidence) {
    const level = value.evidence.level;
    const badge = value.difficulties?.[0];
    const fragment = value.evidence.fragments?.[0];
    const parts = [
      value.titles[0] || (fragment && '제목 일부 ' + fragment),
      artist,
      badge && (value.difficultyEvidence === 'COLOR' ? badge + ' 추정' : badge),
      level && '☆' + level,
    ].filter(Boolean);
    if (parts.length) return parts.join(' · ') + ' — 후보 목록에서 곡과 난이도를 확인하세요.';
    return '곡 정보를 확인하지 못했습니다. 영상 제목을 활용하거나 곡명을 직접 검색하세요.';
  }
  return value.titles.length
  ? `읽은 곡명 후보: ${value.titles.slice(0, 3).join(' / ')}${value.difficulties.length ? ` · 난이도 ${value.difficulties.join(', ')}` : ''}${artist ? ` · 아티스트 ${artist}` : ''}`
  : artist ? `제목은 읽지 못했지만 아티스트 줄(${artist})을 읽었습니다. 채보 후보 찾기를 누르면 아티스트로 찾습니다.`
    : value.raw?.some(Boolean) ? '글자는 읽었지만 제목을 확인하지 못했습니다. OCR 원문을 확인하거나 곡명을 직접 검색하세요.'
      : '문자를 읽지 못했습니다. 곡명을 직접 검색하세요.';
};
