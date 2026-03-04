import { useRef, useEffect } from 'react';
import { GameLoop } from '../engine/gameLoop';
import { renderScene } from '../engine/renderer';
import { useCanvasInteraction } from '../hooks/useCanvasInteraction';
import type { OfficeState } from '../engine/officeState';

interface OfficeCanvasProps {
  stateRef: React.RefObject<OfficeState | null>;
  onSelectionChange: () => void;
}

export function OfficeCanvas({ stateRef, onSelectionChange }: OfficeCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameLoopRef = useRef<GameLoop | null>(null);

  useCanvasInteraction(canvasRef, stateRef, onSelectionChange);

  useEffect(() => {
    const canvas = canvasRef.current;
    const state = stateRef.current;
    if (!canvas || !state) return;

    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;

    // Handle DPI
    const updateSize = () => {
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
      state.setCanvasSize(canvas.width, canvas.height);
    };

    const resizeObserver = new ResizeObserver(updateSize);
    resizeObserver.observe(canvas);
    updateSize();

    // Game loop
    const loop = new GameLoop(
      (dt) => state.update(dt),
      () => {
        ctx.imageSmoothingEnabled = false;
        renderScene(
          ctx,
          canvas,
          state.layout,
          state.camera,
          state.characters,
          state.matrixEffects,
        );
      },
    );

    gameLoopRef.current = loop;
    loop.start();

    return () => {
      loop.stop();
      resizeObserver.disconnect();
    };
  }, [stateRef]);

  return <canvas ref={canvasRef} />;
}
