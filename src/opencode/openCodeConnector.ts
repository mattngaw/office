import type { OfficeState } from '../engine/officeState';
import type {
  ConnectionStatus, FilterMode, OCSession,
  GlobalEvent, SessionListItem,
} from './types';
import { mapToolName } from './toolMap';

type StatusCallback = (status: ConnectionStatus) => void;

export class OpenCodeConnector {
  private state: OfficeState;
  private baseUrl: string;
  private authHeader: string | null;
  private eventSource: EventSource | null = null;
  private filter: FilterMode = { type: 'all' };
  private onStatusChange: StatusCallback | null = null;
  private status: ConnectionStatus = 'disconnected';
  private retryCount = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private activityPollTimer: ReturnType<typeof setInterval> | null = null;
  private sessionRefreshTimer: ReturnType<typeof setInterval> | null = null;

  // Maps opencode sessionID → officeState character ID
  private sessionToChar: Map<string, string> = new Map();
  // Maps opencode sessionID → session metadata
  private sessions: Map<string, OCSession> = new Map();
  // Track which sessions are busy (activated by message.part.updated)
  private busySessions: Set<string> = new Set();
  private nextPalette = 0;

  constructor(state: OfficeState, baseUrl: string, auth?: { username?: string; password: string }) {
    this.state = state;
    this.baseUrl = baseUrl;
    this.authHeader = auth
      ? 'Basic ' + btoa((auth.username || 'opencode') + ':' + auth.password)
      : null;
  }

  setOnStatusChange(cb: StatusCallback): void {
    this.onStatusChange = cb;
  }

  private setStatus(status: ConnectionStatus): void {
    if (this.status === status) return;
    this.status = status;
    this.onStatusChange?.(status);
  }

  getStatus(): ConnectionStatus {
    return this.status;
  }

  getFilter(): FilterMode {
    return this.filter;
  }

  getKnownSessions(): { sessionID: string; title: string; directory: string }[] {
    return Array.from(this.sessions.values()).map(s => ({
      sessionID: s.id,
      title: s.title,
      directory: s.directory,
    }));
  }

  private fetchHeaders(): Record<string, string> {
    const h: Record<string, string> = {};
    if (this.authHeader) h['Authorization'] = this.authHeader;
    return h;
  }

  async start(): Promise<void> {
    this.setStatus('connecting');
    try {
      await this.bootstrap();
      this.connectSSE();
      this.startSessionRefreshPolling();
      this.startActivityPolling();
      this.setStatus('connected');
      this.retryCount = 0;
    } catch {
      this.setStatus('error');
      this.scheduleRetry();
    }
  }

  stop(): void {
    this.clearRetry();
    this.clearSessionRefreshPolling();
    this.clearActivityPolling();
    if (this.eventSource) {
      this.eventSource.close();
      this.eventSource = null;
    }
    for (const charId of this.sessionToChar.values()) {
      this.state.removeAgent(charId);
    }
    this.sessionToChar.clear();
    this.sessions.clear();
    this.busySessions.clear();
    this.nextPalette = 0;
    this.setStatus('disconnected');
  }

  setFilter(mode: FilterMode): void {
    this.filter = mode;
    for (const charId of this.sessionToChar.values()) {
      this.state.removeAgent(charId);
    }
    this.sessionToChar.clear();
    this.busySessions.clear();
    this.nextPalette = 0;
    this.bootstrap().catch(() => {});
  }

  // ── Bootstrap from REST ──

  private async bootstrap(): Promise<void> {
    const sessionList = await this.fetchSessionList();
    this.reconcileSessions(sessionList);
    for (const [sessionID, charID] of this.sessionToChar.entries()) {
      await this.syncSessionActivity(sessionID, charID);
    }
  }

  private async fetchSessionList(): Promise<SessionListItem[]> {
    const res = await fetch(`${this.baseUrl}/session`, {
      signal: AbortSignal.timeout(10000),
      headers: this.fetchHeaders(),
    });
    if (!res.ok) throw new Error(`Failed to fetch sessions: ${res.status}`);

    const data: SessionListItem[] | Record<string, SessionListItem> = await res.json();
    return Array.isArray(data) ? data : Object.values(data);
  }

