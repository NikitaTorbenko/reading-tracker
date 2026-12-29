<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useBookshelfStore, type SelectionRef } from '../stores/bookshelf.store';
import { useLibraryStore } from '../../library/stores/library.store';
import { useObjectUrl } from '../../../shared/composables/useObjectUrl';
import type { Placement, Shelf, ShelfItem } from '../types/bookshelf';

const bookshelf = useBookshelfStore();
const library = useLibraryStore();
const { getUrl } = useObjectUrl();

const viewportRef = ref<HTMLElement | null>(null);
const roomRef = ref<HTMLElement | null>(null);
const dragOverShelfId = ref<string | null>(null);
const isRoomDragOver = ref(false);

const snapshot = computed(() => bookshelf.snapshot);

const roomStyle = computed(() => {
  const room = snapshot.value?.room;
  if (!room) return {};
  let background = room.wallColor;
  if (room.wallpaper === 'gradient') {
    background = `linear-gradient(180deg, ${room.wallColor} 0%, ${room.wallAccentColor} 100%)`;
  } else if (room.wallpaper === 'stripes') {
    background = `repeating-linear-gradient(90deg, ${room.wallColor} 0px, ${room.wallColor} 46px, ${room.wallAccentColor} 46px, ${room.wallAccentColor} 48px)`;
  } else if (room.wallpaper === 'texture') {
    background = `radial-gradient(rgba(90, 65, 40, 0.07) 1px, transparent 1px), linear-gradient(180deg, ${room.wallColor} 0%, ${room.wallAccentColor} 100%)`;
  }
  return {
    width: `${room.width}px`,
    height: `${room.height}px`,
    background,
    boxShadow: room.shadows ? 'inset 0 -40px 80px rgba(50, 35, 20, 0.14)' : 'none',
    filter: `brightness(${0.75 + room.lighting / 200})`,
  };
});

const gridStyle = computed(() => {
  const room = snapshot.value?.room;
  if (!room || !bookshelf.gridSnap) return {};
  return {
    backgroundImage:
      'linear-gradient(to right, rgba(120, 95, 70, 0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(120, 95, 70, 0.12) 1px, transparent 1px)',
    backgroundSize: `${room.gridSize}px ${room.gridSize}px`,
  };
});

const stageStyle = computed(() => ({
  transform: `translate(${bookshelf.panX}px, ${bookshelf.panY}px) scale(${bookshelf.zoom})`,
}));

function isSelected(ref: SelectionRef): boolean {
  return bookshelf.selection.some((s) => s.type === ref.type && s.id === ref.id);
}

const sortedPlacements = computed(() =>
  [...(snapshot.value?.placements ?? [])].sort(
    (a, b) => a.stackOrder - b.stackOrder || a.zIndex - b.zIndex,
  ),
);

function shelfStyle(shelf: Shelf) {
  const thickness = Math.max(1, shelf.thickness);
  const depth = Math.max(0, shelf.depth);
  const gap = Math.max(0, shelf.gap);
  const background =
    shelf.material === 'glass'
      ? `linear-gradient(180deg, rgba(255,255,255,0.6), ${shelf.color})`
      : shelf.material === 'metal'
        ? `linear-gradient(180deg, color-mix(in srgb, ${shelf.color} 65%, white), ${shelf.color})`
        : shelf.material === 'stone'
          ? `radial-gradient(rgba(0,0,0,0.08) 1px, transparent 1px), linear-gradient(180deg, color-mix(in srgb, ${shelf.color} 85%, white), ${shelf.color})`
          : `repeating-linear-gradient(0deg, transparent 0 ${Math.max(4, gap || 8)}px, rgba(60, 40, 20, 0.05) ${Math.max(4, gap || 8)}px ${Math.max(5, gap || 8) + 1}px), ${shelf.color}`;

  return {
    left: `${shelf.x}px`,
    top: `${shelf.y}px`,
    width: `${shelf.width}px`,
    height: `${shelf.height}px`,
    zIndex: String(shelf.zIndex),
    background,
    backgroundSize: shelf.material === 'stone' ? '12px 12px, auto' : 'auto',
    borderBottomWidth:
      shelf.orientation === 'vertical' ? undefined : `${Math.min(thickness, 24)}px`,
    borderRightWidth:
      shelf.orientation === 'vertical' ? `${Math.min(thickness, 24)}px` : undefined,
    boxShadow: `0 ${Math.round(2 + depth / 8)}px ${Math.round(4 + depth / 3)}px rgba(50, 35, 20, ${depth > 0 ? 0.24 : 0.12})`,
    borderRadius:
      shelf.shape === 'curved'
        ? '14px 14px 4px 4px'
        : shelf.shape === 'corner'
          ? '0 0 0 24px'
          : shelf.edgeBevel
            ? '4px'
            : '0',
    transform: shelf.shape === 'asymmetric' ? 'skewX(-4deg)' : undefined,
  };
}

