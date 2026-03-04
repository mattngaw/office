import type { CameraState, Character, FurnitureInstance, OfficeLayout, SpeechBubble } from './types';
import { TILE_SIZE, CHAR_HEIGHT, COLORS } from '../constants';
import { renderSprite, renderOutlineSprite } from '../sprites/spriteCache';
import { getCurrentSprite } from './characters';
import { FURNITURE_CATALOG } from '../layout/furnitureCatalog';
import { renderMatrixEffect, type MatrixEffectState } from './matrixEffect';
import { TOOL_COLORS } from '../sprites/characters.sprites';

interface RenderItem {
  type: 'furniture' | 'character';
  y: number; // sort key
  render: (ctx: CanvasRenderingContext2D) => void;
}

export function renderScene(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  layout: OfficeLayout,
  camera: CameraState,
  characters: Map<string, Character>,
  matrixEffects: MatrixEffectState[],
): void {
  const { width, height } = canvas;
  const zoom = camera.zoom;

  // Clear
  ctx.fillStyle = COLORS.bgDark;
  ctx.fillRect(0, 0, width, height);

  ctx.save();

  // ── Render tiles ──
  for (let ty = 0; ty < layout.height; ty++) {
    for (let tx = 0; tx < layout.width; tx++) {
      const tile = layout.tiles[ty][tx];
      const sx = tx * TILE_SIZE * zoom - camera.x;
      const sy = ty * TILE_SIZE * zoom - camera.y;
      const sw = TILE_SIZE * zoom;
      const sh = TILE_SIZE * zoom;

      // Cull off-screen tiles
      if (sx + sw < 0 || sy + sh < 0 || sx > width || sy > height) continue;

      switch (tile) {
        case 'floor': {
          const alt = (tx + ty) % 2 === 0;
          ctx.fillStyle = alt ? COLORS.floor : COLORS.floorAlt;
          ctx.fillRect(sx, sy, sw, sh);
          // Grid line
          ctx.strokeStyle = COLORS.floorGrid;
          ctx.lineWidth = 1;
          ctx.strokeRect(sx, sy, sw, sh);
          break;
        }
        case 'wall': {
          // Wall top vs front
          const below = ty < layout.height - 1 ? layout.tiles[ty + 1][tx] : 'wall';
          if (below !== 'wall') {
            // This is the front face of a wall
            ctx.fillStyle = COLORS.wallFront;
            ctx.fillRect(sx, sy, sw, sh);
            // Top edge highlight
            ctx.fillStyle = COLORS.wallTop;
            ctx.fillRect(sx, sy, sw, zoom * 2);
          } else {
            ctx.fillStyle = COLORS.wallDark;
            ctx.fillRect(sx, sy, sw, sh);
          }
          break;
        }
        case 'door': {
          ctx.fillStyle = COLORS.door;
          ctx.fillRect(sx, sy, sw, sh);
          // Frame
          ctx.strokeStyle = COLORS.doorFrame;
          ctx.lineWidth = zoom;
          ctx.strokeRect(sx + zoom, sy, sw - zoom * 2, sh);
          break;
        }
      }
    }
  }

  // ── Collect render items for Z-sorting ──
  const items: RenderItem[] = [];

  // Furniture
  for (const fi of layout.furniture) {
    const catalog = FURNITURE_CATALOG[fi.type];
    if (!catalog) continue;

    const sortY = fi.y * TILE_SIZE + catalog.zOffset;
    items.push({
      type: 'furniture',
      y: sortY,
      render: (ctx) => renderFurniture(ctx, fi, catalog.sprite, zoom, camera),
    });
  }

  // Characters
  for (const char of characters.values()) {
    if (!char.visible) continue;

    const sortY = char.y + TILE_SIZE; // sort by feet position
    items.push({
      type: 'character',
      y: sortY,
      render: (ctx) => renderCharacter(ctx, char, zoom, camera),
    });
  }

  // Sort by Y (back to front)
  items.sort((a, b) => a.y - b.y);

  // Render sorted items
  for (const item of items) {
    item.render(ctx);
  }

  // ── Speech bubbles (always on top) ──
  for (const char of characters.values()) {
    if (!char.visible || !char.bubble) continue;
    renderBubble(ctx, char, zoom, camera);
  }

  // ── Matrix effects (topmost) ──
  for (const effect of matrixEffects) {
    const char = characters.get(effect.characterId);
    if (!char) continue;
    renderMatrixEffect(ctx, effect, zoom, camera.x, camera.y, char.y);
  }

  ctx.restore();
}

function renderFurniture(
  ctx: CanvasRenderingContext2D,
  fi: FurnitureInstance,
  sprite: import('./types').SpriteData,
  zoom: number,
  camera: CameraState,
): void {
  const cached = renderSprite(sprite, zoom);
  const sx = fi.x * TILE_SIZE * zoom - camera.x;
  const sy = fi.y * TILE_SIZE * zoom - camera.y;

  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(cached, sx, sy);
}

