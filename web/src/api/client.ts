import type {
  BrowseResult, Decision, DropzoneResult, HistoryItem, IngestOk, IngestRejected, PackResult, Pipeline,
  ProjectListItem, Profiles, TaskSummary, ValidatePathResult, Workspace, PackFilters, ProfilesOverview, StackPlan, StackPresetInfo,
  InboxListing, InboxIngestOk, TemplateDoc, TemplateEntry, TemplateVariable, OpenInTarget, GitStatusResult, DropzoneStatusResult, PruneResult, SettingsDoc, SettingsSet,
} from './types';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
  }
  /** Sem resposta do servidor: não sabemos se a operação foi aplicada (004: reconciliar antes de repetir). */
  get isNetwork() {
    return this.status === 0;
  }
}

async function request<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      signal,
      headers: body !== undefined ? { 'content-type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new ApiError(0, 'network', 'Sem conexão com o servidor local.');
  }
  let json: any = null;
  try {
    json = await res.json();
  } catch {
    /* corpo vazio ou não-JSON */
  }
  if (!res.ok) {
    // ingestão rejeitada tem corpo próprio (422 { ok:false, errors, reformatRequest })
    if (json && json.ok === false && Array.isArray(json.errors)) throw new RejectedError(json as IngestRejected);
    throw new ApiError(res.status, json?.error?.code ?? 'http_error', json?.error?.message ?? `Erro ${res.status}`, json?.error?.details);
  }
  return json as T;
}

export class RejectedError extends Error {
  constructor(public result: IngestRejected) {
    super('handoff rejeitado');
  }
}

function filterBody(f?: PackFilters) {
  if (!f) return {};
  return { ...(f.excludedFiles.length ? { exclude_files: f.excludedFiles } : {}), ...(f.diffOff ? { include_diff: false } : {}) };
}

const p = (slug: string) => `/api/projects/${encodeURIComponent(slug)}`;