function itemStyle(item: ShelfItem) {
  return {
    left: `${item.x}px`,
    top: `${item.y}px`,
    width: `${item.width}px`,
    height: `${item.height}px`,
    transform: `rotate(${item.rotation}deg)`,
    opacity: String(item.opacity),
    zIndex: String(item.zIndex),
    color: item.color,
  };
}

function placementStyle(placement: Placement) {
  return {
    left: `${placement.x}px`,
    top: `${placement.y}px`,
    width: `${placement.width}px`,
    height: `${placement.height}px`,
    transform: `rotate(${placement.rotation}deg)`,
    zIndex: String(placement.zIndex),
  };
}

function bookById(bookId: string) {
  return library.getBookById(bookId);
}

function spineColor(title: string): string {
  let hash = 0;
  for (let i = 0; i < title.length; i += 1) {
    hash = (hash * 31 + title.charCodeAt(i)) % 360;
  }
  return `hsl(${hash}, 32%, 48%)`;
}

function coverSrc(placement: Placement): string | null {
  const book = bookById(placement.bookId);
  if (!book) return null;
  return getUrl(book.coverBlob) ?? book.coverDataUrl ?? null;
}

function itemGlyph(kind: ShelfItem['kind']): string {
  const glyphs: Record<ShelfItem['kind'], string> = {
    plant: '🪴',
    flower: '💐',
    candle: '🕯️',
    frame: '🖼️',
    figurine: '🏺',
    bookmark: '🔖',
    garland: '✨',
    toy: '🧸',
    stand: '📚',
    clock: '🕰️',
    lamp: '💡',
    image: '🖼️',
    sticker: '⭐',
    text: '✍️',
  };
  return glyphs[kind];
}

function canvasCoords(event: DragEvent | PointerEvent): { x: number; y: number } {
  const rect = roomRef.value!.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) / bookshelf.zoom,
    y: (event.clientY - rect.top) / bookshelf.zoom,
  };
}

function readPaletteDrag(event: DragEvent): { type: 'book' | 'decor'; id?: string; kind?: ShelfItem['kind'] } | null {
  const raw = event.dataTransfer?.getData('application/x-reading-tracker-palette');
  if (!raw) return null;
  try {
    return JSON.parse(raw) as { type: 'book' | 'decor'; id?: string; kind?: ShelfItem['kind'] };
  } catch {
    return null;
  }
}

function onRoomDragOver(event: DragEvent) {
  if (!event.dataTransfer?.types.includes('application/x-reading-tracker-palette')) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'copy';
  isRoomDragOver.value = true;
}

function onRoomDragLeave() {
  isRoomDragOver.value = false;
  dragOverShelfId.value = null;
}

function onRoomDrop(event: DragEvent) {
  event.preventDefault();
  isRoomDragOver.value = false;
  dragOverShelfId.value = null;
  const palette = readPaletteDrag(event);
  if (!palette || !roomRef.value) return;
  const { x, y } = canvasCoords(event);
  const sx = bookshelf.snap(x);
  const sy = bookshelf.snap(y);

  if (palette.type === 'book' && palette.id) {
    bookshelf.addBook(palette.id, null, sx, sy);
  } else if (palette.type === 'decor' && palette.kind) {
    bookshelf.addDecor(palette.kind, { x: sx, y: sy });
  }
}

