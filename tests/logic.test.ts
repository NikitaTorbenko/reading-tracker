import assert from 'node:assert/strict';
import test from 'node:test';
import { zipSync, strToU8 } from 'fflate';
import { db, DB_SCHEMA_VERSION } from '../src/modules/database/db';
import {
  inspectBackupZip,
  restoreMediaRefs,
  validateDatabase,
} from '../src/modules/backup/services/backup.service';
import { isValidIsbn, normalizeIsbn } from '../src/modules/book-search/utils/isbn';
import {
  eachDateKey,
  monthGridKeys,
  parseDateKey,
  shiftCalendarKey,
  shiftDateKey,
  startOfWeekKey,
  toDateKey,
} from '../src/shared/utils/date';
import {
  buildLocalRecommendations,
  buildLocalSemanticSearch,
} from '../src/modules/discovery/services/localDiscovery';
import { discoveryService } from '../src/modules/discovery/services/discovery.service';
import type { Book } from '../src/modules/library/types/book';
import type { BookCriterionRating, RatingCriterion } from '../src/modules/rating-system/types/rating';
import type { PreferenceSnapshot, RecommendationFeedback } from '../src/modules/discovery/types/discovery';
import { clampRating, normalizeRating } from '../src/modules/rating-system/utils/rating';
import { journalEntryInputSchema } from '../src/modules/reading-journal/schemas/journal.schema';
import { appearanceConfigSchema } from '../src/modules/customization/schemas/appearance.schema';
import { DEFAULT_APPEARANCE } from '../src/modules/customization/types/customization';
import {
  mapMetadataDevBook,
  mapOpenLibraryDoc,
  mergeMetadataResults,
  queryCandidates,
  truncateMetadata,
} from '../src/modules/book-search/services/metadata.service';
import {
  facetOptions,
  filterAndSortBooks,
  normalizeSearchText,
} from '../src/modules/library/utils/libraryFilter';
import { collectionInputSchema } from '../src/modules/library/types/collection';

const ts = '2026-01-01T00:00:00.000Z';

function book(id: string, patch: Partial<Book> = {}): Book {
  return {
    id,
    title: `Книга ${id}`,
    author: 'Автор',
    status: 'want_to_read',
    genres: [],
    tags: [],
    favorite: false,
    createdAt: ts,
    updatedAt: ts,
    deletedAt: null,
    ...patch,
  };
}

test('ISBN checksum validation and normalization', () => {
  assert.equal(normalizeIsbn('978-5-499-19202-3'), '9785499192023');
  assert.equal(isValidIsbn('978-5-499-19202-3'), true);
  assert.equal(isValidIsbn('978-5-499-19202-8'), false);
  assert.equal(isValidIsbn('0-306-40615-2'), true);
  assert.equal(isValidIsbn('0-306-40615-3'), false);
  assert.equal(isValidIsbn('12345'), false);
});

test('date keys handle month boundaries and invalid dates', () => {
  assert.equal(toDateKey(new Date(2026, 0, 31)), '2026-01-31');
  assert.equal(shiftDateKey('2026-01-31', 1), '2026-02-01');
  assert.equal(shiftDateKey('2026-03-01', -1), '2026-02-28');
  assert.equal(parseDateKey('2026-02-30'), null);
  assert.equal(parseDateKey('2026-02-28')?.getDate(), 28);
  assert.equal(startOfWeekKey('2026-01-07'), '2026-01-05'); // Monday
  assert.equal(eachDateKey('2026-02-27', '2026-03-02').length, 4);
  assert.equal(monthGridKeys(2026, 0).length, 42);
  assert.equal(shiftCalendarKey('2026-01-31', 1), '2026-02-28');
  assert.equal(shiftCalendarKey('2024-02-29', 12), '2025-02-28');
});

