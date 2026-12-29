<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { Palette, Plus, Trash2 } from 'lucide-vue-next';
import { useAppearanceStore } from '../stores/appearance.store';
import {
  APPEARANCE_PARTS,
  APPEARANCE_PART_LABELS,
  BASE_STYLES,
  BASE_STYLE_LABELS,
  COLOR_THEMES,
  DECOR_TEXTURES,
  DECOR_TEXTURE_LABELS,
  type AppearancePart,
  type BaseStyle,
  type ColorTheme,
} from '../types/customization';

const appearance = useAppearanceStore();
const newPresetName = ref('');
const selectedPresetId = ref('');

onMounted(() => {
  if (appearance.presets.length === 0 && !appearance.isLoading) void appearance.load();
});

const config = computed(() => appearance.config);

const themeLabels: Record<ColorTheme, string> = {
  light: 'Light',
  dark: 'Dark',
};

/** Store records the error in appearance.error; swallow here to avoid unhandled rejections. */
async function run(action: () => Promise<unknown>) {
  try {
    await action();
  } catch {
    // Error is already displayed via appearance.error.
  }
}

function setPart(part: AppearancePart, value: string) {
  void run(() => appearance.applyPatch({ [part]: value } as Partial<typeof appearance.config>));
}

function setCustomColor(key: keyof typeof appearance.config.customColors, value: string) {
  void run(() =>
    appearance.applyPatch({
      customColors: { ...appearance.config.customColors, [key]: value },
    }),
  );
}

async function savePreset() {
  const name = newPresetName.value.trim();
  if (!name) return;
  await run(() => appearance.savePreset(name));
  if (!appearance.error) newPresetName.value = '';
}

async function applySelectedPreset() {
  if (selectedPresetId.value) await run(() => appearance.applyPreset(selectedPresetId.value));
}

async function removeSelectedPreset() {
  if (!selectedPresetId.value) return;
  await run(() => appearance.removePreset(selectedPresetId.value));
  if (!appearance.error) selectedPresetId.value = '';
}

async function onBackgroundFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  await run(() => appearance.uploadBackground(file));
  input.value = '';
}
</script>

