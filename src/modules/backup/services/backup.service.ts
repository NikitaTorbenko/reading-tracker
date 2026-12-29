import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import type { Table } from 'dexie';
import { db, DB_SCHEMA_VERSION } from '../../database/db';

export const BACKUP_FORMAT_VERSION = 1;

export interface BackupManifest {
  app: 'reading-tracker';
  formatVersion: number;
  schemaVersion: number;
  exportedAt: string;
  checksumAlgorithm: 'SHA-256';
  counts: Record<string, number>;
  checksums: Record<string, string>;
  mediaTypes: Record<string, string>;
}

export interface BackupPreview {
  manifest: BackupManifest;
  counts: Record<string, number>;
  conflicts: number;
  totalFiles: number;
}

export type ImportStrategy = 'skip_conflicts' | 'replace_conflicts';

interface DatabaseDump {
  [tableName: string]: Record<string, unknown>[];
}

async function checksum(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.length);
  copy.set(bytes);
  const digest = await crypto.subtle.digest('SHA-256', copy);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function blobToUint8(blob: Blob): Promise<Uint8Array> {
  return blob.arrayBuffer().then((buf) => new Uint8Array(buf));
}

function asArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.length);
  copy.set(bytes);
  return copy.buffer;
}

function fileSafeName(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, '_');
}

/** Recursively replaces Blob values (including nested room-template decor) with media references. */
async function encodeBlobs(
  value: unknown,
  segments: string[],
  files: Record<string, Uint8Array>,
  mediaTypes: Record<string, string>,
): Promise<unknown> {
  if (value instanceof Blob) {
    const path = `media/${segments.map(fileSafeName).join('/')}`;
    files[path] = await blobToUint8(value);
    mediaTypes[path] = value.type || 'application/octet-stream';
    return { __mediaRef: path };
  }
  if (Array.isArray(value)) {
    return Promise.all(
      value.map((item, index) => encodeBlobs(item, [...segments, String(index)], files, mediaTypes)),
    );
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      out[key] = await encodeBlobs(item, [...segments, key], files, mediaTypes);
    }
    return out;
  }
  return value;
}

function* mediaRefs(value: unknown): Generator<string> {
  if (Array.isArray(value)) {
    for (const item of value) yield* mediaRefs(item);
    return;
  }
  if (value && typeof value === 'object') {
    if ('__mediaRef' in value) {
      const ref = (value as { __mediaRef: unknown }).__mediaRef;
      yield typeof ref === 'string' ? ref : '';
      return;
    }
    for (const item of Object.values(value)) yield* mediaRefs(item);
  }
}

/** Recursively restores `{ __mediaRef }` markers into Blob values. */
export function restoreMediaRefs(value: unknown, media: Map<string, Blob>): unknown {
  if (Array.isArray(value)) return value.map((item) => restoreMediaRefs(item, media));
  if (value && typeof value === 'object') {
    if ('__mediaRef' in value) {
      const ref = (value as { __mediaRef: unknown }).__mediaRef;
      if (typeof ref !== 'string') throw new Error('Некорректная ссылка на медиафайл.');
      const blob = media.get(ref);
      if (!blob) throw new Error(`В архиве отсутствует медиафайл для ссылки «${ref}».`);
      return blob;
    }
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, restoreMediaRefs(item, media)]),
    );
  }
  return value;
}

