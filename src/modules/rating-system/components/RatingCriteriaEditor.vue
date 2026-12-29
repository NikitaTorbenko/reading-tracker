<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import { Plus, Trash2, Pencil, Check, X, Layers } from 'lucide-vue-next';
import { useRatingStore } from '../stores/rating.store';
import { useDialogA11y } from '../../../shared/composables/useDialogA11y';
import {
  CRITERION_VISUALIZATION_LABELS,
  CRITERION_VISUALIZATIONS,
  type RatingCriterion,
  type RatingCriterionInput,
  type RatingPreset,
} from '../types/rating';

const rating = useRatingStore();

const criterionDialogOpen = ref(false);
const editingCriterionId = ref<string | null>(null);
const criterionError = ref<string | null>(null);

const presetDialogOpen = ref(false);
const editingPresetId = ref<string | null>(null);
const presetError = ref<string | null>(null);
const pageError = ref<string | null>(null);

const criterionForm = reactive({
  name: '',
  description: '',
  min: 0,
  max: 10,
  step: 1,
  weight: 1,
  visualization: 'slider' as RatingCriterionInput['visualization'],
  sortOrder: 0,
  isDefault: false,
});

const presetForm = reactive({
  name: '',
  description: '',
  genre: '',
  criterionIds: [] as string[],
});

const activeCriteria = computed(() => rating.activeCriteria);

function activePresetCriterionIds(preset: RatingPreset): string[] {
  const valid = new Set(activeCriteria.value.map((c) => c.id));
  return preset.criterionIds.filter((id) => valid.has(id));
}
const criterionDialogRef = ref<HTMLElement | null>(null);
const presetDialogRef = ref<HTMLElement | null>(null);

useDialogA11y(criterionDialogOpen, criterionDialogRef, closeCriterionDialog);
useDialogA11y(presetDialogOpen, presetDialogRef, closePresetDialog);

function openCriterionDialog(criterion?: RatingCriterion) {
  criterionError.value = null;
  editingCriterionId.value = criterion?.id ?? null;
  criterionForm.name = criterion?.name ?? '';
  criterionForm.description = criterion?.description ?? '';
  criterionForm.min = criterion?.min ?? 0;
  criterionForm.max = criterion?.max ?? 10;
  criterionForm.step = criterion?.step ?? 1;
  criterionForm.weight = criterion?.weight ?? 1;
  criterionForm.visualization = criterion?.visualization ?? 'slider';
  criterionForm.sortOrder = criterion?.sortOrder ?? activeCriteria.value.length;
  criterionForm.isDefault = criterion?.isDefault ?? false;
  criterionDialogOpen.value = true;
}

function closeCriterionDialog() {
  criterionDialogOpen.value = false;
  editingCriterionId.value = null;
  criterionError.value = null;
}

async function submitCriterion() {
  criterionError.value = null;
  const payload: RatingCriterionInput = {
    name: criterionForm.name.trim(),
    description: criterionForm.description.trim() || undefined,
    min: Number(criterionForm.min),
    max: Number(criterionForm.max),
    step: Number(criterionForm.step),
    weight: Number(criterionForm.weight),
    visualization: criterionForm.visualization,
    sortOrder: Number(criterionForm.sortOrder),
    isDefault: criterionForm.isDefault,
  };

  if (payload.max <= payload.min) {
    criterionError.value = 'Максимум должен быть больше минимума.';
    return;
  }
  if (payload.step <= 0) {
    criterionError.value = 'Шаг должен быть больше нуля.';
    return;
  }

  try {
    if (editingCriterionId.value) {
      await rating.updateCriterion(editingCriterionId.value, payload);
    } else {
      await rating.addCriterion(payload);
    }
    closeCriterionDialog();
  } catch (error) {
    criterionError.value =
      error instanceof Error ? error.message : 'Не удалось сохранить критерий.';
  }
}

async function deleteCriterion(criterion: RatingCriterion) {
  const ok = window.confirm(
    `Удалить критерий «${criterion.name}»? Оценки по этому критерию у книг будут убраны.`,
  );
  if (!ok) return;
  pageError.value = null;
  try {
    await rating.removeCriterion(criterion.id);
  } catch (error) {
    pageError.value =
      error instanceof Error ? error.message : 'Не удалось удалить критерий.';
  }
}

function openPresetDialog(preset?: RatingPreset) {
  presetError.value = null;
  editingPresetId.value = preset?.id ?? null;
  presetForm.name = preset?.name ?? '';
  presetForm.description = preset?.description ?? '';
  presetForm.genre = preset?.genre ?? '';
  const defaults = activeCriteria.value.filter((c) => c.isDefault);
  const initialIds = (defaults.length > 0 ? defaults : activeCriteria.value).map((c) => c.id);
  presetForm.criterionIds = [
    ...(preset ? activePresetCriterionIds(preset) : initialIds),
  ];
  presetDialogOpen.value = true;
}

