<script setup lang="ts">
import { computed, defineAsyncComponent, reactive, ref, toRef, watch } from 'vue';
import { ImagePlus, ScanBarcode, Search, X } from 'lucide-vue-next';
import { BOOK_STATUS_LABELS, BOOK_STATUSES, type Book, type BookInput } from '../types/book';
const IsbnScannerDialog = defineAsyncComponent(
  () => import('../../barcode-scanner/components/IsbnScannerDialog.vue'),
);
import { metadataService, type BookMetadata } from '../../book-search/services/metadata.service';
import { isValidIsbn, normalizeIsbn } from '../../book-search/utils/isbn';
import { useLibraryStore } from '../stores/library.store';
import { useDialogA11y } from '../../../shared/composables/useDialogA11y';

const library = useLibraryStore();

const props = defineProps<{
  open: boolean;
  book?: Book | null;
}>();

const emit = defineEmits<{
  close: [];
  submit: [payload: BookInput];
  openBook: [id: string];
}>();

const form = reactive({
  title: '',
  author: '',
  status: 'want_to_read' as BookInput['status'],
  isbn: '',
  publisher: '',
  year: '',
  pages: '',
  series: '',
  genres: '',
  tags: '',
  notes: '',
  favorite: false,
});

const coverBlob = ref<Blob | null>(null);
const coverPreviewUrl = ref<string | null>(null);
const coverError = ref<string | null>(null);
const fileInput = ref<HTMLInputElement | null>(null);
const scannerOpen = ref(false);
const metadataQuery = ref('');
const metadataLoading = ref(false);
const metadataError = ref<string | null>(null);
const metadataResults = ref<BookMetadata[]>([]);
const metadataOpen = ref(false);
const existingIsbnBook = ref<Book | null>(null);
const formError = ref<string | null>(null);
const dialogRef = ref<HTMLElement | null>(null);

useDialogA11y(toRef(props, 'open'), dialogRef, () => emit('close'));

const isEditing = computed(() => Boolean(props.book));

function revokePreview() {
  if (coverPreviewUrl.value && coverPreviewUrl.value.startsWith('blob:')) {
    URL.revokeObjectURL(coverPreviewUrl.value);
  }
}

function resetForm() {
  form.title = '';
  form.author = '';
  form.status = 'want_to_read';
  form.isbn = '';
  form.publisher = '';
  form.year = '';
  form.pages = '';
  form.series = '';
  form.genres = '';
  form.tags = '';
  form.notes = '';
  form.favorite = false;
  revokePreview();
  coverBlob.value = null;
  coverPreviewUrl.value = null;
  coverError.value = null;
  metadataQuery.value = '';
  metadataLoading.value = false;
  metadataError.value = null;
  metadataResults.value = [];
  metadataOpen.value = false;
  existingIsbnBook.value = null;
  formError.value = null;
  if (fileInput.value) fileInput.value.value = '';
}

function fillFromBook(book: Book) {
  form.title = book.title;
  form.author = book.author;
  form.status = book.status;
  form.isbn = book.isbn ?? '';
  form.publisher = book.publisher ?? '';
  form.year = book.year != null ? String(book.year) : '';
  form.pages = book.pages != null ? String(book.pages) : '';
  form.series = book.series ?? '';
  form.genres = book.genres.join(', ');
  form.tags = book.tags.join(', ');
  form.notes = book.notes ?? '';
  form.favorite = book.favorite;
  revokePreview();
  coverBlob.value = book.coverBlob ?? null;
  coverPreviewUrl.value = book.coverBlob
    ? URL.createObjectURL(book.coverBlob)
    : book.coverDataUrl ?? null;
  coverError.value = null;
  metadataError.value = null;
  metadataResults.value = [];
  metadataOpen.value = false;
  existingIsbnBook.value = null;
  formError.value = null;
  if (fileInput.value) fileInput.value.value = '';
}

