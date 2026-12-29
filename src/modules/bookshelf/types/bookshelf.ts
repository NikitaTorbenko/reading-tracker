import type { EntityId, SoftDeletable, Timestamped } from '../../../shared/types/entity';

export const SHELF_MATERIALS = ['wood', 'metal', 'glass', 'stone', 'custom'] as const;
export type ShelfMaterial = (typeof SHELF_MATERIALS)[number];

export const SHELF_MATERIAL_LABELS: Record<ShelfMaterial, string> = {
  wood: 'Дерево',
  metal: 'Металл',
  glass: 'Стекло',
  stone: 'Камень',
  custom: 'Свой цвет',
};

export const SHELF_SHAPES = ['straight', 'corner', 'curved', 'asymmetric'] as const;
export type ShelfShape = (typeof SHELF_SHAPES)[number];

export const SHELF_SHAPE_LABELS: Record<ShelfShape, string> = {
  straight: 'Прямая',
  corner: 'Угловая',
  curved: 'Фигурная',
  asymmetric: 'Асимметричная',
};

export const DECOR_KINDS = [
  'plant',
  'flower',
  'candle',
  'frame',
  'figurine',
  'bookmark',
  'garland',
  'toy',
  'stand',
  'clock',
  'lamp',
  'image',
  'sticker',
  'text',
] as const;
export type DecorKind = (typeof DECOR_KINDS)[number];

export const DECOR_KIND_LABELS: Record<DecorKind, string> = {
  plant: 'Растение',
  flower: 'Цветы',
  candle: 'Свеча',
  frame: 'Рамка / фото',
  figurine: 'Статуэтка',
  bookmark: 'Закладка',
  garland: 'Гирлянда',
  toy: 'Игрушка',
  stand: 'Подставка',
  clock: 'Часы',
  lamp: 'Лампа',
  image: 'Своё изображение',
  sticker: 'Стикер',
  text: 'Надпись',
};

export interface Room extends Timestamped, SoftDeletable {
  id: EntityId;
  name: string;
  width: number;
  height: number;
  wallColor: string;
  wallAccentColor: string;
  wallpaper: 'plain' | 'gradient' | 'stripes' | 'texture';
  lighting: number; // 0..100
  shadows: boolean;
  gridSize: number;
  sortOrder: number;
}

export type RoomInput = Omit<Room, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>;

export interface Shelf extends Timestamped, SoftDeletable {
  id: EntityId;
  roomId: EntityId;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number; // board thickness / visual height
  depth: number; // visual depth hint
  thickness: number;
  gap: number;
  orientation: 'horizontal' | 'vertical';
  shape: ShelfShape;
  material: ShelfMaterial;
  color: string;
  supports: boolean;
  edgeBevel: boolean;
  zIndex: number;
  sortOrder: number;
}

export type ShelfInput = Omit<Shelf, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>;

export interface ShelfItem extends Timestamped, SoftDeletable {
  id: EntityId;
  roomId: EntityId;
  shelfId?: EntityId | null;
  kind: DecorKind;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  opacity: number; // 0..1
  zIndex: number;
  color: string;
  label?: string;
  imageBlob?: Blob | null;
  animated: boolean;
}

export type ShelfItemInput = Omit<ShelfItem, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>;

export type BookDisplayMode = 'spine' | 'cover';
export type BookOrientation = 'vertical' | 'horizontal';

export interface Placement extends Timestamped, SoftDeletable {
  id: EntityId;
  roomId: EntityId;
  shelfId: EntityId | null;
  bookId: EntityId; // always a reference to an existing book, never a copy
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  displayMode: BookDisplayMode;
  orientation: BookOrientation;
  stackOrder: number;
  zIndex: number;
}

export type PlacementInput = Omit<Placement, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>;

export interface RoomSnapshot {
  room: Room;
  shelves: Shelf[];
  items: ShelfItem[];
  placements: Placement[];
}

export interface RoomTemplate extends Timestamped, SoftDeletable {
  id: EntityId;
  name: string;
  description?: string;
  snapshot: RoomSnapshot;
}
