<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { RouterLink } from 'vue-router';
import {
  Award,
  BookOpen,
  CalendarDays,
  ChartColumn,
  Heart,
  Quote,
  Star,
} from 'lucide-vue-next';
import { useStatisticsStore } from '../stores/statistics.store';
import { BOOK_STATUS_LABELS, BOOK_STATUSES } from '../../library/types/book';
import { useObjectUrl } from '../../../shared/composables/useObjectUrl';

const statistics = useStatisticsStore();
const { getUrl } = useObjectUrl();

onMounted(() => {
  void statistics.load();
});

const data = computed(() => statistics.data);
const maxMonthly = computed(() =>
  Math.max(1, ...(data.value?.monthly.map((m) => Math.max(m.finished, m.started)) ?? [1])),
);
const unlockedCount = computed(
  () => data.value?.achievements.filter((a) => a.unlocked).length ?? 0,
);
</script>

<template>
  <div class="page statistics-page">
    <header class="page-header">
      <div>
        <p class="placeholder-eyebrow">О читательском пути</p>
        <h2 class="section-title">Статистика и достижения</h2>
        <p class="page-lead">
          Показатели рассчитываются из сохранённых книг, дневника, оценок и дней чтения — без привязки к экрану.
        </p>
      </div>
      <button type="button" class="btn btn-secondary" @click="statistics.load()">Обновить</button>
    </header>

    <p v-if="statistics.error" class="error-banner" role="alert">{{ statistics.error }}</p>
    <p v-if="statistics.isLoading && !data" class="criteria-empty">Рассчитываем статистику…</p>

    <template v-if="data">
      <section class="stats-grid" aria-label="Основные показатели">
        <article class="stat-card">
          <div class="stat-icon"><BookOpen :size="20" /></div>
          <p class="stat-value">{{ data.totalBooks }}</p>
          <p class="stat-label">Книг в библиотеке</p>
        </article>
        <article class="stat-card">
          <div class="stat-icon"><ChartColumn :size="20" /></div>
          <p class="stat-value">{{ data.finishedBooks }}</p>
          <p class="stat-label">Прочитано</p>
        </article>
        <article class="stat-card">
          <div class="stat-icon"><BookOpen :size="20" /></div>
          <p class="stat-value">{{ data.pagesRead }}</p>
          <p class="stat-label">Страниц прочитано</p>
        </article>
        <article class="stat-card">
          <div class="stat-icon"><CalendarDays :size="20" /></div>
          <p class="stat-value">{{ data.distinctReadingDates }}</p>
          <p class="stat-label">Дней чтения</p>
        </article>
        <article class="stat-card">
          <div class="stat-icon"><Star :size="20" /></div>
          <p class="stat-value">{{ data.averageJournalRating ?? '—' }}</p>
          <p class="stat-label">Средняя оценка в дневнике</p>
        </article>
        <article class="stat-card">
          <div class="stat-icon"><Heart :size="20" /></div>
          <p class="stat-value">{{ data.favoriteCount }}</p>
          <p class="stat-label">Избранных книг</p>
        </article>
        <article class="stat-card">
          <div class="stat-icon"><Quote :size="20" /></div>
          <p class="stat-value">{{ data.quotesCount }}</p>
          <p class="stat-label">Цитат</p>
        </article>
        <article class="stat-card">
          <div class="stat-icon"><Award :size="20" /></div>
          <p class="stat-value">{{ unlockedCount }} / {{ data.achievements.length }}</p>
          <p class="stat-label">Достижений открыто</p>
        </article>
      </section>

      <div class="statistics-columns">
        <section class="card statistics-block">
          <h3 class="details-block-title">Динамика за 12 месяцев</h3>
          <p class="palette-hint">Начато и завершено чтение по датам из дневника.</p>
          <div class="monthly-chart">
            <div v-for="month in data.monthly" :key="month.month" class="monthly-bar-group">
              <div class="monthly-bars">
                <span
                  class="monthly-bar started"
                  :style="{ height: `${(month.started / maxMonthly) * 100}%` }"
                  :title="`Начато: ${month.started}`"
                ></span>
                <span
                  class="monthly-bar finished"
                  :style="{ height: `${(month.finished / maxMonthly) * 100}%` }"
                  :title="`Завершено: ${month.finished}`"
                ></span>
              </div>
              <span class="monthly-label">{{ month.label }}</span>
            </div>
          </div>
          <div class="chart-legend">
            <span><i class="legend-dot started"></i> Начато</span>
            <span><i class="legend-dot finished"></i> Завершено</span>
          </div>
        </section>

        <section class="card statistics-block">
          <h3 class="details-block-title">Статусы библиотеки</h3>
          <div class="status-breakdown">
            <div v-for="status in BOOK_STATUSES" :key="status" class="status-breakdown-row">
              <span>{{ BOOK_STATUS_LABELS[status] }}</span>
              <div class="status-track">
                <span
                  class="status-fill"
                  :style="{ width: `${data.totalBooks ? (data.byStatus[status] / data.totalBooks) * 100 : 0}%` }"
                ></span>
              </div>
              <strong>{{ data.byStatus[status] }}</strong>
            </div>
          </div>

          <template v-if="data.averageCriterionScore !== null">
            <h3 class="details-block-title statistics-subhead">Средний балл по критериям</h3>
            <p class="statistics-highlight">{{ data.averageCriterionScore }} / 10</p>
          </template>
        </section>
      </div>

      <div class="statistics-columns">
        <section class="card statistics-block">
          <h3 class="details-block-title">Любимые жанры</h3>
          <p v-if="data.topGenres.length === 0" class="criteria-empty">Пока нет данных о жанрах прочитанных книг.</p>
          <ul v-else class="ranked-list">
            <li v-for="item in data.topGenres" :key="item.genre">
              <span>{{ item.genre }}</span><strong>{{ item.count }}</strong>
            </li>
          </ul>

          <h3 class="details-block-title statistics-subhead">Частые авторы</h3>
          <p v-if="data.topAuthors.length === 0" class="criteria-empty">Пока нет данных об авторах.</p>
          <ul v-else class="ranked-list">
            <li v-for="item in data.topAuthors" :key="item.author">
              <span>{{ item.author }}</span><strong>{{ item.count }}</strong>
            </li>
          </ul>
        </section>

        <section class="card statistics-block">
          <h3 class="details-block-title">Самый объёмный прочитанный</h3>
          <div v-if="data.longestBook" class="longest-book">
            <div class="longest-cover">
              <img
                v-if="getUrl(data.longestBook.coverBlob) || data.longestBook.coverDataUrl"
                :src="(getUrl(data.longestBook.coverBlob) ?? data.longestBook.coverDataUrl)!"
                alt=""
              />
              <span v-else>{{ data.longestBook.title.slice(0, 1).toUpperCase() }}</span>
            </div>
            <div>
              <RouterLink :to="`/library/${data.longestBook.id}`" class="link-muted">
                <strong>{{ data.longestBook.title }}</strong>
              </RouterLink>
              <p class="palette-hint">{{ data.longestBook.author }} · {{ data.longestBook.pages }} стр.</p>
            </div>
          </div>
          <p v-else class="criteria-empty">Укажите количество страниц и отметьте книгу прочитанной.</p>
        </section>
      </div>

      <section class="card statistics-block">
        <header class="section-header">
          <div>
            <h3 class="details-block-title">Достижения</h3>
            <p class="palette-hint">Открываются автоматически по накопленным данным.</p>
          </div>
          <span class="autosave-indicator">{{ unlockedCount }} из {{ data.achievements.length }}</span>
        </header>
        <div class="achievements-grid">
          <article
            v-for="achievement in data.achievements"
            :key="achievement.id"
            class="achievement-card"
            :class="{ unlocked: achievement.unlocked }"
          >
            <div class="achievement-icon" aria-hidden="true">
              <Award :size="22" />
            </div>
            <div class="achievement-body">
              <h4>{{ achievement.title }}</h4>
              <p>{{ achievement.description }}</p>
              <small>{{ achievement.progress }}</small>
            </div>
          </article>
        </div>
      </section>
    </template>
  </div>
</template>
