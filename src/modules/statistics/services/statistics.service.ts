import { db } from '../../database/db';
import { booksRepository } from '../../library/repositories/books.repository';
import { journalRepository } from '../../reading-journal/repositories/journal.repository';
import { calendarRepository } from '../../calendar/repositories/calendar.repository';
import { ratingCriteriaRepository } from '../../rating-system/repositories/rating.repository';
import type { Book, BookStatus } from '../../library/types/book';
import type { JournalEntry } from '../../reading-journal/types/journal';

export interface MonthlyCount {
  month: string; // YYYY-MM
  label: string;
  finished: number;
  started: number;
}

export interface Achievement {
  id: string;
  title: string;
  description: string;
  unlocked: boolean;
  progress: string;
}

export interface ReadingStatistics {
  totalBooks: number;
  byStatus: Record<BookStatus, number>;
  finishedBooks: number;
  pagesRead: number;
  favoriteCount: number;
  quotesCount: number;
  charactersCount: number;
  explicitReadingDays: number;
  distinctReadingDates: number;
  averageJournalRating: number | null;
  averageCriterionScore: number | null;
  monthly: MonthlyCount[];
  topGenres: { genre: string; count: number }[];
  topAuthors: { author: string; count: number }[];
  longestBook: Book | null;
  achievements: Achievement[];
  calculatedAt: string;
}

function monthOf(date: string): string {
  return date.slice(0, 7);
}

function lastTwelveMonths(): string[] {
  const result: string[] = [];
  const now = new Date();
  for (let i = 11; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    result.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }
  return result;
}

function topCounts(values: string[], limit = 5): { name: string; count: number }[] {
  const map = new Map<string, number>();
  for (const value of values) {
    const key = value.trim();
    if (!key) continue;
    map.set(key, (map.get(key) ?? 0) + 1);
  }
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ru'))
    .slice(0, limit)
    .map(([name, count]) => ({ name, count }));
}

