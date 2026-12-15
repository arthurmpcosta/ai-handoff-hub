import { buildPack } from '../../core/packer.js';
import { saveToDropzone, dropzoneStatus } from '../../core/dropzone.js';
import { loadProject } from '../../core/project.js';
import { dropzonePath } from '../../core/dropzone.js';
import { HttpError } from '../http.js';

// Filtros efêmeros do Raio-X (D-056): `exclude_files` (lista de caminhos relativos) e `include_diff`
// (false desativa o diff; true/ausente = padrão do perfil). Nunca tocam project.json.
function filters(body) {
  if (body.exclude_files != null && (!Array.isArray(body.exclude_files) || body.exclude_files.some((x) => typeof x !== 'string'))) {
    throw new HttpError(422, 'bad_exclude_files', '`exclude_files` deve ser uma lista de caminhos.');
  }
  if (body.include_diff != null && typeof body.include_diff !== 'boolean') throw new HttpError(422, 'bad_include_diff', '`include_diff` deve ser booleano.');
  return { excludeFiles: body.exclude_files ?? [], includeDiff: body.include_diff };
}

export function register(router, app) {
  // Pacote da etapa atual. O texto vem junto para a UI copiar dentro do gesto do usuário (D-028).
  // `profile` sobrescreve o perfil da etapa (004: seletor de perfil). text=false: só a estimativa.
  router.add('POST', '/api/projects/:slug/pack', ({ root, body }) => {
    const pack = buildPack(root, { profile: body.profile, ...filters(body) });
    const out = {
      project: loadProject(root).slug,
      task: pack.taskId,
      stage: pack.stage,
      stage_label: pack.stageLabel,
      tool: pack.tool,
      profile: pack.profile,
      tokens: pack.tokens,
      limit: pack.limit,
      level: pack.level, // null = estimativa/limite inválido: a UI mostra "indisponível"
      over_limit: pack.level?.level === 'over',
      files: pack.files,
      redactions: pack.redactions,
      breakdown: pack.breakdown,
      omitted: pack.omitted,
      excluded: pack.excluded,
      unknown_excludes: pack.unknownExcludes,
      diff: pack.diff,
      dropzone_path: dropzonePath(loadProject(root).slug, app.env),
    };
    if (body.text !== false) out.text = pack.text;
    return out;
  });

  // Dropzone: grava o pacote completo e devolve só o prompt (+ caminho real). Não copia nada.
  router.add('POST', '/api/projects/:slug/dropzone', ({ root, body, params }) => {
    const r = saveToDropzone(root, { profile: body.profile, ...filters(body) }, app.env);
    app.sse.broadcast(params.slug, 'dropzone', { path: r.path, stage: r.stage, task: r.taskId, sha256: r.meta?.sha256 ?? null, saved_at: r.meta?.saved_at ?? null });
    return { status: 201, body: { project: params.slug, task: r.taskId, ...r } };
  });

  // Estado real do arquivo + metadados (D-093/D-103); o sha256 só é calculado aqui, nunca no Workspace.
  router.add('GET', '/api/projects/:slug/dropzone', ({ root }) => dropzoneStatus(root, app.env));
}
