import { useEffect, useRef, useCallback } from 'react';
import { zoomIn, zoomOut } from '../engine/camera';
import type { OfficeState } from '../engine/officeState';

export function useCanvasInteraction(
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
  stateRef: React.RefObject<OfficeState | null>,
  onSelectionChange?: () => void,
) {
  const isDragging = useRef(false);
  const dragStart = useRef({ x: 0, y: 0 });
  const camStart = useRef({ x: 0, y: 0 });

  const handleWheel = useCallback((e: WheelEvent) => {
    e.preventDefault();
    const state = stateRef.current;
    if (!state) return;

    if (e.deltaY < 0) {
      zoomIn(state.camera);
    } else {
      zoomOut(state.camera);
    }
    // Stop following on manual zoom
    state.camera.followId = null;
  }, [stateRef]);

  const handleMouseDown = useCallback((e: MouseEvent) => {
    if (e.button !== 0) return;
    isDragging.current = true;
    dragStart.current = { x: e.clientX, y: e.clientY };
    const state = stateRef.current;
    if (state) {
      camStart.current = { x: state.camera.targetX, y: state.camera.targetY };
    }
  }, [stateRef]);

  const handleMouseMove = useCallback((e: MouseEvent) => {
    if (!isDragging.current) return;
    const state = stateRef.current;
    if (!state) return;

    const dx = e.clientX - dragStart.current.x;
    const dy = e.clientY - dragStart.current.y;
    state.camera.targetX = camStart.current.x - dx;
    state.camera.targetY = camStart.current.y - dy;
    state.camera.followId = null;
  }, [stateRef]);

  const handleMouseUp = useCallback((e: MouseEvent) => {
    const wasDragging = isDragging.current;
    isDragging.current = false;

    const state = stateRef.current;
    if (!state) return;

    // Only count as click if not dragged significantly
    const dx = Math.abs(e.clientX - dragStart.current.x);
    const dy = Math.abs(e.clientY - dragStart.current.y);
    if (wasDragging && (dx > 5 || dy > 5)) return;

    // Click to select character
    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const screenX = (e.clientX - rect.left) * scaleX;
    const screenY = (e.clientY - rect.top) * scaleY;

    const char = state.findCharacterAtScreen(screenX, screenY);
    if (char) {
      state.selectCharacter(char.id);
    } else {
      state.selectCharacter(null);
      state.camera.followId = null;
    }
    onSelectionChange?.();
  }, [canvasRef, stateRef, onSelectionChange]);

  // Touch support
  const lastTouch = useRef<{ x: number; y: number } | null>(null);
  const lastPinchDist = useRef<number | null>(null);

  const handleTouchStart = useCallback((e: TouchEvent) => {
    if (e.touches.length === 1) {
      const touch = e.touches[0];
      isDragging.current = true;
      dragStart.current = { x: touch.clientX, y: touch.clientY };
      lastTouch.current = { x: touch.clientX, y: touch.clientY };
      const state = stateRef.current;
      if (state) {
        camStart.current = { x: state.camera.targetX, y: state.camera.targetY };
      }
    } else if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      lastPinchDist.current = Math.sqrt(dx * dx + dy * dy);
    }
  }, [stateRef]);

  const handleTouchMove = useCallback((e: TouchEvent) => {
    e.preventDefault();
    const state = stateRef.current;
    if (!state) return;

    if (e.touches.length === 1 && isDragging.current) {
      const touch = e.touches[0];
      const dx = touch.clientX - dragStart.current.x;
      const dy = touch.clientY - dragStart.current.y;
      state.camera.targetX = camStart.current.x - dx;
      state.camera.targetY = camStart.current.y - dy;
      state.camera.followId = null;
      lastTouch.current = { x: touch.clientX, y: touch.clientY };
    } else if (e.touches.length === 2 && lastPinchDist.current !== null) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist > lastPinchDist.current + 10) {
        zoomIn(state.camera);
        lastPinchDist.current = dist;
      } else if (dist < lastPinchDist.current - 10) {
        zoomOut(state.camera);
        lastPinchDist.current = dist;
      }
    }
  }, [stateRef]);

  const handleTouchEnd = useCallback((e: TouchEvent) => {
    isDragging.current = false;

    // Tap to select
    if (lastTouch.current && e.changedTouches.length === 1) {
      const state = stateRef.current;
      const canvas = canvasRef.current;
      if (!state || !canvas) return;

      const touch = e.changedTouches[0];
      const dx = Math.abs(touch.clientX - dragStart.current.x);
      const dy = Math.abs(touch.clientY - dragStart.current.y);
      if (dx < 10 && dy < 10) {
        const rect = canvas.getBoundingClientRect();
        const scaleX = canvas.width / rect.width;
        const scaleY = canvas.height / rect.height;
        const screenX = (touch.clientX - rect.left) * scaleX;
        const screenY = (touch.clientY - rect.top) * scaleY;

        const char = state.findCharacterAtScreen(screenX, screenY);
        if (char) {
          state.selectCharacter(char.id);
        } else {
          state.selectCharacter(null);
          state.camera.followId = null;
        }
        onSelectionChange?.();
      }
    }

    lastTouch.current = null;
    lastPinchDist.current = null;
  }, [canvasRef, stateRef, onSelectionChange]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    canvas.addEventListener('wheel', handleWheel, { passive: false });
    canvas.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    canvas.addEventListener('touchstart', handleTouchStart, { passive: true });
    canvas.addEventListener('touchmove', handleTouchMove, { passive: false });
    canvas.addEventListener('touchend', handleTouchEnd, { passive: true });

    return () => {
      canvas.removeEventListener('wheel', handleWheel);
      canvas.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      canvas.removeEventListener('touchstart', handleTouchStart);
      canvas.removeEventListener('touchmove', handleTouchMove);
      canvas.removeEventListener('touchend', handleTouchEnd);
    };
  }, [canvasRef, handleWheel, handleMouseDown, handleMouseMove, handleMouseUp, handleTouchStart, handleTouchMove, handleTouchEnd]);
}