  private reconcileSessions(sessionList: SessionListItem[]): void {
    const nextByID = new Map<string, SessionListItem>();
    for (const session of sessionList) {
      nextByID.set(session.id, session);
    }

    // Keep metadata map fresh and remove sessions that disappeared.
    for (const [sessionID] of this.sessions.entries()) {
      if (nextByID.has(sessionID)) continue;
      this.sessions.delete(sessionID);
      this.busySessions.delete(sessionID);
      const charId = this.sessionToChar.get(sessionID);
      if (charId) {
        this.state.removeAgent(charId);
        this.sessionToChar.delete(sessionID);
      }
    }

    for (const session of sessionList) {
      const existing = this.sessions.get(session.id);
      if (existing) {
        existing.title = session.title || existing.title;
        existing.parentID = session.parentID;
        existing.directory = session.directory || existing.directory;
      } else {
        this.sessions.set(session.id, {
          id: session.id,
          title: session.title || '',
          parentID: session.parentID,
          directory: session.directory || '',
        });
      }
    }

    // Ensure each visible session has a character and hidden sessions do not.
    for (const session of sessionList) {
      const shouldRender = !session.parentID && this.matchesFilter(session.id);
      const charId = this.sessionToChar.get(session.id);

      if (!shouldRender) {
        if (charId) {
          this.state.removeAgent(charId);
          this.sessionToChar.delete(session.id);
          this.busySessions.delete(session.id);
        }
        continue;
      }

      if (!charId) {
        const char = this.state.addAgent(
          this.getDisplayName(session.id, session.directory),
          this.nextPalette++ % 6,
        );
        this.sessionToChar.set(session.id, char.id);
        this.state.setAgentTask(char.id, session.title || '');
      } else {
        this.state.setAgentName(charId, this.getDisplayName(session.id, session.directory));
        this.state.setAgentTask(charId, session.title || '');
      }
    }

    // Remove dangling characters whose sessions are gone/hidden.
    for (const [sessionID, charId] of this.sessionToChar.entries()) {
      const session = this.sessions.get(sessionID);
      if (session && !session.parentID && this.matchesFilter(sessionID)) continue;
      this.state.removeAgent(charId);
      this.sessionToChar.delete(sessionID);
      this.busySessions.delete(sessionID);
    }
  }

  private matchesFilter(sessionID: string): boolean {
    if (this.filter.type === 'all') return true;
    if (this.filter.type === 'session') return this.filter.sessionID === sessionID;
    if (this.filter.type === 'project') {
      const session = this.sessions.get(sessionID);
      return session?.directory === this.filter.directory;
    }
    return false;
  }

  // ── SSE connection ──

  private connectSSE(): void {
    if (this.eventSource) {
      this.eventSource.close();
    }

    // EventSource doesn't support custom headers, so auth must go through
    // the Vite proxy or be unnecessary. For direct connections with auth,
    // we'd need a polyfill. The proxy strips the need for auth.
    this.eventSource = new EventSource(`${this.baseUrl}/event`);

    this.eventSource.onmessage = (ev) => {
      try {
        const event: GlobalEvent = JSON.parse(ev.data);
        this.handleEvent(event);
      } catch {
        // Ignore malformed events
      }
    };

    this.eventSource.onerror = () => {
      if (this.status === 'disconnected') return;
      this.eventSource?.close();
      this.eventSource = null;
      this.setStatus('error');
      this.scheduleRetry();
    };
  }

  // ── Event handlers ──

