<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-vue-next';
import { useCalendarStore } from '../stores/calendar.store';
import { useLibraryStore } from '../../library/stores/library.store';
import { useObjectUrl } from '../../../shared/composables/useObjectUrl';
import type { Book } from '../../library/types/book';
import type { CalendarEvent } from '../types/calendar';
import {
  formatRuDate,
  formatRuMonth,
  monthGridKeys,
  parseDateKey,
  shiftDateKey,
  startOfWeekKey,
  toDateKey,
} from '../../../shared/utils/date';

type CalendarView = 'month' | 'week' | 'year' | 'timeline';

const calendar = useCalendarStore();
const library = useLibraryStore();
const { getUrl } = useObjectUrl();

const today = toDateKey(new Date());
const view = ref<CalendarView>('month');
const anchorDate = ref(today);
const selectedDate = ref(today);
const bookFilter = ref('');

onMounted(() => {
  if (!library.isInitialized) void library.load();
  if (!calendar.isInitialized) void calendar.load();
});

const anchor = computed(() => parseDateKey(anchorDate.value) ?? new Date());
const currentTitle = computed(() => {
  if (view.value === 'year') return String(anchor.value.getFullYear());
  if (view.value === 'week') {
    const start = startOfWeekKey(anchorDate.value);
    return `${formatRuDate(start)} — ${formatRuDate(shiftDateKey(start, 6))}`;
  }
  if (view.value === 'timeline') return 'Хронология';
  return formatRuMonth(anchor.value.getFullYear(), anchor.value.getMonth());
});

const weekDays = computed(() => {
  const start = startOfWeekKey(anchorDate.value);
  return Array.from({ length: 7 }, (_, i) => shiftDateKey(start, i));
});

const monthDays = computed(() =>
  monthGridKeys(anchor.value.getFullYear(), anchor.value.getMonth()),
);

const timelineDates = computed(() =>
  Object.keys(calendar.eventsByDate)
    .filter((date) => !bookFilter.value || hasFilteredEvents(date))
    .sort((a, b) => b.localeCompare(a)),
);

function eventsForDate(date: string): CalendarEvent[] {
  const events = calendar.eventsByDate[date] ?? [];
  if (!bookFilter.value) return events;
  return events.filter((e) => e.bookId === bookFilter.value);
}

function hasFilteredEvents(date: string): boolean {
  return eventsForDate(date).length > 0;
}

function uniqueBooksForDate(date: string): { book: Book | undefined; event: CalendarEvent }[] {
  const seen = new Set<string>();
  const result: { book: Book | undefined; event: CalendarEvent }[] = [];
  for (const event of eventsForDate(date)) {
    if (seen.has(event.bookId)) continue;
    seen.add(event.bookId);
    result.push({ book: library.getBookById(event.bookId), event });
  }
  return result;
}

function coverSrc(book: Book | undefined): string | null {
  if (!book) return null;
  return getUrl(book.coverBlob) ?? book.coverDataUrl ?? null;
}

function step(direction: number) {
  const date = parseDateKey(anchor.value) ?? new Date();
  const desiredDay = date.getDate();
  if (view.value === 'month' || view.value === 'year') {
    // Avoid day overflow when moving from Jan 31 to February, or Feb 29 to a non-leap year.
    date.setDate(1);
    if (view.value === 'month') date.setMonth(date.getMonth() + direction);
    else date.setFullYear(date.getFullYear() + direction);
    const daysInMonth = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
    date.setDate(Math.min(desiredDay, daysInMonth));
  } else if (view.value === 'week') {
    date.setDate(date.getDate() + direction * 7);
  } else {
    return;
  }
  anchorDate.value = toDateKey(date);
  selectedDate.value = anchorDate.value;
}

function goToday() {
  anchorDate.value = today;
  selectedDate.value = today;
}

function setView(next: CalendarView) {
  view.value = next;
  selectedDate.value = anchorDate.value;
}

function selectDay(date: string) {
  selectedDate.value = date;
  anchorDate.value = date;
  if (view.value === 'year') view.value = 'month';
}

function yearMonthDays(year: number, month: number): string[] {
  return monthGridKeys(year, month).filter(
    (date) => parseDateKey(date)?.getMonth() === month,
  );
}

function eventLabel(kind: CalendarEvent['kind']): string {
  return kind === 'started' ? 'Начато чтение' : kind === 'finished' ? 'Прочитано' : 'День чтения';
}

async function toggleBookDay(bookId: string) {
  await calendar.toggleReadingDay(selectedDate.value, bookId);
}