function onShelfDragOver(event: DragEvent, shelfId: string) {
  if (!event.dataTransfer?.types.includes('application/x-reading-tracker-palette')) return;
  event.preventDefault();
  event.stopPropagation();
  event.dataTransfer.dropEffect = 'copy';
  dragOverShelfId.value = shelfId;
}

function onShelfDrop(event: DragEvent, shelf: Shelf) {
  event.preventDefault();
  event.stopPropagation();
  dragOverShelfId.value = null;
  const palette = readPaletteDrag(event);
  if (!palette || !roomRef.value) return;
  const { x, y } = canvasCoords(event);
  const sx = bookshelf.snap(x);
  const sy = bookshelf.snap(y - 90);

  if (palette.type === 'book' && palette.id) {
    bookshelf.addBook(palette.id, shelf.id, sx, sy);
  } else if (palette.type === 'decor' && palette.kind) {
    bookshelf.addDecor(palette.kind, { x: sx, y: sy - 40, shelfId: shelf.id });
  }
}

function startElementDrag(event: PointerEvent, ref: SelectionRef) {
  if (event.button !== 0 || bookshelf.previewMode || !snapshot.value) return;
  event.stopPropagation();
  bookshelf.select(ref, event.ctrlKey || event.metaKey);
  if (!isSelected(ref)) return;

  const element =
    ref.type === 'shelf'
      ? snapshot.value.shelves.find((s) => s.id === ref.id)
      : ref.type === 'item'
        ? snapshot.value.items.find((i) => i.id === ref.id)
        : snapshot.value.placements.find((p) => p.id === ref.id);
  if (!element) return;

  const startClientX = event.clientX;
  const startClientY = event.clientY;
  const startX = element.x;
  const startY = element.y;
  let moved = false;

  const target = event.currentTarget as HTMLElement;
  target.setPointerCapture(event.pointerId);

  const onMove = (moveEvent: PointerEvent) => {
    const dx = (moveEvent.clientX - startClientX) / bookshelf.zoom;
    const dy = (moveEvent.clientY - startClientY) / bookshelf.zoom;
    if (!moved && Math.abs(dx) < 3 && Math.abs(dy) < 3) return;
    if (!moved) {
      bookshelf.beginInteraction();
      moved = true;
    }
    const newX = bookshelf.snap(startX + dx);
    const newY = bookshelf.snap(startY + dy);
    let newShelfId: string | null | undefined;
    if (ref.type !== 'shelf') {
      const under = document.elementFromPoint(moveEvent.clientX, moveEvent.clientY);
      const shelfEl = under?.closest('[data-shelf-id]') as HTMLElement | null;
      newShelfId = shelfEl?.dataset.shelfId ?? null;
    }
    bookshelf.setElementPosition(ref, newX, newY, newShelfId);
  };

  const onUp = () => {
    target.removeEventListener('pointermove', onMove);
    target.removeEventListener('pointerup', onUp);
    target.removeEventListener('pointercancel', onUp);
    if (moved) bookshelf.commit();
  };

  target.addEventListener('pointermove', onMove);
  target.addEventListener('pointerup', onUp);
  target.addEventListener('pointercancel', onUp);
}

function startPan(event: PointerEvent) {
  if (event.button === 1 || event.altKey || (!bookshelf.previewMode && event.target === viewportRef.value)) {
    event.preventDefault();
    const startX = event.clientX;
    const startY = event.clientY;
    const origX = bookshelf.panX;
    const origY = bookshelf.panY;
    const target = viewportRef.value!;
    target.setPointerCapture(event.pointerId);

    const onMove = (e: PointerEvent) => {
      bookshelf.panX = origX + (e.clientX - startX);
      bookshelf.panY = origY + (e.clientY - startY);
    };
    const onUp = () => {
      target.removeEventListener('pointermove', onMove);
      target.removeEventListener('pointerup', onUp);
      target.removeEventListener('pointercancel', onUp);
    };
    target.addEventListener('pointermove', onMove);
    target.addEventListener('pointerup', onUp);
    target.addEventListener('pointercancel', onUp);
  }
}

