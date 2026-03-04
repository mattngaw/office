import type { FurnitureType, FurnitureCatalogEntry } from '../engine/types';
import {
  DESK_SPRITE, CHAIR_SPRITE, PC_MONITOR_SPRITE,
  BOOKSHELF_SPRITE, PLANT_SPRITE, COOLER_SPRITE,
  WHITEBOARD_SPRITE, LAMP_SPRITE, RUG_SPRITE, WALL_SHELF_SPRITE,
} from '../sprites/furniture.sprites';

export const FURNITURE_CATALOG: Record<FurnitureType, FurnitureCatalogEntry> = {
  desk: {
    type: 'desk',
    sprite: DESK_SPRITE,
    footprint: { w: 1, h: 1 },
    zOffset: 0,
    walkable: false,
  },
  chair: {
    type: 'chair',
    sprite: CHAIR_SPRITE,
    footprint: { w: 1, h: 1 },
    zOffset: 0,
    walkable: false,
  },
  pc_monitor: {
    type: 'pc_monitor',
    sprite: PC_MONITOR_SPRITE,
    footprint: { w: 1, h: 1 },
    zOffset: -8, // sits on top of desk, draw earlier
    walkable: false,
  },
  bookshelf: {
    type: 'bookshelf',
    sprite: BOOKSHELF_SPRITE,
    footprint: { w: 1, h: 1 },
    zOffset: 0,
    walkable: false,
  },
  plant: {
    type: 'plant',
    sprite: PLANT_SPRITE,
    footprint: { w: 1, h: 1 },
    zOffset: 0,
    walkable: false,
  },
  cooler: {
    type: 'cooler',
    sprite: COOLER_SPRITE,
    footprint: { w: 1, h: 1 },
    zOffset: 0,
    walkable: false,
  },
  whiteboard: {
    type: 'whiteboard',
    sprite: WHITEBOARD_SPRITE,
    footprint: { w: 1, h: 1 },
    zOffset: 0,
    walkable: false,
  },
  lamp: {
    type: 'lamp',
    sprite: LAMP_SPRITE,
    footprint: { w: 1, h: 1 },
    zOffset: 0,
    walkable: false,
  },
  rug: {
    type: 'rug',
    sprite: RUG_SPRITE,
    footprint: { w: 1, h: 1 },
    zOffset: -100, // always draw under everything
    walkable: true,
  },
  wall_shelf: {
    type: 'wall_shelf',
    sprite: WALL_SHELF_SPRITE,
    footprint: { w: 1, h: 1 },
    zOffset: -50, // draw on wall
    walkable: false,
  },
};