  private handleEvent(event: GlobalEvent): void {
    switch (event.type) {
      case 'session.created':
        this.onSessionCreated(event.properties);
        break;
      case 'session.updated':
        this.onSessionUpdated(event.properties);
        break;
      case 'session.deleted':
        this.onSessionDeleted(event.properties);
        break;
      case 'session.idle':
        this.onSessionIdle(event.properties);
        break;
      case 'message.part.updated':
        this.onMessagePartUpdated(event.properties);
        break;
      case 'permission.asked':
        this.onPermissionAsked(event.properties);
        break;
    }
  }

  private onSessionCreated(props: { sessionID: string; session?: { id: string; title: string; parentID?: string; directory?: string } }): void {
    const { sessionID, session } = props;

    this.sessions.set(sessionID, {
      id: sessionID,
      title: session?.title || '',
      parentID: session?.parentID,
      directory: session?.directory || '',
    });

    if (session?.parentID) return;
    if (!this.matchesFilter(sessionID)) return;
    if (this.sessionToChar.has(sessionID)) return;

    const char = this.state.addAgent(
      this.getDisplayName(sessionID, session?.directory),
      this.nextPalette++ % 6,
    );
    this.sessionToChar.set(sessionID, char.id);

    if (session?.title) {
      this.state.setAgentTask(char.id, session.title);
    }
  }

  private onSessionUpdated(props: { sessionID: string; session?: { id: string; title: string; parentID?: string; directory?: string } }): void {
    const { sessionID, session } = props;

    const existing = this.sessions.get(sessionID);
    let nextDirectory: string | undefined;
    if (existing && session) {
      existing.title = session.title || existing.title;
      existing.directory = session.directory || existing.directory;
      nextDirectory = existing.directory;
    } else if (session?.directory) {
      nextDirectory = session.directory;
    }

    const charId = this.sessionToChar.get(sessionID);
    if (charId) {
      this.state.setAgentTask(charId, session?.title || this.sessions.get(sessionID)?.title || '');
      this.state.setAgentName(charId, this.getDisplayName(sessionID, nextDirectory));
    }
  }

  private onSessionDeleted(props: { sessionID: string }): void {
    const { sessionID } = props;
    const charId = this.sessionToChar.get(sessionID);
    if (charId) {
      this.state.removeAgent(charId);
      this.sessionToChar.delete(sessionID);
    }
    this.sessions.delete(sessionID);
    this.busySessions.delete(sessionID);
  }

  private onSessionIdle(props: { sessionID: string }): void {
    const charId = this.sessionToChar.get(props.sessionID);
    if (!charId) return;
    this.busySessions.delete(props.sessionID);
    this.state.setAgentActive(charId, false);
    this.state.showBubble(charId, 'complete');
  }

  private onMessagePartUpdated(props: { sessionID: string; part: { type: string; tool: string; state: { status: string }; callID: string } }): void {
    const charId = this.sessionToChar.get(props.sessionID);
    if (!charId) return;
    const status = props.part?.state?.status?.toLowerCase?.() || '';
    const isTerminal = status === 'completed'
      || status === 'complete'
      || status === 'done'
      || status === 'failed'
      || status === 'error'
      || status === 'cancelled'
      || status === 'canceled'
      || status === 'stopped';

    if (!isTerminal && !this.busySessions.has(props.sessionID)) {
      this.busySessions.add(props.sessionID);
      this.state.setAgentActive(charId, true);
    } else if (isTerminal && this.busySessions.has(props.sessionID)) {
      this.busySessions.delete(props.sessionID);
      this.state.setAgentActive(charId, false);
    }

    if (!isTerminal && props.part?.tool) {
      const tool = mapToolName(props.part.tool);
      this.state.setAgentTool(charId, tool);
    }
  }

  private onPermissionAsked(props: { sessionID: string }): void {
    const charId = this.sessionToChar.get(props.sessionID);
    if (charId) {
      this.state.showBubble(charId, 'permission');
    }
  }

  // ── Reconnect logic ──

