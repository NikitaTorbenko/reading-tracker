<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { Eye, Heart, Plus, Trash2, Pencil, Check, X } from 'lucide-vue-next';
import { useJournalStore } from '../stores/journal.store';
import { useObjectUrl } from '../../../shared/composables/useObjectUrl';
import { useDialogA11y } from '../../../shared/composables/useDialogA11y';
import type { Character, JournalQuote } from '../types/journal';

const props = defineProps<{ bookId: string }>();
const journal = useJournalStore();
const { getUrl } = useObjectUrl();

const state = computed(() => journal.getBookState(props.bookId));

const entryForm = reactive({
  overallRating: '' as string,
  impressions: '',
  notes: '',
  pros: '',
  cons: '',
  favoriteScenes: '',
  startDate: '',
  endDate: '',
  spoilerWarningNotes: false,
});

const entrySaving = ref(false);
const entrySaved = ref(false);
const entryError = ref<string | null>(null);
const actionError = ref<string | null>(null);
const notesSpoilerRevealed = ref(false);

const quoteDialogOpen = ref(false);
const editingQuoteId = ref<string | null>(null);
const quoteForm = reactive({ text: '', page: '', isSpoiler: false, note: '' });
const quoteError = ref<string | null>(null);
const revealedQuotes = ref(new Set<string>());

const characterDialogOpen = ref(false);
const editingCharacterId = ref<string | null>(null);
const characterForm = reactive({
  name: '',
  role: '',
  rating: '' as string,
  notes: '',
  isFavorite: false,
  imageBlob: null as Blob | null,
});
const characterImagePreview = ref<string | null>(null);
const characterError = ref<string | null>(null);

const relationshipDialogOpen = ref(false);
const relationshipForm = reactive({
  fromCharacterId: '',
  toCharacterId: '',
  label: '',
  description: '',
  isSpoiler: true,
});
const relationshipError = ref<string | null>(null);
const revealedRelationships = ref(new Set<string>());

const quoteDialogRef = ref<HTMLElement | null>(null);
const characterDialogRef = ref<HTMLElement | null>(null);
const relationshipDialogRef = ref<HTMLElement | null>(null);

useDialogA11y(quoteDialogOpen, quoteDialogRef, () => { quoteDialogOpen.value = false; });
useDialogA11y(characterDialogOpen, characterDialogRef, closeCharacterDialog);
useDialogA11y(relationshipDialogOpen, relationshipDialogRef, () => { relationshipDialogOpen.value = false; });

watch(
  () => state.value.entry,
  (entry) => {
    entryForm.overallRating = entry?.overallRating != null ? String(entry.overallRating) : '';
    entryForm.impressions = entry?.impressions ?? '';
    entryForm.notes = entry?.notes ?? '';
    entryForm.pros = (entry?.pros ?? []).join('\n');
    entryForm.cons = (entry?.cons ?? []).join('\n');
    entryForm.favoriteScenes = (entry?.favoriteScenes ?? []).join('\n');
    entryForm.startDate = entry?.startDate ?? '';
    entryForm.endDate = entry?.endDate ?? '';
    entryForm.spoilerWarningNotes = entry?.spoilerWarningNotes ?? false;
    notesSpoilerRevealed.value = false;
  },
  { immediate: true },
);

