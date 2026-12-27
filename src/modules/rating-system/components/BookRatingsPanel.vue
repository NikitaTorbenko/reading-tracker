<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRatingStore } from '../stores/rating.store';
import type { RatingCriterion } from '../types/rating';
import { normalizeRating } from '../utils/rating';

const props = defineProps<{ bookId: string }>();
const rating = useRatingStore();
const selectedPresetId = ref<string>('');
const actionError = ref<string | null>(null);

const criteria = computed(() => rating.activeCriteriaForBook(props.bookId));
const ratingsByCriterion = computed(() => {
  const map = new Map<string, number>();
  for (const row of rating.getRatingsForBook(props.bookId)) {
    map.set(row.criterionId, row.value);
  }
  return map;
});
const weightedAverage = computed(() => rating.weightedAverage(props.bookId));
const activeProfile = computed(() => rating.bookProfiles[props.bookId] ?? null);

watch(
  activeProfile,
  (profile) => {
    selectedPresetId.value = profile?.presetId ?? '';
  },
  { immediate: true },
);

function valueFor(criterion: RatingCriterion): number {
  return ratingsByCriterion.value.get(criterion.id) ?? criterion.min;
}

function hasValue(criterion: RatingCriterion): boolean {
  return ratingsByCriterion.value.has(criterion.id);
}

function starCount(criterion: RatingCriterion): number {
  return Math.round(normalizeRating(valueFor(criterion), criterion) * 5);
}

function barPercent(criterion: RatingCriterion): number {
  return Math.round(normalizeRating(valueFor(criterion), criterion) * 100);
}

function presetOptions() {
  return rating.presets;
}

function reportError(error: unknown, fallback: string) {
  actionError.value = error instanceof Error ? error.message : fallback;
}

async function onPresetChange(event: Event) {
  const value = (event.target as HTMLSelectElement).value;
  actionError.value = null;
  try {
    await rating.applyPreset(props.bookId, value || null);
  } catch (error) {
    reportError(error, 'Не удалось применить пресет критериев.');
    selectedPresetId.value = activeProfile.value?.presetId ?? '';
  }
}

async function setValueDirect(criterion: RatingCriterion, value: number) {
  if (!Number.isFinite(value)) return;
  const clamped = Math.min(criterion.max, Math.max(criterion.min, value));
  actionError.value = null;
  try {
    await rating.setBookRating(props.bookId, criterion.id, clamped);
  } catch (error) {
    reportError(error, 'Не удалось сохранить оценку.');
  }
}

async function setValue(criterion: RatingCriterion, event: Event) {
  await setValueDirect(criterion, Number((event.target as HTMLInputElement).value));
}
</script>

<template>
  <div class="ratings-panel">
    <div class="ratings-summary">
      <div class="ratings-summary-score">
        <span class="ratings-summary-label">Средневзвешенная</span>
        <p class="ratings-summary-value">
          {{ weightedAverage != null ? weightedAverage.toFixed(1) : '—' }}<span>/10</span>
        </p>
      </div>
      <label class="field ratings-preset-select">
        <span class="field-label">Пресет критериев для этой книги</span>
        <select class="input" :value="selectedPresetId" @change="onPresetChange">
          <option value="">Все активные критерии</option>
          <option v-for="preset in presetOptions()" :key="preset.id" :value="preset.id">
            {{ preset.name }}{{ preset.genre ? ` (${preset.genre})` : '' }}
          </option>
        </select>
      </label>
    </div>

    <p v-if="rating.error" class="error-banner" role="status">{{ rating.error }}</p>
    <p v-if="actionError" class="error-banner" role="alert">{{ actionError }}</p>
    <p v-if="criteria.length === 0" class="criteria-empty">
      Критерии ещё не настроены. Их можно создать в «Настройках».
    </p>

    <ul v-else class="criterion-rating-list">
      <li v-for="criterion in criteria" :key="criterion.id" class="criterion-rating-row">
        <div class="criterion-rating-head">
          <div>
            <p class="criterion-name">
              {{ criterion.name }}
              <span v-if="!hasValue(criterion)" class="criterion-unset">не оценено</span>
            </p>
            <p v-if="criterion.description" class="criterion-description">{{ criterion.description }}</p>
          </div>
          <span class="criterion-rating-value">
            {{ hasValue(criterion) ? valueFor(criterion) : '—' }} <span>/ {{ criterion.max }}</span>
          </span>
        </div>

        <div v-if="criterion.visualization === 'slider'" class="rating-slider-wrap">
          <input
            type="range"
            class="rating-slider"
            :min="criterion.min"
            :max="criterion.max"
            :step="criterion.step"
            :value="valueFor(criterion)"
            :aria-label="`Оценка: ${criterion.name}`"
            @input="setValue(criterion, $event)"
          />
        </div>

        <div v-else-if="criterion.visualization === 'stars'" class="rating-stars" role="group" :aria-label="`Оценка: ${criterion.name}`">
          <button
            v-for="star in 5"
            :key="star"
            type="button"
            class="rating-star-btn"
            :class="{ filled: star <= starCount(criterion) }"
            :aria-label="`${star} из 5`"
            @click="setValueDirect(criterion, criterion.min + (star / 5) * (criterion.max - criterion.min))"
          >
            ★
          </button>
        </div>

        <div v-else-if="criterion.visualization === 'bars'" class="rating-bars" role="group" :aria-label="`Оценка: ${criterion.name}`">
          <button
            v-for="index in 10"
            :key="index"
            type="button"
            class="rating-bar-btn"
            :class="{ filled: index * 10 <= barPercent(criterion) }"
            :aria-label="`${index} из 10`"
            @click="setValueDirect(criterion, criterion.min + (index / 10) * (criterion.max - criterion.min))"
          ></button>
        </div>

        <div v-else class="rating-number-wrap">
          <input
            type="number"
            class="input rating-number-input"
            :min="criterion.min"
            :max="criterion.max"
            :step="criterion.step"
            :value="valueFor(criterion)"
            :aria-label="`Оценка: ${criterion.name}`"
            @change="setValue(criterion, $event)"
          />
        </div>
      </li>
    </ul>
  </div>
</template>
