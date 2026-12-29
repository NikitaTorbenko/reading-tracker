<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { BookOpen, RefreshCw, Search, SlidersHorizontal, Sparkles } from 'lucide-vue-next';
import { useDiscoveryStore } from '../stores/discovery.store';
import { useLibraryStore } from '../../library/stores/library.store';
import { discoveryService } from '../services/discovery.service';
import { PREFERENCE_QUESTIONS, type DiscoveredBook } from '../types/discovery';
import { BOOK_STATUS_LABELS } from '../../library/types/book';
import { useObjectUrl } from '../../../shared/composables/useObjectUrl';

const discovery = useDiscoveryStore();
const library = useLibraryStore();
const { getUrl } = useObjectUrl();

const activeTab = ref<'semantic' | 'recommendations'>('semantic');
const statusFilter = ref('');
const sortBy = ref<'confidence' | 'title'>('confidence');
const surveyAnswers = ref<Record<string, string>>({});
const surveyQuestions = ref<typeof PREFERENCE_QUESTIONS>([]);
const newMutedSignal = ref('');
const showPreferences = ref(false);

onMounted(async () => {
  if (!library.isInitialized) await library.load();
  await discovery.load();
  // Offline cached results are already available; refresh is user-initiated.
  surveyQuestions.value = discoveryService.selectSurveyQuestions(discovery.snapshots);
});

const displayedItems = computed<DiscoveredBook[]>(() => {
  const raw =
    activeTab.value === 'semantic'
      ? (discovery.semanticResult?.items ?? [])
      : (discovery.recommendations?.items ?? []);
  const byBook = new Map(library.books.map((b) => [b.id, b]));
  let items = raw.filter((item) => {
    if (!item.bookId) return !statusFilter.value;
    const book = byBook.get(item.bookId);
    return !statusFilter.value || book?.status === statusFilter.value;
  });
  if (sortBy.value === 'title') {
    items = [...items].sort((a, b) => {
      const ta = (a.bookId ? byBook.get(a.bookId)?.title : a.external?.title) ?? '';
      const tb = (b.bookId ? byBook.get(b.bookId)?.title : b.external?.title) ?? '';
      return ta.localeCompare(tb, 'ru');
    });
  }
  return items;
});

function bookFor(item: DiscoveredBook) {
  return item.bookId ? library.getBookById(item.bookId) : undefined;
}

function coverSrc(item: DiscoveredBook): string | null {
  const book = bookFor(item);
  if (!book) return null;
  return getUrl(book.coverBlob) ?? book.coverDataUrl ?? null;
}

function itemTitle(item: DiscoveredBook): string {
  return bookFor(item)?.title ?? item.external?.title ?? 'Книга';
}

function itemAuthor(item: DiscoveredBook): string {
  return bookFor(item)?.author ?? item.external?.author ?? '';
}

async function saveSurvey() {
  const snapshot = await discovery.savePreferences(surveyAnswers.value);
  if (!snapshot) return;
  surveyAnswers.value = {};
  surveyQuestions.value = discoveryService.selectSurveyQuestions(discovery.snapshots);
}

async function togglePersonalization(enabled: boolean, event: Event) {
  const saved = await discovery.updateSettings({ enabled });
  if (!saved) (event.target as HTMLInputElement).checked = discovery.settings.enabled;
}

async function toggleJournalConsent(allowed: boolean, event: Event) {
  const saved = await discovery.updateSettings({ allowJournalNotes: allowed });
  if (!saved) (event.target as HTMLInputElement).checked = discovery.settings.allowJournalNotes;
}

async function updateSurveyInterval(value: string) {
  await discovery.updateSettings({ surveyIntervalDays: Math.max(0, Number(value) || 0) });
}

async function addMutedSignal() {
  const value = newMutedSignal.value.trim().toLowerCase();
  if (!value) return;
  if (!discovery.settings.mutedSignals.includes(value)) {
    await discovery.updateSettings({ mutedSignals: [...discovery.settings.mutedSignals, value] });
  }
  newMutedSignal.value = '';
}

async function removeMutedSignal(value: string) {
  await discovery.updateSettings({
    mutedSignals: discovery.settings.mutedSignals.filter((s) => s !== value),
  });
}
</script>

