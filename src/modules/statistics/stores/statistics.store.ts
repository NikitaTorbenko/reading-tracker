import { defineStore } from 'pinia';
import { computeReadingStatistics, type ReadingStatistics } from '../services/statistics.service';

export const useStatisticsStore = defineStore('statistics', {
  state: () => ({
    data: null as ReadingStatistics | null,
    isLoading: false,
    error: null as string | null,
  }),

  actions: {
    async load() {
      this.isLoading = true;
      this.error = null;
      try {
        this.data = await computeReadingStatistics();
      } catch (error) {
        this.error =
          error instanceof Error ? error.message : 'Не удалось рассчитать статистику.';
        console.error('[statistics] load failed', error);
      } finally {
        this.isLoading = false;
      }
    },
  },
});
