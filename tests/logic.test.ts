import assert from 'node:assert/strict';
import test from 'node:test';
import { zipSync, strToU8 } from 'fflate';
import { inspectBackupZip, validateDatabase } from '../src/modules/backup/services/backup.service';
import { isValidIsbn, normalizeIsbn } from '../src/modules/book-search/utils/isbn';
import {
  eachDateKey,
  monthGridKeys,
  parseDateKey,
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
});
