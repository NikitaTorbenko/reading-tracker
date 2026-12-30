<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { RouterLink, useRouter } from 'vue-router';
import { BookPlus, Heart, Layers, Pencil, Search, Trash2 } from 'lucide-vue-next';
import { useLibraryStore } from '../stores/library.store';
import { useCollectionsStore } from '../stores/collections.store';
import BookFormDialog from '../components/BookFormDialog.vue';
import CollectionsPanel from '../components/CollectionsPanel.vue';
import BookCollectionsDialog from '../components/BookCollectionsDialog.vue';
import { BOOK_STATUS_LABELS, BOOK_STATUSES, type Book, type BookInput, type BookStatus } from '../types/book';
import { LIBRARY_SORT_KEYS, LIBRARY_SORT_LABELS, type LibrarySortKey } from '../utils/libraryFilter';
import { useObjectUrl } from '../../../shared/composables/useObjectUrl';

const library = useLibraryStore();
const collections = useCollectionsStore();
const router = useRouter();
const { getUrl } = useObjectUrl();

const dialogOpen = ref(false);
const editingBook = ref<Book | null>(null);
const collectionsDialogOpen = ref(false);
const collectionsBook = ref<Book | null>(null);

onMounted(() => {
  if (collections.collections.length === 0 && !collections.isLoading) void collections.load();
});

function openBookCollections(book: Book) {
  collectionsBook.value = book;
  collectionsDialogOpen.value = true;
}

function closeBookCollections() {
  collectionsDialogOpen.value = false;
  collectionsBook.value = null;
}

const statusOptions = computed(() => [
  { value: 'all' as const, label: 'Все' },
  ...BOOK_STATUSES.map((status) => ({ value: status, label: BOOK_STATUS_LABELS[status] })),
]);

function coverSrc(book: Book): string | null {
  return getUrl(book.coverBlob) ?? book.coverDataUrl ?? null;
}

function openCreate() {
  editingBook.value = null;
  dialogOpen.value = true;
}

function openEdit(book: Book) {
  editingBook.value = book;
  dialogOpen.value = true;
}

function closeDialog() {
  dialogOpen.value = false;
  editingBook.value = null;
}

function openBookById(id: string) {
  closeDialog();
  void router.push(`/library/${id}`);
}

async function handleSubmit(payload: BookInput) {
  try {
    if (editingBook.value) {
      await library.updateBook(editingBook.value.id, payload);
    } else {
      await library.addBook(payload);
    }
    closeDialog();
  } catch {
    // Store exposes the error; keep the dialog open so the user can fix the input.
  }
}

async function handleDelete(book: Book) {
  const ok = window.confirm(`Удалить книгу «${book.title}» из библиотеки?`);
  if (!ok) return;
  try {
    await library.removeBook(book.id);
  } catch {
    // Store exposes the error in library.error.
  }
}

async function toggleFavorite(book: Book) {
  try {
    await library.updateBook(book.id, { favorite: !book.favorite });
  } catch {
    // Store exposes the error in library.error.
  }
}

async function changeStatus(book: Book, status: BookStatus) {
  if (book.status === status) return;
  try {
    await library.updateBook(book.id, { status });
  } catch {
    // Store exposes the error in library.error.
  }
}

function statusLabel(status: BookStatus): string {
  return BOOK_STATUS_LABELS[status];
}
</script>

