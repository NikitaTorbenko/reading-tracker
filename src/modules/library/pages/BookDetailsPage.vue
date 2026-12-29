<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter, RouterLink } from 'vue-router';
import { ArrowLeft, Heart, Layers, Pencil, Trash2 } from 'lucide-vue-next';
import { useLibraryStore } from '../stores/library.store';
import { useCollectionsStore } from '../stores/collections.store';
import { useRatingStore } from '../../rating-system/stores/rating.store';
import { useJournalStore } from '../../reading-journal/stores/journal.store';
import BookFormDialog from '../components/BookFormDialog.vue';
import BookCollectionsDialog from '../components/BookCollectionsDialog.vue';
import BookRatingsPanel from '../../rating-system/components/BookRatingsPanel.vue';
import BookJournalPanel from '../../reading-journal/components/BookJournalPanel.vue';
import { BOOK_STATUS_LABELS, BOOK_STATUSES, type BookInput, type BookStatus } from '../types/book';
import { useObjectUrl } from '../../../shared/composables/useObjectUrl';

type BookTab = 'overview' | 'ratings' | 'journal';
const tabs: { id: BookTab; label: string }[] = [
  { id: 'overview', label: 'Обзор' },
  { id: 'ratings', label: 'Оценки' },
  { id: 'journal', label: 'Дневник' },
];

function tabButtonId(id: BookTab): string {
  return `book-tab-${id}`;
}

function tabPanelId(id: BookTab): string {
  return `book-tabpanel-${id}`;
}

const route = useRoute();
const router = useRouter();
const library = useLibraryStore();
const collections = useCollectionsStore();
const rating = useRatingStore();
const journal = useJournalStore();
const { getUrl } = useObjectUrl();

const activeTab = ref<BookTab>('overview');
const dialogOpen = ref(false);
const collectionsDialogOpen = ref(false);
const actionError = ref<string | null>(null);

function reportActionError(error: unknown, fallback: string) {
  actionError.value = error instanceof Error ? error.message : fallback;
}

onMounted(() => {
  if (collections.collections.length === 0 && !collections.isLoading) void collections.load();
});

const bookId = computed(() => String(route.params.id ?? ''));
const book = computed(() => library.getBookById(bookId.value));

const coverSrc = computed(() => {
  if (!book.value) return null;
  return getUrl(book.value.coverBlob) ?? book.value.coverDataUrl ?? null;
});

watch(
  bookId,
  (id) => {
    if (!id) return;
    void rating.loadBookRatings(id);
    void journal.loadBook(id);
  },
  { immediate: true },
);

watch(
  book,
  (value) => {
    if (value) {
      document.title = `${value.title} · Reading Tracker`;
    }
  },
  { immediate: true },
);

function statusLabel(status: BookStatus): string {
  return BOOK_STATUS_LABELS[status];
}

async function changeStatus(status: BookStatus) {
  if (!book.value || book.value.status === status) return;
  actionError.value = null;
  try {
    await library.updateBook(book.value.id, { status });
  } catch (error) {
    reportActionError(error, 'Не удалось изменить статус книги.');
  }
}

async function toggleFavorite() {
  if (!book.value) return;
  actionError.value = null;
  try {
    await library.updateBook(book.value.id, { favorite: !book.value.favorite });
  } catch (error) {
    reportActionError(error, 'Не удалось обновить избранное.');
  }
}

async function handleDelete() {
  if (!book.value) return;
  const ok = window.confirm(`Удалить книгу «${book.value.title}» из библиотеки?`);
  if (!ok) return;
  actionError.value = null;
  try {
    await library.removeBook(book.value.id);
    await router.push('/library');
  } catch (error) {
    reportActionError(error, 'Не удалось удалить книгу.');
  }
}

async function handleSubmit(payload: BookInput) {
  if (!book.value) return;
  try {
    await library.updateBook(book.value.id, payload);
    dialogOpen.value = false;
  } catch {
    // Store exposes the error; keep the dialog open so the user can fix the input.
  }
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}
</script>

