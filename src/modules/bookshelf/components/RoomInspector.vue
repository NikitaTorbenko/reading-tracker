<script setup lang="ts">
import { computed, ref } from 'vue';
import { useBookshelfStore } from '../stores/bookshelf.store';
import { useLibraryStore } from '../../library/stores/library.store';
import {
  DECOR_KIND_LABELS,
  SHELF_MATERIAL_LABELS,
  SHELF_MATERIALS,
  SHELF_SHAPE_LABELS,
  SHELF_SHAPES,
  type BookDisplayMode,
  type BookOrientation,
} from '../types/bookshelf';

const bookshelf = useBookshelfStore();
const library = useLibraryStore();

const snapshot = computed(() => bookshelf.snapshot);
const shelf = computed(() => bookshelf.selectedShelf);
const item = computed(() => bookshelf.selectedItem);
const placement = computed(() => bookshelf.selectedPlacement);
const book = computed(() =>
  placement.value ? library.getBookById(placement.value.bookId) : undefined,
);

function num(value: string | number | null | undefined, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function patchShelf(patch: Record<string, unknown>, coalesce = false) {
  if (!shelf.value) return;
  bookshelf.updateShelf(shelf.value.id, patch, coalesce);
}
function patchItem(patch: Record<string, unknown>, coalesce = false) {
  if (!item.value) return;
  bookshelf.updateItem(item.value.id, patch, coalesce);
}
function patchPlacement(patch: Record<string, unknown>, coalesce = false) {
  if (!placement.value) return;
  bookshelf.updatePlacement(placement.value.id, patch, coalesce);
}

const decorImageError = ref<string | null>(null);

function onDecorImageChange(event: Event) {
  decorImageError.value = null;
  if (!item.value) return;
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  if (!file.type.startsWith('image/')) {
    decorImageError.value = 'Выберите файл изображения.';
    input.value = '';
    return;
  }
  if (file.size > 5 * 1024 * 1024) {
    decorImageError.value = 'Изображение должно быть не больше 5 МБ.';
    input.value = '';
    return;
  }
  bookshelf.updateItem(item.value.id, { imageBlob: file, kind: 'image' });
  input.value = '';
}
</script>

<template>
  <aside class="inspector" aria-label="Свойства элементов">
    <div v-if="!snapshot" class="inspector-empty">Комната не выбрана.</div>

    <template v-else-if="shelf">
      <header class="inspector-header">
        <p class="dialog-eyebrow">Полка / конструкция</p>
        <h2 class="inspector-title">{{ shelf.name }}</h2>
      </header>
      <div class="inspector-fields">
        <label class="field">
          <span class="field-label">Название</span>
          <input class="input" :value="shelf.name" @change="patchShelf({ name: ($event.target as HTMLInputElement).value })" />
        </label>
        <div class="form-grid">
          <label class="field">
            <span class="field-label">X</span>
            <input class="input" type="number" :value="shelf.x" @change="patchShelf({ x: num(($event.target as HTMLInputElement).value) })" />
          </label>
          <label class="field">
            <span class="field-label">Y</span>
            <input class="input" type="number" :value="shelf.y" @change="patchShelf({ y: num(($event.target as HTMLInputElement).value) })" />
          </label>
          <label class="field">
            <span class="field-label">Ширина</span>
            <input class="input" type="number" min="40" :value="shelf.width" @change="patchShelf({ width: Math.max(40, num(($event.target as HTMLInputElement).value, 40)) })" />
          </label>
          <label class="field">
            <span class="field-label">Высота</span>
            <input class="input" type="number" min="8" :value="shelf.height" @change="patchShelf({ height: Math.max(8, num(($event.target as HTMLInputElement).value, 8)) })" />
          </label>
          <label class="field">
            <span class="field-label">Глубина</span>
            <input class="input" type="number" min="0" :value="shelf.depth" @change="patchShelf({ depth: num(($event.target as HTMLInputElement).value) })" />
          </label>
          <label class="field">
            <span class="field-label">Толщина</span>
            <input class="input" type="number" min="1" :value="shelf.thickness" @change="patchShelf({ thickness: num(($event.target as HTMLInputElement).value, 1) })" />
          </label>
          <label class="field">
            <span class="field-label">Промежуток</span>
            <input class="input" type="number" min="0" :value="shelf.gap" @change="patchShelf({ gap: num(($event.target as HTMLInputElement).value) })" />
          </label>
          <label class="field">
            <span class="field-label">Слой</span>
            <input class="input" type="number" :value="shelf.zIndex" @change="patchShelf({ zIndex: num(($event.target as HTMLInputElement).value) })" />
          </label>
        </div>
        <label class="field">
          <span class="field-label">Ориентация</span>
          <select class="input" :value="shelf.orientation" @change="patchShelf({ orientation: ($event.target as HTMLSelectElement).value })">
            <option value="horizontal">Горизонтальная</option>
            <option value="vertical">Вертикальная</option>
          </select>
        </label>
        <label class="field">
          <span class="field-label">Форма</span>
          <select class="input" :value="shelf.shape" @change="patchShelf({ shape: ($event.target as HTMLSelectElement).value })">
            <option v-for="shape in SHELF_SHAPES" :key="shape" :value="shape">{{ SHELF_SHAPE_LABELS[shape] }}</option>
          </select>
        </label>
        <label class="field">
          <span class="field-label">Материал</span>
          <select class="input" :value="shelf.material" @change="patchShelf({ material: ($event.target as HTMLSelectElement).value })">
            <option v-for="material in SHELF_MATERIALS" :key="material" :value="material">{{ SHELF_MATERIAL_LABELS[material] }}</option>
          </select>
        </label>
        <label class="field">
          <span class="field-label">Цвет</span>
          <input class="input color-input" type="color" :value="shelf.color" @input="patchShelf({ color: ($event.target as HTMLInputElement).value }, true)" />
        </label>
        <label class="checkbox-field">
          <input type="checkbox" :checked="shelf.supports" @change="patchShelf({ supports: ($event.target as HTMLInputElement).checked })" />
          <span>Опоры и крепления</span>
        </label>
        <label class="checkbox-field">
          <input type="checkbox" :checked="shelf.edgeBevel" @change="patchShelf({ edgeBevel: ($event.target as HTMLInputElement).checked })" />
          <span>Фаска / скругление краёв</span>
        </label>
      </div>
    </template>

    <template v-else-if="item">
      <header class="inspector-header">
        <p class="dialog-eyebrow">Декор</p>
        <h2 class="inspector-title">{{ DECOR_KIND_LABELS[item.kind] }}</h2>
      </header>
      <div class="inspector-fields">
        <label class="field">
          <span class="field-label">Подпись / надпись</span>
          <input class="input" :value="item.label ?? ''" @change="patchItem({ label: ($event.target as HTMLInputElement).value })" />
        </label>
        <label class="field">
          <span class="field-label">Своё изображение</span>
          <input class="input" type="file" accept="image/*" @change="onDecorImageChange" />
        </label>
        <p v-if="decorImageError" class="error-banner" role="alert">{{ decorImageError }}</p>
        <div class="form-grid">
          <label class="field">
            <span class="field-label">X</span>
            <input class="input" type="number" :value="item.x" @change="patchItem({ x: num(($event.target as HTMLInputElement).value) })" />
          </label>
          <label class="field">
            <span class="field-label">Y</span>
            <input class="input" type="number" :value="item.y" @change="patchItem({ y: num(($event.target as HTMLInputElement).value) })" />
          </label>
          <label class="field">
            <span class="field-label">Ширина</span>
            <input class="input" type="number" min="8" :value="item.width" @change="patchItem({ width: Math.max(8, num(($event.target as HTMLInputElement).value, 8)) })" />
          </label>
          <label class="field">
            <span class="field-label">Высота</span>
            <input class="input" type="number" min="8" :value="item.height" @change="patchItem({ height: Math.max(8, num(($event.target as HTMLInputElement).value, 8)) })" />
          </label>
          <label class="field">
            <span class="field-label">Поворот (°)</span>
            <input class="input" type="number" :value="item.rotation" @change="patchItem({ rotation: num(($event.target as HTMLInputElement).value) })" />
          </label>
          <label class="field">
            <span class="field-label">Прозрачность (0–1)</span>
            <input class="input" type="number" min="0" max="1" step="0.05" :value="item.opacity" @change="patchItem({ opacity: Math.min(1, Math.max(0, num(($event.target as HTMLInputElement).value, 1))) })" />
          </label>
          <label class="field">
            <span class="field-label">Слой</span>
            <input class="input" type="number" :value="item.zIndex" @change="patchItem({ zIndex: num(($event.target as HTMLInputElement).value) })" />
          </label>
          <label class="field">
            <span class="field-label">Цвет</span>
            <input class="input color-input" type="color" :value="item.color" @input="patchItem({ color: ($event.target as HTMLInputElement).value }, true)" />
          </label>
        </div>
        <label class="checkbox-field">
          <input type="checkbox" :checked="item.animated" @change="patchItem({ animated: ($event.target as HTMLInputElement).checked })" />
          <span>Анимация (только если уместна)</span>
        </label>
      </div>
    </template>

    <template v-else-if="placement">
      <header class="inspector-header">
        <p class="dialog-eyebrow">Размещение книги</p>
        <h2 class="inspector-title">{{ book?.title ?? 'Книга не найдена' }}</h2>
        <p class="inspector-subtitle">{{ book?.author }}</p>
      </header>
      <div class="inspector-fields">
        <label class="field">
          <span class="field-label">Полка</span>
          <select
            class="input"
            :value="placement.shelfId ?? ''"
            @change="patchPlacement({ shelfId: ($event.target as HTMLSelectElement).value || null })"
          >
            <option value="">Без полки (произвольно)</option>
            <option v-for="s in snapshot.shelves" :key="s.id" :value="s.id">{{ s.name }}</option>
          </select>
        </label>
        <div class="form-grid">
          <label class="field">
            <span class="field-label">X</span>
            <input class="input" type="number" :value="placement.x" @change="patchPlacement({ x: num(($event.target as HTMLInputElement).value) })" />
          </label>
          <label class="field">
            <span class="field-label">Y</span>
            <input class="input" type="number" :value="placement.y" @change="patchPlacement({ y: num(($event.target as HTMLInputElement).value) })" />
          </label>
          <label class="field">
            <span class="field-label">Ширина</span>
            <input class="input" type="number" min="12" :value="placement.width" @change="patchPlacement({ width: Math.max(12, num(($event.target as HTMLInputElement).value, 12)) })" />
          </label>
          <label class="field">
            <span class="field-label">Высота</span>
            <input class="input" type="number" min="20" :value="placement.height" @change="patchPlacement({ height: Math.max(20, num(($event.target as HTMLInputElement).value, 20)) })" />
          </label>
          <label class="field">
            <span class="field-label">Наклон (°)</span>
            <input class="input" type="number" :value="placement.rotation" @change="patchPlacement({ rotation: num(($event.target as HTMLInputElement).value) })" />
          </label>
          <label class="field">
            <span class="field-label">Слой</span>
            <input class="input" type="number" :value="placement.zIndex" @change="patchPlacement({ zIndex: num(($event.target as HTMLInputElement).value) })" />
          </label>
        </div>
        <label class="field">
          <span class="field-label">Способ отображения</span>
          <select class="input" :value="placement.displayMode" @change="patchPlacement({ displayMode: ($event.target as HTMLSelectElement).value as BookDisplayMode })">
            <option value="spine">Корешок</option>
            <option value="cover">Обложка</option>
          </select>
        </label>
        <label class="field">
          <span class="field-label">Положение</span>
          <select class="input" :value="placement.orientation" @change="patchPlacement({ orientation: ($event.target as HTMLSelectElement).value as BookOrientation })">
            <option value="vertical">Вертикально</option>
            <option value="horizontal">Горизонтально / стопка</option>
          </select>
        </label>
        <label class="field">
          <span class="field-label">Порядок в стопке</span>
          <input class="input" type="number" min="0" :value="placement.stackOrder" @change="patchPlacement({ stackOrder: num(($event.target as HTMLInputElement).value) })" />
        </label>
        <p class="inspector-note">
          Расположение книги не меняет её статус чтения, оценку и другие данные библиотеки.
        </p>
      </div>
    </template>

    <template v-else>
      <header class="inspector-header">
        <p class="dialog-eyebrow">Комната</p>
        <h2 class="inspector-title">Фон и параметры</h2>
      </header>
      <div class="inspector-fields">
        <label class="field">
          <span class="field-label">Название комнаты</span>
          <input class="input" :value="snapshot.room.name" @change="bookshelf.updateRoom({ name: ($event.target as HTMLInputElement).value })" />
        </label>
        <div class="form-grid">
          <label class="field">
            <span class="field-label">Ширина</span>
            <input class="input" type="number" min="400" :value="snapshot.room.width" @change="bookshelf.updateRoom({ width: Math.max(400, num(($event.target as HTMLInputElement).value, 400)) })" />
          </label>
          <label class="field">
            <span class="field-label">Высота</span>
            <input class="input" type="number" min="300" :value="snapshot.room.height" @change="bookshelf.updateRoom({ height: Math.max(300, num(($event.target as HTMLInputElement).value, 300)) })" />
          </label>
          <label class="field">
            <span class="field-label">Основной цвет стены</span>
            <input class="input color-input" type="color" :value="snapshot.room.wallColor" @input="bookshelf.updateRoom({ wallColor: ($event.target as HTMLInputElement).value }, true)" />
          </label>
          <label class="field">
            <span class="field-label">Дополнительный цвет</span>
            <input class="input color-input" type="color" :value="snapshot.room.wallAccentColor" @input="bookshelf.updateRoom({ wallAccentColor: ($event.target as HTMLInputElement).value }, true)" />
          </label>
        </div>
        <label class="field">
          <span class="field-label">Обои</span>
          <select class="input" :value="snapshot.room.wallpaper" @change="bookshelf.updateRoom({ wallpaper: ($event.target as HTMLSelectElement).value as typeof snapshot.room.wallpaper })">
            <option value="plain">Однотонные</option>
            <option value="gradient">Градиент</option>
            <option value="stripes">Полосы</option>
            <option value="texture">Текстура</option>
          </select>
        </label>
        <label class="field">
          <span class="field-label">Освещение ({{ snapshot.room.lighting }}%)</span>
          <input type="range" min="0" max="100" :value="snapshot.room.lighting" @input="bookshelf.updateRoom({ lighting: num(($event.target as HTMLInputElement).value) }, true)" />
        </label>
        <label class="field">
          <span class="field-label">Шаг сетки</span>
          <input class="input" type="number" min="4" :value="snapshot.room.gridSize" @change="bookshelf.updateRoom({ gridSize: Math.max(4, num(($event.target as HTMLInputElement).value, 20)) })" />
        </label>
        <label class="checkbox-field">
          <input type="checkbox" :checked="snapshot.room.shadows" @change="bookshelf.updateRoom({ shadows: ($event.target as HTMLInputElement).checked })" />
          <span>Тени и глубина</span>
        </label>
      </div>
    </template>
  </aside>
</template>
