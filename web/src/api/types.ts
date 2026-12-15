export type Tool = 'gemini' | 'claude-web' | 'chatgpt' | 'claude-code' | 'outro';
export const TOOLS: Tool[] = ['gemini', 'claude-web', 'chatgpt', 'claude-code', 'outro'];
export const TOOL_LABEL: Record<Tool, string> = {
  gemini: 'Gemini',
  'claude-web': 'Claude Web',
  chatgpt: 'ChatGPT',
  'claude-code': 'Claude Code',
  outro: 'Outro',
};

export interface StageDef {
  id: string;
  label: string;
  tool: Tool;
  role: string;
  template: string;
  required_sections: string[];
  context_profile: string;
  token_limit: number | null;
}
export interface Pipeline {
  version: number;
  stages: StageDef[];
}
export interface Profile {
  include: string[];
  exclude?: string[];
  diff?: boolean;
}
export type Profiles = Record<string, Profile>;

export interface TaskSummary {
  id: string;
  title: string;
  status: 'open' | 'done' | 'closed';
  current_stage: string | null;
  active?: boolean;
  /** Versão do snapshot da pipeline da tarefa (D-043); ausente = não informado pelo servidor. */
  pipeline_version?: number;
}

export interface HistoryItem {
  file: string;
  seq: number;
  stage: string | null;
  tool: Tool | null;
  mtime: string;
  bytes: number;
  legacy: boolean;
}

export interface Workspace {
  generated_at: string;
  project: { slug: string; name: string; path: string };
  profiles: string[];
  contract: { version: number | null; pipeline_version: number; outdated: boolean };
  tasks: TaskSummary[];
  task: { id: string; title: string; status: 'open' | 'done' | 'closed'; current_stage: string | null; pipeline_version: number } | null;
  pipeline: { version: number; stages: { id: string; label: string; tool: Tool; state: 'done' | 'current' | 'pending' }[] } | null;
  stage: {
    id: string; label: string; tool: Tool; role: string; context_profile: string;
    token_limit: number | null; required_sections: string[];
  } | null;
  next_stage: { id: string; label: string; tool: Tool } | null;
  decisions_count: number;
  last_handoff: HistoryItem | null;
  claude_code: { command: string; status: 'waiting' | 'running' | 'completed'; started_at?: string | null } | null;
  git: { available: boolean; branch: string | null; ahead: number | null; upstream: string | null; changed_files: number | null };
  terminal: { slug: string; path: string; at: string; diverges: boolean } | null;
}

export interface TokenLevel { percent: number | null; level: 'ok' | 'warn' | 'over' }

export interface PackResult {
  project: string;
  task: string;
  stage: string;
  stage_label: string;
  tool: Tool;
  profile: string;
  tokens: number;
  limit: number | null;
  level: TokenLevel | null;
  over_limit: boolean;
  files: { path: string; tokens: number }[];
  redactions: number;
  dropzone_path: string;
  text?: string;
}

export interface DropzoneResult {
  project: string;
  task: string;
  path: string;
  name: string;
  bytes: number;
  prompt: string;
  tokens: { full: number; prompt: number };
  stage: string;
}

export interface ValidationIssue {
  code: string;
  message: string;
  field?: string;
  expected?: string;
  received?: string;
  sections?: string[];
}

export interface IngestOk {
  ok: true;
  file: string;
  stage: string;
  to: string | null;
  decisions: { id: string; original: string; text: string; renumbered: boolean }[];
  warnings: { code: string; message: string }[];
  workspace: Workspace;
  replayed?: boolean;
}
export interface IngestRejected {
  ok: false;
  errors: ValidationIssue[];
  warnings: { code: string; message: string }[];
  reformatRequest: string;
}

export interface Decision { id: string; date: string; origin: string; text: string }

export interface ProjectListItem {
  slug: string;
  name: string;
  path: string;
  last_access: string;
  available: boolean;
  active_task: { id: string; title: string } | null;
}

export interface BrowseResult {
  path: string;
  parent: string | null;
  entries: { name: string; path: string; is_project: boolean; hidden?: boolean }[];
  roots: string[];
  home: string;
  is_project?: boolean;
}

export interface ValidatePathResult {
  ok: boolean;
  errors: { field: string; code: string; message: string }[];
  already_initialized?: boolean;
  suggested: { name: string; slug: string } | null;
}
