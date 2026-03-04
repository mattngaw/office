import type {
  Character, OfficeLayout, CameraState, AgentTool,
  BubbleType, SpeechBubble, OfficeChangeCallback,
} from './types';
import { TileMap } from '../layout/tileMap';
import { createDefaultLayout } from '../layout/defaultLayout';
import { createCamera, updateCamera } from './camera';
import { createCharacter, updateCharacter } from './characters';
import {
  createMatrixEffect, updateMatrixEffect, updateCharacterMatrix,
  type MatrixEffectState,
} from './matrixEffect';
import { FURNITURE_CATALOG } from '../layout/furnitureCatalog';
import {
  TILE_SIZE, BUBBLE_TOOL_DURATION, BUBBLE_WAITING_DURATION,
  BUBBLE_PERMISSION_DURATION, BUBBLE_COMPLETE_DURATION,
  SEAT_REST_MIN, SEAT_REST_MAX,
} from '../constants';

export class OfficeState {
  layout: OfficeLayout;
  tileMap: TileMap;
  camera: CameraState;
  characters: Map<string, Character> = new Map();
  matrixEffects: MatrixEffectState[] = [];
  canvasWidth = 0;
  canvasHeight = 0;

  private nextCharId = 0;
  private onChange: OfficeChangeCallback | null = null;

  constructor() {
    this.layout = createDefaultLayout();
    this.tileMap = new TileMap(this.layout.tiles);
    this.camera = createCamera();
    this.initBlockedTiles();
    this.centerCamera();
  }

  private initBlockedTiles(): void {
    for (const fi of this.layout.furniture) {
      const catalog = FURNITURE_CATALOG[fi.type];
      if (!catalog || catalog.walkable) continue;
      for (let dy = 0; dy < catalog.footprint.h; dy++) {
        for (let dx = 0; dx < catalog.footprint.w; dx++) {
          this.tileMap.blockTile(fi.x + dx, fi.y + dy);
        }
      }
    }
  }

  private centerCamera(): void {
    const worldW = this.layout.width * TILE_SIZE;
    const worldH = this.layout.height * TILE_SIZE;
    this.camera.targetX = worldW * this.camera.targetZoom / 2 - (this.canvasWidth || 800) / 2;
    this.camera.targetY = worldH * this.camera.targetZoom / 2 - (this.canvasHeight || 600) / 2;
    this.camera.x = this.camera.targetX;
    this.camera.y = this.camera.targetY;
  }

  setOnChange(cb: OfficeChangeCallback): void {
    this.onChange = cb;
  }

  private notifyChange(): void {
    this.onChange?.();
  }

  setCanvasSize(w: number, h: number): void {
    this.canvasWidth = w;
    this.canvasHeight = h;
  }

  // ── Agent management API ──

  addAgent(name: string, paletteIndex: number): Character {
    const id = `agent-${this.nextCharId++}`;

    // Find an open seat
    let seatIdx = -1;
    for (let i = 0; i < this.layout.seats.length; i++) {
      if (!this.layout.seats[i].occupied) {
        seatIdx = i;
        break;
      }
    }

    // Spawn position: center of office or near door
    const spawnX = 9 * TILE_SIZE; // near door
    const spawnY = 5 * TILE_SIZE;

    const char = createCharacter(id, name, paletteIndex, spawnX, spawnY);

    if (seatIdx >= 0) {
      char.seatIndex = seatIdx;
      this.layout.seats[seatIdx].occupied = true;
      this.layout.seats[seatIdx].characterId = id;
    }

    // Matrix spawn effect
    char.matrixEffect = 'spawning';
    char.matrixProgress = 0;
    char.visible = false;

    const effect = createMatrixEffect(id, 'spawn', char.x);
    this.matrixEffects.push(effect);

    this.characters.set(id, char);
    this.notifyChange();
    return char;
  }