function onWheel(event: WheelEvent) {
  if (!event.ctrlKey && !event.metaKey) return;
  event.preventDefault();
  bookshelf.setZoom(bookshelf.zoom + (event.deltaY < 0 ? 0.1 : -0.1));
}

function elementLabel(ref: SelectionRef): string {
  if (!snapshot.value) return '';
  if (ref.type === 'shelf') {
    return `Полка: ${snapshot.value.shelves.find((s) => s.id === ref.id)?.name ?? 'без названия'}`;
  }
  if (ref.type === 'item') {
    const item = snapshot.value.items.find((i) => i.id === ref.id);
    return `Декор: ${item?.label ?? item?.kind ?? 'элемент'}`;
  }
  const placement = snapshot.value.placements.find((p) => p.id === ref.id);
  return `Книга: ${bookById(placement?.bookId ?? '')?.title ?? 'не найдена'}`;
}

function selectOnKey(event: KeyboardEvent, ref: SelectionRef) {
  if (bookshelf.previewMode) return;
  event.preventDefault();
  bookshelf.select(ref, event.ctrlKey || event.metaKey);
}

function onKeyDown(event: KeyboardEvent) {
  if (bookshelf.previewMode) return;
  // Keyboard shortcuts must never act behind an open modal dialog.
  if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
  const targetEl = event.target as HTMLElement | null;
  const tag = targetEl?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || targetEl?.isContentEditable) return;
  // Editor shortcuts act only when focus is inside the canvas or on the page body,
  // never when navigating toolbar buttons, links or inspector controls.
  const inCanvasOrBody = targetEl === document.body || Boolean(viewportRef.value?.contains(targetEl));
  if (!inCanvasOrBody) return;

  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
    event.preventDefault();
    if (event.shiftKey) bookshelf.redo();
    else bookshelf.undo();
  } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'd') {
    event.preventDefault();
    bookshelf.duplicateSelection();
  } else if (event.key === 'Delete' || event.key === 'Backspace') {
    event.preventDefault();
    bookshelf.removeSelection();
  } else if (event.key === 'Escape') {
    bookshelf.select(null);
  } else if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
    event.preventDefault();
    const step = bookshelf.snapshot?.room.gridSize ?? 20;
    const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
    const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
    bookshelf.moveSelectionBy(dx, dy);
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKeyDown);
});
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeyDown);
});
</script>

