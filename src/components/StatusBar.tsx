import type { OfficeState } from '../engine/officeState';
import type { ConnectionStatus } from '../opencode/types';

interface StatusBarProps {
  stateRef: React.RefObject<OfficeState | null>;
  tick: number;
  mode: 'demo' | 'live';
  connectionStatus: ConnectionStatus;
}

export function StatusBar({ stateRef, tick, mode, connectionStatus }: StatusBarProps) {
  const state = stateRef.current;
  const agentCount = state?.characters.size ?? 0;
  const activeCount = state
    ? Array.from(state.characters.values()).filter(c => c.isActive).length
    : 0;

  let dotClass = 'status-bar__dot';
  let label = 'Demo Mode';

  if (mode === 'demo') {
    label = 'Demo Mode';
  } else {
    switch (connectionStatus) {
      case 'connected':
        label = 'Connected to OpenCode';
        break;
      case 'connecting':
        dotClass += ' status-bar__dot--warning';
        label = 'Connecting...';
        break;
      case 'error':
        dotClass += ' status-bar__dot--error';
        label = 'Reconnecting...';
        break;
      case 'disconnected':
        dotClass += ' status-bar__dot--error';
        label = 'Disconnected';
        break;
    }
  }

  return (
    <div className="status-bar">
      <div className="status-bar__item">
        <div className={dotClass} />
        <span>{label}</span>
      </div>
      <div className="status-bar__item">
        <span>{agentCount} agent{agentCount !== 1 ? 's' : ''}</span>
      </div>
      <div className="status-bar__item">
        <span>{activeCount} active</span>
      </div>
    </div>
  );
}
