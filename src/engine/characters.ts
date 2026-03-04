import type { Character, Direction, SpriteData, AgentTool } from './types';
import { findPath } from './pathfinding';
import type { TileMap } from '../layout/tileMap';
import {
  TILE_SIZE, WALK_SPEED, WALK_FRAME_DURATION,
  TYPE_FRAME_DURATION, READ_FRAME_DURATION,
  WANDER_MIN_DELAY, WANDER_MAX_DELAY, WANDER_LIMIT,
  SEAT_REST_MIN, SEAT_REST_MAX,
} from '../constants';
import {
  CHAR_DOWN_IDLE, CHAR_DOWN_WALK1, CHAR_DOWN_WALK2,
  CHAR_UP_IDLE, CHAR_UP_WALK1, CHAR_UP_WALK2,
  CHAR_RIGHT_IDLE, CHAR_RIGHT_WALK1, CHAR_RIGHT_WALK2,
  CHAR_TYPE_FRAME1, CHAR_TYPE_FRAME2,
  CHAR_READ_FRAME1, CHAR_READ_FRAME2,
  CHARACTER_PALETTES,
} from '../sprites/characters.sprites';
import { applyPalette, flipSpriteH } from '../sprites/spriteCache';

// ── Sprite resolution ──

interface ResolvedFrames {
  idle: { [dir in Direction]: SpriteData[] };
  walk: { [dir in Direction]: SpriteData[] };
  type: SpriteData[];
  read: SpriteData[];
}

const resolvedCache = new Map<number, ResolvedFrames>();

export function getCharacterFrames(paletteIndex: number): ResolvedFrames {
  const cached = resolvedCache.get(paletteIndex);
  if (cached) return cached;

  const palette = CHARACTER_PALETTES[paletteIndex % CHARACTER_PALETTES.length];
  const apply = (s: SpriteData) => applyPalette(s, palette);

  const downIdle = apply(CHAR_DOWN_IDLE);
  const downW1 = apply(CHAR_DOWN_WALK1);
  const downW2 = apply(CHAR_DOWN_WALK2);

  const upIdle = apply(CHAR_UP_IDLE);
  const upW1 = apply(CHAR_UP_WALK1);
  const upW2 = apply(CHAR_UP_WALK2);

  const rightIdle = apply(CHAR_RIGHT_IDLE);
  const rightW1 = apply(CHAR_RIGHT_WALK1);
  const rightW2 = apply(CHAR_RIGHT_WALK2);

  const leftIdle = flipSpriteH(rightIdle);
  const leftW1 = flipSpriteH(rightW1);
  const leftW2 = flipSpriteH(rightW2);

  const frames: ResolvedFrames = {
    idle: {
      down: [downIdle],
      up: [upIdle],
      right: [rightIdle],
      left: [leftIdle],
    },
    walk: {
      down: [downIdle, downW1, downIdle, downW2],
      up: [upIdle, upW1, upIdle, upW2],
      right: [rightIdle, rightW1, rightIdle, rightW2],
      left: [leftIdle, leftW1, leftIdle, leftW2],
    },
    type: [apply(CHAR_TYPE_FRAME1), apply(CHAR_TYPE_FRAME2)],
    read: [apply(CHAR_READ_FRAME1), apply(CHAR_READ_FRAME2)],
  };

  resolvedCache.set(paletteIndex, frames);
  return frames;
}

/** Get the current sprite for a character */
export function getCurrentSprite(char: Character): SpriteData {
  const frames = getCharacterFrames(char.paletteIndex);

  switch (char.state) {
    case 'type': {
      const isReading = char.currentTool === 'Read' || char.currentTool === 'Grep' || char.currentTool === 'Glob';
      const arr = isReading ? frames.read : frames.type;
      return arr[char.animFrame % arr.length];
    }
    case 'walk': {
      const arr = frames.walk[char.direction];
      return arr[char.animFrame % arr.length];
    }
    case 'idle':
    default: {
      const arr = frames.idle[char.direction];
      return arr[0];
    }
  }
}

