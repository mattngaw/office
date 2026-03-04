import { useRef, useEffect, useState, useCallback } from 'react';
import { OfficeState } from './engine/officeState';
import { SimulationController } from './simulation/simulationController';
import { OpenCodeConnector } from './opencode';
import type { ConnectionStatus, FilterMode } from './opencode';
import { OfficeCanvas } from './components/OfficeCanvas';
import { AgentPanel } from './components/AgentPanel';
import { Toolbar } from './components/Toolbar';
import { StatusBar } from './components/StatusBar';

/** Try to reach an OpenCode server at the given URL */
async function probeServer(url: string): Promise<boolean> {
  try {
    const res = await fetch(`${url}/session`, { signal: AbortSignal.timeout(8000) });
    return res.ok;
  } catch {
    return false;
  }
}

/** Discover a reachable OpenCode endpoint */
async function discoverServer(): Promise<string | null> {
  // Vite dev middleware aggregates all local opencode servers.
  if (await probeServer('/api/_opencode')) return '/api/_opencode';
  return null;
}

export default function App() {
  const stateRef = useRef<OfficeState | null>(null);
  const simRef = useRef<SimulationController | null>(null);
  const connectorRef = useRef<OpenCodeConnector | null>(null);
  const [tick, setTick] = useState(0);
  const [mode, setMode] = useState<'demo' | 'live'>('demo');
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('disconnected');
  const [filter, setFilter] = useState<FilterMode>({ type: 'all' });
  const [sessions, setSessions] = useState<{ sessionID: string; title: string; directory: string }[]>([]);

  if (!stateRef.current) {
    stateRef.current = new OfficeState();
  }

  useEffect(() => {
    const state = stateRef.current!;
    let cancelled = false;

    state.setOnChange(() => {
      setTick(t => t + 1);
    });

    function startDemo() {
      if (cancelled) return;
      const sim = new SimulationController(state);
      simRef.current = sim;
      sim.start();
      setMode('demo');
      setConnectionStatus('disconnected');
    }

    function startLive(connector: OpenCodeConnector) {
      if (cancelled) return;
      connectorRef.current = connector;
      setMode('live');

      const refreshSessions = () => {
        if (connectorRef.current) {
          setSessions(connectorRef.current.getKnownSessions());
        }
      };
      const sessionInterval = setInterval(refreshSessions, 2000);
      refreshSessions();

      connector.setOnStatusChange((status) => {
        setConnectionStatus(status);
      });
      setConnectionStatus(connector.getStatus());

      (connector as any)._sessionInterval = sessionInterval;
    }

    discoverServer().then(serverUrl => {
      if (cancelled || !serverUrl) {
        startDemo();
        return;
      }
      const connector = new OpenCodeConnector(state, serverUrl);
      connector.start().then(() => startLive(connector)).catch(() => startDemo());
    });

    return () => {
      cancelled = true;
      if (simRef.current) {
        simRef.current.stop();
        simRef.current = null;
      }
      if (connectorRef.current) {
        const interval = (connectorRef.current as any)._sessionInterval;
        if (interval) clearInterval(interval);
        connectorRef.current.stop();
        connectorRef.current = null;
      }
    };
  }, []);

  const handleSelectionChange = useCallback(() => {
    setTick(t => t + 1);
  }, []);

  const handleFilterChange = useCallback((newFilter: FilterMode) => {
    setFilter(newFilter);
    if (connectorRef.current) {
      connectorRef.current.setFilter(newFilter);
    }
  }, []);

  return (
    <div className="app">
      <Toolbar
        stateRef={stateRef}
        tick={tick}
        mode={mode}
        filter={filter}
        onFilterChange={handleFilterChange}
        sessions={sessions}
      />
      <div className="canvas-container">
        <OfficeCanvas stateRef={stateRef} onSelectionChange={handleSelectionChange} />
      </div>
      <AgentPanel stateRef={stateRef} tick={tick} />
      <StatusBar
        stateRef={stateRef}
        tick={tick}
        mode={mode}
        connectionStatus={connectionStatus}
      />
    </div>
  );
}
