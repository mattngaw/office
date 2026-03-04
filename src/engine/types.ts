// ── Tile types ──

export type TileType = 'floor' | 'wall' | 'door';

export interface Tile {
  type: TileType;
  x: number;
  y: number;
}

// ── Directions ──

export type Direction = 'up' | 'down' | 'left' | 'right';

// ── Character states ──

export type CharacterState = 'idle' | 'walk' | 'type';

// ── Sprite data ──

/** 2D array of hex color strings or '' for transparent */
export type SpriteData = string[][];

export interface SpriteFrame {
  data: SpriteData;
  width: number;
  height: number;
}

// ── Character palette ──

export interface CharacterPalette {
  name: string;
  H: string;  // hair
  K: string;  // skin
  S: string;  // shirt
  P: string;  // pants
  O: string;  // shoes
  E: string;  // eye color
}

// ── Character animation frames ──

export interface CharacterFrames {
  idle: { [dir in Direction]: SpriteData[] };
  walk: { [dir in Direction]: SpriteData[] };
  type: SpriteData[];  // seated typing frames (facing up = back to camera)
  read: SpriteData[];  // seated reading frames
}

// ── Speech bubbles ──

export type BubbleType = 'tool' | 'waiting' | 'permission' | 'complete';

export interface SpeechBubble {
  type: BubbleType;
  text: string;
  timer: number;     // seconds remaining
  maxTime: number;   // total duration
}

// ── Agent tools ──

export type AgentTool =
  | 'Edit' | 'Write' | 'Read' | 'Grep' | 'Glob'
  | 'Bash' | 'WebFetch' | 'WebSearch' | 'Task'
  | 'none';

// ── Character (runtime state for one agent) ──

export interface Character {
  id: string;
  name: string;
  paletteIndex: number;

  // Position (in pixels, not tiles)
  x: number;
  y: number;

  // State machine
  state: CharacterState;
  direction: Direction;
  isActive: boolean;        // agent currently working on a task

  // Animation
  animFrame: number;
  animTimer: number;

  // Pathfinding
  path: { x: number; y: number }[];  // tile coords
  pathIndex: number;

  // Seat assignment
  seatIndex: number;        // index into seats array, -1 if none

  // Agent activity
  currentTool: AgentTool;
  taskDescription: string;
  bubble: SpeechBubble | null;

  // Wander behavior (when idle)
  wanderTimer: number;
  wanderCount: number;
  wanderLimit: number;

  // Seat rest timer (delay before leaving seat after deactivation)
  seatRestTimer: number;

  // Matrix spawn/despawn effect
  matrixEffect: 'spawning' | 'despawning' | null;
  matrixProgress: number;   // 0-1

  // Selection
  selected: boolean;

  // Visibility (false during matrix spawn-in before reveal)
  visible: boolean;
}

// ── Furniture ──

export type FurnitureType =
  | 'desk' | 'chair' | 'bookshelf' | 'plant'
  | 'pc_monitor' | 'cooler' | 'whiteboard' | 'lamp'
  | 'rug' | 'wall_shelf';

export interface FurnitureInstance {
  id: string;
  type: FurnitureType;
  x: number;           // tile x
  y: number;           // tile y
  variant?: number;    // optional sprite variant
}

// ── Seats ──

export interface Seat {
  tileX: number;
  tileY: number;
  chairId: string;     // furniture instance ID of the chair
  deskId: string;      // furniture instance ID of the desk
  direction: Direction; // direction character faces when seated
  occupied: boolean;
  characterId: string | null;
}

// ── Office layout ──

export interface OfficeLayout {
  width: number;       // in tiles
  height: number;      // in tiles
  tiles: TileType[][];  // [y][x]
  furniture: FurnitureInstance[];
  seats: Seat[];
}

// ── Camera ──

export interface CameraState {
  x: number;           // world offset x
  y: number;           // world offset y
  zoom: number;
  targetX: number;
  targetY: number;
  targetZoom: number;
  followId: string | null;  // character to follow
}

// ── Matrix effect column ──

export interface MatrixColumn {
  x: number;           // pixel x
  chars: string[];
  y: number;           // current head position
  speed: number;
  length: number;
}

// ── Furniture catalog entry ──

export interface FurnitureCatalogEntry {
  type: FurnitureType;
  sprite: SpriteData;
  footprint: { w: number; h: number };  // tiles blocked
  zOffset: number;     // y-sort offset
  walkable: boolean;   // can characters walk on this tile?
}

// ── onChange callback ──

export type OfficeChangeCallback = () => void;
