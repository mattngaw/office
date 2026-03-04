import type { AgentTool } from '../engine/types';

const TOOL_MAP: Record<string, AgentTool> = {
  // Direct mappings
  bash: 'Bash',
  edit: 'Edit',
  write: 'Write',
  read: 'Read',
  grep: 'Grep',
  glob: 'Glob',
  webfetch: 'WebFetch',
  websearch: 'WebSearch',
  task: 'Task',

  // Aliases
  patch: 'Edit',
  list: 'Read',
  lsp: 'Read',
  todowrite: 'Task',
  todoread: 'Task',
  skill: 'Bash',
};

export function mapToolName(name: string): AgentTool {
  const normalized = name.toLowerCase().trim().replace(/[\s._-]+/g, '');
  if (TOOL_MAP[normalized]) return TOOL_MAP[normalized];

  // Heuristics for provider-specific or namespaced tools.
  if (normalized.includes('read') || normalized.includes('view') || normalized.includes('list')) return 'Read';
  if (normalized.includes('write')) return 'Write';
  if (normalized.includes('edit') || normalized.includes('patch')) return 'Edit';
  if (normalized.includes('grep') || normalized.includes('search')) return 'Grep';
  if (normalized.includes('glob')) return 'Glob';
  if (normalized.includes('bash') || normalized.includes('shell') || normalized.includes('exec')) return 'Bash';
  if (normalized.includes('task') || normalized.includes('todo')) return 'Task';
  if (normalized.includes('webfetch') || normalized.includes('fetch')) return 'WebFetch';
  if (normalized.includes('websearch')) return 'WebSearch';
  return 'none';
}
