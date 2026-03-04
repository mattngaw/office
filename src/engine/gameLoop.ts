import { MAX_DELTA } from '../constants';

export type UpdateCallback = (dt: number) => void;
export type RenderCallback = () => void;

export class GameLoop {
  private running = false;
  private rafId = 0;
  private lastTime = 0;
  private onUpdate: UpdateCallback;
  private onRender: RenderCallback;

  constructor(onUpdate: UpdateCallback, onRender: RenderCallback) {
    this.onUpdate = onUpdate;
    this.onRender = onRender;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTime = performance.now();
    this.tick();
  }

  stop(): void {
    this.running = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  private tick = (): void => {
    if (!this.running) return;

    const now = performance.now();
    let dt = (now - this.lastTime) / 1000;
    this.lastTime = now;

    // Clamp delta to prevent large jumps (e.g. tab was backgrounded)
    dt = Math.min(dt, MAX_DELTA);

    this.onUpdate(dt);
    this.onRender();

    this.rafId = requestAnimationFrame(this.tick);
  };
}