<template>
  <section class="card appearance-editor">
    <header class="section-header">
      <div>
        <p class="placeholder-eyebrow">Оформление</p>
        <h2 class="section-title">Темы и стили</h2>
        <p class="page-lead">
          Цветовая тема выбирается независимо от стиля. Части оформления можно комбинировать; изменения применяются сразу и не затрагивают данные.
        </p>
      </div>
      <Palette :size="28" class="appearance-icon" aria-hidden="true" />
    </header>

    <p v-if="appearance.error" class="error-banner" role="alert">{{ appearance.error }}</p>

    <div class="appearance-block">
      <p class="details-block-title">Цветовая тема</p>
      <div class="appearance-theme-row" role="group" aria-label="Цветовая тема">
        <button
          v-for="theme in COLOR_THEMES"
          :key="theme"
          type="button"
          class="btn"
          :class="config.theme === theme ? 'btn-primary' : 'btn-secondary'"
          :aria-pressed="config.theme === theme"
          @click="run(() => appearance.applyPatch({ theme }))"
        >
          {{ themeLabels[theme] }}
        </button>
      </div>
    </div>

    <div class="appearance-block">
      <p class="details-block-title">Базовый стиль целиком</p>
      <div class="appearance-style-row">
        <button
          v-for="style in BASE_STYLES"
          :key="style"
          type="button"
          class="btn btn-secondary"
          :class="{ 'btn-active': config.structure === style && config.palette === style && config.typography === style && config.decor === style }"
          @click="run(() => appearance.applyStylePreset(style as BaseStyle))"
        >
          {{ BASE_STYLE_LABELS[style] }}
        </button>
      </div>
    </div>

    <div class="appearance-block">
      <p class="details-block-title">Комбинирование частей</p>
      <div class="form-grid appearance-parts">
        <label v-for="part in APPEARANCE_PARTS" :key="part" class="field">
          <span class="field-label">{{ APPEARANCE_PART_LABELS[part] }}</span>
          <select class="input" :value="config[part]" @change="setPart(part, ($event.target as HTMLSelectElement).value)">
            <option v-for="style in BASE_STYLES" :key="style" :value="style">
              {{ BASE_STYLE_LABELS[style] }}
            </option>
          </select>
        </label>
      </div>
    </div>

    <div v-if="config.palette === 'custom'" class="appearance-block">
      <p class="details-block-title">Своя палитра</p>
      <div class="form-grid appearance-colors">
        <label class="field">
          <span class="field-label">Фон</span>
          <input class="input color-input" type="color" :value="config.customColors.bg" @input="setCustomColor('bg', ($event.target as HTMLInputElement).value)" />
        </label>
        <label class="field">
          <span class="field-label">Поверхность</span>
          <input class="input color-input" type="color" :value="config.customColors.surface" @input="setCustomColor('surface', ($event.target as HTMLInputElement).value)" />
        </label>
        <label class="field">
          <span class="field-label">Акцент</span>
          <input class="input color-input" type="color" :value="config.customColors.accent" @input="setCustomColor('accent', ($event.target as HTMLInputElement).value)" />
        </label>
        <label class="field">
          <span class="field-label">Заголовки</span>
          <input class="input color-input" type="color" :value="config.customColors.heading" @input="setCustomColor('heading', ($event.target as HTMLInputElement).value)" />
        </label>
      </div>
    </div>

    <div v-if="config.decor === 'custom'" class="appearance-block">
      <p class="details-block-title">Своя текстура фона</p>
      <label class="field">
        <select
          class="input"
          :value="config.customTexture"
          @change="run(() => appearance.applyPatch({ customTexture: ($event.target as HTMLSelectElement).value as typeof config.customTexture }))"
        >
          <option v-for="texture in DECOR_TEXTURES" :key="texture" :value="texture">
            {{ DECOR_TEXTURE_LABELS[texture] }}
          </option>
        </select>
      </label>
    </div>

    <div class="appearance-block">
      <p class="details-block-title">Пользовательский фон</p>
      <p class="palette-hint">
        Изображение сохраняется локально в IndexedDB, доступно офлайн и попадает в резервную копию (до 8 МБ).
      </p>
      <div class="appearance-background-controls">
        <label class="field">
          <span class="field-label">Загрузить изображение</span>
          <input
            type="file"
            accept="image/*"
            class="input"
            @change="onBackgroundFile"
          />
        </label>
        <label class="field">
          <span class="field-label">Прозрачность фона: {{ Math.round(config.customBackgroundOpacity * 100) }}%</span>
          <input
            type="range"
            min="0.05"
            max="0.6"
            step="0.05"
            :value="config.customBackgroundOpacity"
            @input="run(() => appearance.applyPatch({ customBackgroundOpacity: Number(($event.target as HTMLInputElement).value) }))"
          />
        </label>
      </div>
      <div v-if="appearance.backgroundUrl" class="appearance-background-preview">
        <img :src="appearance.backgroundUrl" alt="Текущий фон оформления" />
        <button type="button" class="btn btn-ghost btn-danger" @click="run(() => appearance.clearBackground())">
          <Trash2 :size="15" /> Убрать фон
        </button>
      </div>
    </div>

    <div class="appearance-block">
      <p class="details-block-title">Пресеты оформления</p>
      <div class="appearance-preset-save">
        <label class="field">
          <span class="field-label">Сохранить текущий вид как пресет</span>
          <input v-model="newPresetName" class="input" maxlength="80" placeholder="Например: Тёплый вечер" />
        </label>
        <button type="button" class="btn btn-primary" :disabled="!newPresetName.trim()" @click="savePreset">
          <Plus :size="16" /> Сохранить
        </button>
      </div>

      <div v-if="appearance.presets.length > 0" class="appearance-preset-list">
        <label class="field">
          <span class="field-label">Применить пресет</span>
          <select v-model="selectedPresetId" class="input">
            <option value="">Выберите пресет...</option>
            <option v-for="preset in appearance.presets" :key="preset.id" :value="preset.id">
              {{ preset.name }}
            </option>
          </select>
        </label>
        <div class="dialog-actions">
          <button type="button" class="btn btn-secondary" :disabled="!selectedPresetId" @click="applySelectedPreset">
            Применить
          </button>
          <button
            type="button"
            class="btn btn-ghost btn-danger"
            :disabled="!selectedPresetId"
            @click="removeSelectedPreset"
          >
            <Trash2 :size="15" /> Удалить
          </button>
        </div>
      </div>
      <p v-else class="criteria-empty">Сохранённых пресетов пока нет.</p>
    </div>
  </section>
</template>
