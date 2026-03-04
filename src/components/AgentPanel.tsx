import type { Character } from '../engine/types';
import type { OfficeState } from '../engine/officeState';
import { TOOL_COLORS } from '../sprites/characters.sprites';

interface AgentPanelProps {
  stateRef: React.RefObject<OfficeState | null>;
  tick: number; // force re-render
}

export function AgentPanel({ stateRef, tick }: AgentPanelProps) {
  const state = stateRef.current;
  if (!state) return null;

  const characters = Array.from(state.characters.values())
    .filter(c => c.visible || c.matrixEffect === 'spawning')
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="agent-panel">
      <div className="agent-panel__title">Agents</div>
      {characters.map(char => (
        <AgentCard
          key={char.id}
          char={char}
          onClick={() => {
            state.selectCharacter(char.id);
          }}
        />
      ))}
      {characters.length === 0 && (
        <div style={{ color: 'var(--text-muted)', fontSize: 11, padding: 8, textAlign: 'center' }}>
          No agents active
        </div>
      )}
    </div>
  );
}

function AgentCard({ char, onClick }: { char: Character; onClick: () => void }) {
  const toolColor = TOOL_COLORS[char.currentTool] || 'var(--text-muted)';
  const toolLabel = char.currentTool === 'none' ? 'Working' : char.currentTool;

  return (
    <div
      className={`agent-card ${char.selected ? 'agent-card--selected' : ''}`}
      onClick={onClick}
    >
      <div className="agent-card__header">
        <div
          className={`agent-card__dot ${char.isActive ? 'agent-card__dot--active' : 'agent-card__dot--idle'}`}
        />
        <span className="agent-card__name">{char.name}</span>
        {char.isActive && (
          <span className="agent-card__tool" style={{ color: toolColor }}>
            {toolLabel}
          </span>
        )}
      </div>
      {char.taskDescription && (
        <div className="agent-card__task">{char.taskDescription}</div>
      )}
      {!char.isActive && !char.taskDescription && (
        <div className="agent-card__task">idle</div>
      )}
    </div>
  );
}
