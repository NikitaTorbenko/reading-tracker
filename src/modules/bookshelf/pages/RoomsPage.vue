<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useBookshelfStore } from '../stores/bookshelf.store';
import { useLibraryStore } from '../../library/stores/library.store';
import { useDialogA11y } from '../../../shared/composables/useDialogA11y';
import RoomCanvas from '../components/RoomCanvas.vue';
import RoomInspector from '../components/RoomInspector.vue';
import {
  Eye,
  Grid3x3,
  Layers,
  Minus,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  Trash2,
  Undo2,
} from 'lucide-vue-next';
import { DECOR_KIND_LABELS, DECOR_KINDS, type DecorKind } from '../types/bookshelf';
import { useObjectUrl } from '../../../shared/composables/useObjectUrl';

const bookshelf = useBookshelfStore();
const library = useLibraryStore();
const { getUrl } = useObjectUrl();

const paletteTab = ref<'books' | 'decor'>('books');
const bookSearch = ref('');
const templateDialogOpen = ref(false);
const newTemplateName = ref('');
const newTemplateDescription = ref('');
const selectedTemplateId = ref('');
const templateDialogRef = ref<HTMLElement | null>(null);
const templateError = ref<string | null>(null);

useDialogA11y(templateDialogOpen, templateDialogRef, () => { templateDialogOpen.value = false; });

onMounted(() => {
  if (!library.isInitialized) void library.load();
  void bookshelf.loadRooms();
});

onBeforeUnmount(() => {
  void bookshelf.flushAutosave().catch(() => undefined);
});

const filteredBooks = computed(() => {
  const q = bookSearch.value.trim().toLowerCase();
  if (!q) return library.books;
  return library.books.filter((book) =>
    `${book.title} ${book.author}`.toLowerCase().includes(q),
  );
});

const autosaveLabel = computed(() => {
  switch (bookshelf.autosaveStatus) {
    case 'saving':
      return 'Сохранение…';
    case 'saved':
      return 'Сохранено';
    case 'error':
      return 'Ошибка сохранения';
    default:
      return 'Автосохранение';
  }
});

function onPaletteBookDrag(event: DragEvent, bookId: string) {
  event.dataTransfer?.setData(
    'application/x-reading-tracker-palette',
    JSON.stringify({ type: 'book', id: bookId }),
  );
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'copy';
}

function onPaletteDecorDrag(event: DragEvent, kind: DecorKind) {
  event.dataTransfer?.setData(
    'application/x-reading-tracker-palette',
    JSON.stringify({ type: 'decor', kind }),
  );
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'copy';
}

function onPaletteDecorClick(kind: DecorKind) {
  const room = bookshelf.snapshot?.room;
  bookshelf.addDecor(kind, {
    x: Math.round((room?.width ?? 1000) / 2),
    y: Math.round((room?.height ?? 620) / 2),
  });
}

function addShelf() {
  const room = bookshelf.snapshot?.room;
  bookshelf.addShelf({
    x: 60,
    y: Math.min((room?.height ?? 620) - 40, 100 + bookshelf.snapshot!.shelves.length * 150),
  });
}

async function createRoom() {
  const name = window.prompt('Название новой комнаты', `Комната ${bookshelf.rooms.length + 1}`);
  if (!name || !name.trim()) return;
  try {
    const room = await bookshelf.createRoom({ name: name.trim() });
    bookshelf.addShelf({ name: 'Нижняя полка', x: 80, y: 420, width: 640 });
    bookshelf.addShelf({ name: 'Верхняя полка', x: 80, y: 220, width: 640 });
    bookshelf.commit();
    return room;
  } catch (error) {
    bookshelf.error = error instanceof Error ? error.message : 'Не удалось создать комнату.';
    console.error('[rooms] createRoom failed', error);
  }
}

async function removeRoom() {
  if (!bookshelf.activeRoomId) return;
  const name = bookshelf.activeRoom?.name ?? 'эту комнату';
  const ok = window.confirm(`Удалить комнату «${name}» и всё её оформление?`);
  if (!ok) return;
  try {
    await bookshelf.deleteRoom(bookshelf.activeRoomId);
  } catch (error) {
    bookshelf.error = error instanceof Error ? error.message : 'Не удалось удалить комнату.';
    console.error('[rooms] deleteRoom failed', error);
  }
}

async function saveTemplate() {
  const name = newTemplateName.value.trim();
  if (!name) return;
  templateError.value = null;
  try {
    await bookshelf.saveTemplate(name, newTemplateDescription.value.trim() || undefined);
    newTemplateName.value = '';
    newTemplateDescription.value = '';
    templateDialogOpen.value = false;
  } catch (error) {
    templateError.value = error instanceof Error ? error.message : 'Не удалось сохранить шаблон.';
  }
}

