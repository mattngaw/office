import type { TileMap } from '../layout/tileMap';

interface Point {
  x: number;
  y: number;
}

/** BFS pathfinding on 4-connected tile grid. Returns array of tile coords or null. */
export function findPath(
  tileMap: TileMap,
  startX: number,
  startY: number,
  endX: number,
  endY: number,
): Point[] | null {
  const w = tileMap.width;
  const h = tileMap.height;

  // Clamp to bounds
  if (startX < 0 || startX >= w || startY < 0 || startY >= h) return null;
  if (endX < 0 || endX >= w || endY < 0 || endY >= h) return null;

  // If start == end, return empty path
  if (startX === endX && startY === endY) return [];

  // If destination is not walkable, fail
  if (!tileMap.isWalkable(endX, endY)) return null;

  const visited = new Set<number>();
  const parent = new Map<number, number>();
  const queue: number[] = [];

  const key = (x: number, y: number) => y * w + x;
  const startKey = key(startX, startY);
  const endKey = key(endX, endY);

  visited.add(startKey);
  queue.push(startKey);

  const dirs = [
    [0, -1], // up
    [0, 1],  // down
    [-1, 0], // left
    [1, 0],  // right
  ];

  let head = 0;
  while (head < queue.length) {
    const curr = queue[head++];
    const cx = curr % w;
    const cy = (curr - cx) / w;

    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;

      const nk = key(nx, ny);
      if (visited.has(nk)) continue;
      if (!tileMap.isWalkable(nx, ny)) continue;

      visited.add(nk);
      parent.set(nk, curr);
      queue.push(nk);

      if (nk === endKey) {
        // Reconstruct path
        const path: Point[] = [];
        let k = endKey;
        while (k !== startKey) {
          const px = k % w;
          const py = (k - px) / w;
          path.unshift({ x: px, y: py });
          k = parent.get(k)!;
        }
        return path;
      }
    }
  }

  return null; // no path found
}