export const api = {
  projects: () => request<{ projects: ProjectListItem[]; last: string | null }>('GET', '/api/projects'),
  workspace: (slug: string, signal?: AbortSignal) => request<Workspace>('GET', `${p(slug)}/workspace`, undefined, signal),
  openProject: (slug: string) => request<Workspace>('POST', `${p(slug)}/open`, {}),
  registerProject: (path: string) => request<{ project: ProjectListItem }>('POST', '/api/projects/register', { path }),
  validatePath: (path: string, slug?: string) => request<ValidatePathResult>('POST', '/api/projects/validate', { path, slug }),
  createProject: (body: unknown) =>
    request<{ project: ProjectListItem; created: string[]; claude_md: string; contract: string }>('POST', '/api/projects', body),
  browse: (path?: string) => request<BrowseResult>('GET', `/api/fs/browse${path !== undefined ? `?path=${encodeURIComponent(path)}` : ''}`),
  presets: () => request<{ presets: { name: string; source: string; stages: number }[] }>('GET', '/api/presets'),
  preset: (name: string) => request<{ name: string; pipeline: Pipeline }>('GET', `/api/presets/${encodeURIComponent(name)}`),

  pipeline: (slug: string) =>
    request<{ pipeline: Pipeline; profiles: Profiles; contract: { version: number | null; outdated: boolean } }>('GET', `${p(slug)}/pipeline`),
  validatePipeline: (pipeline: Pipeline, profiles?: Profiles) =>
    request<{ ok: boolean; errors: string[] }>('POST', '/api/pipeline/validate', { pipeline, profiles }),
  savePipeline: (slug: string, pipeline: Pipeline) =>
    request<{ pipeline: Pipeline; tasks_on_older_version: { id: string; pipeline_version: number }[]; contract: { outdated: boolean } }>(
      'PUT', `${p(slug)}/pipeline`, { pipeline }),
  savePreset: (slug: string, name: string) => request<{ name: string; path: string }>('POST', `${p(slug)}/pipeline/preset`, { name }),
  contract: (slug: string, fresh = false) =>
    request<{ text: string; outdated: boolean; version: number | null; pipeline_version: number }>('GET', `${p(slug)}/contract${fresh ? '?fresh=1' : ''}`),
  regenerateContract: (slug: string) => request<{ text: string; outdated: boolean }>('POST', `${p(slug)}/contract/regenerate`, {}),

  tasks: (slug: string) => request<{ tasks: TaskSummary[] }>('GET', `${p(slug)}/tasks`),
  createTask: (slug: string, title: string, goal?: string) =>
    request<{ task: TaskSummary; workspace: Workspace }>('POST', `${p(slug)}/tasks`, goal && goal.trim() ? { title, goal } : { title }),
  closeTask: (slug: string, id: string) => request<Workspace>('POST', `${p(slug)}/tasks/${id}/close`, {}),
  reopenTask: (slug: string, id: string) => request<Workspace>('POST', `${p(slug)}/tasks/${id}/reopen`, {}),
  focusTask: (slug: string, id: string) => request<Workspace>('POST', `${p(slug)}/tasks/${id}/focus`, {}),
  handoffs: (slug: string, id: string) => request<{ task: string; handoffs: HistoryItem[] }>('GET', `${p(slug)}/tasks/${id}/handoffs`),
  handoff: (slug: string, id: string, file: string) =>
    request<{ task: string; file: string; content: string }>('GET', `${p(slug)}/tasks/${id}/handoffs/${encodeURIComponent(file)}`),
  lastHandoff: (slug: string) =>
    request<{ task: string | null; handoff: (HistoryItem & { content: string }) | null }>('GET', `${p(slug)}/last-handoff`),
  decisions: (slug: string) => request<{ decisions: Decision[] }>('GET', `${p(slug)}/decisions`),

  // Pack e Dropzone recebem os MESMOS filtros efêmeros (D-066/D-076): `exclude_files` e `include_diff:false`.
  pack: (slug: string, profile: string | undefined, signal?: AbortSignal, filters?: PackFilters) =>
    request<PackResult>('POST', `${p(slug)}/pack`, { profile, ...filterBody(filters) }, signal),
  dropzone: (slug: string, profile: string | undefined, filters?: PackFilters) =>
    request<DropzoneResult>('POST', `${p(slug)}/dropzone`, { profile, ...filterBody(filters) }),

  profiles: (slug: string) => request<ProfilesOverview>('GET', `${p(slug)}/profiles`),
  saveProfiles: (slug: string, profiles: Profiles, baseSha256?: string) =>
    request<Omit<ProfilesOverview, 'presets'>>('PUT', `${p(slug)}/profiles`, { profiles, base_sha256: baseSha256 }),
  stackPlan: (slug: string, preset: string) => request<{ plan: StackPlan; profiles: Profiles }>('POST', `${p(slug)}/profiles/stack-plan`, { preset }),
  applyStack: (slug: string, preset: string, replace: boolean) =>
    request<Omit<ProfilesOverview, 'presets'> & { plan: StackPlan }>('POST', `${p(slug)}/profiles/apply-stack`, { preset, replace }),
  stackPresets: () => request<{ presets: StackPresetInfo[] }>('GET', '/api/stack-presets'),

  templates: (slug: string) => request<{ templates: TemplateEntry[]; variables: TemplateVariable[] }>('GET', `${p(slug)}/templates`),
  template: (slug: string, stage: string) => request<TemplateDoc>('GET', `${p(slug)}/templates/${encodeURIComponent(stage)}`),
  saveTemplate: (slug: string, stage: string, content: string, baseSha256: string) =>
    request<TemplateDoc>('PUT', `${p(slug)}/templates/${encodeURIComponent(stage)}`, { content, base_sha256: baseSha256 }),
  resetTemplate: (slug: string, stage: string, baseSha256: string) =>
    request<TemplateDoc>('POST', `${p(slug)}/templates/${encodeURIComponent(stage)}/reset`, { base_sha256: baseSha256 }),
  // T-004: o cliente só envia o alvo enumerado; caminhos e comandos são resolvidos no servidor (D-087).
  openIn: (slug: string, target: OpenInTarget) => request<{ ok: true; target: OpenInTarget; launched: string }>('POST', `${p(slug)}/open-in`, { target }),
  gitStatus: (slug: string, signal?: AbortSignal) => request<GitStatusResult>('GET', `${p(slug)}/git`, undefined, signal),
  dropzoneStatus: (slug: string, signal?: AbortSignal) => request<DropzoneStatusResult>('GET', `${p(slug)}/dropzone`, undefined, signal),
  // DELETE leva corpo `{}`: o servidor exige Content-Type JSON em toda escrita (defesa CSRF).
  removeProject: (slug: string) => request<{ removed: { slug: string; name: string; path: string }; files_preserved: true }>('DELETE', p(slug), {}),
  pruneProjects: (slugs?: string[]) => request<PruneResult>('POST', '/api/projects/prune', slugs ? { slugs } : { dry_run: true }),
  settings: () => request<SettingsDoc>('GET', '/api/settings'),
  saveSettings: (baseSha256: string, set: SettingsSet) => request<SettingsDoc>('PUT', '/api/settings', { base_sha256: baseSha256, set }),
  inbox: (slug: string, signal?: AbortSignal) => request<InboxListing>('GET', `${p(slug)}/inbox`, undefined, signal),
  ingestInbox: (slug: string, file: string, sha256: string, expect: { task: string | null; stage: string | null }) =>
    request<InboxIngestOk>('POST', `${p(slug)}/inbox/ingest`, { file, sha256, expect }),
  ingest: (slug: string, text: string, expect: { task: string | null; stage: string | null }) =>
    request<IngestOk>('POST', `${p(slug)}/ingest`, { text, expect }),
};
