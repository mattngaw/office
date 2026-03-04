import type { CameraState, Character } from './types';
import {
  MIN_ZOOM, MAX_ZOOM, DEFAULT_ZOOM, ZOOM_STEP, CAMERA_LERP,
  TILE_SIZE,
} from '../constants';

export function createCamera(): CameraState {
  return {
    x: 0,
    y: 0,
    zoom: DEFAULT_ZOOM,
    targetX: 0,
    targetY: 0,
    targetZoom: DEFAULT_ZOOM,
    followId: null,
  };
}

export function updateCamera(
  cam: CameraState,
  canvasWidth: number,
  canvasHeight: number,
  characters: Map<string, Character>,
): void {
  // Follow character if set
  if (cam.followId) {
    const char = characters.get(cam.followId);
    if (char) {
      cam.targetX = char.x * cam.zoom + (TILE_SIZE * cam.zoom) / 2 - canvasWidth / 2;
      cam.targetY = char.y * cam.zoom + (TILE_SIZE * cam.zoom) / 2 - canvasHeight / 2;
    }
  }

  // Smooth lerp towards target
  cam.x += (cam.targetX - cam.x) * CAMERA_LERP;
  cam.y += (cam.targetY - cam.y) * CAMERA_LERP;
  cam.zoom += (cam.targetZoom - cam.zoom) * CAMERA_LERP;

  // Snap if close enough
  if (Math.abs(cam.targetZoom - cam.zoom) < 0.01) cam.zoom = cam.targetZoom;
  if (Math.abs(cam.targetX - cam.x) < 0.5) cam.x = cam.targetX;
  if (Math.abs(cam.targetY - cam.y) < 0.5) cam.y = cam.targetY;
}

export function zoomIn(cam: CameraState): void {
  cam.targetZoom = Math.min(MAX_ZOOM, cam.targetZoom + ZOOM_STEP);
}

export function zoomOut(cam: CameraState): void {
  cam.targetZoom = Math.max(MIN_ZOOM, cam.targetZoom - ZOOM_STEP);
}

export function centerOn(cam: CameraState, worldX: number, worldY: number, canvasWidth: number, canvasHeight: number): void {
  cam.targetX = worldX * cam.targetZoom - canvasWidth / 2;
  cam.targetY = worldY * cam.targetZoom - canvasHeight / 2;
}

/** Convert screen coords to world (pixel) coords */
export function screenToWorld(cam: CameraState, screenX: number, screenY: number): { x: number; y: number } {
  return {
    x: (screenX + cam.x) / cam.zoom,
    y: (screenY + cam.y) / cam.zoom,
  };
}

/** Convert screen coords to tile coords */
export function screenToTile(cam: CameraState, screenX: number, screenY: number): { x: number; y: number } {
  const world = screenToWorld(cam, screenX, screenY);
  return {
    x: Math.floor(world.x / TILE_SIZE),
    y: Math.floor(world.y / TILE_SIZE),
  };
}
