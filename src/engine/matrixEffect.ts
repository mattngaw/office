import type { Character, MatrixColumn } from './types';
import { MATRIX_DURATION, MATRIX_CHARS, MATRIX_COLOR, TILE_SIZE, CHAR_WIDTH } from '../constants';

export interface MatrixEffectState {
  columns: MatrixColumn[];
  progress: number;
  characterId: string;
  type: 'spawn' | 'despawn';
}

export function createMatrixEffect(charId: string, type: 'spawn' | 'despawn', charX: number): MatrixEffectState {
  const numCols = CHAR_WIDTH;
  const columns: MatrixColumn[] = [];

  for (let i = 0; i < numCols; i++) {
    columns.push({
      x: charX + i,
      chars: Array.from({ length: 8 }, () =>
        MATRIX_CHARS[Math.floor(Math.random() * MATRIX_CHARS.length)]
      ),
      y: -Math.random() * 20,
      speed: 40 + Math.random() * 30,
      length: 4 + Math.floor(Math.random() * 4),
    });
  }

  return {
    columns,
    progress: 0,
    characterId: charId,
    type,
  };
}

export function updateMatrixEffect(effect: MatrixEffectState, dt: number): boolean {
  effect.progress += dt / MATRIX_DURATION;

  for (const col of effect.columns) {
    col.y += col.speed * dt;
    // Randomly change chars
    if (Math.random() < 0.3) {
      const idx = Math.floor(Math.random() * col.chars.length);
      col.chars[idx] = MATRIX_CHARS[Math.floor(Math.random() * MATRIX_CHARS.length)];
    }
  }

  return effect.progress >= 1;
}

export function renderMatrixEffect(
  ctx: CanvasRenderingContext2D,
  effect: MatrixEffectState,
  zoom: number,
  offsetX: number,
  offsetY: number,
  charY: number,
): void {
  const pixelSize = zoom;
  ctx.font = `${Math.max(pixelSize * 0.8, 6)}px monospace`;
  ctx.textAlign = 'center';

  for (const col of effect.columns) {
    const screenX = col.x * zoom - offsetX;

    for (let i = 0; i < col.chars.length; i++) {
      const worldY = charY + col.y - i * 3;
      const screenY = worldY * zoom - offsetY;

      // Fade based on position in trail
      const alpha = 1 - (i / col.chars.length);
      const fadeAlpha = effect.type === 'despawn'
        ? alpha * (1 - effect.progress)
        : alpha * Math.min(1, effect.progress * 2);

      if (fadeAlpha <= 0) continue;

      ctx.fillStyle = MATRIX_COLOR;
      ctx.globalAlpha = fadeAlpha * 0.8;
      ctx.fillText(col.chars[i], screenX, screenY);
    }
  }

  ctx.globalAlpha = 1;
}

/** Update character matrix effect state */
export function updateCharacterMatrix(char: Character, dt: number): void {
  if (!char.matrixEffect) return;

  char.matrixProgress += dt / MATRIX_DURATION;

  if (char.matrixEffect === 'spawning') {
    // Reveal character as sweep passes
    if (char.matrixProgress >= 0.5) {
      char.visible = true;
    }
    if (char.matrixProgress >= 1) {
      char.matrixEffect = null;
      char.matrixProgress = 0;
      char.visible = true;
    }
  } else if (char.matrixEffect === 'despawning') {
    if (char.matrixProgress >= 0.5) {
      char.visible = false;
    }
    if (char.matrixProgress >= 1) {
      char.matrixEffect = null;
      char.matrixProgress = 0;
      char.visible = false;
    }
  }
}
