// ── Connection state ──

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

// ── Filter mode ──

export type FilterMode =
  | { type: 'all' }
  | { type: 'project'; directory: string }
  | { type: 'session'; sessionID: string };

// ── OpenCode session ──

export interface OCSession {
  id: string;
  title: string;
  parentID?: string;
  directory: string;
}

// ── SSE event shapes (matches real OpenCode API) ──

export interface SessionEvent {
  type: 'session.created' | 'session.updated' | 'session.deleted';
  properties: {
    sessionID: string;
    session?: {
      id: string;
      title: string;
      parentID?: string;
      directory?: string;
    };
  };
}

export interface SessionIdleEvent {
  type: 'session.idle';
  properties: {
    sessionID: string;
  };
}

export interface MessagePartUpdatedEvent {
  type: 'message.part.updated';
  properties: {
    sessionID: string;
    part: {
      type: string;
      tool: string;
      state: { status: string };
      callID: string;
    };
  };
}

export interface PermissionEvent {
  type: 'permission.asked' | 'permission.replied';
  properties: {
    sessionID: string;
  };
}

export type GlobalEvent =
  | SessionEvent
  | SessionIdleEvent
  | MessagePartUpdatedEvent
  | PermissionEvent;

// ── REST response shapes ──

export interface SessionListItem {
  id: string;
  title: string;
  parentID?: string;
  directory?: string;
}