test('local recommendations use only positive signals and respect feedback', () => {
  const books = [
    book('a', { title: 'Любимое фэнтези', genres: ['Фэнтези'], tags: ['магия'], favorite: true, status: 'read' }),
    book('b', { title: 'Нейтральная книга', author: 'Другой автор', genres: ['Фэнтези'], status: 'read' }),
    book('c', { title: 'Похожее фэнтези', author: 'Другой автор', genres: ['Фэнтези'], tags: ['магия'], status: 'want_to_read' }),
    book('d', { title: 'Другое', author: 'Третий автор', genres: ['Детектив'], status: 'want_to_read' }),
  ];
  const criteria: RatingCriterion[] = [];
  const ratings: BookCriterionRating[] = [];

  const first = buildLocalRecommendations({
    books,
    ratings,
    criteria,
    feedback: [],
    snapshots: [],
    mutedSignals: [],
  });
  const ids = first.items.map((i) => i.bookId);
  assert.ok(ids.includes('c'));
  assert.ok(!ids.includes('a'), 'positive anchor should not be recommended');
  assert.ok(!ids.includes('d'), 'unrelated book should not be recommended');
  assert.ok(first.items.every((i) => i.reason.includes('Локальная эвристика')));

  const feedback: RecommendationFeedback[] = [
    { id: 'f1', bookId: 'c', action: 'not_interested', createdAt: ts, updatedAt: ts, deletedAt: null },
  ];
  const second = buildLocalRecommendations({
    books,
    ratings,
    criteria,
    feedback,
    snapshots: [],
    mutedSignals: [],
  });
  assert.ok(!second.items.some((i) => i.bookId === 'c'), 'dismissed book must not repeat');

  const muted = buildLocalRecommendations({
    books,
    ratings,
    criteria,
    feedback: [],
    snapshots: [],
    mutedSignals: ['магия'],
  });
  assert.ok(!muted.items.some((i) => i.bookId === 'c'), 'muted themes must be excluded');
});

test('local semantic search ranks library books without fabricating titles', () => {
  const books = [
    book('a', { title: 'Мрачный замок', genres: ['Фэнтези'], tags: ['мрачное'], notes: 'секретно' }),
    book('b', { title: 'Солнечный сад', genres: ['Романтика'], tags: ['лёгкое'] }),
  ];
  const result = buildLocalSemanticSearch({
    query: 'мрачное фэнтези',
    anchorBookIds: [],
    books,
    feedback: [],
    allowNotes: false,
  });
  assert.ok(result.items.some((i) => i.bookId === 'a'));
  assert.ok(result.items.every((i) => i.external === undefined));
  assert.ok(result.items.every((i) => !i.reason.includes('секретно')));

  const withSimilar = [
    ...books,
    book('c', { title: 'Другой замок', genres: ['Фэнтези'], tags: ['мрачное'] }),
  ];
  const byAnchor = buildLocalSemanticSearch({
    query: '',
    anchorBookIds: ['a'],
    books: withSimilar,
    feedback: [],
    allowNotes: false,
  });
  assert.ok(!byAnchor.items.some((i) => i.bookId === 'a'), 'anchor book must not be suggested as similar to itself');
  assert.ok(byAnchor.items.some((i) => i.bookId === 'c'), 'books sharing anchor genres/tags are still suggested');
});

test('survey selects unanswered questions and skips unknown/indifferent answers', () => {
  const snapshot: PreferenceSnapshot = {
    id: 's1',
    answers: { favorite_genres: 'Фэнтези', pace: 'не знаю', romance: 'без разницы' },
    createdAt: ts,
    updatedAt: ts,
    deletedAt: null,
  };
  const questions = discoveryService.selectSurveyQuestions([snapshot]);
  const ids = questions.map((q) => q.id);
  assert.ok(!ids.includes('favorite_genres'), 'known preference should not be asked again');
  assert.ok(ids.includes('pace'), 'unsure answer should remain an open question');
  assert.equal(questions.length, 3);
});

async function sha256(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.length);
  copy.set(bytes);
  const digest = await crypto.subtle.digest('SHA-256', copy);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function zipFile(entries: Record<string, Uint8Array>): File {
  return new File([zipSync(entries)], 'backup.zip', { type: 'application/zip' });
}

test('backup validation accepts meta rows keyed by `key` and rejects rows without primary keys', () => {
  const dump = validateDatabase({
    books: [{ id: 'b1', title: 'Книга' }],
    meta: [{ key: 'schemaVersion', value: '6' }],
  });
  assert.equal(dump.meta[0].key, 'schemaVersion');
  assert.equal(dump.books[0].id, 'b1');
  assert.throws(() => validateDatabase({ meta: [{ value: '6' }] }), /первичного ключа/);
  assert.throws(() => validateDatabase({ unknownTable: [{ id: 'x' }] }), /неизвестную таблицу/);

  // Every Dexie table in the current schema must accept a valid row.
  const allTables = Object.fromEntries(
    db.tables.map((table) => [
      table.name,
      [table.schema.primKey.keyPath === 'key' ? { key: 'k', value: 'v' } : { id: 'row-1' }],
    ]),
  );
  assert.equal(Object.keys(validateDatabase(allTables)).length, db.tables.length);
  assert.equal(DB_SCHEMA_VERSION, 9);
});