function renderCharacter(
  ctx: CanvasRenderingContext2D,
  char: Character,
  zoom: number,
  camera: CameraState,
): void {
  const sprite = getCurrentSprite(char);
  const cached = renderSprite(sprite, zoom);

  // Character sprite is 16x24, position is at feet-center-ish
  // Draw so that the character stands on their tile
  const sx = char.x * zoom - camera.x;
  const sy = char.y * zoom - camera.y - (CHAR_HEIGHT - TILE_SIZE) * zoom;

  ctx.imageSmoothingEnabled = false;

  // Selection outline
  if (char.selected) {
    const outline = renderOutlineSprite(sprite, zoom, COLORS.selectionOutline);
    ctx.drawImage(outline, sx, sy);
  }

  // Matrix reveal effect: clip to revealed portion
  if (char.matrixEffect === 'spawning') {
    const revealHeight = char.matrixProgress * cached.height * 2;
    ctx.save();
    ctx.beginPath();
    ctx.rect(sx, sy + cached.height - revealHeight, cached.width, revealHeight);
    ctx.clip();
    ctx.drawImage(cached, sx, sy);
    ctx.restore();
    return;
  }

  if (char.matrixEffect === 'despawning') {
    const hideHeight = char.matrixProgress * cached.height * 2;
    ctx.save();
    ctx.globalAlpha = 1 - char.matrixProgress;
    ctx.drawImage(cached, sx, sy);
    ctx.restore();
    return;
  }

  ctx.drawImage(cached, sx, sy);
}

function renderBubble(
  ctx: CanvasRenderingContext2D,
  char: Character,
  zoom: number,
  camera: CameraState,
): void {
  const bubble = char.bubble!;
  const sx = char.x * zoom - camera.x + (TILE_SIZE * zoom) / 2;
  const sy = char.y * zoom - camera.y - (CHAR_HEIGHT - TILE_SIZE + 4) * zoom;

  // Fade out in last 0.5 seconds
  const alpha = bubble.timer < 0.5 ? bubble.timer / 0.5 : 1;
  ctx.globalAlpha = alpha;

  // Bubble background
  const padding = 4 * zoom;
  const fontSize = Math.max(zoom * 3, 8);
  ctx.font = `bold ${fontSize}px monospace`;
  const text = getBubbleText(bubble);
  const textWidth = ctx.measureText(text).width;
  const bubbleW = textWidth + padding * 2;
  const bubbleH = fontSize + padding * 1.5;

  const bx = sx - bubbleW / 2;
  const by = sy - bubbleH;

  // Shadow
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  roundRect(ctx, bx + zoom, by + zoom, bubbleW, bubbleH, zoom * 2);
  ctx.fill();

  // Background
  ctx.fillStyle = '#1a1a2eee';
  roundRect(ctx, bx, by, bubbleW, bubbleH, zoom * 2);
  ctx.fill();

  // Border
  ctx.strokeStyle = getBubbleBorderColor(bubble);
  ctx.lineWidth = zoom * 0.5;
  roundRect(ctx, bx, by, bubbleW, bubbleH, zoom * 2);
  ctx.stroke();

  // Tail
  ctx.fillStyle = '#1a1a2eee';
  ctx.beginPath();
  ctx.moveTo(sx - zoom * 2, by + bubbleH);
  ctx.lineTo(sx, by + bubbleH + zoom * 3);
  ctx.lineTo(sx + zoom * 2, by + bubbleH);
  ctx.fill();

  // Text
  ctx.fillStyle = getBubbleTextColor(bubble);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, sx, by + bubbleH / 2);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  ctx.globalAlpha = 1;
}

function getBubbleText(bubble: SpeechBubble): string {
  switch (bubble.type) {
    case 'tool': return bubble.text;
    case 'waiting': return '⏳ waiting...';
    case 'permission': return '🔒 permission?';
    case 'complete': return '✓ done!';
  }
}

function getBubbleBorderColor(bubble: SpeechBubble): string {
  switch (bubble.type) {
    case 'tool': return TOOL_COLORS[bubble.text] || COLORS.accent;
    case 'waiting': return COLORS.warning;
    case 'permission': return COLORS.error;
    case 'complete': return COLORS.success;
  }
}

function getBubbleTextColor(bubble: SpeechBubble): string {
  switch (bubble.type) {
    case 'tool': return TOOL_COLORS[bubble.text] || COLORS.textPrimary;
    case 'waiting': return COLORS.warning;
    case 'permission': return COLORS.error;
    case 'complete': return COLORS.success;
  }
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number, y: number, w: number, h: number, r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}