async function changeRoom(event: Event) {
  const select = event.target as HTMLSelectElement;
  try {
    await bookshelf.selectRoom(select.value || null);
  } catch {
    // selectRoom records the save error; keep the active room and restore the selector.
    select.value = bookshelf.activeRoomId ?? '';
  }
}

async function applySelectedTemplate() {
  if (!selectedTemplateId.value) return;
  const ok = window.confirm('Применить шаблон к текущей комнате? Текущие полки и декор будут заменены (можно отменить).');
  if (!ok) return;
  templateError.value = null;
  try {
    await bookshelf.applyTemplate(selectedTemplateId.value);
    templateDialogOpen.value = false;
  } catch (error) {
    templateError.value = error instanceof Error ? error.message : 'Не удалось применить шаблон.';
  }
}

async function removeSelectedTemplate() {
  if (!selectedTemplateId.value) return;
  templateError.value = null;
  try {
    await bookshelf.deleteTemplate(selectedTemplateId.value);
    selectedTemplateId.value = '';
  } catch (error) {
    templateError.value = error instanceof Error ? error.message : 'Не удалось удалить шаблон.';
  }
}
</script>

<template>
  <div class="editor-page" :class="{ preview: bookshelf.previewMode }">
    <header class="editor-toolbar">
      <div class="editor-toolbar-group">
        <label class="room-select-wrap">
          <span class="sr-only">Активная комната</span>
          <select
            class="input room-select"
            :value="bookshelf.activeRoomId ?? ''"
            @change="changeRoom"
          >
            <option v-if="bookshelf.rooms.length === 0" value="">Нет комнат</option>
            <option v-for="room in bookshelf.rooms" :key="room.id" :value="room.id">{{ room.name }}</option>
          </select>
        </label>
        <button type="button" class="btn btn-secondary btn-sm" aria-label="Создать комнату" @click="createRoom">
          <Plus :size="17" /> <span>Комната</span>
        </button>
        <button
          v-if="bookshelf.activeRoomId"
          type="button"
          class="icon-btn btn-danger"
          aria-label="Удалить комнату"
          @click="removeRoom"
        >
          <Trash2 :size="17" />
        </button>
      </div>

      <div class="editor-toolbar-group" v-if="!bookshelf.previewMode">
        <button type="button" class="icon-btn" :disabled="!bookshelf.canUndo" aria-label="Отменить" @click="bookshelf.undo()">
          <Undo2 :size="18" />
        </button>
        <button type="button" class="icon-btn" :disabled="!bookshelf.canRedo" aria-label="Повторить" @click="bookshelf.redo()">
          <Redo2 :size="18" />
        </button>
        <button
          type="button"
          class="btn btn-ghost btn-sm"
          :class="{ 'btn-active': bookshelf.gridSnap }"
          :aria-pressed="bookshelf.gridSnap"
          @click="bookshelf.toggleGridSnap()"
        >
          <Grid3x3 :size="17" /> <span>Сетка</span>
        </button>
        <button type="button" class="icon-btn" aria-label="Уменьшить масштаб" @click="bookshelf.setZoom(bookshelf.zoom - 0.1)">
          <Minus :size="17" />
        </button>
        <span class="zoom-label">{{ Math.round(bookshelf.zoom * 100) }}%</span>
        <button type="button" class="icon-btn" aria-label="Увеличить масштаб" @click="bookshelf.setZoom(bookshelf.zoom + 0.1)">
          <Plus :size="17" />
        </button>
        <button type="button" class="icon-btn" aria-label="Сбросить вид" @click="bookshelf.resetView()">
          <RotateCcw :size="16" />
        </button>
        <button type="button" class="btn btn-ghost btn-sm" @click="templateDialogOpen = true">
          <Layers :size="17" /> <span>Шаблоны</span>
        </button>
      </div>

      <div class="editor-toolbar-group">
        <span class="autosave-indicator" :class="bookshelf.autosaveStatus">{{ autosaveLabel }}</span>
        <button
          type="button"
          class="btn btn-ghost btn-sm"
          :disabled="bookshelf.autosaveStatus !== 'saving'"
          aria-label="Сохранить сейчас"
          @click="bookshelf.flushAutosave().catch(() => undefined)"
        >
          <Save :size="16" /> <span>Сохранить</span>
        </button>
        <button type="button" class="btn btn-secondary btn-sm" @click="bookshelf.togglePreview()">
          <Eye :size="17" />
          <span>{{ bookshelf.previewMode ? 'Редактор' : 'Предпросмотр' }}</span>
        </button>
      </div>
    </header>

    <p v-if="bookshelf.error" class="error-banner editor-error" role="status">{{ bookshelf.error }}</p>

    <div class="editor-body">
      <aside v-if="!bookshelf.previewMode" class="editor-palette" aria-label="Палитра элементов">
        <div class="palette-tabs">
          <button type="button" class="palette-tab" :class="{ active: paletteTab === 'books' }" @click="paletteTab = 'books'">
            Книги
          </button>
          <button type="button" class="palette-tab" :class="{ active: paletteTab === 'decor' }" @click="paletteTab = 'decor'">
            Декор
          </button>
        </div>

        <div class="palette-content">
          <template v-if="paletteTab === 'books'">
            <label class="search-field">
              <input v-model="bookSearch" class="input" type="search" placeholder="Поиск книги..." />
            </label>
            <p class="palette-hint">Перетащите книгу на полку или в комнату.</p>
            <p v-if="filteredBooks.length === 0" class="criteria-empty">
              Нет книг. Добавьте их в «Библиотеке».
            </p>
            <ul v-else class="palette-book-list">
              <li
                v-for="book in filteredBooks"
                :key="book.id"
                class="palette-book"
                draggable="true"
                @dragstart="onPaletteBookDrag($event, book.id)"
              >
                <div class="palette-book-cover">
                  <img v-if="getUrl(book.coverBlob) || book.coverDataUrl" :src="(getUrl(book.coverBlob) ?? book.coverDataUrl)!" alt="" loading="lazy" />
                  <span v-else>{{ book.title.slice(0, 1).toUpperCase() }}</span>
                </div>
                <div class="palette-book-info">
                  <p class="palette-book-title">{{ book.title }}</p>
                  <p class="palette-book-author">{{ book.author }}</p>
                </div>
              </li>
            </ul>
          </template>

          <template v-else>
            <p class="palette-hint">Перетащите декор в комнату или нажмите, чтобы добавить в центр.</p>
            <div class="decor-grid">
              <button
                v-for="kind in DECOR_KINDS"
                :key="kind"
                type="button"
                class="decor-option"
                draggable="true"
                @dragstart="onPaletteDecorDrag($event, kind)"
                @click="onPaletteDecorClick(kind)"
              >
                <span>{{ DECOR_KIND_LABELS[kind] }}</span>
              </button>
            </div>
          </template>

          <div class="palette-footer">
            <button type="button" class="btn btn-primary" :disabled="!bookshelf.snapshot" @click="addShelf">
              <Plus :size="17" /> Добавить полку
            </button>
            <p class="palette-hint">
              Выделение: клик · несколько: Ctrl/Shift · перемещение: перетаскивание · отмена: Ctrl+Z
            </p>
          </div>
        </div>
      </aside>

      <main class="editor-stage-wrap">
        <RoomCanvas />
      </main>

      <RoomInspector v-if="!bookshelf.previewMode" />
    </div>

    <Teleport to="body">
      <div v-if="templateDialogOpen" class="dialog-backdrop">
        <div ref="templateDialogRef" class="dialog dialog-sm" role="dialog" aria-modal="true" aria-label="Шаблоны композиций" tabindex="-1">
          <header class="dialog-header">
            <div>
              <p class="dialog-eyebrow">Комнаты</p>
              <h2 class="dialog-title">Шаблоны композиций</h2>
            </div>
            <button type="button" class="icon-btn" aria-label="Закрыть" @click="templateDialogOpen = false">✕</button>
          </header>

          <div class="form">
            <div class="template-save-box">
              <p class="details-block-title">Сохранить текущую комнату как шаблон</p>
              <label class="field">
                <span class="field-label">Название</span>
                <input v-model="newTemplateName" class="input" maxlength="100" placeholder="Например: Уютная библиотека" />
              </label>
              <label class="field">
                <span class="field-label">Описание</span>
                <input v-model="newTemplateDescription" class="input" maxlength="300" />
              </label>
              <button type="button" class="btn btn-primary" :disabled="!newTemplateName.trim() || !bookshelf.snapshot" @click="saveTemplate">
                <Save :size="16" /> Сохранить шаблон
              </button>
            </div>

            <div v-if="bookshelf.templates.length > 0" class="template-list-box">
              <p class="details-block-title">Применить шаблон</p>
              <label class="field">
                <select v-model="selectedTemplateId" class="input">
                  <option value="">Выберите шаблон...</option>
                  <option v-for="tpl in bookshelf.templates" :key="tpl.id" :value="tpl.id">{{ tpl.name }}</option>
                </select>
              </label>
              <div class="dialog-actions">
                <button type="button" class="btn btn-secondary" :disabled="!selectedTemplateId" @click="applySelectedTemplate">
                  Применить к комнате
                </button>
                <button
                  type="button"
                  class="btn btn-ghost btn-danger"
                  :disabled="!selectedTemplateId"
                  @click="removeSelectedTemplate"
                >
                  Удалить шаблон
                </button>
              </div>
            </div>
            <p v-else class="criteria-empty">Сохранённых шаблонов пока нет.</p>
            <p v-if="templateError" class="error-banner" role="alert">{{ templateError }}</p>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>
