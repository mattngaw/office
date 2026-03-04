import type { TileType } from '../engine/types';

export class TileMap {
  readonly width: number;
  readonly height: number;
  private tiles: TileType[][];
  private blocked: Set<number>;

  constructor(tiles: TileType[][]) {
    this.height = tiles.length;
    this.width = tiles[0]?.length ?? 0;
    this.tiles = tiles;
    this.blocked = new Set();
  }

  getTile(x: number, y: number): TileType | null {
    if (x < 0 || x >= this.width || y < 0 || y >= this.height) return null;
    return this.tiles[y][x];
  }

  isWalkable(x: number, y: number): boolean {
    const tile = this.getTile(x, y);
    if (!tile) return false;
    if (tile === 'wall') return false;
    if (this.blocked.has(y * this.width + x)) return false;
    return true;
  }

  /** Mark a tile as blocked (e.g. furniture occupying it) */
  blockTile(x: number, y: number): void {
    this.blocked.add(y * this.width + x);
  }

  /** Unblock a tile */
  unblockTile(x: number, y: number): void {
    this.blocked.delete(y * this.width + x);
  }

  isBlocked(x: number, y: number): boolean {
    return this.blocked.has(y * this.width + x);
  }

  /** Get a random walkable tile. Returns null if none found after maxAttempts. */
  getRandomWalkable(maxAttempts = 100): { x: number; y: number } | null {
    for (let i = 0; i < maxAttempts; i++) {
      const x = Math.floor(Math.random() * this.width);
      const y = Math.floor(Math.random() * this.height);
      if (this.isWalkable(x, y)) {
        return { x, y };
      }
    }
    return null;
  }
}
