import { defineStore } from 'pinia';
import { createId } from '../../../shared/utils/id';
import {
  bookshelfRepository,
  createPlacement,
  createShelf,
  createShelfItem,
} from '../repositories/bookshelf.repository';
import type {
  DecorKind,
  PlacementInput,
  Room,
  RoomInput,
  RoomSnapshot,
  RoomTemplate,
  Shelf,
  ShelfInput,
  ShelfItem,
  ShelfItemInput,
} from '../types/bookshelf';

export type SelectionRef =
  | { type: 'shelf'; id: string }
  | { type: 'item'; id: string }
  | { type: 'placement'; id: string };

export type AutosaveStatus = 'idle' | 'saving' | 'saved' | 'error';

interface BookshelfState {
  rooms: Room[];
  templates: RoomTemplate[];
  activeRoomId: string | null;
  snapshot: RoomSnapshot | null;
  selection: SelectionRef[];
  zoom: number;
  panX: number;
  panY: number;
  gridSnap: boolean;
  previewMode: boolean;
  autosaveStatus: AutosaveStatus;
  error: string | null;
  past: RoomSnapshot[];
  future: RoomSnapshot[];
}

function cloneSnapshot(snapshot: RoomSnapshot): RoomSnapshot {
  return structuredClone(snapshot);
}

let autosaveTimer: ReturnType<typeof setTimeout> | undefined;
let lastCoalescedAt = 0;