function closePresetDialog() {
  presetDialogOpen.value = false;
  editingPresetId.value = null;
  presetError.value = null;
}

function togglePresetCriterion(id: string) {
  if (presetForm.criterionIds.includes(id)) {
    presetForm.criterionIds = presetForm.criterionIds.filter((item) => item !== id);
  } else {
    presetForm.criterionIds = [...presetForm.criterionIds, id];
  }
}

async function submitPreset() {
  presetError.value = null;
  if (presetForm.criterionIds.length === 0) {
    presetError.value = 'Выберите хотя бы один критерий.';
    return;
  }
  try {
    const payload = {
      name: presetForm.name.trim(),
      description: presetForm.description.trim() || undefined,
      genre: presetForm.genre.trim() || undefined,
      criterionIds: [...presetForm.criterionIds],
    };
    if (editingPresetId.value) {
      await rating.updatePreset(editingPresetId.value, payload);
    } else {
      await rating.addPreset(payload);
    }
    closePresetDialog();
  } catch (error) {
    presetError.value =
      error instanceof Error ? error.message : 'Не удалось сохранить пресет.';
  }
}

async function deletePreset(preset: RatingPreset) {
  const ok = window.confirm(`Удалить пресет «${preset.name}»?`);
  if (!ok) return;
  pageError.value = null;
  try {
    await rating.removePreset(preset.id);
  } catch (error) {
    pageError.value =
      error instanceof Error ? error.message : 'Не удалось удалить пресет.';
  }
}
</script>