/** Exports the entire IndexedDB database, including media blobs, into a ZIP archive. */
export async function createBackupZip(): Promise<Blob> {
  const files: Record<string, Uint8Array> = {};
  const dump: DatabaseDump = {};
  const mediaTypes: Record<string, string> = {};

  for (const table of db.tables) {
    const rows = await table.toArray();
    dump[table.name] = [];
    for (const row of rows) {
      const pk = String(primaryKeyValue(table, row as Record<string, unknown>));
      dump[table.name].push(
        (await encodeBlobs(row, [table.name, pk], files, mediaTypes)) as Record<string, unknown>,
      );
    }
  }

  const databaseBytes = strToU8(JSON.stringify(dump, null, 2));
  files['database.json'] = databaseBytes;

  const checksums: Record<string, string> = {};
  for (const [path, bytes] of Object.entries(files)) {
    checksums[path] = await checksum(bytes);
  }

  const manifest: BackupManifest = {
    app: 'reading-tracker',
    formatVersion: BACKUP_FORMAT_VERSION,
    schemaVersion: DB_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    checksumAlgorithm: 'SHA-256',
    counts: Object.fromEntries(Object.entries(dump).map(([name, rows]) => [name, rows.length])),
    checksums,
    mediaTypes,
  };
  files['manifest.json'] = strToU8(JSON.stringify(manifest, null, 2));

  return new Blob([asArrayBuffer(zipSync(files, { level: 6 }))], { type: 'application/zip' });
}

function readJson<T>(bytes: Uint8Array, label: string): T {
  try {
    return JSON.parse(strFromU8(bytes)) as T;
  } catch {
    throw new Error(`Файл ${label} повреждён или не является JSON.`);
  }
}

function validateManifest(raw: unknown): BackupManifest {
  if (!raw || typeof raw !== 'object') throw new Error('manifest.json имеет неверный формат.');
  const m = raw as Partial<BackupManifest>;
  if (m.app !== 'reading-tracker') throw new Error('Это не резервная копия Reading Tracker.');
  if (m.formatVersion !== BACKUP_FORMAT_VERSION) {
    throw new Error(`Неподдерживаемая версия формата архива: ${String(m.formatVersion)}.`);
  }
  if (typeof m.schemaVersion !== 'number') throw new Error('В манифесте не указана версия схемы.');
  if (m.schemaVersion > DB_SCHEMA_VERSION) {
    throw new Error(
      `Архив создан более новой версией приложения (схема ${m.schemaVersion}, текущая ${DB_SCHEMA_VERSION}). Обновите приложение.`,
    );
  }
  if (!m.checksums || typeof m.checksums !== 'object' || typeof m.checksums['database.json'] !== 'string') {
    throw new Error('В манифесте отсутствуют контрольные суммы.');
  }
  return m as BackupManifest;
}

/** Returns the Dexie primary key value for a row (e.g. `id` normally, `key` for `meta`). */
function primaryKeyValue(table: Table, row: Record<string, unknown>): unknown {
  const keyPath = table.schema.primKey.keyPath;
  if (Array.isArray(keyPath)) return keyPath.map((part) => row[part]);
  if (typeof keyPath === 'string') return row[keyPath];
  return row.id;
}

function primaryKeyString(tableName: string, row: Record<string, unknown>): string | null {
  const table = db.table(tableName);
  const value = primaryKeyValue(table, row);
  if (typeof value === 'string') return value;
  if (Array.isArray(value) && value.every((part) => typeof part === 'string')) {
    return JSON.stringify(value);
  }
  return null;
}

/** Pure validation of the exported tables against the current Dexie primary keys. */
export function validateDatabase(raw: unknown): DatabaseDump {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('database.json имеет неверный формат.');
  }
  const result: DatabaseDump = {};
  for (const [tableName, rows] of Object.entries(raw as Record<string, unknown>)) {
    if (!db.tables.some((t) => t.name === tableName)) {
      throw new Error(`Архив содержит неизвестную таблицу «${tableName}».`);
    }
    if (!Array.isArray(rows)) {
      throw new Error(`Таблица «${tableName}» в архиве не является списком.`);
    }
    for (const row of rows) {
      if (!row || typeof row !== 'object') {
        throw new Error(`В таблице «${tableName}» найдена запись неверного формата.`);
      }
      if (primaryKeyString(tableName, row as Record<string, unknown>) === null) {
        throw new Error(`В таблице «${tableName}» найдена запись без корректного первичного ключа.`);
      }
    }
    result[tableName] = rows as Record<string, unknown>[];
  }
  return result;
}

interface PreparedImport {
  manifest: BackupManifest;
  dump: DatabaseDump;
  media: Map<string, Blob>;
}