  removeAgent(id: string): void {
    const char = this.characters.get(id);
    if (!char) return;

    // Start despawn effect
    char.matrixEffect = 'despawning';
    char.matrixProgress = 0;

    const effect = createMatrixEffect(id, 'despawn', char.x);
    this.matrixEffects.push(effect);

    // Free seat
    if (char.seatIndex >= 0) {
      this.layout.seats[char.seatIndex].occupied = false;
      this.layout.seats[char.seatIndex].characterId = null;
    }

    // Actual removal happens when effect completes
    this.notifyChange();
  }

  setAgentActive(id: string, active: boolean): void {
    const char = this.characters.get(id);
    if (!char) return;

    if (char.isActive === active) {
      if (!active && char.currentTool !== 'none') {
        char.currentTool = 'none';
        this.notifyChange();
      }
      return;
    }

    char.isActive = active;
    if (!active) {
      char.seatRestTimer = SEAT_REST_MIN + Math.random() * (SEAT_REST_MAX - SEAT_REST_MIN);
      char.currentTool = 'none';
    }
    this.notifyChange();
  }

  setAgentTool(id: string, tool: AgentTool): void {
    const char = this.characters.get(id);
    if (!char) return;
    if (char.currentTool === tool) return;

    char.currentTool = tool;

    // Show tool bubble
    if (tool !== 'none') {
      char.bubble = {
        type: 'tool',
        text: tool,
        timer: BUBBLE_TOOL_DURATION,
        maxTime: BUBBLE_TOOL_DURATION,
      };
    }
    this.notifyChange();
  }

  setAgentTask(id: string, description: string): void {
    const char = this.characters.get(id);
    if (!char) return;
    if (char.taskDescription === description) return;
    char.taskDescription = description;
    this.notifyChange();
  }

  setAgentName(id: string, name: string): void {
    const char = this.characters.get(id);
    if (!char) return;
    if (char.name === name) return;
    char.name = name;
    this.notifyChange();
  }

  showBubble(id: string, type: BubbleType, text?: string): void {
    const char = this.characters.get(id);
    if (!char) return;

    const durations: Record<BubbleType, number> = {
      tool: BUBBLE_TOOL_DURATION,
      waiting: BUBBLE_WAITING_DURATION,
      permission: BUBBLE_PERMISSION_DURATION,
      complete: BUBBLE_COMPLETE_DURATION,
    };

    char.bubble = {
      type,
      text: text || '',
      timer: durations[type],
      maxTime: durations[type],
    };
  }

  selectCharacter(id: string | null): void {
    for (const char of this.characters.values()) {
      char.selected = char.id === id;
    }
    if (id) {
      this.camera.followId = id;
    }
    this.notifyChange();
  }

  getSelectedCharacter(): Character | null {
    for (const char of this.characters.values()) {
      if (char.selected) return char;
    }
    return null;
  }

  /** Find character at screen position */
  findCharacterAtScreen(screenX: number, screenY: number): Character | null {
    const zoom = this.camera.zoom;
    const worldX = (screenX + this.camera.x) / zoom;
    const worldY = (screenY + this.camera.y) / zoom;

    // Check characters (reverse order = topmost first)
    const chars = [...this.characters.values()].reverse();
    for (const char of chars) {
      if (!char.visible) continue;
      const cx = char.x;
      const cy = char.y - 8; // adjust for character height
      if (
        worldX >= cx && worldX <= cx + 16 &&
        worldY >= cy && worldY <= cy + 24
      ) {
        return char;
      }
    }
    return null;
  }

  // ── Per-frame update ──

  update(dt: number): void {
    // Update characters
    for (const char of this.characters.values()) {
      updateCharacter(char, dt, this.tileMap, this.layout.seats);
      updateCharacterMatrix(char, dt);
    }

    // Update matrix effects
    this.matrixEffects = this.matrixEffects.filter(effect => {
      const done = updateMatrixEffect(effect, dt);
      if (done && effect.type === 'despawn') {
        // Remove character after despawn completes
        this.characters.delete(effect.characterId);
        this.notifyChange();
      }
      return !done;
    });

    // Update camera
    updateCamera(this.camera, this.canvasWidth, this.canvasHeight, this.characters);
  }
}