test('backup import rejects corrupt archives, checksums and future schema versions', async () => {
  await assert.rejects(
    () => inspectBackupZip(new File(['not a zip'], 'broken.zip')),
    /Не удалось открыть ZIP-архив/,
  );

  const databaseBytes = strToU8(JSON.stringify({ books: [] }));
  const goodManifest = {
    app: 'reading-tracker',
    formatVersion: 1,
    schemaVersion: 6,
    exportedAt: '2026-01-01T00:00:00.000Z',
    checksumAlgorithm: 'SHA-256',
    counts: { books: 0 },
    checksums: { 'database.json': await sha256(databaseBytes) },
    mediaTypes: {},
  };

  const futureManifest = { ...goodManifest, schemaVersion: 999 };
  await assert.rejects(
    () =>
      inspectBackupZip(
        zipFile({
          'manifest.json': strToU8(JSON.stringify(futureManifest)),
          'database.json': databaseBytes,
        }),
      ),
    /более новой версией приложения/,
  );

  const tampered = { ...goodManifest, checksums: { 'database.json': '0'.repeat(64) } };
  await assert.rejects(
    () =>
      inspectBackupZip(
        zipFile({
          'manifest.json': strToU8(JSON.stringify(tampered)),
          'database.json': databaseBytes,
        }),
      ),
    /Контрольная сумма не совпала/,
  );

  const unknownTableBytes = strToU8(JSON.stringify({ unknownTable: [] }));
  const unknownTableManifest = {
    ...goodManifest,
    checksums: { 'database.json': await sha256(unknownTableBytes) },
  };
  await assert.rejects(
    () =>
      inspectBackupZip(
        zipFile({
          'manifest.json': strToU8(JSON.stringify(unknownTableManifest)),
          'database.json': unknownTableBytes,
        }),
      ),
    /неизвестную таблицу/,
  );

  const missingMediaBytes = strToU8(
    JSON.stringify({
      books: [{ id: 'b1', title: 'Книга', coverBlob: { __mediaRef: 'media/books/b1/coverBlob' } }],
    }),
  );
  const missingMediaManifest = {
    ...goodManifest,
    checksums: { 'database.json': await sha256(missingMediaBytes) },
  };
  await assert.rejects(
    () =>
      inspectBackupZip(
        zipFile({
          'manifest.json': strToU8(JSON.stringify(missingMediaManifest)),
          'database.json': missingMediaBytes,
        }),
      ),
    /отсутствует медиафайл/,
  );

  const nestedMissingBytes = strToU8(
    JSON.stringify({
      roomTemplates: [
        {
          id: 't1',
          snapshot: {
            items: [
              { imageBlob: { __mediaRef: 'media/roomTemplates/t1/snapshot/items/0/imageBlob' } },
            ],
          },
        },
      ],
    }),
  );
  const nestedMissingManifest = {
    ...goodManifest,
    checksums: { 'database.json': await sha256(nestedMissingBytes) },
  };
  await assert.rejects(
    () =>
      inspectBackupZip(
        zipFile({
          'manifest.json': strToU8(JSON.stringify(nestedMissingManifest)),
          'database.json': nestedMissingBytes,
        }),
      ),
    /отсутствует медиафайл/,
  );

  // Nested media references inside room templates must be restored as Blobs, not lost.
  const decorBlob = new Blob(['decor'], { type: 'image/png' });
  const media = new Map([['media/roomTemplates/t1/snapshot/items/0/imageBlob', decorBlob]]);
  const restored = restoreMediaRefs(
    {
      id: 't1',
      snapshot: {
        items: [{ id: 'i1', imageBlob: { __mediaRef: 'media/roomTemplates/t1/snapshot/items/0/imageBlob' } }],
      },
    },
    media,
  ) as { snapshot: { items: Array<{ imageBlob: unknown }> } };
  assert.equal(restored.snapshot.items[0].imageBlob, decorBlob);
  assert.throws(
    () => restoreMediaRefs({ coverBlob: { __mediaRef: 'missing' } }, media),
    /отсутствует медиафайл/,
  );
});