async function prepareImport(file: File): Promise<PreparedImport> {
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(new Uint8Array(await file.arrayBuffer()));
  } catch {
    throw new Error('Не удалось открыть ZIP-архив.');
  }
  if (!entries['manifest.json'] || !entries['database.json']) {
    throw new Error('В архиве отсутствуют manifest.json или database.json.');
  }
  const manifest = validateManifest(readJson<unknown>(entries['manifest.json'], 'manifest.json'));

  for (const [path, expected] of Object.entries(manifest.checksums)) {
    const bytes = entries[path];
    if (!bytes) throw new Error(`В архиве отсутствует файл «${path}».`);
    const actual = await checksum(bytes);
    if (actual !== expected) {
      throw new Error(`Контрольная сумма не совпала для «${path}». Архив повреждён.`);
    }
  }

  const dump = validateDatabase(readJson<unknown>(entries['database.json'], 'database.json'));

  const media = new Map<string, Blob>();
  for (const [path, mime] of Object.entries(manifest.mediaTypes ?? {})) {
    const bytes = entries[path];
    if (!bytes) throw new Error(`В архиве отсутствует медиафайл «${path}».`);
    media.set(path, new Blob([asArrayBuffer(bytes)], { type: mime }));
  }

  for (const rows of Object.values(dump)) {
    for (const row of rows) {
      for (const ref of mediaRefs(row)) {
        if (!media.has(ref)) {
          throw new Error(`В архиве отсутствует медиафайл для ссылки «${ref}».`);
        }
      }
    }
  }

  return { manifest, dump, media };
}

/** Read-only validation and preview; does not modify IndexedDB. */
export async function inspectBackupZip(file: File): Promise<BackupPreview> {
  const { manifest, dump } = await prepareImport(file);
  let conflicts = 0;
  for (const table of db.tables) {
    const rows = dump[table.name] ?? [];
    if (rows.length === 0) continue;
    const existing = await db.table(table.name).toArray();
    const keys = new Set(
      existing.map((row) => JSON.stringify(primaryKeyValue(table, row as Record<string, unknown>))),
    );
    conflicts += rows.filter((row) =>
      keys.has(JSON.stringify(primaryKeyValue(table, row))),
    ).length;
  }
  return {
    manifest,
    counts: Object.fromEntries(Object.entries(dump).map(([name, rows]) => [name, rows.length])),
    conflicts,
    totalFiles: Object.keys(manifest.checksums).length + 1,
  };
}

/** Atomic import: all writes happen in one Dexie transaction; never deletes existing rows. */
export async function importBackupZip(
  file: File,
  strategy: ImportStrategy,
  preview?: BackupPreview,
): Promise<{ imported: number; skipped: number }> {
  const { dump, media } = await prepareImport(file);
  if (preview) {
    const currentManifest = { ...preview.manifest };
    if (currentManifest.schemaVersion > DB_SCHEMA_VERSION) {
      throw new Error('Версия схемы архива несовместима с текущим приложением.');
    }
  }

  let imported = 0;
  let skipped = 0;

  await db.transaction('rw', db.tables, async (tx) => {
    for (const table of db.tables) {
      const rows = dump[table.name] ?? [];
      if (rows.length === 0) continue;
      const existing = await tx.table(table.name).toArray();
      const existingKeys = new Set(
        existing.map((row) => JSON.stringify(primaryKeyValue(table, row as Record<string, unknown>))),
      );

      for (const row of rows) {
        // The live schema marker belongs to the running app, never to the archive:
        // importing an older backup with replace_conflicts must not downgrade it.
        if (table.name === 'meta' && row.key === 'schemaVersion') continue;
        const key = JSON.stringify(primaryKeyValue(table, row));
        if (existingKeys.has(key) && strategy === 'skip_conflicts') {
          skipped += 1;
          continue;
        }
        const restored = restoreMediaRefs(row, media) as Record<string, unknown>;
        await tx.table(table.name).put(restored);
        existingKeys.add(key);
        imported += 1;
      }
    }
    await tx.table('meta').put({ key: 'schemaVersion', value: String(DB_SCHEMA_VERSION) });
  });

  return { imported, skipped };
}
