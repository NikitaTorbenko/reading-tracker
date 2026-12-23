<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { ArrowDown, ArrowUp, Layers, Plus, Trash2 } from 'lucide-vue-next';
import { useTierListStore } from '../stores/tier-list.store';
import { useLibraryStore } from '../../library/stores/library.store';
import { useObjectUrl } from '../../../shared/composables/useObjectUrl';
import type { Book } from '../../library/types/book';

const tierLists = useTierListStore();
const library = useLibraryStore();
const { getUrl } = useObjectUrl();

const newListName = ref('');
const newRankLabel = ref('');
const newRankColor = ref('#c78f6a');
const dragBookId = ref<string | null>(null);
const dragOverRankId = ref<string | null>(null);
const addBookByRank = ref<Record<string, string>>({});

onMounted(async () => {
  if (!library.isInitialized) await library.load();
  await tierLists.load();
});

const assignedBookIds = computed(
  () => new Set(tierLists.activeEntries.map((e) => e.bookId)),
);
const unassignedBooks = computed(() =>
  library.books.filter((b) => !assignedBookIds.value.has(b.id)),
);

function entriesForRank(rankId: string) {
  return tierLists.activeEntries
    .filter((e) => e.rankId === rankId)
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

function bookById(bookId: string): Book | undefined {
  return library.getBookById(bookId);
}

function coverSrc(book: Book | undefined): string | null {
  if (!book) return null;
  return getUrl(book.coverBlob) ?? book.coverDataUrl ?? null;
}

async function createList() {
  const name = newListName.value.trim();
  if (!name) return;
  await tierLists.createList(name);
  newListName.value = '';
}

async function removeList() {
  const list = tierLists.activeList;
  if (!list) return;
  if (!window.confirm(`Удалить тир-лист «${list.name}»? Книги в библиотеке останутся.`)) return;
  await tierLists.removeList(list.id);
}

async function addRank() {
  const label = newRankLabel.value.trim();
  if (!label || !tierLists.activeList) return;
  await tierLists.addRank(label, newRankColor.value);
  newRankLabel.value = '';
}

async function assignSelected(rankId: string) {
  const bookId = addBookByRank.value[rankId];
  if (!bookId) return;
  await tierLists.assignBook(rankId, bookId);
  addBookByRank.value = { ...addBookByRank.value, [rankId]: '' };
}

function onBookDragStart(event: DragEvent, bookId: string) {
  dragBookId.value = bookId;
  event.dataTransfer?.setData('text/plain', bookId);
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
}

function onRankDragOver(event: DragEvent, rankId: string) {
  if (!dragBookId.value) return;
  event.preventDefault();
  dragOverRankId.value = rankId;
}

async function onRankDrop(event: DragEvent, rankId: string) {
  event.preventDefault();
  dragOverRankId.value = null;
  const bookId = event.dataTransfer?.getData('text/plain') || dragBookId.value;
  dragBookId.value = null;
  if (!bookId) return;
  await tierLists.assignBook(rankId, bookId);
}
</script>

<template>
  <div class="page tier-page">
    <header class="page-header">
      <div>
        <p class="placeholder-eyebrow">Сравнение и предпочтения</p>
        <h2 class="section-title">Тир-листы</h2>
        <p class="page-lead">
          Независимые списки со своими рангами. Одна книга может участвовать в нескольких листах без копирования.
        </p>
      </div>
    </header>

    <p v-if="tierLists.error" class="error-banner" role="alert">{{ tierLists.error }}</p>

    <div class="tier-layout">
      <aside class="card tier-sidebar" aria-label="Списки">
        <p class="details-block-title">Мои списки</p>
        <ul v-if="tierLists.lists.length > 0" class="tier-list-menu">
          <li v-for="list in tierLists.lists" :key="list.id">
            <button
              type="button"
              class="tier-list-menu-btn"
              :class="{ active: list.id === tierLists.activeListId }"
              @click="tierLists.selectList(list.id)"
            >
              <Layers :size="16" /> <span>{{ list.name }}</span>
            </button>
          </li>
        </ul>
        <p v-else class="criteria-empty">Списков пока нет.</p>

        <div class="tier-create-box">
          <label class="field">
            <span class="field-label">Новый тир-лист</span>
            <input
              v-model="newListName"
              class="input"
              maxlength="100"
              placeholder="Например: Любимые книги"
              @keydown.enter="createList"
            />
          </label>
          <button type="button" class="btn btn-primary" :disabled="!newListName.trim()" @click="createList">
            <Plus :size="16" /> Создать список
          </button>
        </div>
      </aside>

      <section v-if="tierLists.activeList" class="tier-workspace">
        <header class="card tier-list-header">
          <div class="tier-list-header-main">
            <label class="field">
              <span class="field-label">Название списка</span>
              <input
                class="input"
                :value="tierLists.activeList.name"
                @change="tierLists.renameList(tierLists.activeList!.id, ($event.target as HTMLInputElement).value, tierLists.activeList!.description)"
              />
            </label>
            <label class="field">
              <span class="field-label">Описание</span>
              <input
                class="input"
                :value="tierLists.activeList.description ?? ''"
                @change="tierLists.renameList(tierLists.activeList!.id, tierLists.activeList!.name, ($event.target as HTMLInputElement).value)"
              />
            </label>
          </div>
          <button type="button" class="icon-btn btn-danger" aria-label="Удалить список" @click="removeList">
            <Trash2 :size="18" />
          </button>
        </header>

        <div class="card tier-ranks-toolbar">
          <label class="field">
            <span class="field-label">Новый ранг</span>
            <input v-model="newRankLabel" class="input" maxlength="40" placeholder="S, A, «Любимое»..." />
          </label>
          <label class="field tier-color-field">
            <span class="field-label">Цвет</span>
            <input v-model="newRankColor" class="input color-input" type="color" />
          </label>
          <button type="button" class="btn btn-secondary" :disabled="!newRankLabel.trim()" @click="addRank">
            <Plus :size="16" /> Добавить ранг
          </button>
        </div>

        <div class="tier-ranks">
          <div
            v-for="rank in tierLists.activeRanks"
            :key="rank.id"
            class="card tier-rank"
            :class="{ 'drop-target': dragOverRankId === rank.id }"
            :style="{ '--rank-color': rank.color }"
            @dragover="onRankDragOver($event, rank.id)"
            @dragleave="dragOverRankId = null"
            @drop="onRankDrop($event, rank.id)"
          >
            <div class="tier-rank-label">
              <input
                class="tier-rank-name-input"
                :value="rank.label"
                aria-label="Название ранга"
                @change="tierLists.updateRank(rank.id, { label: ($event.target as HTMLInputElement).value })"
              />
              <input
                class="input color-input tier-rank-color"
                type="color"
                :value="rank.color"
                aria-label="Цвет ранга"
                @input="tierLists.updateRank(rank.id, { color: ($event.target as HTMLInputElement).value })"
              />
              <button type="button" class="icon-btn btn-danger" aria-label="Удалить ранг" @click="tierLists.removeRank(rank.id)">
                <Trash2 :size="15" />
              </button>
            </div>

            <div class="tier-rank-books">
              <div v-for="entry in entriesForRank(rank.id)" :key="entry.id" class="tier-book">
                <RouterLink v-if="bookById(entry.bookId)" :to="`/library/${entry.bookId}`" class="tier-book-cover">
                  <img
                    v-if="coverSrc(bookById(entry.bookId))"
                    :src="coverSrc(bookById(entry.bookId))!"
                    :alt="bookById(entry.bookId)!.title"
                    loading="lazy"
                  />
                  <span v-else>{{ bookById(entry.bookId)!.title.slice(0, 1).toUpperCase() }}</span>
                </RouterLink>
                <div class="tier-book-info">
                  <p class="tier-book-title">{{ bookById(entry.bookId)?.title ?? 'Книга не найдена' }}</p>
                  <p class="tier-book-author">{{ bookById(entry.bookId)?.author }}</p>
                  <div class="tier-book-actions">
                    <button type="button" class="icon-btn" aria-label="Выше" @click="tierLists.moveEntry(entry.id, -1)">
                      <ArrowUp :size="14" />
                    </button>
                    <button type="button" class="icon-btn" aria-label="Ниже" @click="tierLists.moveEntry(entry.id, 1)">
                      <ArrowDown :size="14" />
                    </button>
                    <select
                      class="input tier-rank-move"
                      :value="entry.rankId"
                      aria-label="Переместить в ранг"
                      @change="tierLists.assignBook(($event.target as HTMLSelectElement).value, entry.bookId)"
                    >
                      <option v-for="target in tierLists.activeRanks" :key="target.id" :value="target.id">
                        {{ target.label }}
                      </option>
                    </select>
                    <button type="button" class="icon-btn btn-danger" aria-label="Убрать из списка" @click="tierLists.removeEntry(entry.id)">
                      <Trash2 :size="14" />
                    </button>
                  </div>
                </div>
              </div>
              <p v-if="entriesForRank(rank.id).length === 0" class="tier-rank-empty">
                Перетащите книгу сюда или добавьте из списка ниже.
              </p>
            </div>

            <div v-if="unassignedBooks.length > 0" class="tier-rank-add">
              <select
                class="input"
                :value="addBookByRank[rank.id] ?? ''"
                :aria-label="`Добавить книгу в ранг ${rank.label}`"
                @change="addBookByRank = { ...addBookByRank, [rank.id]: ($event.target as HTMLSelectElement).value }; assignSelected(rank.id)"
              >
                <option value="">+ Добавить книгу...</option>
                <option v-for="book in unassignedBooks" :key="book.id" :value="book.id">
                  {{ book.title }}
                </option>
              </select>
            </div>
          </div>
        </div>

        <section v-if="unassignedBooks.length > 0" class="card tier-unassigned">
          <h3 class="details-block-title">Книги вне списка</h3>
          <p class="palette-hint">Перетащите книгу на нужный ранг.</p>
          <div class="tier-unassigned-list">
            <div
              v-for="book in unassignedBooks"
              :key="book.id"
              class="tier-unassigned-chip"
              draggable="true"
              @dragstart="onBookDragStart($event, book.id)"
              @dragend="dragBookId = null"
            >
              <span class="tier-book-cover">
                <img v-if="coverSrc(book)" :src="coverSrc(book)!" alt="" loading="lazy" />
                <span v-else>{{ book.title.slice(0, 1).toUpperCase() }}</span>
              </span>
              <span>{{ book.title }}</span>
            </div>
          </div>
        </section>
      </section>

      <section v-else class="card tier-empty">
        <Layers :size="30" />
        <h3 class="inspector-title">Создайте первый тир-лист</h3>
        <p class="page-lead">
          Ранги по умолчанию (S–D) можно переименовать, перекрасить, удалить и дополнить своими.
        </p>
      </section>
    </div>
  </div>
</template>