function splitLines(value: string): string[] {
  return value
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

function parseDate(value: string): string | null {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
}

async function saveEntry() {
  entrySaving.value = true;
  entrySaved.value = false;
  entryError.value = null;
  const ratingValue = entryForm.overallRating.trim();
  const parsedRating = ratingValue === '' ? null : Number(ratingValue);

  if (parsedRating != null && (!Number.isFinite(parsedRating) || parsedRating < 0 || parsedRating > 10)) {
    entryError.value = 'Итоговая оценка должна быть от 0 до 10.';
    entrySaving.value = false;
    return;
  }

  try {
    await journal.saveEntry(props.bookId, {
      overallRating: parsedRating,
      impressions: entryForm.impressions.trim(),
      notes: entryForm.notes.trim(),
      pros: splitLines(entryForm.pros),
      cons: splitLines(entryForm.cons),
      favoriteScenes: splitLines(entryForm.favoriteScenes),
      startDate: parseDate(entryForm.startDate),
      endDate: parseDate(entryForm.endDate),
      spoilerWarningNotes: entryForm.spoilerWarningNotes,
    });
    entrySaved.value = true;
  } catch (error) {
    entryError.value = error instanceof Error ? error.message : 'Не удалось сохранить дневник.';
  } finally {
    entrySaving.value = false;
  }
}

function toggleRevealed(set: Set<string>, id: string): Set<string> {
  const next = new Set(set);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

function openQuoteDialog(quote?: JournalQuote) {
  editingQuoteId.value = quote?.id ?? null;
  quoteForm.text = quote?.text ?? '';
  quoteForm.page = quote?.page != null ? String(quote.page) : '';
  quoteForm.isSpoiler = quote?.isSpoiler ?? false;
  quoteForm.note = quote?.note ?? '';
  quoteError.value = null;
  quoteDialogOpen.value = true;
}

async function submitQuote() {
  quoteError.value = null;
  const page = quoteForm.page.trim();
  const parsedPage = page === '' ? null : Number(page);
  if (parsedPage != null && (!Number.isInteger(parsedPage) || parsedPage <= 0)) {
    quoteError.value = 'Номер страницы должен быть положительным целым числом.';
    return;
  }
  const payload = {
    text: quoteForm.text.trim(),
    page: parsedPage,
    isSpoiler: quoteForm.isSpoiler,
    note: quoteForm.note.trim() || undefined,
  };
  try {
    if (editingQuoteId.value) {
      await journal.updateQuote(props.bookId, editingQuoteId.value, payload);
    } else {
      const created = await journal.addQuote(props.bookId, payload);
      if (created.isSpoiler) {
        revealedQuotes.value = toggleRevealed(revealedQuotes.value, created.id);
      }
    }
    quoteDialogOpen.value = false;
  } catch (error) {
    quoteError.value = error instanceof Error ? error.message : 'Не удалось сохранить цитату.';
  }
}

async function runAction(action: () => Promise<unknown>, fallback: string) {
  actionError.value = null;
  try {
    await action();
  } catch (error) {
    actionError.value = error instanceof Error ? error.message : fallback;
  }
}

async function removeQuote(id: string) {
  const ok = window.confirm('Удалить эту цитату?');
  if (!ok) return;
  await runAction(() => journal.removeQuote(props.bookId, id), 'Не удалось удалить цитату.');
}

function revokeCharacterPreview() {
  if (characterImagePreview.value?.startsWith('blob:')) {
    URL.revokeObjectURL(characterImagePreview.value);
  }
}

function openCharacterDialog(character?: Character) {
  editingCharacterId.value = character?.id ?? null;
  characterForm.name = character?.name ?? '';
  characterForm.role = character?.role ?? '';
  characterForm.rating = character?.rating != null ? String(character.rating) : '';
  characterForm.notes = character?.notes ?? '';
  characterForm.isFavorite = character?.isFavorite ?? false;
  revokeCharacterPreview();
  characterForm.imageBlob = character?.imageBlob ?? null;
  characterImagePreview.value = character?.imageBlob ? URL.createObjectURL(character.imageBlob) : null;
  characterError.value = null;
  characterDialogOpen.value = true;
}

function closeCharacterDialog() {
  characterDialogOpen.value = false;
  editingCharacterId.value = null;
  revokeCharacterPreview();
  characterForm.imageBlob = null;
  characterImagePreview.value = null;
  characterError.value = null;
}

function onCharacterImageChange(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  if (!file.type.startsWith('image/')) {
    characterError.value = 'Выберите файл изображения.';
    input.value = '';
    return;
  }
  if (file.size > 5 * 1024 * 1024) {
    characterError.value = 'Изображение слишком большое (максимум 5 МБ).';
    input.value = '';
    return;
  }
  revokeCharacterPreview();
  characterForm.imageBlob = file;
  characterImagePreview.value = URL.createObjectURL(file);
  characterError.value = null;
}

async function submitCharacter() {
  characterError.value = null;
  const ratingValue = characterForm.rating.trim();
  const parsedRating = ratingValue === '' ? null : Number(ratingValue);
  if (parsedRating != null && (!Number.isFinite(parsedRating) || parsedRating < 0 || parsedRating > 10)) {
    characterError.value = 'Оценка персонажа должна быть от 0 до 10.';
    return;
  }

  const payload = {
    name: characterForm.name.trim(),
    role: characterForm.role.trim() || undefined,
    rating: parsedRating,
    notes: characterForm.notes.trim(),
    isFavorite: characterForm.isFavorite,
    imageBlob: characterForm.imageBlob,
  };

  try {
    if (editingCharacterId.value) {
      await journal.updateCharacter(props.bookId, editingCharacterId.value, payload);
    } else {
      await journal.addCharacter(props.bookId, payload);
    }
    closeCharacterDialog();
  } catch (error) {
    characterError.value = error instanceof Error ? error.message : 'Не удалось сохранить персонажа.';
  }
}

async function toggleCharacterFavorite(character: Character) {
  await runAction(
    () => journal.updateCharacter(props.bookId, character.id, { isFavorite: !character.isFavorite }),
    'Не удалось обновить персонажа.',
  );
}

async function removeCharacter(character: Character) {
  const ok = window.confirm(`Удалить персонажа «${character.name}»?`);
  if (!ok) return;
  await runAction(
    () => journal.removeCharacter(props.bookId, character.id),
    'Не удалось удалить персонажа.',
  );
}

function openRelationshipDialog() {
  relationshipForm.fromCharacterId = state.value.characters[0]?.id ?? '';
  relationshipForm.toCharacterId = state.value.characters[1]?.id ?? state.value.characters[0]?.id ?? '';
  relationshipForm.label = '';
  relationshipForm.description = '';
  relationshipForm.isSpoiler = true;
  relationshipError.value = null;
  relationshipDialogOpen.value = true;
}

async function submitRelationship() {
  relationshipError.value = null;
  if (!relationshipForm.fromCharacterId || !relationshipForm.toCharacterId) {
    relationshipError.value = 'Выберите обоих персонажей.';
    return;
  }
  if (relationshipForm.fromCharacterId === relationshipForm.toCharacterId) {
    relationshipError.value = 'Персонажи должны быть разными.';
    return;
  }
  try {
    await journal.addRelationship(props.bookId, {
      fromCharacterId: relationshipForm.fromCharacterId,
      toCharacterId: relationshipForm.toCharacterId,
      label: relationshipForm.label.trim(),
      description: relationshipForm.description.trim(),
      isSpoiler: relationshipForm.isSpoiler,
    });
    relationshipDialogOpen.value = false;
  } catch (error) {
    relationshipError.value = error instanceof Error ? error.message : 'Не удалось сохранить связь.';
  }
}

async function removeRelationship(id: string) {
  const ok = window.confirm('Удалить связь между персонажами?');
  if (!ok) return;
  await runAction(
    () => journal.removeRelationship(props.bookId, id),
    'Не удалось удалить связь.',
  );
}

function characterName(id: string): string {
  return state.value.characters.find((c) => c.id === id)?.name ?? 'Неизвестный персонаж';
}
</script>

<template>
  <div class="journal-panel">
    <p v-if="state.error" class="error-banner" role="status">{{ state.error }}</p>
    <p v-if="actionError" class="error-banner" role="alert">{{ actionError }}</p>

    <section class="journal-section">
      <div class="journal-section-header">
        <div>
          <h3 class="journal-section-title">Запись о книге</h3>
          <p class="journal-section-subtitle">
            Итоговая оценка, впечатления, заметки, плюсы, минусы, любимые сцены и даты чтения.
          </p>
        </div>
      </div>

      <div class="form">
        <div class="form-grid">
          <label class="field">
            <span class="field-label">Итоговая оценка (0–10)</span>
            <input v-model="entryForm.overallRating" class="input" type="number" min="0" max="10" step="0.5" inputmode="decimal" />
          </label>
          <label class="field">
            <span class="field-label">Дата начала чтения</span>
            <input v-model="entryForm.startDate" class="input" type="date" />
          </label>
          <label class="field">
            <span class="field-label">Дата окончания</span>
            <input v-model="entryForm.endDate" class="input" type="date" />
          </label>
        </div>

        <label class="field">
          <span class="field-label">Впечатления</span>
          <textarea v-model="entryForm.impressions" class="input textarea" rows="3" maxlength="10000" />
        </label>

        <div v-if="entryForm.spoilerWarningNotes && !notesSpoilerRevealed" class="spoiler-warning">
          <p class="spoiler-warning-text">Эта заметка помечена как спойлер.</p>
          <button type="button" class="btn btn-secondary" @click="notesSpoilerRevealed = true">
            <Eye :size="16" aria-hidden="true" />
            <span>Показать</span>
          </button>
        </div>
        <label v-show="!entryForm.spoilerWarningNotes || notesSpoilerRevealed" class="field">
          <span class="field-label">Заметки</span>
          <textarea v-model="entryForm.notes" class="input textarea" rows="4" maxlength="10000" />
        </label>

        <label class="checkbox-field">
          <input v-model="entryForm.spoilerWarningNotes" type="checkbox" />
          <span>В заметках есть спойлеры (показывать после предупреждения)</span>
        </label>

        <div class="form-grid">
          <label class="field">
            <span class="field-label">Плюсы (каждый с новой строки)</span>
            <textarea v-model="entryForm.pros" class="input textarea" rows="3" />
          </label>
          <label class="field">
            <span class="field-label">Минусы (каждый с новой строки)</span>
            <textarea v-model="entryForm.cons" class="input textarea" rows="3" />
          </label>
          <label class="field field-full">
            <span class="field-label">Любимые сцены (каждая с новой строки)</span>
            <textarea v-model="entryForm.favoriteScenes" class="input textarea" rows="3" />
          </label>
        </div>

        <p v-if="entryError" class="field-error" role="status">{{ entryError }}</p>

        <div class="dialog-actions">
          <span v-if="entrySaved" class="saved-hint" role="status">
            <Check :size="16" aria-hidden="true" /> Сохранено
          </span>
          <button type="button" class="btn btn-primary" :disabled="entrySaving" @click="saveEntry">
            Сохранить запись
          </button>
        </div>
      </div>
    </section>

    <section class="journal-section">
      <div class="journal-section-header">
        <div>
          <h3 class="journal-section-title">Цитаты</h3>
          <p class="journal-section-subtitle">Цитаты со спойлерами скрыты до явного подтверждения.</p>
        </div>
        <button type="button" class="btn btn-secondary" @click="openQuoteDialog()">
          <Plus :size="16" aria-hidden="true" /> Добавить цитату
        </button>
      </div>

      <p v-if="state.quotes.length === 0" class="criteria-empty">Цитат пока нет.</p>
      <ul v-else class="quote-list">
        <li v-for="quote in state.quotes" :key="quote.id" class="quote-item">
          <div v-if="quote.isSpoiler && !revealedQuotes.has(quote.id)" class="spoiler-warning">
            <p class="spoiler-warning-text">Цитата содержит спойлер.</p>
            <button type="button" class="btn btn-secondary" @click="revealedQuotes = toggleRevealed(revealedQuotes, quote.id)">
              <Eye :size="16" aria-hidden="true" /> Показать цитату
            </button>
          </div>
          <template v-else>
            <blockquote class="quote-text">{{ quote.text }}</blockquote>
            <p class="quote-meta">
              <span v-if="quote.page">Стр. {{ quote.page }}</span>
              <span v-if="quote.isSpoiler" class="spoiler-tag">Спойлер</span>
              <button type="button" class="link-muted" @click="openQuoteDialog(quote)">Редактировать</button>
              <button type="button" class="link-muted link-danger" @click="removeQuote(quote.id)">Удалить</button>
            </p>
            <p v-if="quote.note" class="quote-note">{{ quote.note }}</p>
          </template>
        </li>
      </ul>
    </section>

    <section class="journal-section">
      <div class="journal-section-header">
        <div>
          <h3 class="journal-section-title">Персонажи</h3>
          <p class="journal-section-subtitle">
            Имя, изображение, роль, оценка, заметки и признак любимого персонажа.
          </p>
        </div>
        <button type="button" class="btn btn-secondary" @click="openCharacterDialog()">
          <Plus :size="16" aria-hidden="true" /> Добавить персонажа
        </button>
      </div>

      <p v-if="state.characters.length === 0" class="criteria-empty">Персонажей пока нет.</p>
      <ul v-else class="character-grid">
        <li v-for="character in state.characters" :key="character.id" class="character-card">
          <div class="character-card-top">
            <div class="character-avatar">
              <img
                v-if="getUrl(character.imageBlob)"
                :src="getUrl(character.imageBlob)!"
                :alt="`Изображение: ${character.name}`"
              />
              <span v-else>{{ character.name.slice(0, 1).toUpperCase() }}</span>
            </div>
            <div class="character-card-info">
              <p class="criterion-name">{{ character.name }}</p>
              <p v-if="character.role" class="criterion-description">{{ character.role }}</p>
              <p v-if="character.rating != null" class="character-rating">Оценка: {{ character.rating }}/10</p>
            </div>
            <button
              type="button"
              class="icon-btn"
              :class="{ active: character.isFavorite }"
              :aria-label="character.isFavorite ? 'Убрать из любимых' : 'В любимые персонажи'"
              :aria-pressed="character.isFavorite"
              @click="toggleCharacterFavorite(character)"
            >
              <Heart :size="18" :fill="character.isFavorite ? 'currentColor' : 'none'" />
            </button>
          </div>
          <p v-if="character.notes" class="character-notes">{{ character.notes }}</p>
          <div class="row-actions row-actions-end">
            <button type="button" class="btn btn-ghost" @click="openCharacterDialog(character)">
              <Pencil :size="15" /> Изменить
            </button>
            <button type="button" class="btn btn-ghost btn-danger" @click="removeCharacter(character)">
              <Trash2 :size="15" /> Удалить
            </button>
          </div>
        </li>
      </ul>
    </section>

    <section v-if="state.characters.length >= 2" class="journal-section">
      <div class="journal-section-header">
        <div>
          <h3 class="journal-section-title">Отношения между персонажами</h3>
          <p class="journal-section-subtitle">По умолчанию такие записи скрыты предупреждением о спойлере.</p>
        </div>
        <button type="button" class="btn btn-secondary" @click="openRelationshipDialog">
          <Plus :size="16" aria-hidden="true" /> Добавить связь
        </button>
      </div>

      <p v-if="state.relationships.length === 0" class="criteria-empty">Связей пока нет.</p>
      <ul v-else class="relationship-list">
        <li v-for="rel in state.relationships" :key="rel.id" class="relationship-item">
          <div v-if="rel.isSpoiler && !revealedRelationships.has(rel.id)" class="spoiler-warning">
            <p class="spoiler-warning-text">Описание отношений помечено как спойлер.</p>
            <button type="button" class="btn btn-secondary" @click="revealedRelationships = toggleRevealed(revealedRelationships, rel.id)">
              <Eye :size="16" aria-hidden="true" /> Показать
            </button>
          </div>
          <div v-else class="relationship-body">
            <div>
              <p class="criterion-name">{{ characterName(rel.fromCharacterId) }} ↔ {{ characterName(rel.toCharacterId) }}</p>
              <p class="criterion-description">{{ rel.label }}</p>
              <p v-if="rel.description" class="relationship-description">{{ rel.description }}</p>
            </div>
            <button type="button" class="icon-btn btn-danger" aria-label="Удалить связь" @click="removeRelationship(rel.id)">
              <Trash2 :size="16" />
            </button>
          </div>
        </li>
      </ul>
    </section>

    <Teleport to="body">
      <div v-if="quoteDialogOpen" class="dialog-backdrop">
        <div ref="quoteDialogRef" class="dialog dialog-sm" role="dialog" aria-modal="true" aria-label="Цитата" tabindex="-1">
          <header class="dialog-header">
            <div>
              <p class="dialog-eyebrow">Дневник</p>
              <h2 class="dialog-title">{{ editingQuoteId ? 'Редактировать цитату' : 'Новая цитата' }}</h2>
            </div>
            <button type="button" class="icon-btn" aria-label="Закрыть" @click="quoteDialogOpen = false"><X :size="20" /></button>
          </header>
          <form class="form" @submit.prevent="submitQuote">
            <label class="field">
              <span class="field-label">Текст цитаты *</span>
              <textarea v-model="quoteForm.text" class="input textarea" rows="5" required maxlength="4000" />
            </label>
            <label class="field">
              <span class="field-label">Страница</span>
              <input v-model="quoteForm.page" class="input" type="number" min="1" inputmode="numeric" />
            </label>
            <label class="field">
              <span class="field-label">Заметка к цитате</span>
              <textarea v-model="quoteForm.note" class="input textarea" rows="2" maxlength="1000" />
            </label>
            <label class="checkbox-field">
              <input v-model="quoteForm.isSpoiler" type="checkbox" />
              <span>Содержит спойлер</span>
            </label>
            <p v-if="quoteError" class="field-error" role="status">{{ quoteError }}</p>
            <div class="dialog-actions">
              <button type="button" class="btn btn-secondary" @click="quoteDialogOpen = false">Отмена</button>
              <button type="submit" class="btn btn-primary">Сохранить</button>
            </div>
          </form>
        </div>
      </div>

      <div v-if="characterDialogOpen" class="dialog-backdrop">
        <div ref="characterDialogRef" class="dialog dialog-sm" role="dialog" aria-modal="true" aria-label="Персонаж" tabindex="-1">
          <header class="dialog-header">
            <div>
              <p class="dialog-eyebrow">Дневник</p>
              <h2 class="dialog-title">{{ editingCharacterId ? 'Редактировать персонажа' : 'Новый персонаж' }}</h2>
            </div>
            <button type="button" class="icon-btn" aria-label="Закрыть" @click="closeCharacterDialog"><X :size="20" /></button>
          </header>
          <form class="form" @submit.prevent="submitCharacter">
            <div class="form-grid">
              <label class="field">
                <span class="field-label">Имя *</span>
                <input v-model="characterForm.name" class="input" required maxlength="160" />
              </label>
              <label class="field">
                <span class="field-label">Роль</span>
                <input v-model="characterForm.role" class="input" maxlength="160" />
              </label>
              <label class="field">
                <span class="field-label">Оценка (0–10)</span>
                <input v-model="characterForm.rating" class="input" type="number" min="0" max="10" step="0.5" />
              </label>
            </div>
            <div class="cover-picker">
              <div class="character-avatar character-avatar-lg">
                <img v-if="characterImagePreview" :src="characterImagePreview" alt="Предпросмотр персонажа" />
                <span v-else>{{ (characterForm.name || '?').slice(0, 1).toUpperCase() }}</span>
              </div>
              <div class="cover-picker-actions">
                <label class="btn btn-secondary cover-upload-btn">
                  <input type="file" accept="image/*" class="sr-only" @change="onCharacterImageChange" />
                  <span>Загрузить изображение</span>
                </label>
                <button v-if="characterImagePreview" type="button" class="btn btn-ghost" @click="revokeCharacterPreview(); characterForm.imageBlob = null; characterImagePreview = null">
                  Убрать изображение
                </button>
                <p class="field-hint">До 5 МБ, хранится локально.</p>
              </div>
            </div>
            <label class="field">
              <span class="field-label">Заметки</span>
              <textarea v-model="characterForm.notes" class="input textarea" rows="3" maxlength="5000" />
            </label>
            <label class="checkbox-field">
              <input v-model="characterForm.isFavorite" type="checkbox" />
              <span>Любимый персонаж</span>
            </label>
            <p v-if="characterError" class="field-error" role="status">{{ characterError }}</p>
            <div class="dialog-actions">
              <button type="button" class="btn btn-secondary" @click="closeCharacterDialog">Отмена</button>
              <button type="submit" class="btn btn-primary">Сохранить</button>
            </div>
          </form>
        </div>
      </div>

      <div v-if="relationshipDialogOpen" class="dialog-backdrop">
        <div ref="relationshipDialogRef" class="dialog dialog-sm" role="dialog" aria-modal="true" aria-label="Связь персонажей" tabindex="-1">
          <header class="dialog-header">
            <div>
              <p class="dialog-eyebrow">Дневник</p>
              <h2 class="dialog-title">Отношения между персонажами</h2>
            </div>
            <button type="button" class="icon-btn" aria-label="Закрыть" @click="relationshipDialogOpen = false"><X :size="20" /></button>
          </header>
          <form class="form" @submit.prevent="submitRelationship">
            <div class="form-grid">
              <label class="field">
                <span class="field-label">Первый персонаж</span>
                <select v-model="relationshipForm.fromCharacterId" class="input">
                  <option v-for="c in state.characters" :key="c.id" :value="c.id">{{ c.name }}</option>
                </select>
              </label>
              <label class="field">
                <span class="field-label">Второй персонаж</span>
                <select v-model="relationshipForm.toCharacterId" class="input">
                  <option v-for="c in state.characters" :key="c.id" :value="c.id">{{ c.name }}</option>
                </select>
              </label>
            </div>
            <label class="field">
              <span class="field-label">Тип отношений *</span>
              <input v-model="relationshipForm.label" class="input" required maxlength="100" placeholder="друзья, соперники, родственники..." />
            </label>
            <label class="field">
              <span class="field-label">Описание</span>
              <textarea v-model="relationshipForm.description" class="input textarea" rows="3" maxlength="2000" />
            </label>
            <label class="checkbox-field">
              <input v-model="relationshipForm.isSpoiler" type="checkbox" />
              <span>Пометить как спойлер</span>
            </label>
            <p v-if="relationshipError" class="field-error" role="status">{{ relationshipError }}</p>
            <div class="dialog-actions">
              <button type="button" class="btn btn-secondary" @click="relationshipDialogOpen = false">Отмена</button>
              <button type="submit" class="btn btn-primary">Сохранить</button>
            </div>
          </form>
        </div>
      </div>
    </Teleport>
  </div>
</template>
