import apiClient from '../../../api/client';

export const growthApi = {
  async calculate(current, previous, signal) {
    const form = new FormData();
    form.append('current', current);
    previous.forEach((file) => form.append('previous', file));
    const { data } = await apiClient.post('/note-radar/growth', form, { signal, timeout: 30000 });
    return data;
  },
};