test('rating normalization clamps values after criterion range changes', () => {
  const oldCriterion: RatingCriterion = {
    id: 'c1',
    name: 'Сюжет',
    min: 0,
    max: 10,
    step: 1,
    weight: 1,
    visualization: 'slider',
    sortOrder: 0,
    isDefault: false,
    createdAt: ts,
    updatedAt: ts,
    deletedAt: null,
  };
  const rating: BookCriterionRating = {
    id: 'r1',
    bookId: 'b1',
    criterionId: 'c1',
    value: 8,
    createdAt: ts,
    updatedAt: ts,
    deletedAt: null,
  };
  assert.equal(normalizeRating(rating.value, oldCriterion), 0.8);
  const narrowed = { ...oldCriterion, min: 0, max: 5 };
  assert.equal(clampRating(rating.value, narrowed), 5);
  assert.equal(normalizeRating(rating.value, narrowed), 1);
});

test('journal schema rejects impossible calendar dates', () => {
  const base = {
    overallRating: null,
    impressions: '',
    notes: '',
    pros: [],
    cons: [],
    favoriteScenes: [],
    startDate: '2026-02-31',
    endDate: null,
    spoilerWarningNotes: false,
  };
  assert.throws(() => journalEntryInputSchema.parse(base), /несуществующая дата/);
  assert.equal(journalEntryInputSchema.parse({ ...base, startDate: '2024-02-29' }).startDate, '2024-02-29');
});

test('appearance schema and external metadata truncation protect stored data', () => {
  assert.equal(appearanceConfigSchema.parse(DEFAULT_APPEARANCE).theme, 'light');
  const legacyConfig: Record<string, unknown> = { ...DEFAULT_APPEARANCE };
  delete legacyConfig.customBackgroundId;
  delete legacyConfig.customBackgroundOpacity;
  assert.equal(appearanceConfigSchema.parse(legacyConfig).customBackgroundId, null);
  assert.equal(appearanceConfigSchema.parse(legacyConfig).customBackgroundOpacity, 0.25);
  assert.throws(
    () => appearanceConfigSchema.parse({ ...DEFAULT_APPEARANCE, customBackgroundOpacity: 0.99 }),
    /too_big|<=0.6/,
  );
  assert.throws(
    () => appearanceConfigSchema.parse({ ...DEFAULT_APPEARANCE, theme: 'neon' }),
    /Invalid option/,
  );
  assert.throws(
    () =>
      appearanceConfigSchema.parse({
        ...DEFAULT_APPEARANCE,
        customColors: { ...DEFAULT_APPEARANCE.customColors, bg: 'not-a-color' },
      }),
    /#RRGGBB/,
  );

  const truncated = truncateMetadata({
    source: 'openlibrary',
    title: 'А'.repeat(300),
    author: 'Б'.repeat(200),
    publisher: 'В'.repeat(200),
    genres: ['Г'.repeat(100), '', '   '],
  });
  assert.equal(truncated.title.length, 200);
  assert.equal(truncated.author.length, 160);
  assert.equal(truncated.publisher?.length, 120);
  assert.deepEqual(truncated.genres, ['Г'.repeat(60)]);
});

test('external metadata maps metadata.dev, splits title/author queries and merges catalogs', () => {
  const isbn = '9785171095420';
  const fromMetadataDev = mapMetadataDevBook(
    {
      isbn,
      title: 'Мистер Мерседес',
      author: null,
      description: 'Триллер Стивена Кинга',
      cover_url: 'https://api.metadata.dev/covers/9785171095420',
      genres: ['Thriller', 'Crime'],
      page_count: 544,
      release_year: 2014,
      publisher: 'AST',
      published_date: '2024',
    },
    isbn,
  );
  assert.equal(fromMetadataDev.source, 'metadatadev');
  assert.equal(fromMetadataDev.author, 'Неизвестный автор');
  assert.equal(fromMetadataDev.year, 2024);
  assert.equal(fromMetadataDev.pages, 544);
  assert.equal(fromMetadataDev.isbn, isbn);
  assert.equal(fromMetadataDev.coverUrl, 'https://api.metadata.dev/covers/9785171095420');
  assert.deepEqual(fromMetadataDev.genres, ['Thriller', 'Crime']);

  const fromOpenLibrary = mapOpenLibraryDoc({
    title: 'Мистер Мерседес',
    author_name: ['Stephen King'],
    isbn: [isbn],
    first_publish_year: 2014,
    cover_i: 14653120,
  });
  const merged = mergeMetadataResults([fromMetadataDev], [fromOpenLibrary]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].author, 'Stephen King');
  assert.equal(merged[0].year, 2024);

  assert.deepEqual(queryCandidates('Соль и вино Альда Дио'), [
    { title: 'Соль и вино Альда Дио' },
    { title: 'Соль и вино', author: 'Альда Дио' },
    { title: 'Соль', author: 'и вино Альда Дио' },
    { title: 'Соль и вино Альда', author: 'Дио' },
  ]);
  assert.deepEqual(queryCandidates('Мистер Мерседес'), [{ title: 'Мистер Мерседес' }]);

  const other = mapMetadataDevBook({ title: 'Пост сдал', author: 'Стивен Кинг', release_year: 2016 });
  assert.equal(other.year, 2016);
  assert.equal(mergeMetadataResults([fromMetadataDev], [other]).length, 2);
});

