import { db } from '../../database/db';
import { createId } from '../../../shared/utils/id';
import type {
  Placement,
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

function nowIso(): string {
  return new Date().toISOString();
}

export const bookshelfRepository = {
  async listRooms(): Promise<Room[]> {
    const rows = await db.rooms.orderBy('sortOrder').toArray();
    return rows.filter((row) => !row.deletedAt);
  },

  async loadSnapshot(roomId: string): Promise<RoomSnapshot | null> {
    const room = await db.rooms.get(roomId);
    if (!room || room.deletedAt) return null;

    const [shelves, items, placements] = await Promise.all([
      db.shelves.where('roomId').equals(roomId).toArray(),
      db.shelfItems.where('roomId').equals(roomId).toArray(),
      db.placements.where('roomId').equals(roomId).toArray(),
    ]);

    return {
      room,
      shelves: shelves.filter((r) => !r.deletedAt),
      items: items.filter((r) => !r.deletedAt),
      placements: placements.filter((r) => !r.deletedAt),
    };
  },

  async createRoom(input: RoomInput): Promise<Room> {
    const ts = nowIso();
    const row: Room = { ...input, id: createId(), createdAt: ts, updatedAt: ts, deletedAt: null };
    await db.rooms.add(row);
    return row;
  },

  async updateRoom(id: string, patch: Partial<RoomInput>): Promise<Room | undefined> {
    const existing = await db.rooms.get(id);
    if (!existing || existing.deletedAt) return undefined;
    const updated: Room = {
      ...existing,
      ...patch,
      id: existing.id,
      createdAt: existing.createdAt,
      updatedAt: nowIso(),
      deletedAt: existing.deletedAt ?? null,
    };
    await db.rooms.put(updated);
    return updated;
  },

  async softDeleteRoom(id: string): Promise<void> {
    const ts = nowIso();
    await db.transaction('rw', [db.rooms, db.shelves, db.shelfItems, db.placements], async () => {
      const room = await db.rooms.get(id);
      if (!room || room.deletedAt) return;
      await db.rooms.put({ ...room, deletedAt: ts, updatedAt: ts });
      const [shelves, items, placements] = await Promise.all([
        db.shelves.where('roomId').equals(id).toArray(),
        db.shelfItems.where('roomId').equals(id).toArray(),
        db.placements.where('roomId').equals(id).toArray(),
      ]);
      for (const s of shelves) if (!s.deletedAt) await db.shelves.put({ ...s, deletedAt: ts, updatedAt: ts });
      for (const i of items) if (!i.deletedAt) await db.shelfItems.put({ ...i, deletedAt: ts, updatedAt: ts });
      for (const p of placements) if (!p.deletedAt) await db.placements.put({ ...p, deletedAt: ts, updatedAt: ts });
    });
  },

  /**
   * Persists full room composition atomically. Used by editor autosave.
   * Existing rows that are absent from the snapshot are soft-deleted.
   */
  async saveSnapshot(snapshot: RoomSnapshot): Promise<void> {
    const ts = nowIso();
    await db.transaction(
      'rw',
      [db.rooms, db.shelves, db.shelfItems, db.placements],
      async () => {
        const currentRoom = await db.rooms.get(snapshot.room.id);
        if (!currentRoom || currentRoom.deletedAt) return;
        await db.rooms.put({ ...snapshot.room, updatedAt: ts, deletedAt: null });

        const [existingShelves, existingItems, existingPlacements] = await Promise.all([
          db.shelves.where('roomId').equals(snapshot.room.id).toArray(),
          db.shelfItems.where('roomId').equals(snapshot.room.id).toArray(),
          db.placements.where('roomId').equals(snapshot.room.id).toArray(),
        ]);

        const shelfIds = new Set(snapshot.shelves.map((s) => s.id));
        const itemIds = new Set(snapshot.items.map((i) => i.id));
        const placementIds = new Set(snapshot.placements.map((p) => p.id));

        for (const row of existingShelves) {
          if (!shelfIds.has(row.id) && !row.deletedAt) {
            await db.shelves.put({ ...row, deletedAt: ts, updatedAt: ts });
          }
        }
        for (const row of existingItems) {
          if (!itemIds.has(row.id) && !row.deletedAt) {
            await db.shelfItems.put({ ...row, deletedAt: ts, updatedAt: ts });
          }
        }
        for (const row of existingPlacements) {
          if (!placementIds.has(row.id) && !row.deletedAt) {
            await db.placements.put({ ...row, deletedAt: ts, updatedAt: ts });
          }
        }

        for (const shelf of snapshot.shelves) {
          await db.shelves.put({ ...shelf, roomId: snapshot.room.id, updatedAt: ts, deletedAt: null });
        }
        for (const item of snapshot.items) {
          await db.shelfItems.put({ ...item, roomId: snapshot.room.id, updatedAt: ts, deletedAt: null });
        }
        for (const placement of snapshot.placements) {
          await db.placements.put({ ...placement, roomId: snapshot.room.id, updatedAt: ts, deletedAt: null });
        }
      },
    );
  },

  async listTemplates(): Promise<RoomTemplate[]> {
    const rows = await db.roomTemplates.orderBy('name').toArray();
    return rows.filter((row) => !row.deletedAt);
  },

  async saveTemplate(name: string, snapshot: RoomSnapshot, description?: string): Promise<RoomTemplate> {
    const ts = nowIso();
    const row: RoomTemplate = {
      id: createId(),
      name,
      description,
      // structuredClone preserves Blob fields (custom decor images) that JSON would discard.
      snapshot: structuredClone(snapshot),
      createdAt: ts,
      updatedAt: ts,
      deletedAt: null,
    };
    await db.roomTemplates.add(row);
    return row;
  },

  async deleteTemplate(id: string): Promise<void> {
    const existing = await db.roomTemplates.get(id);
    if (!existing || existing.deletedAt) return;
    const ts = nowIso();
    await db.roomTemplates.put({ ...existing, deletedAt: ts, updatedAt: ts });
  },
};

export function createShelf(roomId: string, input: Partial<ShelfInput> = {}): Shelf {
  const ts = nowIso();
  return {
    id: createId(),
    roomId,
    name: input.name ?? 'Новая полка',
    x: input.x ?? 60,
    y: input.y ?? 80,
    width: input.width ?? 420,
    height: input.height ?? 22,
    depth: input.depth ?? 24,
    thickness: input.thickness ?? 18,
    gap: input.gap ?? 12,
    orientation: input.orientation ?? 'horizontal',
    shape: input.shape ?? 'straight',
    material: input.material ?? 'wood',
    color: input.color ?? '#a97b55',
    supports: input.supports ?? true,
    edgeBevel: input.edgeBevel ?? true,
    zIndex: input.zIndex ?? 2,
    sortOrder: input.sortOrder ?? 0,
    createdAt: ts,
    updatedAt: ts,
    deletedAt: null,
  };
}

export function createShelfItem(roomId: string, input: Partial<ShelfItemInput> = {}): ShelfItem {
  const ts = nowIso();
  return {
    id: createId(),
    roomId,
    shelfId: input.shelfId ?? null,
    kind: input.kind ?? 'plant',
    x: input.x ?? 40,
    y: input.y ?? 40,
    width: input.width ?? 60,
    height: input.height ?? 80,
    rotation: input.rotation ?? 0,
    opacity: input.opacity ?? 1,
    zIndex: input.zIndex ?? 5,
    color: input.color ?? '#7c9a72',
    label: input.label,
    imageBlob: input.imageBlob ?? null,
    animated: input.animated ?? false,
    createdAt: ts,
    updatedAt: ts,
    deletedAt: null,
  };
}

export function createPlacement(
  roomId: string,
  input: Omit<PlacementInput, 'roomId'>,
): Placement {
  const ts = nowIso();
  return {
    ...input,
    id: createId(),
    roomId,
    createdAt: ts,
    updatedAt: ts,
    deletedAt: null,
  };
}
