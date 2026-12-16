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
  /** D-158: URL https resolvida pelo servidor; null sem configuração. Ausente em servidores anteriores. */
  stage_tool_url?: string | null;
  settings_path?: string;
  decisions_count: number;
  last_handoff: HistoryItem | null;
  claude_code: ClaudeCodeStatus | null;
  /** D-132/D-135: ausente em servidores anteriores. */
  commands?: CommandsStatus;
  git: { available: boolean; branch: string | null; ahead: number | null; upstream: string | null; changed_files: number | null };
  terminal: { slug: string; path: string; at: string; diverges: boolean } | null;
}

export interface ExecutionPart { id: string; name?: string; checkpoint?: boolean; ambiguous?: boolean }
export interface ExecutionPlan { source?: string; parts: ExecutionPart[]; checkpoints?: string[]; checkpoints_in_plan?: number; all_checkpointed?: boolean; next_part?: string | null }
/** Campos novos são opcionais: servidor anterior continua funcionando (card legado). */
export interface ClaudeCodeStatus {
  command: string; status: 'waiting' | 'running' | 'completed'; started_at?: string | null;
  part?: string | null; next_part?: string | null; plan?: ExecutionPlan | null;
}
export interface CommandsStatus { dir?: string; installed: boolean; outdated: string[]; missing: string[]; needs_update: boolean }

export interface TokenLevel { percent: number | null; level: 'ok' | 'warn' | 'over' }

/** Composição aproximada do pacote, em tokens estimados (D-065). */
export interface PackBreakdown { state: number; decisions: number; last_handoff: number; diff: number; files: number; template: number }
export interface PackFile { path: string; tokens: number }
export interface OmittedFile { path: string; reason: 'size' | 'binary' }
/** Filtros efêmeros do Raio-X (D-056): estado de UI mapeado para `exclude_files`/`include_diff` da API. Nunca persistidos. */
export interface PackFilters { excludedFiles: string[]; diffOff: boolean }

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
  /** Presentes a partir da T-003; ausentes = servidor sem Raio-X ("Composição indisponível"). */
  breakdown?: PackBreakdown;
  omitted?: OmittedFile[];
  /** Arquivos que o perfil incluiria mas foram excluídos pontualmente nesta montagem, com a estimativa atual. */
  excluded?: PackFile[];
  unknown_excludes?: string[];
  diff?: { profile: boolean; included: boolean };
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
  /** Metadados gravados depois do .md (D-092). null/ausente = o sidecar não foi gravado. */
  meta?: DropzoneMeta | null;
  metaError?: string | null;
}

/* ---- Perfis, presets de stack e templates (T-003) ---- */
export interface UsageTask { id: string; title: string; pipeline_version: number; active: boolean; stages: { id: string; label: string; current?: boolean }[] }
export interface Usage { pipeline: { id: string; label: string }[]; tasks: UsageTask[]; unreadable: { id: string; title: string; error: string }[] }
export interface StackPresetInfo { name: string; label: string; description: string; profiles?: Profiles }
export interface ProfilesOverview { profiles: Profiles; sha256: string; usage: Record<string, Usage>; presets: StackPresetInfo[] }
export interface StackPlan { preset: string; added: string[]; replaced: string[]; unchanged: string[] }
export interface ProfileProblem { key: string | null; field: string | null; index?: number; pattern?: string; message: string }

export interface TemplateWarning { code: 'unknown_variable' | 'missing_state' | 'missing_required_sections'; variable?: string; message: string }
export interface TemplateVariable { name: string; description: string }
export interface TemplateEntry {
  stage_id: string; label: string; tool: Tool; template: string; in_pipeline: boolean; exists: boolean;
  usage: { tasks: UsageTask[]; unreadable: { id: string; title: string; error: string }[] };
}
export interface TemplateDoc extends Omit<TemplateEntry, 'usage'> {
  content: string; sha256: string; warnings: TemplateWarning[]; variables: TemplateVariable[]; saved?: boolean; reset?: boolean;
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

/* ---- Inbox assistida (T-006, D-155/D-159/D-167) ---- */
export interface InboxFile {
  file: string;
  bytes: number;
  /** null: arquivo rejeitado antes da leitura (grande/ilegível) — não há hash utilizável. */
  sha256: string | null;
  ok: boolean;
  stage: string | null;
  to: string | null;
  decisions: { id: string; original?: string; text: string; renumbered?: boolean }[];
  errors: ValidationIssue[];
  warnings: { code: string; message: string }[];
}
export interface InboxListing {
  project: string;
  context: { task: string | null; stage: string | null };
  files: InboxFile[];
}
export interface InboxIngestOk extends IngestOk {
  inbox: { file: string; archived: boolean; archived_as: string | null; archive_error?: { code: string; message: string } };
}

export interface Decision { id: string; date: string; origin: string; text: string }

export interface ProjectListItem {
  slug: string;
  name: string;
  path: string;
  last_access: string;
  available: boolean;
  /** Só quando indisponível: 'missing' = pasta sem .ai-pipeline/project.json; 'invalid' = configuração ilegível (nunca candidata a prune). */
  unavailable_reason?: 'missing' | 'invalid';
  /** Confirmado pelo servidor (D-090). Nunca deduzir de `available:false`. */
  prune_candidate?: boolean;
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

/* ----- T-004 ----- */
export type OpenInTarget = 'folder' | 'dropzone' | 'vscode';
export interface GitChange { code: string; path: string; orig_path: string | null; secret_like: boolean }
export interface GitStatusResult {
  available: boolean;
  branch: string | null;
  detached?: boolean;
  upstream: string | null;
  ahead: number | null;
  behind: number | null;
  total: number | null;
  changes: GitChange[];
  truncated: boolean;
  error: string | null;
}
export interface DropzoneMeta {
  project_path: string; task: string; stage: string; profile: string; excluded_count: number; include_diff: boolean;
  saved_at: string; bytes: number; sha256: string;
}
/** GET /dropzone (D-093/D-103). `meta:null` com `exists:true` = arquivo legado ou de origem não confirmável. */
export interface DropzoneStatusResult {
  path: string; exists: boolean; bytes: number | null; meta: DropzoneMeta | null;
  modified_externally: boolean; stale: boolean; current: { task: string | null; stage: string | null } | null;
}
export interface RegistryEntry { slug: string; name: string; path: string }
export interface PruneResult { dry_run: boolean; candidates?: RegistryEntry[]; removed?: RegistryEntry[]; skipped?: RegistryEntry[]; still_candidates?: RegistryEntry[] }

// T-008 · settings-ui (D-178/D-179/D-184): envelope de GET/PUT /api/settings.
export type ToolUrlMap = Record<string, string>;
export interface ToolUrlsDoc { default: ToolUrlMap; projects: Record<string, ToolUrlMap> }
export interface SettingsDoc {
  path: string; exists: boolean; sha256: string; parse_error: string | null; warnings: string[];
  editor: string[] | null;
  tool_urls: ToolUrlsDoc;
  notifications: { external_ingest: boolean; inbox_ready: boolean };
  web_integration: { enabled: boolean };
}
export type SettingsSet = Partial<{ editor: string[] | null; tool_urls: ToolUrlsDoc; notifications: SettingsDoc['notifications']; web_integration: { enabled: boolean } }>;