<template>
  <div class="ratings-settings">
    <p v-if="pageError" class="error-banner" role="alert">{{ pageError }}</p>

    <section class="settings-block card">
      <div class="settings-block-header">
        <div>
          <h2 class="settings-block-title">Критерии оценок</h2>
          <p class="settings-block-subtitle">
            Набор критериев — ваши данные. Можно менять диапазон, вес, описание и тип визуализации,
            а также удалять или добавлять свои критерии.
          </p>
        </div>
        <button type="button" class="btn btn-primary" @click="openCriterionDialog()">
          <Plus :size="18" aria-hidden="true" />
          <span>Новый критерий</span>
        </button>
      </div>

      <p class="settings-block-error" v-if="rating.error" role="status">{{ rating.error }}</p>

      <ul class="criteria-list">
        <li v-for="criterion in activeCriteria" :key="criterion.id" class="criterion-row">
          <div class="criterion-main">
            <div class="criterion-title-wrap">
              <p class="criterion-name">{{ criterion.name }}</p>
              <p v-if="criterion.description" class="criterion-description">{{ criterion.description }}</p>
            </div>
            <div class="criterion-meta">
              <span class="meta-pill">{{ criterion.min }}–{{ criterion.max }} (шаг {{ criterion.step }})</span>
              <span class="meta-pill">Вес {{ criterion.weight }}</span>
              <span class="meta-pill">{{ CRITERION_VISUALIZATION_LABELS[criterion.visualization] }}</span>
              <span v-if="criterion.isDefault" class="meta-pill">Базовый</span>
            </div>
          </div>
          <div class="row-actions">
            <button type="button" class="icon-btn" :aria-label="`Редактировать ${criterion.name}`" @click="openCriterionDialog(criterion)">
              <Pencil :size="17" />
            </button>
            <button type="button" class="icon-btn btn-danger" :aria-label="`Удалить ${criterion.name}`" @click="deleteCriterion(criterion)">
              <Trash2 :size="17" />
            </button>
          </div>
        </li>
      </ul>

      <p v-if="activeCriteria.length === 0" class="criteria-empty">
        Критериев пока нет. Создайте первый, чтобы оценивать книги по своим параметрам.
      </p>
    </section>

    <section class="settings-block card">
      <div class="settings-block-header">
        <div>
          <h2 class="settings-block-title">Пресеты критериев</h2>
          <p class="settings-block-subtitle">
            Сохраняйте наборы критериев для разных жанров и применяйте их в карточке книги.
          </p>
        </div>
        <button type="button" class="btn btn-secondary" @click="openPresetDialog()">
          <Layers :size="18" aria-hidden="true" />
          <span>Создать пресет</span>
        </button>
      </div>

      <ul v-if="rating.presets.length > 0" class="preset-list">
        <li v-for="preset in rating.presets" :key="preset.id" class="preset-row">
          <div>
            <p class="criterion-name">{{ preset.name }}</p>
            <p class="criterion-description">
              {{ preset.genre ? `Жанр: ${preset.genre} · ` : '' }}{{ activePresetCriterionIds(preset).length }} критериев
              <template v-if="preset.description"> · {{ preset.description }}</template>
            </p>
          </div>
          <div class="row-actions">
            <button type="button" class="icon-btn" :aria-label="`Редактировать пресет ${preset.name}`" @click="openPresetDialog(preset)">
              <Pencil :size="17" />
            </button>
            <button type="button" class="icon-btn btn-danger" :aria-label="`Удалить пресет ${preset.name}`" @click="deletePreset(preset)">
              <Trash2 :size="17" />
            </button>
          </div>
        </li>
      </ul>
      <p v-else class="criteria-empty">Пресетов пока нет.</p>
    </section>

    <Teleport to="body">
      <div v-if="criterionDialogOpen" class="dialog-backdrop">
        <div ref="criterionDialogRef" class="dialog dialog-sm" role="dialog" aria-modal="true" aria-label="Критерий оценки" tabindex="-1">
          <header class="dialog-header">
            <div>
              <p class="dialog-eyebrow">Критерии оценок</p>
              <h2 class="dialog-title">{{ editingCriterionId ? 'Редактировать критерий' : 'Новый критерий' }}</h2>
            </div>
            <button type="button" class="icon-btn" aria-label="Закрыть" @click="closeCriterionDialog"><X :size="20" /></button>
          </header>

          <form class="form" @submit.prevent="submitCriterion">
            <label class="field">
              <span class="field-label">Название *</span>
              <input v-model="criterionForm.name" class="input" required maxlength="100" />
            </label>
            <label class="field">
              <span class="field-label">Описание</span>
              <textarea v-model="criterionForm.description" class="input textarea" rows="2" maxlength="500" />
            </label>
            <div class="form-grid">
              <label class="field">
                <span class="field-label">Минимум</span>
                <input v-model.number="criterionForm.min" class="input" type="number" step="any" />
              </label>
              <label class="field">
                <span class="field-label">Максимум</span>
                <input v-model.number="criterionForm.max" class="input" type="number" step="any" />
              </label>
              <label class="field">
                <span class="field-label">Шаг</span>
                <input v-model.number="criterionForm.step" class="input" type="number" min="0.01" step="any" />
              </label>
              <label class="field">
                <span class="field-label">Вес</span>
                <input v-model.number="criterionForm.weight" class="input" type="number" min="0" max="100" step="0.1" />
              </label>
              <label class="field field-full">
                <span class="field-label">Визуализация</span>
                <select v-model="criterionForm.visualization" class="input">
                  <option v-for="viz in CRITERION_VISUALIZATIONS" :key="viz" :value="viz">
                    {{ CRITERION_VISUALIZATION_LABELS[viz] }}
                  </option>
                </select>
              </label>
              <label class="field">
                <span class="field-label">Порядок</span>
                <input v-model.number="criterionForm.sortOrder" class="input" type="number" min="0" />
              </label>
            </div>
            <label class="checkbox-field">
              <input v-model="criterionForm.isDefault" type="checkbox" />
              <span>Базовый критерий (выбирается по умолчанию в новых пресетах)</span>
            </label>
            <p v-if="criterionError" class="field-error" role="status">{{ criterionError }}</p>
            <div class="dialog-actions">
              <button type="button" class="btn btn-secondary" @click="closeCriterionDialog">Отмена</button>
              <button type="submit" class="btn btn-primary"><Check :size="16" /> Сохранить</button>
            </div>
          </form>
        </div>
      </div>

      <div v-if="presetDialogOpen" class="dialog-backdrop">
        <div ref="presetDialogRef" class="dialog dialog-sm" role="dialog" aria-modal="true" aria-label="Пресет критериев" tabindex="-1">
          <header class="dialog-header">
            <div>
              <p class="dialog-eyebrow">Пресеты</p>
              <h2 class="dialog-title">{{ editingPresetId ? 'Редактировать пресет' : 'Новый пресет' }}</h2>
            </div>
            <button type="button" class="icon-btn" aria-label="Закрыть" @click="closePresetDialog"><X :size="20" /></button>
          </header>

          <form class="form" @submit.prevent="submitPreset">
            <label class="field">
              <span class="field-label">Название *</span>
              <input v-model="presetForm.name" class="input" required maxlength="100" />
            </label>
            <label class="field">
              <span class="field-label">Жанр (необязательно)</span>
              <input v-model="presetForm.genre" class="input" maxlength="100" />
            </label>
            <label class="field">
              <span class="field-label">Описание</span>
              <textarea v-model="presetForm.description" class="input textarea" rows="2" maxlength="500" />
            </label>
            <fieldset class="preset-criteria-fieldset">
              <legend class="field-label">Критерии в пресете</legend>
              <label v-for="criterion in activeCriteria" :key="criterion.id" class="checkbox-field">
                <input
                  type="checkbox"
                  :checked="presetForm.criterionIds.includes(criterion.id)"
                  @change="togglePresetCriterion(criterion.id)"
                />
                <span>{{ criterion.name }}</span>
              </label>
            </fieldset>
            <p v-if="presetError" class="field-error" role="status">{{ presetError }}</p>
            <div class="dialog-actions">
              <button type="button" class="btn btn-secondary" @click="closePresetDialog">Отмена</button>
              <button type="submit" class="btn btn-primary"><Check :size="16" /> Сохранить</button>
            </div>
          </form>
        </div>
      </div>
    </Teleport>
  </div>
</template>