test('library facets, filters and sorting keep expected books', () => {
  const books = [
    book('a', { title: 'Ведьмак', author: 'А. Сапковский', genres: ['Фэнтези'], tags: ['мрачное'], series: 'Ведьмак', publisher: 'АСТ', year: 1993 }),
    book('b', { title: 'Дюна', author: 'Ф. Герберт', genres: ['Фантастика'], tags: ['космос'], year: 1965 }),
  ];
  assert.deepEqual(facetOptions(books, 'genres'), ['Фантастика', 'Фэнтези']);
  const base = {
    query: '',
    status: 'all' as const,
    favoritesOnly: false,
    genre: '',
    tag: '',
    series: '',
    publisher: '',
    sort: 'title_asc' as const,
  };
  assert.deepEqual(filterAndSortBooks(books, base).map((b) => b.id), ['a', 'b']);
  assert.deepEqual(filterAndSortBooks(books, { ...base, genre: 'Фэнтези' }).map((b) => b.id), ['a']);
  assert.deepEqual(filterAndSortBooks(books, { ...base, sort: 'year_desc' }).map((b) => b.id), ['a', 'b']);
  assert.deepEqual(filterAndSortBooks(books, { ...base, query: 'космос' }).map((b) => b.id), ['b']);
  assert.deepEqual(
    filterAndSortBooks(books, { ...base, collectionBookIds: new Set(['b']) }).map((b) => b.id),
    ['b'],
  );
  assert.equal(collectionInputSchema.parse({ name: 'Любимое', sortOrder: 0 }).name, 'Любимое');
  assert.throws(
    () => collectionInputSchema.parse({ name: '', sortOrder: 0 }),
    /Too small|>=1 characters/,
  );
});

test('library search handles ё, punctuation, word order, ISBN, notes and partial words', () => {
  const books = [
    book('a', {
      title: 'Властелин колец',
      author: 'Дж. Р. Р. Толкин',
      isbn: '978-5-17-012345-6',
      publisher: 'АСТ',
      year: 1993,
      genres: ['Фэнтези'],
      tags: ['кольца'],
      notes: 'Любимые сцены в Мордоре',
    }),
    book('b', {
      title: 'Три товарища',
      author: 'Эрих Мария Ремарк',
      genres: ['Научная фантастика'],
    }),
    book('c', {
      title: 'Ёжик в тумане',
      author: 'Сергей Козлов',
    }),
  ];
  const base = {
    query: '',
    status: 'all' as const,
    favoritesOnly: false,
    genre: '',
    tag: '',
    series: '',
    publisher: '',
    sort: 'title_asc' as const,
  };
  const ids = (query: string) => filterAndSortBooks(books, { ...base, query }).map((b) => b.id);

  assert.equal(normalizeSearchText('Ёжик Éclair'), 'ежик eclair');
  assert.deepEqual(ids('толкин властелин'), ['a']); // words in reverse order across fields
  assert.deepEqual(ids('Дж.Р.Р. Толкин'), ['a']); // punctuation and spacing
  assert.deepEqual(ids('властелин    колец'), ['a']); // extra whitespace
  assert.deepEqual(ids('9785170123456'), ['a']); // ISBN without hyphens
  assert.deepEqual(ids('978-5-17'), ['a']); // ISBN prefix with hyphens
  assert.deepEqual(ids('мордор'), ['a']); // notes
  assert.deepEqual(ids('1993'), ['a']); // year
  assert.deepEqual(ids('ёжик'), ['c']);
  assert.deepEqual(ids('ежик'), ['c']); // ё/е equivalence
  assert.deepEqual(ids('научная-фантастика'), ['b']); // hyphenated phrase
  assert.deepEqual(ids('ведьм'), []); // partial word still requires a match
  assert.deepEqual(ids('товарищ'), ['b']); // partial word matches
  assert.deepEqual(ids('толкин ремарк'), []); // every term must match
});
