import { buildPack } from '../../core/packer.js';
import { saveToDropzone } from '../../core/dropzone.js';
import { loadProject } from '../../core/project.js';
import { dropzonePath } from '../../core/dropzone.js';
import { exists } from '../../core/fsutil.js';

export function register(router, app) {
  // Pacote da etapa atual. O texto vem junto para a UI copiar dentro do gesto do usuário (D-028).
  // `profile` sobrescreve o perfil da etapa (004: seletor de perfil). text=false: só a estimativa.
  router.add('POST', '/api/projects/:slug/pack', ({ root, body }) => {
    const pack = buildPack(root, { profile: body.profile });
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
      dropzone_path: dropzonePath(loadProject(root).slug, app.env),
    };
    if (body.text !== false) out.text = pack.text;
    return out;
  });

  // Dropzone: grava o pacote completo e devolve só o prompt (+ caminho real). Não copia nada.
  router.add('POST', '/api/projects/:slug/dropzone', ({ root, body, params }) => {
    const r = saveToDropzone(root, { profile: body.profile }, app.env);
    app.sse.broadcast(params.slug, 'dropzone', { path: r.path, stage: r.stage, task: r.taskId });
    return { status: 201, body: { project: params.slug, task: r.taskId, ...r } };
  });

  router.add('GET', '/api/projects/:slug/dropzone', ({ params }) => {
    const p = dropzonePath(params.slug, app.env);
    return { path: p, exists: exists(p) };
  });
}