export const useBookshelfStore = defineStore('bookshelf', {
  state: (): BookshelfState => ({
    rooms: [],
    templates: [],
    activeRoomId: null,
    snapshot: null,
    selection: [],
    zoom: 1,
    panX: 0,
    panY: 0,
    gridSnap: true,
    previewMode: false,
    autosaveStatus: 'idle',
    error: null,
    past: [],
    future: [],
  }),

  getters: {
    activeRoom(state): Room | null {
      return state.rooms.find((r) => r.id === state.activeRoomId) ?? null;
    },
    canUndo(state): boolean {
      return state.past.length > 0;
    },
    canRedo(state): boolean {
      return state.future.length > 0;
    },
    selectedShelf(state): Shelf | null {
      const ref = state.selection.find((s) => s.type === 'shelf');
      if (!ref || !state.snapshot) return null;
      return state.snapshot.shelves.find((s) => s.id === ref.id) ?? null;
    },
    selectedItem(state): ShelfItem | null {
      const ref = state.selection.find((s) => s.type === 'item');
      if (!ref || !state.snapshot) return null;
      return state.snapshot.items.find((i) => i.id === ref.id) ?? null;
    },
    selectedPlacement(state) {
      const ref = state.selection.find((s) => s.type === 'placement');
      if (!ref || !state.snapshot) return null;
      return state.snapshot.placements.find((p) => p.id === ref.id) ?? null;
    },
  },

  actions: {
    async loadRooms() {
      this.error = null;
      try {
        const [rooms, templates] = await Promise.all([
          bookshelfRepository.listRooms(),
          bookshelfRepository.listTemplates(),
        ]);
        this.rooms = rooms;
        this.templates = templates;
        if (!this.activeRoomId || !rooms.some((r) => r.id === this.activeRoomId)) {
          await this.selectRoom(rooms[0]?.id ?? null);
        }
      } catch (error) {
        this.error =
          error instanceof Error ? error.message : 'Не удалось загрузить книжные комнаты.';
        console.error('[bookshelf] loadRooms failed', error);
      }
    },

    async flushAutosave() {
      if (autosaveTimer) {
        clearTimeout(autosaveTimer);
        autosaveTimer = undefined;
      }
      if (!this.snapshot || this.autosaveStatus !== 'saving') return;
      const pending = cloneSnapshot(this.snapshot);
      try {
        await bookshelfRepository.saveSnapshot(pending);
        this.autosaveStatus = 'saved';
        this.rooms = this.rooms.map((r) =>
          r.id === pending.room.id ? { ...r, ...pending.room } : r,
        );
      } catch (error) {
        this.autosaveStatus = 'error';
        this.error =
          error instanceof Error ? error.message : 'Не удалось сохранить композицию.';
        console.error('[bookshelf] autosave failed', error);
        throw error;
      }
    },

    async selectRoom(roomId: string | null) {
      // Never discard unsaved composition if the flush fails; surface the error instead.
      if (roomId !== this.activeRoomId) await this.flushAutosave();
      this.activeRoomId = roomId;
      this.selection = [];
      this.past = [];
      this.future = [];
      this.zoom = 1;
      this.panX = 0;
      this.panY = 0;
      this.autosaveStatus = 'idle';
      if (!roomId) {
        this.snapshot = null;
        return;
      }
      this.snapshot = await bookshelfRepository.loadSnapshot(roomId);
    },

    async createRoom(input: Partial<RoomInput> = {}) {
      await this.flushAutosave();
      const room = await bookshelfRepository.createRoom({
        name: input.name ?? 'Новая комната',
        width: input.width ?? 1000,
        height: input.height ?? 620,
        wallColor: input.wallColor ?? '#f3e9dd',
        wallAccentColor: input.wallAccentColor ?? '#e6d5c2',
        wallpaper: input.wallpaper ?? 'gradient',
        lighting: input.lighting ?? 70,
        shadows: input.shadows ?? true,
        gridSize: input.gridSize ?? 20,
        sortOrder: this.rooms.reduce((max, r) => Math.max(max, r.sortOrder), -1) + 1,
      });
      this.rooms = [...this.rooms, room];
      await this.selectRoom(room.id);
      return room;
    },

    async deleteRoom(id: string) {
      if (this.activeRoomId === id) {
        if (autosaveTimer) {
          clearTimeout(autosaveTimer);
          autosaveTimer = undefined;
        }
        this.autosaveStatus = 'idle';
        this.snapshot = null;
      }
      await bookshelfRepository.softDeleteRoom(id);
      this.rooms = this.rooms.filter((r) => r.id !== id);
      if (this.activeRoomId === id) {
        await this.selectRoom(this.rooms[0]?.id ?? null);
      }
    },

    /** Coalesces continuous slider/color changes into a single undo step. */
    snapshotBeforeChange(coalesce = false) {
      if (!this.snapshot) return;
      const now = Date.now();
      if (coalesce && now - lastCoalescedAt < 800) {
        lastCoalescedAt = now;
        return;
      }
      lastCoalescedAt = coalesce ? now : 0;
      this.past = [...this.past.slice(-39), cloneSnapshot(this.snapshot)];
      this.future = [];
    },

    scheduleAutosave() {
      if (!this.snapshot) return;
      const currentRoomId = this.snapshot.room.id;
      this.autosaveStatus = 'saving';
      if (autosaveTimer) clearTimeout(autosaveTimer);
      autosaveTimer = setTimeout(async () => {
        if (!this.snapshot || this.snapshot.room.id !== currentRoomId) return;
        const pending = cloneSnapshot(this.snapshot);
        try {
          await bookshelfRepository.saveSnapshot(pending);
          if (!this.snapshot || this.snapshot.room.id !== currentRoomId) return;
          this.autosaveStatus = 'saved';
          this.rooms = this.rooms.map((r) =>
            r.id === currentRoomId ? { ...r, ...pending.room } : r,
          );
        } catch (error) {
          this.autosaveStatus = 'error';
          this.error =
            error instanceof Error ? error.message : 'Не удалось сохранить композицию.';
          console.error('[bookshelf] autosave failed', error);
        }
      }, 500);
    },

    commit() {
      this.scheduleAutosave();
    },

    undo() {
      if (!this.snapshot || this.past.length === 0) return;
      const previous = this.past[this.past.length - 1];
      this.past = this.past.slice(0, -1);
      this.future = [cloneSnapshot(this.snapshot), ...this.future.slice(0, 39)];
      this.snapshot = previous;
      this.selection = [];
      this.commit();
    },

    redo() {
      if (!this.snapshot || this.future.length === 0) return;
      const next = this.future[0];
      this.future = this.future.slice(1);
      this.past = [...this.past.slice(-39), cloneSnapshot(this.snapshot)];
      this.snapshot = next;
      this.selection = [];
      this.commit();
    },

    beginInteraction() {
      this.snapshotBeforeChange();
    },

    setElementPosition(ref: SelectionRef, x: number, y: number, shelfId?: string | null) {
      if (!this.snapshot) return;
      if (ref.type === 'shelf') {
        const shelf = this.snapshot.shelves.find((s) => s.id === ref.id);
        if (shelf) {
          shelf.x = x;
          shelf.y = y;
        }
      } else if (ref.type === 'item') {
        const item = this.snapshot.items.find((i) => i.id === ref.id);
        if (item) {
          item.x = x;
          item.y = y;
          if (shelfId !== undefined) item.shelfId = shelfId;
        }
      } else {
        const placement = this.snapshot.placements.find((p) => p.id === ref.id);
        if (placement) {
          placement.x = x;
          placement.y = y;
          if (shelfId !== undefined) placement.shelfId = shelfId;
        }
      }
    },

    moveSelectionBy(dx: number, dy: number) {
      if (!this.snapshot || this.selection.length === 0) return;
      this.snapshotBeforeChange();
      for (const ref of this.selection) {
        const el =
          ref.type === 'shelf'
            ? this.snapshot.shelves.find((s) => s.id === ref.id)
            : ref.type === 'item'
              ? this.snapshot.items.find((i) => i.id === ref.id)
              : this.snapshot.placements.find((p) => p.id === ref.id);
        if (el) {
          el.x = this.snap(el.x + dx);
          el.y = this.snap(el.y + dy);
        }
      }
      this.commit();
    },

    updateRoom(patch: Partial<RoomInput>, coalesce = false) {
      if (!this.snapshot) return;
      this.snapshotBeforeChange(coalesce);
      this.snapshot.room = { ...this.snapshot.room, ...patch };
      this.commit();
    },

    addShelf(input: Partial<ShelfInput> = {}) {
      if (!this.snapshot) return null;
      this.snapshotBeforeChange();
      const nextOrder = this.snapshot.shelves.reduce((max, s) => Math.max(max, s.sortOrder), -1) + 1;
      const shelf = createShelf(this.snapshot.room.id, {
        ...input,
        sortOrder: nextOrder,
        zIndex: 2 + this.snapshot.shelves.length,
      });
      this.snapshot.shelves = [...this.snapshot.shelves, shelf];
      this.selection = [{ type: 'shelf', id: shelf.id }];
      this.commit();
      return shelf;
    },

    updateShelf(id: string, patch: Partial<ShelfInput>, coalesce = false) {
      if (!this.snapshot) return;
      const shelf = this.snapshot.shelves.find((s) => s.id === id);
      if (!shelf) return;
      this.snapshotBeforeChange(coalesce);
      Object.assign(shelf, patch);
      this.commit();
    },

    removeSelection() {
      if (!this.snapshot || this.selection.length === 0) return;
      this.snapshotBeforeChange();
      const shelfIds = new Set(this.selection.filter((s) => s.type === 'shelf').map((s) => s.id));
      const itemIds = new Set(this.selection.filter((s) => s.type === 'item').map((s) => s.id));
      const placementIds = new Set(
        this.selection.filter((s) => s.type === 'placement').map((s) => s.id),
      );

      this.snapshot.shelves = this.snapshot.shelves.filter((s) => !shelfIds.has(s.id));
      this.snapshot.items = this.snapshot.items.filter(
        (i) => !itemIds.has(i.id) && !(i.shelfId && shelfIds.has(i.shelfId)),
      );
      this.snapshot.placements = this.snapshot.placements.filter(
        (p) =>
          !placementIds.has(p.id) && !(p.shelfId && shelfIds.has(p.shelfId)),
      );
      this.selection = [];
      this.commit();
    },

    duplicateSelection() {
      if (!this.snapshot || this.selection.length === 0) return;
      this.snapshotBeforeChange();
      const newSelection: SelectionRef[] = [];
      const shelfCopies = new Map<string, Shelf>();
      const coveredItemIds = new Set<string>();
      const coveredPlacementIds = new Set<string>();

      let nextShelfOrder =
        this.snapshot.shelves.reduce((max, s) => Math.max(max, s.sortOrder), -1) + 1;

      for (const ref of this.selection) {
        if (ref.type !== 'shelf') continue;
        const shelf = this.snapshot.shelves.find((s) => s.id === ref.id);
        if (!shelf) continue;
        const copy = createShelf(shelf.roomId, {
          ...shelf,
          name: `${shelf.name} (копия)`,
          x: shelf.x + 30,
          y: shelf.y + 30,
          sortOrder: nextShelfOrder++,
        });
        shelfCopies.set(shelf.id, copy);
        this.snapshot.shelves = [...this.snapshot.shelves, copy];
        newSelection.push({ type: 'shelf', id: copy.id });
      }

      // When duplicating a shelf, also duplicate its decor and book placements (links to the same bookId).
      if (shelfCopies.size > 0) {
        const originalItems = [...this.snapshot.items];
        const originalPlacements = [...this.snapshot.placements];
        for (const item of originalItems) {
          const shelfCopy = item.shelfId ? shelfCopies.get(item.shelfId) : undefined;
          if (!shelfCopy) continue;
          coveredItemIds.add(item.id);
          const copy = createShelfItem(item.roomId, {
            ...item,
            shelfId: shelfCopy.id,
            x: item.x + 30,
            y: item.y + 30,
          });
          this.snapshot.items = [...this.snapshot.items, copy];
        }
        for (const placement of originalPlacements) {
          const shelfCopy = placement.shelfId ? shelfCopies.get(placement.shelfId) : undefined;
          if (!shelfCopy) continue;
          coveredPlacementIds.add(placement.id);
          const copy = createPlacement(placement.roomId, {
            ...placement,
            shelfId: shelfCopy.id,
            x: placement.x + 30,
            y: placement.y + 30,
          });
          this.snapshot.placements = [...this.snapshot.placements, copy];
        }
      }

      for (const ref of this.selection) {
        if (ref.type === 'shelf') continue;
        if (ref.type === 'item') {
          if (coveredItemIds.has(ref.id)) continue;
          const item = this.snapshot.items.find((i) => i.id === ref.id);
          if (!item) continue;
          const copy = createShelfItem(item.roomId, {
            ...item,
            x: item.x + 20,
            y: item.y + 20,
          });
          this.snapshot.items = [...this.snapshot.items, copy];
          newSelection.push({ type: 'item', id: copy.id });
        } else {
          if (coveredPlacementIds.has(ref.id)) continue;
          const placement = this.snapshot.placements.find((p) => p.id === ref.id);
          if (!placement) continue;
          const copy = createPlacement(placement.roomId, {
            ...placement,
            x: placement.x + 20,
            y: placement.y + 20,
          });
          this.snapshot.placements = [...this.snapshot.placements, copy];
          newSelection.push({ type: 'placement', id: copy.id });
        }
      }

      this.selection = newSelection;
      this.commit();
    },

    addDecor(kind: DecorKind, input: Partial<ShelfItemInput> = {}) {
      if (!this.snapshot) return null;
      this.snapshotBeforeChange();
      const defaults: Record<DecorKind, { label: string; color: string; width: number; height: number }> = {
        plant: { label: 'Растение', color: '#6f9a6a', width: 56, height: 86 },
        flower: { label: 'Цветы', color: '#d98a9b', width: 50, height: 72 },
        candle: { label: 'Свеча', color: '#e8d5ac', width: 28, height: 56 },
        frame: { label: 'Рамка', color: '#a07a58', width: 72, height: 88 },
        figurine: { label: 'Фигурка', color: '#c6a37d', width: 44, height: 72 },
        bookmark: { label: 'Закладка', color: '#b96f6f', width: 22, height: 60 },
        garland: { label: 'Гирлянда', color: '#8fa46b', width: 180, height: 30 },
        toy: { label: 'Игрушка', color: '#d8a26e', width: 54, height: 54 },
        stand: { label: 'Подставка', color: '#9e7d5e', width: 70, height: 26 },
        clock: { label: 'Часы', color: '#8c6b52', width: 56, height: 56 },
        lamp: { label: 'Лампа', color: '#e8c98d', width: 62, height: 100 },
        image: { label: 'Изображение', color: '#c8b8a6', width: 90, height: 90 },
        sticker: { label: 'Стикер', color: '#e6b98a', width: 50, height: 50 },
        text: { label: 'Надпись', color: '#5a4638', width: 140, height: 36 },
      };
      const preset = defaults[kind];
      const item = createShelfItem(this.snapshot.room.id, {
        kind,
        label: input.label ?? preset.label,
        color: input.color ?? preset.color,
        width: input.width ?? preset.width,
        height: input.height ?? preset.height,
        x: input.x ?? 120,
        y: input.y ?? 120,
        zIndex: 10 + this.snapshot.items.length,
        ...input,
      });
      this.snapshot.items = [...this.snapshot.items, item];
      this.selection = [{ type: 'item', id: item.id }];
      this.commit();
      return item;
    },

    updateItem(id: string, patch: Partial<ShelfItemInput>, coalesce = false) {
      if (!this.snapshot) return;
      const item = this.snapshot.items.find((i) => i.id === id);
      if (!item) return;
      this.snapshotBeforeChange(coalesce);
      Object.assign(item, patch);
      this.commit();
    },

    addBook(bookId: string, shelfId: string | null, x: number, y: number) {
      if (!this.snapshot) return null;
      this.snapshotBeforeChange();
      const placement = createPlacement(this.snapshot.room.id, {
        bookId,
        shelfId,
        x,
        y,
        width: 34,
        height: 110,
        rotation: 0,
        displayMode: 'spine',
        orientation: 'vertical',
        stackOrder:
          this.snapshot.placements
            .filter((p) => p.shelfId === shelfId)
            .reduce((max, p) => Math.max(max, p.stackOrder), -1) + 1,
        zIndex: 6 + this.snapshot.placements.length,
      });
      this.snapshot.placements = [...this.snapshot.placements, placement];
      this.selection = [{ type: 'placement', id: placement.id }];
      this.commit();
      return placement;
    },

    updatePlacement(id: string, patch: Partial<PlacementInput>, coalesce = false) {
      if (!this.snapshot) return;
      const placement = this.snapshot.placements.find((p) => p.id === id);
      if (!placement) return;
      this.snapshotBeforeChange(coalesce);
      Object.assign(placement, patch);
      this.commit();
    },

    async saveTemplate(name: string, description?: string) {
      if (!this.snapshot) return null;
      const template = await bookshelfRepository.saveTemplate(name, this.snapshot, description);
      this.templates = [...this.templates, template].sort((a, b) => a.name.localeCompare(b.name, 'ru'));
      return template;
    },

    async deleteTemplate(id: string) {
      await bookshelfRepository.deleteTemplate(id);
      this.templates = this.templates.filter((t) => t.id !== id);
    },

    async applyTemplate(templateId: string) {
      const template = this.templates.find((t) => t.id === templateId);
      if (!template || !this.activeRoomId) return;
      this.snapshotBeforeChange();
      const roomId = this.activeRoomId;
      const room = this.snapshot?.room;
      if (!room) return;
      const shelves = template.snapshot.shelves.map((s) => ({ ...s, id: createId(), roomId }));
      const shelfIdMap = new Map(
        template.snapshot.shelves.map((old, index) => [old.id, shelves[index].id]),
      );
      this.snapshot = {
        room: {
          ...room,
          width: template.snapshot.room.width,
          height: template.snapshot.room.height,
          wallColor: template.snapshot.room.wallColor,
          wallAccentColor: template.snapshot.room.wallAccentColor,
          wallpaper: template.snapshot.room.wallpaper,
          lighting: template.snapshot.room.lighting,
          shadows: template.snapshot.room.shadows,
          gridSize: template.snapshot.room.gridSize,
        },
        shelves,
        items: template.snapshot.items.map((i) => ({
          ...i,
          id: createId(),
          roomId,
          shelfId: (i.shelfId ? shelfIdMap.get(i.shelfId) : undefined) ?? null,
        })),
        placements: [],
      };
      this.selection = [];
      this.commit();
    },

    select(ref: SelectionRef | null, additive = false) {
      if (!ref) {
        this.selection = [];
        return;
      }
      if (additive) {
        const exists = this.selection.some((s) => s.type === ref.type && s.id === ref.id);
        this.selection = exists
          ? this.selection.filter((s) => !(s.type === ref.type && s.id === ref.id))
          : [...this.selection, ref];
      } else {
        this.selection = [ref];
      }
    },

    snap(value: number): number {
      if (!this.gridSnap || !this.snapshot) return Math.round(value);
      const grid = Math.max(4, this.snapshot.room.gridSize);
      return Math.round(value / grid) * grid;
    },

    setZoom(zoom: number) {
      this.zoom = Math.min(2.5, Math.max(0.4, Math.round(zoom * 100) / 100));
    },

    pan(dx: number, dy: number) {
      this.panX += dx;
      this.panY += dy;
    },

    resetView() {
      this.zoom = 1;
      this.panX = 0;
      this.panY = 0;
    },

    toggleGridSnap() {
      this.gridSnap = !this.gridSnap;
    },

    togglePreview() {
      this.previewMode = !this.previewMode;
      this.selection = [];
    },
  },
});