watch(
  () => props.open,
  (open) => {
    if (!open) return;
    if (props.book) fillFromBook(props.book);
    else resetForm();
  },
  { immediate: true },
);

watch(
  () => props.book,
  (book) => {
    if (!props.open) return;
    if (book) fillFromBook(book);
    else resetForm();
  },
);

function parseList(value: string): string[] {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function parseNumber(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  return Number.isFinite(num) && num > 0 ? Math.floor(num) : null;
}

function onCoverChange(event: Event) {
  const target = event.target as HTMLInputElement;
  const file = target.files?.[0];
  if (!file) return;

  if (!file.type.startsWith('image/')) {
    coverError.value = 'Выберите файл изображения.';
    target.value = '';
    return;
  }

  // Keep local storage reasonable; full media handling/optimization comes later.
  const maxBytes = 5 * 1024 * 1024;
  if (file.size > maxBytes) {
    coverError.value = 'Изображение слишком большое (максимум 5 МБ).';
    target.value = '';
    return;
  }

  revokePreview();
  coverBlob.value = file;
  coverPreviewUrl.value = URL.createObjectURL(file);
  coverError.value = null;
}

function removeCover() {
  revokePreview();
  coverBlob.value = null;
  coverPreviewUrl.value = null;
  coverError.value = null;
  if (fileInput.value) fileInput.value.value = '';
}

async function applyMetadata(meta: BookMetadata, withCover: boolean) {
  if (!form.title.trim()) form.title = meta.title;
  if (!form.author.trim() && meta.author !== 'Неизвестный автор') form.author = meta.author;
  if (!form.isbn.trim() && meta.isbn) form.isbn = meta.isbn;
  if (!form.publisher.trim() && meta.publisher) form.publisher = meta.publisher;
  if (!form.year.trim() && meta.year) form.year = String(meta.year);
  if (!form.pages.trim() && meta.pages) form.pages = String(meta.pages);
  const existingGenres = parseList(form.genres);
  if (existingGenres.length === 0 && meta.genres.length > 0) {
    form.genres = meta.genres.slice(0, 5).join(', ');
  }
  metadataOpen.value = false;
  if (meta.author === 'Неизвестный автор') {
    metadataError.value = 'Каталог не указал автора этого издания — проверьте поле «Автор» или поищите по названию и автору.';
  }

  if (withCover && meta.coverUrl && !coverBlob.value) {
    const blob = await metadataService.fetchCoverBlob(meta.coverUrl);
    if (blob) {
      revokePreview();
      coverBlob.value = blob;
      coverPreviewUrl.value = URL.createObjectURL(blob);
    }
  }
}

async function lookupByIsbn(isbn: string) {
  form.isbn = isbn;
  metadataError.value = null;
  existingIsbnBook.value = null;
  const local = library.books.find(
    (item) => item.id !== props.book?.id && normalizeIsbn(item.isbn ?? '') === isbn,
  );
  if (local) {
    existingIsbnBook.value = local;
    metadataError.value = `Книга с этим ISBN уже есть в библиотеке: «${local.title}».`;
    return;
  }
  metadataLoading.value = true;
  try {
    const results = await metadataService.search(isbn);
    if (results.length > 0) {
      await applyMetadata(results[0], true);
    } else {
      metadataError.value = `ISBN ${isbn} распознан, но в подключённых каталогах издание не найдено. ISBN подставлен — заполните название и автора вручную.`;
    }
  } catch {
    metadataError.value = 'Внешний поиск сейчас недоступен (нужен интернет). Введённые данные сохранены.';
  } finally {
    metadataLoading.value = false;
  }
}

async function searchMetadata() {
  const query = metadataQuery.value.trim() || form.title.trim() || form.isbn.trim();
  if (!query) return;
  metadataLoading.value = true;
  metadataError.value = null;
  try {
    metadataResults.value = await metadataService.search(query);
    metadataOpen.value = metadataResults.value.length > 0;
    if (metadataResults.value.length === 0) {
      metadataError.value = 'Ничего не найдено. Можно заполнить карточку вручную.';
    }
  } catch {
    metadataResults.value = [];
    metadataOpen.value = false;
    metadataError.value = 'Внешний поиск требует интернет. Локальная библиотека продолжает работать.';
  } finally {
    metadataLoading.value = false;
  }
}

function onSubmit() {
  const title = form.title.trim();
  const author = form.author.trim();
  formError.value = null;
  if (!title || !author) return;
  const isbn = normalizeIsbn(form.isbn.trim());
  if (isbn && !isValidIsbn(isbn)) {
    formError.value = 'Проверьте ISBN: контрольная сумма не совпадает (ожидается ISBN-10 или ISBN-13).';
    return;
  }

  emit('submit', {
    isbn: isbn || undefined,
    title,
    author,
    status: form.status,
    publisher: form.publisher.trim() || undefined,
    year: parseNumber(form.year),
    pages: parseNumber(form.pages),
    series: form.series.trim() || undefined,
    genres: parseList(form.genres),
    tags: parseList(form.tags),
    notes: form.notes.trim() || undefined,
    favorite: form.favorite,
    coverBlob: coverBlob.value,
    coverDataUrl: coverBlob.value ? null : (props.book?.coverDataUrl ?? null),
  });
}

</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="dialog-backdrop"
    >
      <div
        ref="dialogRef"
        class="dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Форма книги"
        tabindex="-1"
      >
        <header class="dialog-header">
          <div>
            <p class="dialog-eyebrow">Библиотека</p>
            <h2 class="dialog-title">{{ isEditing ? 'Редактировать книгу' : 'Добавить книгу' }}</h2>
          </div>
          <button type="button" class="icon-btn" aria-label="Закрыть" @click="emit('close')">
            <X :size="20" />
          </button>
        </header>

        <form class="form" @submit.prevent="onSubmit">
          <div class="metadata-bar">
            <label class="field metadata-search">
              <span class="field-label">Найти во внешнем источнике (по названию, автору или ISBN)</span>
              <div class="metadata-search-row">
                <input
                  v-model="metadataQuery"
                  class="input"
                  placeholder="Например: Дюна или 978-5-..."
                  @keydown.enter.prevent="searchMetadata"
                />
                <button type="button" class="btn btn-secondary" :disabled="metadataLoading" @click="searchMetadata">
                  <Search :size="16" /> <span>{{ metadataLoading ? 'Поиск…' : 'Найти' }}</span>
                </button>
              </div>
            </label>
            <button type="button" class="btn btn-secondary metadata-scan-btn" @click="scannerOpen = true">
              <ScanBarcode :size="17" /> <span>Сканировать ISBN</span>
            </button>
          </div>
          <p v-if="metadataError" class="field-hint" role="status">{{ metadataError }}</p>
          <button
            v-if="existingIsbnBook"
            type="button"
            class="btn btn-ghost btn-sm"
            @click="emit('openBook', existingIsbnBook.id)"
          >
            Открыть карточку книги
          </button>
          <p v-if="formError || library.error" class="error-banner" role="alert">
            {{ formError || library.error }}
          </p>

          <div v-if="metadataOpen && metadataResults.length > 0" class="metadata-results">
            <p class="details-block-title">Результаты внешнего поиска (metadata.dev, Open Library)</p>
            <ul>
              <li v-for="(meta, index) in metadataResults" :key="`${meta.title}-${index}`">
                <div>
                  <strong>{{ meta.title }}</strong>
                  <span class="palette-hint"> · {{ meta.author }}<template v-if="meta.year">, {{ meta.year }}</template></span>
                </div>
                <div class="metadata-result-actions">
                  <button type="button" class="btn btn-ghost btn-sm" @click="applyMetadata(meta, false)">
                    Заполнить поля
                  </button>
                  <button type="button" class="btn btn-secondary btn-sm" @click="applyMetadata(meta, true)">
                    С полями и обложкой
                  </button>
                </div>
              </li>
            </ul>
          </div>

          <div class="form-grid">
            <div class="field field-full">
              <span class="field-label">Обложка</span>
              <div class="cover-picker">
                <div class="cover-preview" :class="{ empty: !coverPreviewUrl }">
                  <img v-if="coverPreviewUrl" :src="coverPreviewUrl" alt="Предпросмотр обложки" />
                  <div v-else class="cover-preview-empty">
                    <ImagePlus :size="24" aria-hidden="true" />
                    <span>Нет обложки</span>
                  </div>
                </div>
                <div class="cover-picker-actions">
                  <label class="btn btn-secondary cover-upload-btn">
                    <input
                      ref="fileInput"
                      type="file"
                      accept="image/*"
                      class="sr-only"
                      @change="onCoverChange"
                    />
                    <span>{{ coverPreviewUrl ? 'Заменить изображение' : 'Загрузить изображение' }}</span>
                  </label>
                  <button v-if="coverPreviewUrl" type="button" class="btn btn-ghost" @click="removeCover">
                    Убрать обложку
                  </button>
                  <p class="field-hint">Изображение хранится локально на устройстве. До 5 МБ.</p>
                  <p v-if="coverError" class="field-error" role="status">{{ coverError }}</p>
                </div>
              </div>
            </div>

            <label class="field">
              <span class="field-label">Название *</span>
              <input id="book-title-input" v-model="form.title" class="input" required maxlength="200" />
            </label>

            <label class="field">
              <span class="field-label">Автор *</span>
              <input id="book-author-input" v-model="form.author" class="input" required maxlength="160" />
            </label>

            <label class="field">
              <span class="field-label">Статус</span>
              <select id="book-status" v-model="form.status" class="input">
                <option v-for="status in BOOK_STATUSES" :key="status" :value="status">
                  {{ BOOK_STATUS_LABELS[status] }}
                </option>
              </select>
            </label>

            <label class="field">
              <span class="field-label">Серия</span>
              <input id="book-series" v-model="form.series" class="input" maxlength="160" />
            </label>

            <label class="field">
              <span class="field-label">ISBN (10 или 13 цифр)</span>
              <input id="book-isbn" v-model="form.isbn" class="input" maxlength="32" inputmode="numeric" />
            </label>

            <label class="field">
              <span class="field-label">Издательство</span>
              <input id="book-publisher" v-model="form.publisher" class="input" maxlength="120" />
            </label>

            <label class="field">
              <span class="field-label">Год</span>
              <input id="book-year" v-model="form.year" class="input" inputmode="numeric" />
            </label>

            <label class="field">
              <span class="field-label">Страниц</span>
              <input id="book-pages" v-model="form.pages" class="input" inputmode="numeric" />
            </label>

            <label class="field field-full">
              <span class="field-label">Жанры (через запятую)</span>
              <input id="book-genres" v-model="form.genres" class="input" placeholder="фэнтези, романтика" />
            </label>

            <label class="field field-full">
              <span class="field-label">Теги (через запятую)</span>
              <input id="book-tags" v-model="form.tags" class="input" placeholder="уютное, любимое" />
            </label>

            <label class="field field-full">
              <span class="field-label">Заметка</span>
              <textarea id="book-notes" v-model="form.notes" class="input textarea" rows="3" maxlength="2000" />
            </label>
          </div>

          <label class="checkbox-field">
            <input v-model="form.favorite" type="checkbox" />
            <span>В избранном</span>
          </label>

          <div class="dialog-actions">
            <button type="button" class="btn btn-secondary" @click="emit('close')">Отмена</button>
            <button type="submit" class="btn btn-primary">
              {{ isEditing ? 'Сохранить' : 'Добавить' }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </Teleport>

  <IsbnScannerDialog
    :open="scannerOpen"
    @close="scannerOpen = false"
    @detected="lookupByIsbn"
  />
</template>
