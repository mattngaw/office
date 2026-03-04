import type { OfficeLayout, TileType, FurnitureInstance, Seat, Direction } from '../engine/types';

// 20x11 office layout
// W = wall, F = floor, D = door
const layoutMap: string[] = [
  'WWWWWWWWWWWWWWWWWWWW',
  'WFFFFFFFWFFFFFFFFFFW',
  'WFFFFFFFWFFFFFFFFFFW',
  'WFFFFFFFWFFFFFFFFFFW',
  'WFFFFFFFWFFFFFFFFFFW',
  'WFFFFFFFDFFFFFFFFFFW',
  'WFFFFFFFWFFFFFFFFFFW',
  'WFFFFFFFWFFFFFFFFFFW',
  'WFFFFFFFWFFFFFFFFFFW',
  'WFFFFFFFWFFFFFFFFFFW',
  'WWWWWWWWWWWWWWWWWWWW',
];

function parseTiles(map: string[]): TileType[][] {
  return map.map(row =>
    Array.from(row).map(ch => {
      switch (ch) {
        case 'W': return 'wall' as TileType;
        case 'D': return 'door' as TileType;
        default: return 'floor' as TileType;
      }
    })
  );
}

let furnitureId = 0;
function fid(): string {
  return `f${furnitureId++}`;
}

function createFurniture(): FurnitureInstance[] {
  const items: FurnitureInstance[] = [];

  // ── Left room (small meeting / break room) ──
  // Bookshelf on north wall
  items.push({ id: fid(), type: 'bookshelf', x: 2, y: 1 });
  items.push({ id: fid(), type: 'bookshelf', x: 3, y: 1 });

  // Whiteboard on north wall
  items.push({ id: fid(), type: 'whiteboard', x: 5, y: 1 });

  // Plant in corners
  items.push({ id: fid(), type: 'plant', x: 1, y: 1 });
  items.push({ id: fid(), type: 'plant', x: 7, y: 9 });

  // Cooler
  items.push({ id: fid(), type: 'cooler', x: 1, y: 9 });

  // Rug in the middle of left room
  items.push({ id: fid(), type: 'rug', x: 4, y: 5 });

  // Two desks + chairs in left room
  items.push({ id: fid(), type: 'desk', x: 2, y: 3 });
  items.push({ id: fid(), type: 'chair', x: 2, y: 4 });
  items.push({ id: fid(), type: 'pc_monitor', x: 2, y: 3 });

  items.push({ id: fid(), type: 'desk', x: 5, y: 3 });
  items.push({ id: fid(), type: 'chair', x: 5, y: 4 });
  items.push({ id: fid(), type: 'pc_monitor', x: 5, y: 3 });

  // ── Right room (main workspace) ──
  // Wall shelf
  items.push({ id: fid(), type: 'wall_shelf', x: 12, y: 1 });
  items.push({ id: fid(), type: 'wall_shelf', x: 16, y: 1 });

  // Lamp
  items.push({ id: fid(), type: 'lamp', x: 18, y: 1 });

  // Plant
  items.push({ id: fid(), type: 'plant', x: 10, y: 1 });
  items.push({ id: fid(), type: 'plant', x: 18, y: 9 });

  // Row of 3 desks on top side
  items.push({ id: fid(), type: 'desk', x: 11, y: 2 });
  items.push({ id: fid(), type: 'chair', x: 11, y: 3 });
  items.push({ id: fid(), type: 'pc_monitor', x: 11, y: 2 });

  items.push({ id: fid(), type: 'desk', x: 14, y: 2 });
  items.push({ id: fid(), type: 'chair', x: 14, y: 3 });
  items.push({ id: fid(), type: 'pc_monitor', x: 14, y: 2 });

  items.push({ id: fid(), type: 'desk', x: 17, y: 2 });
  items.push({ id: fid(), type: 'chair', x: 17, y: 3 });
  items.push({ id: fid(), type: 'pc_monitor', x: 17, y: 2 });

  // Row of 3 desks on bottom side
  items.push({ id: fid(), type: 'desk', x: 11, y: 7 });
  items.push({ id: fid(), type: 'chair', x: 11, y: 8 });
  items.push({ id: fid(), type: 'pc_monitor', x: 11, y: 7 });

  items.push({ id: fid(), type: 'desk', x: 14, y: 7 });
  items.push({ id: fid(), type: 'chair', x: 14, y: 8 });
  items.push({ id: fid(), type: 'pc_monitor', x: 14, y: 7 });

  items.push({ id: fid(), type: 'desk', x: 17, y: 7 });
  items.push({ id: fid(), type: 'chair', x: 17, y: 8 });
  items.push({ id: fid(), type: 'pc_monitor', x: 17, y: 7 });

  return items;
}

function createSeats(furniture: FurnitureInstance[]): Seat[] {
  // Find chair-desk pairs. Chair is always 1 tile below desk.
  const seats: Seat[] = [];
  const chairs = furniture.filter(f => f.type === 'chair');
  const desks = furniture.filter(f => f.type === 'desk');

  for (const chair of chairs) {
    // Find the desk above this chair
    const desk = desks.find(d => d.x === chair.x && d.y === chair.y - 1);
    if (desk) {
      seats.push({
        tileX: chair.x,
        tileY: chair.y,
        chairId: chair.id,
        deskId: desk.id,
        direction: 'up' as Direction, // face desk (up)
        occupied: false,
        characterId: null,
      });
    }
  }

  return seats;
}

export function createDefaultLayout(): OfficeLayout {
  furnitureId = 0; // reset for deterministic IDs
  const tiles = parseTiles(layoutMap);
  const furniture = createFurniture();
  const seats = createSeats(furniture);

  return {
    width: 20,
    height: 11,
    tiles,
    furniture,
    seats,
  };
}