<template>
  <div
    ref="viewportRef"
    class="canvas-viewport"
    :class="{ 'drag-over': isRoomDragOver }"
    @pointerdown="startPan"
    @wheel="onWheel"
    @dragover="onRoomDragOver"
    @dragleave="onRoomDragLeave"
    @drop="onRoomDrop"
    @click.self="bookshelf.select(null)"
  >
    <div v-if="!snapshot" class="canvas-empty">
      <p>Выберите комнату или создайте новую, чтобы начать расставлять полки.</p>
    </div>

    <div v-else class="canvas-stage" :style="stageStyle">
      <div
        ref="roomRef"
        class="room-canvas"
        :style="roomStyle"
        @click.self="bookshelf.select(null)"
      >
        <div class="room-grid-overlay" :style="gridStyle"></div>

        <div
          v-for="shelf in snapshot.shelves"
          :key="shelf.id"
          :data-shelf-id="shelf.id"
          class="canvas-shelf"
          :class="{
            selected: isSelected({ type: 'shelf', id: shelf.id }),
            'drop-target': dragOverShelfId === shelf.id,
            'with-supports': shelf.supports,
            vertical: shelf.orientation === 'vertical',
          }"
          :style="shelfStyle(shelf)"
          :tabindex="bookshelf.previewMode ? -1 : 0"
          :role="bookshelf.previewMode ? undefined : 'button'"
          :aria-label="elementLabel({ type: 'shelf', id: shelf.id })"
          :aria-pressed="bookshelf.previewMode ? undefined : isSelected({ type: 'shelf', id: shelf.id })"
          @pointerdown="startElementDrag($event, { type: 'shelf', id: shelf.id })"
          @dragover="onShelfDragOver($event, shelf.id)"
          @drop="onShelfDrop($event, shelf)"
          @click.stop="bookshelf.select({ type: 'shelf', id: shelf.id }, $event.ctrlKey || $event.metaKey)"
          @keydown.enter="selectOnKey($event, { type: 'shelf', id: shelf.id })"
          @keydown.space="selectOnKey($event, { type: 'shelf', id: shelf.id })"
        >
          <span class="shelf-name">{{ shelf.name }}</span>
          <span v-if="shelf.supports" class="shelf-support shelf-support-left"></span>
          <span v-if="shelf.supports" class="shelf-support shelf-support-right"></span>
        </div>

        <div
          v-for="item in snapshot.items"
          :key="item.id"
          class="canvas-decor"
          :class="{
            selected: isSelected({ type: 'item', id: item.id }),
            animated: item.animated,
          }"
          :style="itemStyle(item)"
          :draggable="false"
          :tabindex="bookshelf.previewMode ? -1 : 0"
          :role="bookshelf.previewMode ? undefined : 'button'"
          :aria-label="elementLabel({ type: 'item', id: item.id })"
          :aria-pressed="bookshelf.previewMode ? undefined : isSelected({ type: 'item', id: item.id })"
          @pointerdown="startElementDrag($event, { type: 'item', id: item.id })"
          @click.stop="bookshelf.select({ type: 'item', id: item.id }, $event.ctrlKey || $event.metaKey)"
          @keydown.enter="selectOnKey($event, { type: 'item', id: item.id })"
          @keydown.space="selectOnKey($event, { type: 'item', id: item.id })"
        >
          <img
            v-if="item.kind === 'image' && getUrl(item.imageBlob)"
            :src="getUrl(item.imageBlob)!"
            :alt="item.label ?? 'Изображение'"
          />
          <span v-else-if="item.kind === 'text'" class="decor-text">{{ item.label }}</span>
          <span v-else class="decor-glyph">{{ itemGlyph(item.kind) }}</span>
        </div>

        <div
          v-for="placement in sortedPlacements"
          :key="placement.id"
          class="canvas-book"
          :class="{
            selected: isSelected({ type: 'placement', id: placement.id }),
            cover: placement.displayMode === 'cover',
            horizontal: placement.orientation === 'horizontal',
          }"
          :style="placementStyle(placement)"
          :tabindex="bookshelf.previewMode ? -1 : 0"
          :role="bookshelf.previewMode ? undefined : 'button'"
          :aria-label="elementLabel({ type: 'placement', id: placement.id })"
          :aria-pressed="bookshelf.previewMode ? undefined : isSelected({ type: 'placement', id: placement.id })"
          @pointerdown="startElementDrag($event, { type: 'placement', id: placement.id })"
          @click.stop="bookshelf.select({ type: 'placement', id: placement.id }, $event.ctrlKey || $event.metaKey)"
          @keydown.enter="selectOnKey($event, { type: 'placement', id: placement.id })"
          @keydown.space="selectOnKey($event, { type: 'placement', id: placement.id })"
        >
          <template v-if="placement.displayMode === 'cover' && coverSrc(placement)">
            <img :src="coverSrc(placement)!" :alt="bookById(placement.bookId)?.title ?? 'Книга'" loading="lazy" />
          </template>
          <template v-else>
            <div
              class="book-spine"
              :style="{ background: spineColor(bookById(placement.bookId)?.title ?? '') }"
              :title="bookById(placement.bookId)?.title ?? 'Книга не найдена'"
            >
              <span>{{ bookById(placement.bookId)?.title ?? 'Книга' }}</span>
            </div>
          </template>
        </div>
      </div>
    </div>
  </div>
</template>