// ── State machine update ──

function randomRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

export function updateCharacter(
  char: Character,
  dt: number,
  tileMap: TileMap,
  seats: { tileX: number; tileY: number; occupied: boolean; characterId: string | null; direction: Direction }[],
): void {
  // Update bubble timer
  if (char.bubble) {
    char.bubble.timer -= dt;
    if (char.bubble.timer <= 0) {
      char.bubble = null;
    }
  }

  // Matrix effect
  if (char.matrixEffect) {
    return; // don't update while effect is playing
  }

  switch (char.state) {
    case 'idle':
      updateIdle(char, dt, tileMap, seats);
      break;
    case 'walk':
      updateWalk(char, dt, tileMap, seats);
      break;
    case 'type':
      updateType(char, dt, seats);
      break;
  }
}

function updateIdle(
  char: Character,
  dt: number,
  tileMap: TileMap,
  seats: { tileX: number; tileY: number; occupied: boolean; characterId: string | null; direction: Direction }[],
): void {
  // If just became active and has a seat, pathfind to seat
  if (char.isActive && char.seatIndex >= 0) {
    const seat = seats[char.seatIndex];
    const charTileX = Math.round(char.x / TILE_SIZE);
    const charTileY = Math.round(char.y / TILE_SIZE);

    if (charTileX === seat.tileX && charTileY === seat.tileY) {
      // Already at seat
      transitionToType(char, seat);
      return;
    }

    const path = findPath(tileMap, charTileX, charTileY, seat.tileX, seat.tileY);
    if (path && path.length > 0) {
      char.state = 'walk';
      char.path = path;
      char.pathIndex = 0;
      char.animFrame = 0;
      char.animTimer = 0;
      return;
    }
  }

  // Wander behavior
  char.wanderTimer -= dt;
  if (char.wanderTimer <= 0) {
    char.wanderCount++;

    // If wandered enough and has a seat, go back to seat
    if (char.wanderCount >= char.wanderLimit && char.seatIndex >= 0) {
      const seat = seats[char.seatIndex];
      const charTileX = Math.round(char.x / TILE_SIZE);
      const charTileY = Math.round(char.y / TILE_SIZE);
      const path = findPath(tileMap, charTileX, charTileY, seat.tileX, seat.tileY);
      if (path && path.length > 0) {
        char.state = 'walk';
        char.path = path;
        char.pathIndex = 0;
        char.animFrame = 0;
        char.animTimer = 0;
        char.wanderCount = 0;
        return;
      }
    }

    // Pick random walkable tile and go there
    const target = tileMap.getRandomWalkable();
    if (target) {
      const charTileX = Math.round(char.x / TILE_SIZE);
      const charTileY = Math.round(char.y / TILE_SIZE);
      const path = findPath(tileMap, charTileX, charTileY, target.x, target.y);
      if (path && path.length > 0) {
        char.state = 'walk';
        char.path = path;
        char.pathIndex = 0;
        char.animFrame = 0;
        char.animTimer = 0;
        return;
      }
    }

    // Couldn't find path, reset timer
    char.wanderTimer = randomRange(WANDER_MIN_DELAY, WANDER_MAX_DELAY);
  }
}

function updateWalk(
  char: Character,
  dt: number,
  _tileMap: TileMap,
  seats: { tileX: number; tileY: number; occupied: boolean; characterId: string | null; direction: Direction }[],
): void {
  if (char.pathIndex >= char.path.length) {
    // Path complete
    onPathComplete(char, seats);
    return;
  }

  const target = char.path[char.pathIndex];
  const targetPx = target.x * TILE_SIZE;
  const targetPy = target.y * TILE_SIZE;

  const dx = targetPx - char.x;
  const dy = targetPy - char.y;
  const dist = Math.sqrt(dx * dx + dy * dy);

  if (dist < 1) {
    char.x = targetPx;
    char.y = targetPy;
    char.pathIndex++;
    if (char.pathIndex >= char.path.length) {
      onPathComplete(char, seats);
    }
    return;
  }

  const speed = WALK_SPEED * dt;
  const move = Math.min(speed, dist);
  char.x += (dx / dist) * move;
  char.y += (dy / dist) * move;

  // Update direction
  if (Math.abs(dx) > Math.abs(dy)) {
    char.direction = dx > 0 ? 'right' : 'left';
  } else {
    char.direction = dy > 0 ? 'down' : 'up';
  }

  // Update walk animation
  char.animTimer += dt;
  if (char.animTimer >= WALK_FRAME_DURATION) {
    char.animTimer -= WALK_FRAME_DURATION;
    char.animFrame = (char.animFrame + 1) % 4;
  }
}