<template>
  <div class="page">
    <div class="details-topbar">
      <RouterLink to="/library" class="back-link">
        <ArrowLeft :size="18" aria-hidden="true" />
        <span>Назад к библиотеке</span>
      </RouterLink>
    </div>

    <section v-if="library.isLoading && !book" class="empty-state card">
      <p class="empty-title">Загружаем книгу…</p>
    </section>

    <section v-else-if="!book" class="empty-state card">
      <p class="empty-title">Книга не найдена</p>
      <p class="empty-text">Возможно, она была удалена или ссылка устарела.</p>
      <RouterLink class="btn btn-primary" to="/library">Перейти в библиотеку</RouterLink>
    </section>

    <template v-else>
      <p v-if="actionError || library.error" class="error-banner" role="alert">
        {{ actionError || library.error }}
      </p>

      <section class="book-details card">
        <div class="book-details-cover">
          <img v-if="coverSrc" :src="coverSrc" :alt="`Обложка книги ${book.title}`" />
          <div v-else class="book-details-cover-placeholder">
            <span>{{ book.title }}</span>
          </div>
        </div>

        <div class="book-details-body">
          <div class="book-details-header">
            <div>
              <p class="details-eyebrow">Карточка книги</p>
              <h2 class="book-details-title">{{ book.title }}</h2>
              <p class="book-details-author">{{ book.author }}</p>
            </div>
            <button
              type="button"
              class="icon-btn favorite-btn"
              :class="{ active: book.favorite }"
              :aria-label="book.favorite ? 'Убрать из избранного' : 'Добавить в избранное'"
              :aria-pressed="book.favorite"
              @click="toggleFavorite"
            >
              <Heart :size="20" :fill="book.favorite ? 'currentColor' : 'none'" />
            </button>
          </div>

          <div class="book-meta">
            <label class="status-select-wrap">
              <span class="sr-only">Статус книги</span>
              <select
                class="status-select"
                :value="book.status"
                @change="changeStatus(($event.target as HTMLSelectElement).value as BookStatus)"
              >
                <option v-for="status in BOOK_STATUSES" :key="status" :value="status">
                  {{ statusLabel(status) }}
                </option>
              </select>
            </label>
            <span v-if="book.year" class="meta-pill">{{ book.year }}</span>
            <span v-if="book.pages" class="meta-pill">{{ book.pages }} стр.</span>
            <span v-if="book.favorite" class="meta-pill">В избранном</span>
          </div>

          <div class="book-actions details-actions">
            <button type="button" class="btn btn-ghost" @click="collectionsDialogOpen = true">
              <Layers :size="16" aria-hidden="true" />
              <span>Коллекции</span>
            </button>
            <button type="button" class="btn btn-secondary" @click="dialogOpen = true">
              <Pencil :size="16" aria-hidden="true" />
              <span>Редактировать</span>
            </button>
            <button type="button" class="btn btn-ghost btn-danger" @click="handleDelete">
              <Trash2 :size="16" aria-hidden="true" />
              <span>Удалить</span>
            </button>
          </div>
        </div>
      </section>

      <section class="card details-tabs-panel">
        <div class="tabs" role="tablist" aria-label="Разделы карточки книги">
          <button
            v-for="tab in tabs"
            :id="tabButtonId(tab.id)"
            :key="tab.id"
            type="button"
            class="tab-btn"
            role="tab"
            :aria-selected="activeTab === tab.id"
            :aria-controls="tabPanelId(tab.id)"
            :tabindex="activeTab === tab.id ? 0 : -1"
            :class="{ active: activeTab === tab.id }"
            @click="activeTab = tab.id"
          >
            {{ tab.label }}
          </button>
        </div>

        <div class="tab-content">
          <div
            v-if="activeTab === 'overview'"
            :id="tabPanelId('overview')"
            class="details-overview"
            role="tabpanel"
            :aria-labelledby="tabButtonId('overview')"
            tabindex="0"
          >
            <dl class="details-grid">
              <div v-if="book.series" class="details-item">
                <dt>Серия</dt>
                <dd>{{ book.series }}</dd>
              </div>
              <div v-if="book.publisher" class="details-item">
                <dt>Издательство</dt>
                <dd>{{ book.publisher }}</dd>
              </div>
              <div v-if="book.isbn" class="details-item">
                <dt>ISBN</dt>
                <dd>{{ book.isbn }}</dd>
              </div>
              <div class="details-item">
                <dt>Добавлено</dt>
                <dd>{{ formatDate(book.createdAt) }}</dd>
              </div>
              <div class="details-item">
                <dt>Обновлено</dt>
                <dd>{{ formatDate(book.updatedAt) }}</dd>
              </div>
            </dl>

            <div v-if="book.genres.length || book.tags.length" class="details-block">
              <h3 class="details-block-title">Жанры и теги</h3>
              <div class="chips">
                <span v-for="genre in book.genres" :key="`g-${genre}`" class="chip chip-genre">{{ genre }}</span>
                <span v-for="tag in book.tags" :key="`t-${tag}`" class="chip chip-tag">#{{ tag }}</span>
              </div>
            </div>

            <div v-if="book.notes" class="details-block">
              <h3 class="details-block-title">Заметка</h3>
              <p class="details-notes">{{ book.notes }}</p>
            </div>
          </div>

          <div
            v-else-if="activeTab === 'ratings'"
            :id="tabPanelId('ratings')"
            role="tabpanel"
            :aria-labelledby="tabButtonId('ratings')"
            tabindex="0"
          >
            <BookRatingsPanel :book-id="book.id" />
          </div>
          <div
            v-else
            :id="tabPanelId('journal')"
            role="tabpanel"
            :aria-labelledby="tabButtonId('journal')"
            tabindex="0"
          >
            <BookJournalPanel :book-id="book.id" />
          </div>
        </div>
      </section>
    </template>

    <BookFormDialog
      :open="dialogOpen"
      :book="book ?? null"
      @close="dialogOpen = false"
      @submit="handleSubmit"
    />
    <BookCollectionsDialog
      :open="collectionsDialogOpen"
      :book="book ?? null"
      @close="collectionsDialogOpen = false"
    />
  </div>
</template>
