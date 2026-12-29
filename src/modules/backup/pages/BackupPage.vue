<script setup lang="ts">
import { ref } from 'vue';
import { Download, ShieldAlert, Upload } from 'lucide-vue-next';
import {
  createBackupZip,
  importBackupZip,
  inspectBackupZip,
  type BackupPreview,
  type ImportStrategy,
} from '../services/backup.service';

const fileInput = ref<HTMLInputElement | null>(null);
const busy = ref(false);
const status = ref<string | null>(null);
const error = ref<string | null>(null);
const selectedFile = ref<File | null>(null);
const preview = ref<BackupPreview | null>(null);
const strategy = ref<ImportStrategy>('skip_conflicts');
const importCompleted = ref(false);

function reloadApp() {
  window.location.reload();
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
}

async function exportBackup() {
  busy.value = true;
  status.value = null;
  error.value = null;
  try {
    const blob = await createBackupZip();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `reading-tracker-backup-${new Date().toISOString().slice(0, 10)}.zip`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    status.value = `Резервная копия создана (${formatSize(blob.size)}). Храните её вне этого устройства.`;
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Не удалось создать резервную копию.';
  } finally {
    busy.value = false;
  }
}

async function chooseFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0] ?? null;
  selectedFile.value = file;
  preview.value = null;
  importCompleted.value = false;
  status.value = null;
  error.value = null;
  if (!file) return;
  busy.value = true;
  try {
    preview.value = await inspectBackupZip(file);
    status.value = 'Архив проверен: контрольные суммы и структура в порядке.';
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Не удалось проверить архив.';
  } finally {
    busy.value = false;
  }
}

async function performImport() {
  if (!selectedFile.value) return;
  const warning =
    strategy.value === 'replace_conflicts'
      ? 'Существующие записи с совпадающими ID будут заменены данными из архива. Продолжить?'
      : 'Существующие записи не будут изменены; будут добавлены только отсутствующие. Продолжить?';
  if (!window.confirm(warning)) return;
  busy.value = true;
  status.value = null;
  error.value = null;
  try {
    const result = await importBackupZip(selectedFile.value, strategy.value, preview.value ?? undefined);
    status.value = `Импорт завершён: добавлено ${result.imported}, пропущено ${result.skipped}. Обновите приложение, чтобы отобразить восстановленные данные.`;
    importCompleted.value = true;
    preview.value = null;
    selectedFile.value = null;
    if (fileInput.value) fileInput.value.value = '';
  } catch (err) {
    error.value =
      err instanceof Error
        ? `Импорт прерван, база не изменена: ${err.message}`
        : 'Импорт прерван, база не изменена.';
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <section class="card backup-editor">
    <header class="section-header">
      <div>
        <p class="placeholder-eyebrow">Сохранность данных</p>
        <h2 class="section-title">Резервное копирование</h2>
        <p class="page-lead">
          Данные хранятся локально в IndexedDB. Браузер или потеря устройства могут их удалить,
          поэтому регулярная копия вне устройства остаётся необходимой.
        </p>
      </div>
      <ShieldAlert :size="28" class="appearance-icon" aria-hidden="true" />
    </header>

    <p v-if="status" class="success-banner" role="status">{{ status }}</p>
    <p v-if="error" class="error-banner" role="alert">{{ error }}</p>
    <div v-if="importCompleted" class="backup-reload">
      <button type="button" class="btn btn-primary" @click="reloadApp">
        Обновить приложение
      </button>
    </div>

    <div class="backup-grid">
      <div class="backup-block">
        <h3 class="details-block-title">Экспорт</h3>
        <p class="page-lead">
          ZIP-архив со всей базой: книги, оценки, дневники, персонажи, тир-листы, комнаты,
          настройки, пресеты, медиафайлы, манифест и контрольные суммы SHA-256.
        </p>
        <button type="button" class="btn btn-primary" :disabled="busy" @click="exportBackup">
          <Download :size="16" /> {{ busy ? 'Подготовка…' : 'Скачать резервную копию' }}
        </button>
      </div>

      <div class="backup-block">
        <h3 class="details-block-title">Импорт</h3>
        <p class="page-lead">
          Архив проверяется до внесения изменений. При ошибке база остаётся без частичных правок;
          существующие записи не удаляются.
        </p>
        <input
          ref="fileInput"
          type="file"
          accept=".zip,application/zip"
          class="input"
          aria-label="Выбрать ZIP-архив резервной копии"
          @change="chooseFile"
        />

        <div v-if="preview" class="backup-preview">
          <p><strong>Версия схемы:</strong> {{ preview.manifest.schemaVersion }}</p>
          <p><strong>Дата экспорта:</strong> {{ preview.manifest.exportedAt.slice(0, 19).replace('T', ' ') }}</p>
          <p><strong>Записей в архиве:</strong> {{ Object.values(preview.counts).reduce((a, b) => a + b, 0) }}</p>
          <p><strong>Совпадений ID с текущей базой:</strong> {{ preview.conflicts }}</p>
          <label class="field">
            <span class="field-label">При совпадении ID</span>
            <select v-model="strategy" class="input">
              <option value="skip_conflicts">Пропустить конфликтующие записи (безопаснее)</option>
              <option value="replace_conflicts">Заменить конфликтующие записи данными архива</option>
            </select>
          </label>
          <button type="button" class="btn btn-secondary" :disabled="busy" @click="performImport">
            <Upload :size="16" /> Импортировать
          </button>
        </div>
      </div>
    </div>
  </section>
</template>
