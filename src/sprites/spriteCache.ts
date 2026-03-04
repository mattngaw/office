import type { SpriteData } from '../engine/types';

const cache = new Map<string, Map<number, HTMLCanvasElement>>();

function spriteKey(sprite: SpriteData): string {
  // Use object identity via a WeakMap for perf, fall back to content hash
  return sprite.map(row => row.join(',')).join('|');
}

/** Render a SpriteData to an offscreen canvas at a given zoom level */
export function renderSprite(sprite: SpriteData, zoom: number): HTMLCanvasElement {
  const key = spriteKey(sprite);
  let zoomMap = cache.get(key);
  if (!zoomMap) {
    zoomMap = new Map();
    cache.set(key, zoomMap);
  }

  const cached = zoomMap.get(zoom);
  if (cached) return cached;

  const h = sprite.length;
  const w = sprite[0]?.length ?? 0;
  const canvas = document.createElement('canvas');
  canvas.width = w * zoom;
  canvas.height = h * zoom;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const color = sprite[y][x];
      if (color && color !== '') {
        ctx.fillStyle = color;
        ctx.fillRect(x * zoom, y * zoom, zoom, zoom);
      }
    }
  }

  zoomMap.set(zoom, canvas);
  return canvas;
}

/** Generate an outline version of a sprite (white pixels where adjacent to transparent) */
export function renderOutlineSprite(sprite: SpriteData, zoom: number, color: string = '#ffffff'): HTMLCanvasElement {
  const h = sprite.length;
  const w = sprite[0]?.length ?? 0;
  const outline: SpriteData = Array.from({ length: h }, () => Array(w).fill(''));

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const px = sprite[y][x];
      if (px && px !== '') continue; // skip filled pixels
      // Check neighbors
      const neighbors = [
        [y - 1, x], [y + 1, x], [y, x - 1], [y, x + 1],
      ];
      for (const [ny, nx] of neighbors) {
        if (ny >= 0 && ny < h && nx >= 0 && nx < w) {
          const np = sprite[ny][nx];
          if (np && np !== '') {
            outline[y][x] = color;
            break;
          }
        }
      }
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = w * zoom;
  canvas.height = h * zoom;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (outline[y][x]) {
        ctx.fillStyle = outline[y][x];
        ctx.fillRect(x * zoom, y * zoom, zoom, zoom);
      }
    }
  }

  return canvas;
}

/** Horizontally flip a sprite */
export function flipSpriteH(sprite: SpriteData): SpriteData {
  return sprite.map(row => [...row].reverse());
}

/** Apply palette to a template sprite. Replaces H/K/S/P/O/E with palette colors */
export function applyPalette(
  template: SpriteData,
  palette: { H: string; K: string; S: string; P: string; O: string; E: string }
): SpriteData {
  const map: Record<string, string> = {
    H: palette.H,
    K: palette.K,
    S: palette.S,
    P: palette.P,
    O: palette.O,
    E: palette.E,
  };
  return template.map(row =>
    row.map(px => map[px] ?? px)
  );
}

export function clearSpriteCache(): void {
  cache.clear();
}
