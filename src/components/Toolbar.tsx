import { zoomIn, zoomOut } from '../engine/camera';
import type { OfficeState } from '../engine/officeState';
import type { FilterMode } from '../opencode/types';

interface ToolbarProps {
  stateRef: React.RefObject<OfficeState | null>;
  tick: number;
  mode: 'demo' | 'live';
  filter: FilterMode;
  onFilterChange: (filter: FilterMode) => void;
  sessions: { sessionID: string; title: string; directory: string }[];
}

function encodeFilter(filter: FilterMode): string {
  switch (filter.type) {
    case 'all': return 'all';
    case 'project': return `project:${filter.directory}`;
    case 'session': return `session:${filter.sessionID}`;
  }
}

function decodeFilter(value: string): FilterMode {
  if (value === 'all') return { type: 'all' };
  if (value.startsWith('project:')) return { type: 'project', directory: value.slice(8) };
  if (value.startsWith('session:')) return { type: 'session', sessionID: value.slice(8) };
  return { type: 'all' };
}

export function Toolbar({ stateRef, tick, mode, filter, onFilterChange, sessions }: ToolbarProps) {
  const state = stateRef.current;
  const isFollowing = state?.camera.followId != null;

  // Collect unique project directories
  const projects = [...new Set(sessions.map(s => s.directory).filter(Boolean))];

  return (
    <div className="toolbar">
      <span className="toolbar__title">Pixel Office</span>

      {mode === 'live' && (
        <>
          <div className="toolbar__separator" />
          <select
            className="toolbar__select"
            value={encodeFilter(filter)}
            onChange={e => onFilterChange(decodeFilter(e.target.value))}
          >
            <option value="all">All Sessions</option>
            {projects.length > 0 && (
              <optgroup label="Projects">
                {projects.map(dir => (
                  <option key={dir} value={`project:${dir}`}>
                    {dir.split('/').filter(Boolean).pop() || dir}
                  </option>
                ))}
              </optgroup>
            )}
            {sessions.length > 0 && (
              <optgroup label="Sessions">
                {sessions.map(s => (
                  <option key={s.sessionID} value={`session:${s.sessionID}`}>
                    {s.title || s.sessionID.slice(0, 8)}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </>
      )}

      <button
        className="toolbar__btn"
        onClick={() => state && zoomOut(state.camera)}
        title="Zoom out"
      >
        -
      </button>
      <button
        className="toolbar__btn"
        onClick={() => state && zoomIn(state.camera)}
        title="Zoom in"
      >
        +
      </button>
      <button
        className={`toolbar__btn ${isFollowing ? 'toolbar__btn--active' : ''}`}
        onClick={() => {
          if (!state) return;
          if (isFollowing) {
            state.camera.followId = null;
          } else {
            const first = state.characters.values().next().value;
            if (first) {
              state.camera.followId = (first as import('../engine/types').Character).id;
            }
          }
        }}
        title="Follow agent"
      >
        {isFollowing ? '👁' : '◎'}
      </button>
    </div>
  );
}
