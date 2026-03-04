// ── Tile dimensions ──
export const TILE_SIZE = 16;
export const CHAR_WIDTH = 16;
export const CHAR_HEIGHT = 24;

// ── Movement ──
export const WALK_SPEED = 48;           // pixels per second
export const WALK_FRAME_DURATION = 0.15; // seconds per walk frame
export const TYPE_FRAME_DURATION = 0.3;  // seconds per type frame
export const READ_FRAME_DURATION = 0.5;  // seconds per read frame

// ── Camera ──
export const MIN_ZOOM = 1;
export const MAX_ZOOM = 6;
export const DEFAULT_ZOOM = 3;
export const ZOOM_STEP = 0.5;
export const CAMERA_LERP = 0.08;        // smooth follow speed

// ── Wander ──
export const WANDER_MIN_DELAY = 2;      // seconds before next wander
export const WANDER_MAX_DELAY = 6;
export const WANDER_LIMIT = 3;          // wanders before returning to seat

// ── Seat rest ──
export const SEAT_REST_MIN = 1;         // seconds to linger at desk after deactivation
export const SEAT_REST_MAX = 3;

// ── Matrix effect ──
export const MATRIX_DURATION = 1.5;     // seconds for full spawn/despawn
export const MATRIX_CHARS = '01アイウエオカキクケコサシスセソ';
export const MATRIX_COLOR = '#00ff41';

// ── Bubble ──
export const BUBBLE_TOOL_DURATION = 3;
export const BUBBLE_WAITING_DURATION = 5;
export const BUBBLE_PERMISSION_DURATION = 4;
export const BUBBLE_COMPLETE_DURATION = 3;

// ── Simulation timing ──
export const SIM_ACTIVITY_MIN = 5;      // seconds between activity changes
export const SIM_ACTIVITY_MAX = 10;
export const SIM_TOOL_CHANGE_MIN = 3;
export const SIM_TOOL_CHANGE_MAX = 15;
export const SIM_TASK_MIN = 20;
export const SIM_TASK_MAX = 120;
export const SIM_SPAWN_DELAY = 0.8;     // stagger between agent spawns
export const SIM_INITIAL_AGENTS = 4;
export const SIM_MIN_AGENTS = 3;
export const SIM_MAX_AGENTS = 6;

// ── Colors ──
export const COLORS = {
  // Floor
  floor: '#2a2a3e',
  floorAlt: '#282840',
  floorGrid: '#1e1e32',

  // Walls
  wallTop: '#3d3d5c',
  wallFront: '#2d2d47',
  wallDark: '#1a1a2e',

  // Door
  door: '#4a3728',
  doorFrame: '#5c4a3a',

  // UI
  bgDark: '#0d0d1a',
  bgPanel: '#141428',
  bgPanelHover: '#1a1a35',
  border: '#2a2a4a',
  textPrimary: '#e0e0f0',
  textSecondary: '#8888aa',
  textMuted: '#555577',
  accent: '#7c5cbf',
  accentBright: '#9b7fd4',
  success: '#4ade80',
  warning: '#fbbf24',
  error: '#f87171',

  // Selection
  selectionOutline: '#ffffff',

  // Matrix
  matrixGreen: '#00ff41',
  matrixDark: '#003b00',
} as const;

// ── Agent names ──
export const AGENT_NAMES = [
  'Claude', 'Nova', 'Sage', 'Atlas',
  'Echo', 'Pixel', 'Byte', 'Spark',
  'Flux', 'Neon', 'Drift', 'Cipher',
];

// ── Tools list ──
export const AGENT_TOOLS = [
  'Edit', 'Write', 'Read', 'Grep', 'Glob',
  'Bash', 'WebFetch', 'WebSearch', 'Task',
] as const;

// ── Task descriptions ──
export const TASK_DESCRIPTIONS = [
  'Refactoring auth module',
  'Writing unit tests',
  'Fixing login bug',
  'Updating API endpoints',
  'Reviewing pull request',
  'Optimizing database queries',
  'Adding input validation',
  'Implementing dark mode',
  'Debugging memory leak',
  'Migrating to TypeScript',
  'Setting up CI pipeline',
  'Writing documentation',
  'Adding error handling',
  'Implementing caching',
  'Fixing CSS layout',
  'Adding search feature',
  'Upgrading dependencies',
  'Implementing WebSocket',
  'Building dashboard',
  'Adding rate limiting',
];

// ── Delta time ──
export const MAX_DELTA = 0.1;           // clamp delta to prevent tunneling
export const TARGET_FPS = 60;