<template>
  <div class="page">
    <section class="page-header">
      <div>
        <p class="page-lead">
          Добавляйте книги, отмечайте статус чтения и находите нужное. Данные сохраняются локально на этом устройстве.
        </p>
      </div>
      <button type="button" class="btn btn-primary" @click="openCreate">
        <BookPlus :size="18" aria-hidden="true" />
        <span>Добавить книгу</span>
      </button>
    </section>

    <section class="toolbar card">
      <label class="search-field">
        <Search :size="18" class="search-icon" aria-hidden="true" />
        <span class="sr-only">Поиск по библиотеке</span>
        <input
          :value="library.searchQuery"
          class="input search-input"
          type="search"
          placeholder="Поиск по названию, автору, серии, жанру, тегу, заметкам..."
          @input="library.setSearchQuery(($event.target as HTMLInputElement).value)"
        />
      </label>

      <div class="toolbar-filters">
        <label class="filter-label">
          <span>Статус</span>
          <select
            class="input"
            :value="library.statusFilter"
            @change="library.setStatusFilter(($event.target as HTMLSelectElement).value as 'all' | BookStatus)"
          >
            <option v-for="option in statusOptions" :key="option.value" :value="option.value">
              {{ option.label }} ({{ library.counts[option.value] }})
            </option>
          </select>
        </label>

        <button
          type="button"
          class="btn btn-secondary"
          :class="{ 'btn-active': library.favoritesOnly }"
          :aria-pressed="library.favoritesOnly"
          @click="library.toggleFavoritesOnly()"
        >
          <Heart :size="18" aria-hidden="true" />
          <span>Избранное</span>
        </button>

        <label class="filter-label">
          <span>Сортировка</span>
          <select
            class="input"
            :value="library.sortBy"
            @change="library.setSortBy(($event.target as HTMLSelectElement).value as LibrarySortKey)"
          >
            <option v-for="key in LIBRARY_SORT_KEYS" :key="key" :value="key">
              {{ LIBRARY_SORT_LABELS[key] }}
            </option>
          </select>
        </label>
      </div>

      <div v-if="library.genreOptions.length || library.tagOptions.length || library.seriesOptions.length || library.publisherOptions.length" class="toolbar-filters">
        <label v-if="library.genreOptions.length" class="filter-label">
          <span>Жанр</span>
          <select class="input" :value="library.genreFilter" @change="library.setGenreFilter(($event.target as HTMLSelectElement).value)">
            <option value="">Все жанры</option>
            <option v-for="genre in library.genreOptions" :key="genre" :value="genre">{{ genre }}</option>
          </select>
        </label>
        <label v-if="library.tagOptions.length" class="filter-label">
          <span>Тег</span>
          <select class="input" :value="library.tagFilter" @change="library.setTagFilter(($event.target as HTMLSelectElement).value)">
            <option value="">Все теги</option>
            <option v-for="tag in library.tagOptions" :key="tag" :value="tag">#{{ tag }}</option>
          </select>
        </label>
        <label v-if="library.seriesOptions.length" class="filter-label">
          <span>Серия</span>
          <select class="input" :value="library.seriesFilter" @change="library.setSeriesFilter(($event.target as HTMLSelectElement).value)">
            <option value="">Все серии</option>
            <option v-for="series in library.seriesOptions" :key="series" :value="series">{{ series }}</option>
          </select>
        </label>
        <label v-if="library.publisherOptions.length" class="filter-label">
          <span>Издательство</span>
          <select class="input" :value="library.publisherFilter" @change="library.setPublisherFilter(($event.target as HTMLSelectElement).value)">
            <option value="">Все издательства</option>
            <option v-for="publisher in library.publisherOptions" :key="publisher" :value="publisher">{{ publisher }}</option>
          </select>
        </label>
        <button
          v-if="library.hasActiveFilters"
          type="button"
          class="btn btn-ghost btn-sm"
          @click="library.resetFilters()"
        >
          Сбросить фильтры
        </button>
      </div>
    </section>

    <CollectionsPanel />

    <p v-if="library.error" class="error-banner" role="alert">
      {{ library.error }}
    </p>

    <section v-if="library.isLoading" class="empty-state card">
      <p class="empty-title">Загружаем библиотеку…</p>
    </section>

    <section v-else-if="library.filteredBooks.length === 0" class="empty-state card">
      <p class="empty-title">
        {{ library.books.length === 0 ? 'В библиотеке пока нет книг' : 'Ничего не найдено' }}
      </p>
      <p class="empty-text">
        {{
          library.books.length === 0
            ? 'Добавьте книгу вручную, найдите по названию, автору или ISBN либо отсканируйте штрихкод камерой.'
            : 'Попробуйте изменить поиск или фильтры.'
        }}
      </p>
      <button v-if="library.books.length === 0" type="button" class="btn btn-primary" @click="openCreate">
        <BookPlus :size="18" aria-hidden="true" />
        <span>Добавить первую книгу</span>
      </button>
    </section>

    <section v-else class="books-grid" aria-label="Список книг">
      <article v-for="book in library.filteredBooks" :key="book.id" class="book-card card">
        <RouterLink class="book-cover-link" :to="`/library/${book.id}`" :aria-label="`Открыть книгу ${book.title}`">
          <div class="book-cover">
            <img v-if="coverSrc(book)" :src="coverSrc(book)!" :alt="`Обложка книги ${book.title}`" loading="lazy" />
            <div v-else class="book-cover-placeholder">
              <span class="book-cover-title">{{ book.title }}</span>
            </div>
          </div>
        </RouterLink>

        <div class="book-body">
          <div class="book-top">
            <div class="book-title-wrap">
              <h3 class="book-title">
                <RouterLink class="book-title-link" :to="`/library/${book.id}`">{{ book.title }}</RouterLink>
              </h3>
              <p class="book-author">{{ book.author }}</p>
            </div>
            <button
              type="button"
              class="icon-btn favorite-btn"
              :class="{ active: book.favorite }"
              :aria-label="book.favorite ? 'Убрать из избранного' : 'Добавить в избранное'"
              :aria-pressed="book.favorite"
              @click="toggleFavorite(book)"
            >
              <Heart :size="18" :fill="book.favorite ? 'currentColor' : 'none'" />
            </button>
          </div>

          <div class="book-meta">
            <label class="status-select-wrap">
              <span class="sr-only">Статус книги</span>
              <select
                class="status-select"
                :value="book.status"
                @change="changeStatus(book, ($event.target as HTMLSelectElement).value as BookStatus)"
              >
                <option v-for="status in BOOK_STATUSES" :key="status" :value="status">
                  {{ statusLabel(status) }}
                </option>
              </select>
            </label>
            <span v-if="book.year" class="meta-pill">{{ book.year }}</span>
            <span v-if="book.pages" class="meta-pill">{{ book.pages }} стр.</span>
          </div>

          <p v-if="book.series" class="book-series">Серия: {{ book.series }}</p>

          <div v-if="book.genres.length || book.tags.length" class="chips">
            <span v-for="genre in book.genres" :key="`g-${book.id}-${genre}`" class="chip chip-genre">
              {{ genre }}
            </span>
            <span v-for="tag in book.tags" :key="`t-${book.id}-${tag}`" class="chip chip-tag">
              #{{ tag }}
            </span>
          </div>

          <p v-if="book.notes" class="book-notes">{{ book.notes }}</p>

          <div class="book-actions">
            <button type="button" class="btn btn-ghost" @click="openBookCollections(book)">
              <Layers :size="16" aria-hidden="true" />
              <span>Коллекции</span>
            </button>
            <button type="button" class="btn btn-ghost" @click="openEdit(book)">
              <Pencil :size="16" aria-hidden="true" />
              <span>Редактировать</span>
            </button>
            <button type="button" class="btn btn-ghost btn-danger" @click="handleDelete(book)">
              <Trash2 :size="16" aria-hidden="true" />
              <span>Удалить</span>
            </button>
          </div>
        </div>
      </article>
    </section>

    <BookFormDialog
      :open="dialogOpen"
      :book="editingBook"
      @close="closeDialog"
      @submit="handleSubmit"
      @open-book="openBookById"
    />
    <BookCollectionsDialog
      :open="collectionsDialogOpen"
      :book="collectionsBook"
      @close="closeBookCollections"
    />
  </div>
</template>