function onPathComplete(
  char: Character,
  seats: { tileX: number; tileY: number; occupied: boolean; characterId: string | null; direction: Direction }[],
): void {
  // Check if at seat and active
  if (char.seatIndex >= 0 && char.isActive) {
    const seat = seats[char.seatIndex];
    const charTileX = Math.round(char.x / TILE_SIZE);
    const charTileY = Math.round(char.y / TILE_SIZE);

    if (charTileX === seat.tileX && charTileY === seat.tileY) {
      transitionToType(char, seat);
      return;
    }
  }

  // Check if at seat after wander return
  if (char.seatIndex >= 0) {
    const seat = seats[char.seatIndex];
    const charTileX = Math.round(char.x / TILE_SIZE);
    const charTileY = Math.round(char.y / TILE_SIZE);

    if (charTileX === seat.tileX && charTileY === seat.tileY) {
      // Sit down idle
      char.direction = seat.direction;
    }
  }

  // Transition to idle
  char.state = 'idle';
  char.animFrame = 0;
  char.animTimer = 0;
  char.wanderTimer = randomRange(WANDER_MIN_DELAY, WANDER_MAX_DELAY);
}

function transitionToType(
  char: Character,
  seat: { direction: Direction },
): void {
  char.state = 'type';
  char.direction = seat.direction;
  char.animFrame = 0;
  char.animTimer = 0;
}

function updateType(
  char: Character,
  dt: number,
  seats: { tileX: number; tileY: number; occupied: boolean; characterId: string | null; direction: Direction }[],
): void {
  // Check if deactivated
  if (!char.isActive) {
    char.seatRestTimer -= dt;
    if (char.seatRestTimer <= 0) {
      char.state = 'idle';
      char.animFrame = 0;
      char.animTimer = 0;
      char.wanderTimer = randomRange(WANDER_MIN_DELAY, WANDER_MAX_DELAY);
      char.wanderCount = 0;
      return;
    }
  }

  // Animate typing/reading
  const isReading = char.currentTool === 'Read' || char.currentTool === 'Grep' || char.currentTool === 'Glob';
  const frameDuration = isReading ? READ_FRAME_DURATION : TYPE_FRAME_DURATION;

  char.animTimer += dt;
  if (char.animTimer >= frameDuration) {
    char.animTimer -= frameDuration;
    char.animFrame = (char.animFrame + 1) % 2;
  }
}

/** Create a new character with default state */
export function createCharacter(
  id: string,
  name: string,
  paletteIndex: number,
  x: number,
  y: number,
): Character {
  return {
    id,
    name,
    paletteIndex,
    x,
    y,
    state: 'idle',
    direction: 'down',
    isActive: false,
    animFrame: 0,
    animTimer: 0,
    path: [],
    pathIndex: 0,
    seatIndex: -1,
    currentTool: 'none',
    taskDescription: '',
    bubble: null,
    wanderTimer: randomRange(WANDER_MIN_DELAY, WANDER_MAX_DELAY),
    wanderCount: 0,
    wanderLimit: WANDER_LIMIT,
    seatRestTimer: randomRange(SEAT_REST_MIN, SEAT_REST_MAX),
    matrixEffect: null,
    matrixProgress: 0,
    selected: false,
    visible: true,
  };
}