  private scheduleRetry(): void {
    this.clearRetry();
    this.retryCount++;
    const delay = Math.min(15000, 2000 + (this.retryCount - 1) * 3000);

    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      this.setStatus('connecting');
      this.bootstrap()
        .then(() => {
          this.connectSSE();
          this.startSessionRefreshPolling();
          this.startActivityPolling();
          this.setStatus('connected');
          this.retryCount = 0;
        })
        .catch(() => {
          this.setStatus('error');
          this.scheduleRetry();
        });
    }, delay);
  }

  private clearRetry(): void {
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  private startSessionRefreshPolling(): void {
    this.clearSessionRefreshPolling();
    this.sessionRefreshTimer = setInterval(() => {
      this.fetchSessionList()
        .then((sessionList) => {
          this.reconcileSessions(sessionList);
        })
        .catch(() => {
          // Non-fatal: SSE/retry will handle disconnections.
        });
    }, 3000);
  }

  private clearSessionRefreshPolling(): void {
    if (this.sessionRefreshTimer) {
      clearInterval(this.sessionRefreshTimer);
      this.sessionRefreshTimer = null;
    }
  }

  private startActivityPolling(): void {
    this.clearActivityPolling();
    this.activityPollTimer = setInterval(() => {
      for (const [sessionID, charId] of this.sessionToChar.entries()) {
        this.syncSessionActivity(sessionID, charId).catch(() => {});
      }
    }, 3000);
  }

  private clearActivityPolling(): void {
    if (this.activityPollTimer) {
      clearInterval(this.activityPollTimer);
      this.activityPollTimer = null;
    }
  }

  private async syncSessionActivity(sessionID: string, charId: string): Promise<void> {
    try {
      const res = await fetch(`${this.baseUrl}/session/${encodeURIComponent(sessionID)}/message?limit=5`, {
        signal: AbortSignal.timeout(3000),
        headers: this.fetchHeaders(),
      });
      if (!res.ok) return;
      const data = await res.json();
      if (!Array.isArray(data) || data.length === 0) return;

      const recentMessages = data.slice(-12);
      const assistantMessages = recentMessages.filter(
        (message: any) => message?.info?.role === 'assistant',
      );
      const latestAssistant = assistantMessages[assistantMessages.length - 1];

      let latestToolName: string | null = null;
      let hasRunningToolPart = false;

      for (let m = assistantMessages.length - 1; m >= 0; m--) {
        const message = assistantMessages[m];
        const parts = Array.isArray(message?.parts) ? message.parts : [];
        for (let i = parts.length - 1; i >= 0; i--) {
          const part = parts[i];
          if (part?.type !== 'tool' || !part?.tool) continue;

          const status = String(part?.state?.status || '').toLowerCase();
          const isTerminal = status === 'completed'
            || status === 'complete'
            || status === 'done'
            || status === 'failed'
            || status === 'error'
            || status === 'cancelled'
            || status === 'canceled'
            || status === 'stopped';

          if (!latestToolName) {
            latestToolName = String(part.tool);
          }
          if (!isTerminal) {
            hasRunningToolPart = true;
            latestToolName = String(part.tool);
            break;
          }
        }
        if (hasRunningToolPart) break;
      }

      const assistantInProgress = Boolean(
        latestAssistant
        && !latestAssistant?.info?.time?.completed,
      );
      const shouldBeActive = hasRunningToolPart || assistantInProgress;

      if (shouldBeActive) {
        this.busySessions.add(sessionID);
        this.state.setAgentActive(charId, true);
        if (latestToolName) {
          this.state.setAgentTool(charId, mapToolName(latestToolName));
        } else {
          this.state.setAgentTool(charId, 'none');
        }
        return;
      }

      if (this.busySessions.has(sessionID)) {
        this.busySessions.delete(sessionID);
        this.state.setAgentActive(charId, false);
      }
      this.state.setAgentTool(charId, 'none');
    } catch {
      // Non-fatal polling fallback.
    }
  }

  private getDisplayName(sessionID: string, directory?: string): string {
    if (directory) {
      const segment = directory.split(/[\\/]/).filter(Boolean).pop();
      if (segment) return segment;
    }
    return `S-${sessionID.slice(0, 6)}`;
  }
}