const selectedDayBooks = computed(() => uniqueBooksForDate(selectedDate.value));
</script>

<template>
  <div class="page calendar-page">
    <header class="page-header">
      <div>
        <p class="placeholder-eyebrow">Читательский ритм</p>
        <h2 class="section-title">Календарь чтения</h2>
        <p class="page-lead">
          Дни чтения, даты начала и окончания книг. В один день может быть несколько книг.
        </p>
      </div>
      <div class="calendar-actions">
        <button type="button" class="btn btn-secondary" @click="goToday">Сегодня</button>
        <button type="button" class="icon-btn" aria-label="Предыдущий период" @click="step(-1)">
          <ChevronLeft :size="18" />
        </button>
        <span class="calendar-period-title">{{ currentTitle }}</span>
        <button type="button" class="icon-btn" aria-label="Следующий период" @click="step(1)">
          <ChevronRight :size="18" />
        </button>
      </div>
    </header>

    <div class="toolbar calendar-toolbar">
      <div class="toolbar-filters" role="group" aria-label="Вид календаря">
        <button type="button" class="btn btn-ghost" :class="{ 'btn-active': view === 'month' }" @click="setView('month')">Месяц</button>
        <button type="button" class="btn btn-ghost" :class="{ 'btn-active': view === 'week' }" @click="setView('week')">Неделя</button>
        <button type="button" class="btn btn-ghost" :class="{ 'btn-active': view === 'year' }" @click="setView('year')">Год</button>
        <button type="button" class="btn btn-ghost" :class="{ 'btn-active': view === 'timeline' }" @click="setView('timeline')">Хронология</button>
      </div>
      <label class="field calendar-filter">
        <span class="sr-only">Фильтр по книге</span>
        <select v-model="bookFilter" class="input">
          <option value="">Все книги</option>
          <option v-for="book in library.books" :key="book.id" :value="book.id">{{ book.title }}</option>
        </select>
      </label>
    </div>

    <p v-if="calendar.error" class="error-banner" role="alert">{{ calendar.error }}</p>

    <div class="calendar-main">
      <section class="card calendar-board" aria-label="Календарь">
        <!-- Month -->
        <div v-if="view === 'month'" class="calendar-month">
          <div class="calendar-weekdays">
            <span v-for="day in ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']" :key="day">{{ day }}</span>
          </div>
          <div class="calendar-month-grid">
            <button
              v-for="date in monthDays"
              :key="date"
              type="button"
              class="calendar-day"
              :class="{
                'outside': parseDateKey(date)?.getMonth() !== anchor.getMonth(),
                'today': date === today,
                'selected': date === selectedDate,
                'has-events': hasFilteredEvents(date),
              }"
              :aria-label="`${formatRuDate(date)}, событий: ${eventsForDate(date).length}`"
              @click="selectDay(date)"
            >
              <span class="calendar-day-number">{{ parseDateKey(date)?.getDate() }}</span>
              <span class="calendar-day-covers">
                <span
                  v-for="entry in uniqueBooksForDate(date).slice(0, 4)"
                  :key="`${entry.event.kind}-${entry.event.bookId}`"
                  class="calendar-mini-cover"
                  :title="entry.book?.title ?? 'Книга'"
                >
                  <img v-if="coverSrc(entry.book)" :src="coverSrc(entry.book)!" alt="" loading="lazy" />
                  <span v-else>{{ entry.book?.title.slice(0, 1).toUpperCase() ?? '?' }}</span>
                </span>
                <span v-if="uniqueBooksForDate(date).length > 4" class="calendar-more">
                  +{{ uniqueBooksForDate(date).length - 4 }}
                </span>
              </span>
            </button>
          </div>
        </div>

        <!-- Week -->
        <div v-else-if="view === 'week'" class="calendar-week-grid">
          <button
            v-for="date in weekDays"
            :key="date"
            type="button"
            class="calendar-week-day"
            :class="{ 'today': date === today, 'selected': date === selectedDate }"
            @click="selectDay(date)"
          >
            <span class="calendar-week-heading">{{ formatRuDate(date) }}</span>
            <div v-if="uniqueBooksForDate(date).length === 0" class="calendar-week-empty">—</div>
            <div v-else class="calendar-week-list">
              <div v-for="entry in uniqueBooksForDate(date)" :key="`${entry.event.kind}-${entry.event.bookId}`" class="calendar-week-item">
                <span class="calendar-mini-cover">
                  <img v-if="coverSrc(entry.book)" :src="coverSrc(entry.book)!" alt="" loading="lazy" />
                  <span v-else>{{ entry.book?.title.slice(0, 1).toUpperCase() ?? '?' }}</span>
                </span>
                <span class="calendar-week-item-text">
                  <strong>{{ entry.book?.title ?? 'Книга удалена' }}</strong>
                  <small>{{ eventLabel(entry.event.kind) }}</small>
                </span>
              </div>
            </div>
          </button>
        </div>

        <!-- Year -->
        <div v-else-if="view === 'year'" class="calendar-year-grid">
          <div v-for="month in 12" :key="month" class="calendar-year-month">
            <h3>{{ formatRuMonth(anchor.getFullYear(), month - 1) }}</h3>
            <div class="calendar-year-days">
              <button
                v-for="date in yearMonthDays(anchor.getFullYear(), month - 1)"
                :key="date"
                type="button"
                class="calendar-year-day"
                :class="{
                  'active': hasFilteredEvents(date),
                  'today': date === today,
                }"
                :title="`${formatRuDate(date)}: ${eventsForDate(date).length}`"
                :aria-label="`${formatRuDate(date)}, событий: ${eventsForDate(date).length}`"
                @click="selectDay(date)"
              >
                {{ parseDateKey(date)?.getDate() }}
              </button>
            </div>
          </div>
        </div>

        <!-- Timeline -->
        <div v-else class="calendar-timeline">
          <p v-if="timelineDates.length === 0" class="criteria-empty">
            Пока нет отмеченных дней чтения или дат в дневнике.
          </p>
          <article v-for="date in timelineDates" :key="date" class="calendar-timeline-row">
            <h3 class="calendar-timeline-date">{{ formatRuDate(date) }}</h3>
            <div class="calendar-timeline-items">
              <div v-for="entry in uniqueBooksForDate(date)" :key="`${entry.event.kind}-${entry.event.bookId}`" class="calendar-week-item">
                <RouterLink v-if="entry.book" :to="`/library/${entry.book.id}`" class="calendar-mini-cover">
                  <img v-if="coverSrc(entry.book)" :src="coverSrc(entry.book)!" alt="" loading="lazy" />
                  <span v-else>{{ entry.book.title.slice(0, 1).toUpperCase() }}</span>
                </RouterLink>
                <span v-else class="calendar-mini-cover">?</span>
                <span class="calendar-week-item-text">
                  <RouterLink v-if="entry.book" :to="`/library/${entry.book.id}`" class="link-muted">
                    <strong>{{ entry.book.title }}</strong>
                  </RouterLink>
                  <strong v-else>Книга удалена</strong>
                  <small>{{ eventLabel(entry.event.kind) }}</small>
                </span>
              </div>
            </div>
          </article>
        </div>
      </section>

      <aside class="card calendar-day-panel" aria-label="Выбранный день">
        <p class="dialog-eyebrow">Выбранный день</p>
        <h3 class="inspector-title">{{ formatRuDate(selectedDate) }}</h3>
        <p class="palette-hint">
          Отметьте книги, которые читали в этот день. Даты начала и окончания из дневника добавляются автоматически.
        </p>

        <div v-if="selectedDayBooks.length > 0" class="calendar-day-events">
          <div v-for="entry in selectedDayBooks" :key="entry.event.bookId" class="calendar-day-event">
            <span class="calendar-mini-cover">
              <img v-if="coverSrc(entry.book)" :src="coverSrc(entry.book)!" alt="" loading="lazy" />
              <span v-else>{{ entry.book?.title.slice(0, 1).toUpperCase() ?? '?' }}</span>
            </span>
            <span>{{ entry.book?.title ?? 'Книга удалена' }} · {{ eventLabel(entry.event.kind) }}</span>
          </div>
        </div>

        <div class="calendar-day-toggles">
          <p class="details-block-title">День чтения по книгам</p>
          <label v-for="book in library.books" :key="book.id" class="checkbox-field">
            <input
              type="checkbox"
              :checked="calendar.hasReadingDay(selectedDate, book.id)"
              @change="toggleBookDay(book.id)"
            />
            <span>{{ book.title }}</span>
          </label>
          <p v-if="library.books.length === 0" class="criteria-empty">
            Библиотека пуста. Добавьте книги, чтобы отмечать дни чтения.
          </p>
        </div>
      </aside>
    </div>

    <p v-if="calendar.readingDays.length === 0 && calendar.entries.length === 0" class="calendar-hint">
      <CalendarDays :size="16" /> Событий пока нет: отметьте дни чтения справа или укажите даты в дневнике книги.
    </p>
  </div>
</template>
