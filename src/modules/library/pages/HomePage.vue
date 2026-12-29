<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { ArrowRight, BookMarked, BookOpen, Heart, LibraryBig, Sparkles } from 'lucide-vue-next';
import { useLibraryStore } from '../stores/library.store';
import { BOOK_STATUS_LABELS } from '../types/book';
import { useObjectUrl } from '../../../shared/composables/useObjectUrl';
import { discoveryService } from '../../discovery/services/discovery.service';

const library = useLibraryStore();
const { getUrl } = useObjectUrl();
const showSurveyPrompt = ref(false);

onMounted(async () => {
  try {
    showSurveyPrompt.value = await discoveryService.shouldShowSurvey();
  } catch {
    showSurveyPrompt.value = false;
  }
});

async function snoozeSurvey() {
  await discoveryService.updateSettings({ lastSurveyAt: new Date().toISOString() });
  showSurveyPrompt.value = false;
}

async function disableSurvey() {
  await discoveryService.updateSettings({ surveyIntervalDays: 0 });
  showSurveyPrompt.value = false;
}

const stats = computed(() => [
  { label: 'Всего книг', value: library.counts.all, icon: LibraryBig },
  { label: 'Читаю сейчас', value: library.counts.reading, icon: BookOpen },
  { label: 'Прочитано', value: library.counts.read, icon: BookMarked },
  {
    label: 'Избранное',
    value: library.books.filter((b) => b.favorite).length,
    icon: Heart,
  },
]);
</script>

<template>
  <div class="page">
    <section class="hero card">
      <div class="hero-text">
        <p class="hero-eyebrow">Ваша личная библиотека</p>
        <h2 class="hero-title">Место, где книги живут вместе с вами</h2>
        <p class="hero-lead">
          Собирайте библиотеку, отмечайте чтение и возвращайтесь к любимым историям. Сейчас
          приложение работает локально и сохраняет данные на этом устройстве.
        </p>
        <div class="hero-actions">
          <RouterLink class="btn btn-primary" to="/library">
            <span>Открыть библиотеку</span>
            <ArrowRight :size="18" aria-hidden="true" />
          </RouterLink>
        </div>
      </div>
      <div class="hero-aside" aria-hidden="true">
        <div class="hero-stack">
          <div class="hero-book hero-book-a"></div>
          <div class="hero-book hero-book-b"></div>
          <div class="hero-book hero-book-c"></div>
        </div>
      </div>
    </section>

    <section class="stats-grid" aria-label="Краткая статистика">
      <article v-for="stat in stats" :key="stat.label" class="stat-card card">
        <div class="stat-icon">
          <component :is="stat.icon" :size="22" aria-hidden="true" />
        </div>
        <div>
          <p class="stat-value">{{ stat.value }}</p>
          <p class="stat-label">{{ stat.label }}</p>
        </div>
      </article>
    </section>

    <section class="section card">
      <div class="section-header">
        <div>
          <h2 class="section-title">Недавно обновлённые</h2>
          <p class="section-subtitle">Книги, с которыми вы работали последними.</p>
        </div>
        <RouterLink class="link-muted" to="/library">Все книги</RouterLink>
      </div>

      <div v-if="library.recentlyUpdated.length === 0" class="recent-empty">
        <p class="recent-empty-title">Пока здесь пусто</p>
        <p class="recent-empty-text">
          Когда вы добавите книги, они появятся здесь для быстрого доступа.
        </p>
        <RouterLink class="btn btn-secondary" to="/library">Добавить книгу</RouterLink>
      </div>

      <ul v-else class="recent-list">
        <li v-for="book in library.recentlyUpdated" :key="book.id" class="recent-item">
          <RouterLink class="recent-cover" :to="`/library/${book.id}`" :aria-label="`Открыть ${book.title}`">
            <img v-if="getUrl(book.coverBlob) || book.coverDataUrl" :src="(getUrl(book.coverBlob) ?? book.coverDataUrl)!" alt="" />
            <span v-else>{{ book.title.slice(0, 1).toUpperCase() }}</span>
          </RouterLink>
          <div class="recent-body">
            <p class="recent-title">
              <RouterLink class="book-title-link" :to="`/library/${book.id}`">{{ book.title }}</RouterLink>
            </p>
            <p class="recent-author">{{ book.author }}</p>
          </div>
          <span class="recent-status">{{ BOOK_STATUS_LABELS[book.status] }}</span>
        </li>
      </ul>
    </section>

    <aside v-if="showSurveyPrompt" class="card survey-prompt" aria-label="Опрос предпочтений">
      <Sparkles :size="20" aria-hidden="true" />
      <div>
        <p class="details-block-title">Необязательный опрос вкусов</p>
        <p class="page-lead">Пара коротких вопросов поможет точнее подбирать книги. Можно пропустить или отключить.</p>
      </div>
      <div class="survey-prompt-actions">
        <RouterLink class="btn btn-primary btn-sm" to="/discovery">Ответить</RouterLink>
        <button type="button" class="btn btn-ghost btn-sm" @click="snoozeSurvey">Позже</button>
        <button type="button" class="btn btn-ghost btn-sm" @click="disableSurvey">Не предлагать</button>
      </div>
    </aside>
  </div>
</template>
