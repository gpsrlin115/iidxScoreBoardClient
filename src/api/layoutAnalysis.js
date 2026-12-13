import { cleanSongSearch } from '../features/layoutAnalysis/songSearch.js';
import apiClient from './client';
import { buildAutoPayload, buildLayoutMatchPayload } from '../features/layoutAnalysis/payload.js';
import { candidateQueryParams, candidateScreenOcr } from '../features/layoutAnalysis/candidates.js';

export const layoutAnalysisApi = {
  async getYouTubeMetadata(youtubeUrl) {
    const response = await apiClient.post('/layout-analyses/youtube/metadata', { youtubeUrl });
    return response.data;
  },

  async findCandidates({ videoId = null, query = '', titles = [], difficulties = [], artists = [], difficulty = null }) {
    // The catalogue and the hand-picked difficulty are query parameters. A
    // difficulty folded into screenOcr would only be a ranking hint, and the
    // server filters the index exactly when it arrives as a parameter.
    const response = await apiClient.post('/layout-analyses/candidates', {
      videoId,
      query,
      screenOcr: candidateScreenOcr({ titles, difficulties, artists }),
    }, { params: candidateQueryParams(difficulty) });
    return response.data;
  },

  async match({ inputSource, videoId = null, chartId = null, textageChartKey = null, observedNotes }) {
    const payload = buildLayoutMatchPayload({ inputSource, videoId, chartId, textageChartKey, observedNotes });
    return postNotes('/layout-analyses/match', payload);
  },

  async findSongs(request) {
    const response = await apiClient.post('/layout-analyses/v2/candidates', cleanSongSearch(request));
    return response.data;
  },

  async analyze(input) {
    return postNotes('/layout-analyses/v3/analyze', buildAutoPayload(input));
  },
};

const postNotes = async (url, payload) => {
  const serialized = JSON.stringify(payload);
  if (new TextEncoder().encode(serialized).length > 1_000_000) {
    throw new Error('배열 분석 요청은 1MB 이하여야 합니다.');
  }
  const response = await apiClient.post(url, payload);
  return response.data;
};
