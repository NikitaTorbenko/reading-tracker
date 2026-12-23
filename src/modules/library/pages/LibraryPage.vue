<script setup lang="ts">
import { computed, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { BookPlus, Heart, Pencil, Search, Trash2 } from 'lucide-vue-next';
import { useLibraryStore } from '../stores/library.store';
import BookFormDialog from '../components/BookFormDialog.vue';
import { BOOK_STATUS_LABELS, BOOK_STATUSES, type Book, type BookInput, type BookStatus } from '../types/book';
import { useObjectUrl } from '../../../shared/composables/useObjectUrl';

const library = useLibraryStore();
const { getUrl } = useObjectUrl();

const dialogOpen = ref(false);
const editingBook = ref<Book | null>(null);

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

async function handleSubmit(payload: BookInput) {
  if (editingBook.value) {
    await library.updateBook(editingBook.value.id, payload);
  } else {
    await library.addBook(payload);
  }
  closeDialog();
}

async function handleDelete(book: Book) {
  const ok = window.confirm(`Удалить книгу «${book.title}» из библиотеки?`);
  if (!ok) return;
  await library.removeBook(book.id);
}

async function toggleFavorite(book: Book) {
  await library.updateBook(book.id, { favorite: !book.favorite });
}

async function changeStatus(book: Book, status: BookStatus) {
  if (book.status === status) return;
  await library.updateBook(book.id, { status });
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
          placeholder="Поиск по названию, автору, серии, жанру, тегу..."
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
      </div>
    </section>

    <p v-if="library.error" class="error-banner" role="status">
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
            ? 'Добавьте первую книгу вручную. Позже здесь появятся поиск по источникам и сканирование ISBN.'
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
    />
  </div>
</template>
