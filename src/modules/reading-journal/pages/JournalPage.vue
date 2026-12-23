<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { RouterLink } from 'vue-router';
import { NotebookPen } from 'lucide-vue-next';
import { useLibraryStore } from '../../library/stores/library.store';
import { useJournalStore } from '../stores/journal.store';

const library = useLibraryStore();
const journal = useJournalStore();

onMounted(() => {
  void journal.loadAllEntries();
});

const entries = computed(() =>
  journal.allEntries
    .map((entry) => ({
      entry,
      book: library.getBookById(entry.bookId),
    }))
    .filter((item) => Boolean(item.book))
    .sort((a, b) => b.entry.updatedAt.localeCompare(a.entry.updatedAt)),
);

const booksWithoutEntry = computed(() =>
  library.books.filter((book) => !journal.getBookState(book.id).entry),
);

function snippet(text: string): string {
  const clean = text.trim();
  return clean.length > 220 ? `${clean.slice(0, 220)}…` : clean;
}
</script>

<template>
  <div class="page">
    <section class="page-header">
      <p class="page-lead">
        Итоговые оценки, впечатления, цитаты и заметки по книгам. Все записи хранятся локально на
        этом устройстве.
      </p>
    </section>

    <section v-if="entries.length === 0" class="empty-state card">
      <div class="placeholder-icon" aria-hidden="true">
        <NotebookPen :size="28" />
      </div>
      <p class="empty-title">Записей в дневнике пока нет</p>
      <p class="empty-text">
        Откройте карточку любой книги и перейдите во вкладку «Дневник», чтобы добавить оценку,
        впечатления, цитаты и персонажей.
      </p>
      <RouterLink class="btn btn-primary" to="/library">Открыть библиотеку</RouterLink>
    </section>

    <section v-else class="journal-entries-grid">
      <article v-for="item in entries" :key="item.entry.id" class="card journal-entry-card">
        <div class="journal-entry-head">
          <div>
            <p class="details-eyebrow">{{ item.book?.author }}</p>
            <h2 class="journal-entry-title">
              <RouterLink class="book-title-link" :to="`/library/${item.entry.bookId}`">
                {{ item.book?.title }}
              </RouterLink>
            </h2>
          </div>
          <span v-if="item.entry.overallRating != null" class="journal-entry-score">
            {{ item.entry.overallRating }}/10
          </span>
        </div>

        <p v-if="snippet(item.entry.impressions)" class="journal-entry-text">
          {{ snippet(item.entry.impressions) }}
        </p>
        <p v-else-if="snippet(item.entry.notes)" class="journal-entry-text">
          {{ snippet(item.entry.notes) }}
        </p>

        <div class="journal-entry-meta">
          <span v-if="item.entry.pros.length" class="meta-pill">Плюсы: {{ item.entry.pros.length }}</span>
          <span v-if="item.entry.cons.length" class="meta-pill">Минусы: {{ item.entry.cons.length }}</span>
          <span v-if="item.entry.spoilerWarningNotes" class="meta-pill">Есть спойлеры</span>
        </div>

        <RouterLink class="link-muted" :to="`/library/${item.entry.bookId}`">
          Открыть дневник книги →
        </RouterLink>
      </article>
    </section>

    <section v-if="booksWithoutEntry.length > 0" class="card section">
      <div class="section-header">
        <div>
          <h2 class="section-title">Без записи в дневнике</h2>
          <p class="section-subtitle">Книги из библиотеки, для которых ещё не заполнен дневник.</p>
        </div>
      </div>
      <ul class="recent-list">
        <li v-for="book in booksWithoutEntry" :key="book.id" class="recent-item">
          <div class="recent-body">
            <p class="recent-title">
              <RouterLink class="book-title-link" :to="`/library/${book.id}`">{{ book.title }}</RouterLink>
            </p>
            <p class="recent-author">{{ book.author }}</p>
          </div>
          <RouterLink class="btn btn-ghost" :to="`/library/${book.id}`">Добавить запись</RouterLink>
        </li>
      </ul>
    </section>
  </div>
</template>
