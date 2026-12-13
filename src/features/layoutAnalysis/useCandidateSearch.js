import { useState } from 'react';
import { layoutAnalysisApi } from '../../api/layoutAnalysis';

export const useCandidateSearch = ({ setStatus }) => {
  const [candidates, setCandidates] = useState([]);
  const [selected, setSelected] = useState(null);

  const findCandidates = async (input, grouped = false, current = () => true) => {
    try {
      setStatus('ScoreBoard 곡 목록에서 후보를 찾는 중입니다…');
      const response = await (grouped ? layoutAnalysisApi.findSongs(input) : layoutAnalysisApi.findCandidates(input));
      if (!current()) return;
      const items = (grouped ? response.songs : response.candidates) || [];
      setCandidates(items);
      setSelected(null);
      setStatus(items.length
        ? ['정확한 곡과 채보를 선택하세요.', ...(response.warnings || [])].join(' ')
        : response.warnings?.[0] || '후보를 찾지 못했습니다.');
    } catch (error) {
      if (current()) setStatus(error?.appError?.message || error?.message || String(error));
    }
  };

  return { candidates, selected, setCandidates, setSelected, findCandidates };
};