<template>
  <div class="page discovery-page">
    <header class="page-header">
      <div>
        <p class="placeholder-eyebrow">Поиск по смыслу и подборки</p>
        <h2 class="section-title">Нейропоиск и рекомендации</h2>
        <p class="page-lead">
          Дополнительный слой поверх библиотеки: объясняет, почему книга предложена, и никогда не
          меняет статусы или данные книг без вашего действия.
        </p>
      </div>
    </header>

    <p v-if="discovery.notice" class="success-banner" role="status">{{ discovery.notice }}</p>
    <p v-if="discovery.error" class="error-banner" role="alert">{{ discovery.error }}</p>

    <div class="card discovery-tabs" role="tablist" aria-label="Режим подбора">
      <button
        type="button"
        role="tab"
        :aria-selected="activeTab === 'semantic'"
        class="btn"
        :class="activeTab === 'semantic' ? 'btn-primary' : 'btn-secondary'"
        @click="activeTab = 'semantic'"
      >
        <Search :size="16" /> Нейропоиск
      </button>
      <button
        type="button"
        role="tab"
        :aria-selected="activeTab === 'recommendations'"
        class="btn"
        :class="activeTab === 'recommendations' ? 'btn-primary' : 'btn-secondary'"
        @click="activeTab = 'recommendations'"
      >
        <Sparkles :size="16" /> Рекомендации
      </button>
    </div>

    <section v-if="activeTab === 'semantic'" class="card discovery-panel">
      <h3 class="details-block-title">Опишите, что хочется прочитать</h3>
      <p class="page-lead">
        Например: «мрачное фэнтези с сильными персонажами и медленной романтикой» или «что-то
        атмосферное без тяжёлых сцен». Исключения можно указать прямо в запросе.
      </p>
      <textarea
        v-model="discovery.semanticQuery"
        class="input discovery-textarea"
        rows="3"
        aria-label="Запрос на естественном языке"
        placeholder="Опишите настроение, жанр, темп или тему..."
      ></textarea>

      <label class="field">
        <span class="field-label">Опираться на книги из библиотеки (до 5)</span>
        <select
          class="input"
          multiple
          size="4"
          :value="discovery.anchorBookIds"
          @change="discovery.anchorBookIds = [...($event.target as HTMLSelectElement).selectedOptions].map((o) => o.value)"
        >
          <option v-for="book in library.books" :key="book.id" :value="book.id">
            {{ book.title }} — {{ book.author }}
          </option>
        </select>
      </label>

      <div class="discovery-actions">
        <button
          type="button"
          class="btn btn-primary"
          :disabled="discovery.isLoading || (!discovery.semanticQuery.trim() && discovery.anchorBookIds.length === 0)"
          @click="discovery.search()"
        >
          <Search :size="16" /> {{ discovery.isLoading ? 'Ищем…' : 'Найти по смыслу' }}
        </button>
        <p class="palette-hint">
          Запрос сохраняется локально, чтобы повторить его при доступности сервиса.
        </p>
      </div>

      <p v-if="discovery.semanticResult?.clarifyingQuestion" class="discovery-question">
        Уточняющий вопрос: {{ discovery.semanticResult.clarifyingQuestion }}
      </p>
    </section>

    <section v-else class="card discovery-panel">
      <div class="section-header">
        <div>
          <h3 class="details-block-title">Подборки на основе истории чтения</h3>
          <p class="page-lead">
            Учитываются только явные положительные сигналы: избранное, оценки по критериям и ваши
            ответы на опрос. Отклонённые книги больше не повторяются.
          </p>
        </div>
        <button
          type="button"
          class="btn btn-secondary"
          :disabled="discovery.isLoading"
          @click="discovery.refreshRecommendations()"
        >
          <RefreshCw :size="16" /> Обновить
        </button>
      </div>
      <p v-if="discovery.recommendations" class="palette-hint">
        Источник:
        {{ discovery.recommendations.source === 'ai_server' ? 'серверный AI-слой' : 'локальная эвристика' }}
        · получено {{ discovery.recommendations.obtainedAt.slice(0, 19).replace('T', ' ') }}
        · доступно офлайн
      </p>
    </section>

    <section class="card discovery-results">
      <div class="discovery-filters">
        <p class="details-block-title">
          {{ activeTab === 'semantic' ? 'Результаты поиска' : 'Рекомендации' }} ({{ displayedItems.length }})
        </p>
        <div class="discovery-filter-controls">
          <label class="field">
            <span class="field-label">Статус</span>
            <select v-model="statusFilter" class="input">
              <option value="">Все</option>
              <option v-for="(label, status) in BOOK_STATUS_LABELS" :key="status" :value="status">
                {{ label }}
              </option>
            </select>
          </label>
          <label class="field">
            <span class="field-label">Сортировка</span>
            <select v-model="sortBy" class="input">
              <option value="confidence">По уверенности</option>
              <option value="title">По названию</option>
            </select>
          </label>
        </div>
      </div>

      <p v-if="displayedItems.length === 0" class="criteria-empty">
        Пока нет результатов. Запустите поиск или обновите рекомендации.
      </p>

      <ul v-else class="discovery-list">
        <li v-for="(item, index) in displayedItems" :key="item.bookId ?? `ext-${index}`" class="discovery-card">
          <div class="discovery-cover">
            <img v-if="coverSrc(item)" :src="coverSrc(item)!" alt="" loading="lazy" />
            <BookOpen v-else :size="22" />
          </div>
          <div class="discovery-body">
            <RouterLink v-if="item.bookId" :to="`/library/${item.bookId}`" class="discovery-title">
              {{ itemTitle(item) }}
            </RouterLink>
            <strong v-else class="discovery-title">{{ itemTitle(item) }}</strong>
            <p class="discovery-author">{{ itemAuthor(item) }}</p>
            <p class="discovery-reason">{{ item.reason }}</p>
            <p class="palette-hint">
              Уверенность: {{ item.confidence }}
              <template v-if="item.external">
                · внешний источник: {{ item.external.source }} (проверьте перед добавлением; в библиотеку не добавляется автоматически)
              </template>
              <template v-else-if="bookFor(item)">
                · {{ BOOK_STATUS_LABELS[bookFor(item)!.status] }}
              </template>
            </p>
            <div v-if="item.bookId" class="discovery-feedback" aria-label="Обратная связь по рекомендации">
              <button type="button" class="btn btn-ghost btn-sm" @click="discovery.giveFeedback(item.bookId!, 'not_interested')">
                Не интересно
              </button>
              <button type="button" class="btn btn-ghost btn-sm" @click="discovery.giveFeedback(item.bookId!, 'already_read')">
                Уже читал(а)
              </button>
              <button type="button" class="btn btn-ghost btn-sm" @click="discovery.giveFeedback(item.bookId!, 'not_my_genre')">
                Не мой жанр
              </button>
              <button type="button" class="btn btn-secondary btn-sm" @click="discovery.giveFeedback(item.bookId!, 'want_to_read')">
                В список желаемого
              </button>
            </div>
          </div>
        </li>
      </ul>
    </section>

    <section class="card discovery-settings">
      <div class="section-header">
        <div>
          <p class="placeholder-eyebrow">Приватность и персонализация</p>
          <h3 class="details-block-title">Настройки и предпочтения</h3>
        </div>
        <button type="button" class="btn btn-secondary" @click="showPreferences = !showPreferences">
          <SlidersHorizontal :size="16" /> {{ showPreferences ? 'Скрыть' : 'Настроить' }}
        </button>
      </div>

      <div v-if="showPreferences" class="discovery-settings-body">
        <label class="toggle-row">
          <input
            type="checkbox"
            :checked="discovery.settings.enabled"
            @change="togglePersonalization(($event.target as HTMLInputElement).checked, $event)"
          />
          <span>Использовать персональные рекомендации (при отключении остаётся обычный поиск)</span>
        </label>
        <label class="toggle-row">
          <input
            type="checkbox"
            :checked="discovery.settings.allowJournalNotes"
            @change="toggleJournalConsent(($event.target as HTMLInputElement).checked, $event)"
          />
          <span>
            Отдельное согласие на передачу фрагментов дневниковых заметок в AI-запросы (по умолчанию выключено; без согласия передаются только жанры, оценки и явные предпочтения)
          </span>
        </label>
        <label class="field discovery-interval">
          <span class="field-label">Интервал опроса предпочтений, дней (0 — отключить)</span>
          <input
            class="input"
            type="number"
            min="0"
            max="365"
            :value="discovery.settings.surveyIntervalDays"
            @change="updateSurveyInterval(($event.target as HTMLInputElement).value)"
          />
        </label>

        <div class="discovery-muted">
          <p class="details-block-title">Исключить темы или жанры</p>
          <div class="discovery-muted-add">
            <input
              v-model="newMutedSignal"
              class="input"
              placeholder="Например: хоррор"
              @keydown.enter.prevent="addMutedSignal"
            />
            <button type="button" class="btn btn-secondary" :disabled="!newMutedSignal.trim()" @click="addMutedSignal">
              Добавить
            </button>
          </div>
          <div v-if="discovery.settings.mutedSignals.length" class="discovery-muted-list">
            <button
              v-for="signal in discovery.settings.mutedSignals"
              :key="signal"
              type="button"
              class="tier-unassigned-chip"
              @click="removeMutedSignal(signal)"
            >
              {{ signal }} ×
            </button>
          </div>
        </div>

        <div v-if="surveyQuestions.length > 0" class="discovery-survey">
          <p class="details-block-title">Короткий опрос вкусов (необязательный)</p>
          <div v-for="q in surveyQuestions" :key="q.id" class="field">
            <span class="field-label">{{ q.question }}</span>
            <select v-model="surveyAnswers[q.id]" class="input">
              <option value="">Пропустить</option>
              <option v-for="opt in q.options" :key="opt" :value="opt">{{ opt }}</option>
            </select>
          </div>
          <button
            type="button"
            class="btn btn-primary"
            :disabled="Object.values(surveyAnswers).every((v) => !v)"
            @click="saveSurvey"
          >
            Сохранить ответы снимком
          </button>
        </div>

        <div v-if="discovery.snapshots.length > 0" class="discovery-history">
          <p class="details-block-title">Сохранённые снимки предпочтений</p>
          <ul>
            <li v-for="snapshot in [...discovery.snapshots].reverse()" :key="snapshot.id">
              <span>{{ snapshot.createdAt.slice(0, 10) }}</span>
              <span class="palette-hint">
                {{ Object.entries(snapshot.answers).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join(' · ') }}
              </span>
              <button type="button" class="btn btn-ghost btn-sm" @click="discovery.removeSnapshot(snapshot.id)">
                Удалить
              </button>
            </li>
          </ul>
        </div>
      </div>
    </section>
  </div>
</template>