export async function computeReadingStatistics(): Promise<ReadingStatistics> {
  const [books, entries, readingDays, quotes, characters, criteria, ratings] = await Promise.all([
    booksRepository.list(),
    journalRepository.listEntries(),
    calendarRepository.listReadingDays(),
    db.journalQuotes.toArray(),
    db.characters.toArray(),
    ratingCriteriaRepository.list(),
    db.criterionRatings.toArray(),
  ]);

  const activeBookIds = new Set(books.map((b) => b.id));
  const activeCriteria = criteria.filter((c) => !c.deletedAt);
  const activeReadingDays = readingDays.filter((d) => !d.deletedAt && activeBookIds.has(d.bookId));
  const activeCriteriaIds = new Set(activeCriteria.map((c) => c.id));
  const activeRatings = ratings.filter(
    (r) => !r.deletedAt && activeBookIds.has(r.bookId) && activeCriteriaIds.has(r.criterionId),
  );
  const activeEntries = entries.filter((e) => !e.deletedAt && activeBookIds.has(e.bookId));
  const activeQuotes = quotes.filter((q) => !q.deletedAt && activeBookIds.has(q.bookId));
  const activeCharacters = characters.filter((c) => !c.deletedAt && activeBookIds.has(c.bookId));

  const byStatus: Record<BookStatus, number> = {
    want_to_read: 0,
    reading: 0,
    read: 0,
    on_hold: 0,
    dropped: 0,
  };
  for (const book of books) byStatus[book.status] += 1;

  const finishedBooks = books.filter((b) => b.status === 'read');
  const pagesRead = finishedBooks.reduce((sum, b) => sum + (b.pages ?? 0), 0);
  const favoriteCount = books.filter((b) => b.favorite).length;

  const distinctDates = new Set<string>(activeReadingDays.map((d) => d.date));
  for (const entry of activeEntries) {
    if (entry.startDate) distinctDates.add(entry.startDate);
    if (entry.endDate) distinctDates.add(entry.endDate);
  }

  const journalRatings = activeEntries
    .map((e: JournalEntry) => e.overallRating)
    .filter((r): r is number => typeof r === 'number' && Number.isFinite(r));
  const averageJournalRating =
    journalRatings.length > 0
      ? Math.round((journalRatings.reduce((a, b) => a + b, 0) / journalRatings.length) * 10) / 10
      : null;

  const criteriaById = new Map(activeCriteria.map((c) => [c.id, c]));
  let weightedSum = 0;
  let totalWeight = 0;
  for (const rating of activeRatings) {
    const criterion = criteriaById.get(rating.criterionId);
    if (!criterion || criterion.max <= criterion.min) continue;
    const normalized = (rating.value - criterion.min) / (criterion.max - criterion.min);
    const weight = Math.max(0, criterion.weight);
    weightedSum += normalized * 10 * weight;
    totalWeight += weight;
  }
  const averageCriterionScore =
    totalWeight > 0 ? Math.round((weightedSum / totalWeight) * 10) / 10 : null;

  const entryByBook = new Map(activeEntries.map((e) => [e.bookId, e]));
  const finishedByMonth = new Map<string, number>();
  for (const book of finishedBooks) {
    const finishedDate = entryByBook.get(book.id)?.endDate || book.updatedAt;
    const month = monthOf(finishedDate);
    finishedByMonth.set(month, (finishedByMonth.get(month) ?? 0) + 1);
  }

  const months = lastTwelveMonths();
  const monthly: MonthlyCount[] = months.map((month) => {
    const [year, m] = month.split('-').map(Number);
    return {
      month,
      label: new Date(year, m - 1, 1).toLocaleDateString('ru-RU', { month: 'short' }),
      finished: finishedByMonth.get(month) ?? 0,
      started: activeEntries.filter((e) => e.startDate && monthOf(e.startDate) === month).length,
    };
  });

  const topGenres = topCounts(finishedBooks.flatMap((b) => b.genres)).map(({ name, count }) => ({
    genre: name,
    count,
  }));
  const topAuthors = topCounts(finishedBooks.map((b) => b.author), 4).map(({ name, count }) => ({
    author: name,
    count,
  }));
  const longestBook =
    finishedBooks
      .filter((b) => (b.pages ?? 0) > 0)
      .sort((a, b) => (b.pages ?? 0) - (a.pages ?? 0))[0] ?? null;

  const achievements: Achievement[] = [
    {
      id: 'first-book',
      title: 'Первая книга',
      description: 'Добавьте первую книгу в библиотеку',
      unlocked: books.length >= 1,
      progress: `${Math.min(books.length, 1)} / 1`,
    },
    {
      id: 'first-finished',
      title: 'Первый финиш',
      description: 'Отметьте первую прочитанную книгу',
      unlocked: finishedBooks.length >= 1,
      progress: `${Math.min(finishedBooks.length, 1)} / 1`,
    },
    {
      id: 'five-finished',
      title: 'Пять прочитанных',
      description: 'Завершите 5 книг',
      unlocked: finishedBooks.length >= 5,
      progress: `${Math.min(finishedBooks.length, 5)} / 5`,
    },
    {
      id: 'twenty-finished',
      title: 'Двадцать прочитанных',
      description: 'Завершите 20 книг',
      unlocked: finishedBooks.length >= 20,
      progress: `${Math.min(finishedBooks.length, 20)} / 20`,
    },
    {
      id: 'reading-days-10',
      title: 'Десять дней с книгой',
      description: 'Отметьте 10 отдельных дней чтения',
      unlocked: distinctDates.size >= 10,
      progress: `${Math.min(distinctDates.size, 10)} / 10`,
    },
    {
      id: 'reading-days-50',
      title: 'Пятьдесят дней чтения',
      description: 'Отметьте 50 дней чтения',
      unlocked: distinctDates.size >= 50,
      progress: `${Math.min(distinctDates.size, 50)} / 50`,
    },
    {
      id: 'pages-1000',
      title: 'Тысяча страниц',
      description: 'Прочитайте 1000 страниц в завершённых книгах',
      unlocked: pagesRead >= 1000,
      progress: `${Math.min(pagesRead, 1000)} / 1000`,
    },
    {
      id: 'journal-keeper',
      title: 'Хранитель заметок',
      description: 'Напишите 10 записей или цитат в дневнике',
      unlocked: activeEntries.length + activeQuotes.length >= 10,
      progress: `${Math.min(activeEntries.length + activeQuotes.length, 10)} / 10`,
    },
    {
      id: 'critic',
      title: 'Внимательный читатель',
      description: 'Оцените книги по критериям 10 раз',
      unlocked: activeRatings.length >= 10,
      progress: `${Math.min(activeRatings.length, 10)} / 10`,
    },
  ];

  return {
    totalBooks: books.length,
    byStatus,
    finishedBooks: finishedBooks.length,
    pagesRead,
    favoriteCount,
    quotesCount: activeQuotes.length,
    charactersCount: activeCharacters.length,
    explicitReadingDays: activeReadingDays.length,
    distinctReadingDates: distinctDates.size,
    averageJournalRating,
    averageCriterionScore,
    monthly,
    topGenres,
    topAuthors,
    longestBook,
    achievements,
    calculatedAt: new Date().toISOString(),
  };
}
