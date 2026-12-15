import crypto from 'node:crypto';
import { ingestCore } from '../../core/ingest.js';
import { loadProject } from '../../core/project.js';
import { readTask } from '../../core/task.js';
import { HttpError } from '../http.js';
import { buildWorkspace } from '../workspace.js';

const REPLAY_TTL_MS = 10 * 60 * 1000;

export function register(router, app) {
  const inflight = new Set();
  const replay = new Map(); // `${slug}:${sha}` -> { at, result }

  // Ingestão autoritativa (D-002): valida, grava, numera D-NEW e avança — tudo no core, sob .lock.
  router.add('POST', '/api/projects/:slug/ingest', async ({ params, root, body }) => {
    const text = body.text;
    if (typeof text !== 'string' || !text.trim()) throw new HttpError(400, 'bad_args', 'Campo "text" obrigatório.');
    const project = loadProject(root);
    const sha = crypto.createHash('sha256').update(text).digest('hex');
    const key = `${params.slug}:${sha}`;

    // Reconciliação (004): a UI diz em que tarefa/etapa acredita estar; se o disco divergiu, não escrevemos.
    if (body.expect) {
      const task = project.active_task ? readTask(root, project.active_task) : null;
      const cur = { task: task?.data.id ?? null, stage: task?.data.current_stage ?? null };
      if (body.expect.task !== cur.task || body.expect.stage !== cur.stage) {
        // Resposta perdida: o mesmo texto já foi aplicado -> devolve o resultado guardado, sem reescrever.
        const prev = replay.get(key);
        if (prev && Date.now() - prev.at < REPLAY_TTL_MS) return { ...prev.result, replayed: true };
        throw new HttpError(409, 'stale', 'O estado mudou desde a última leitura. Recarregue o Workspace.', { current: cur, expected: body.expect });
      }
    }
    if (inflight.has(params.slug)) throw new HttpError(409, 'busy', 'Já existe uma ingestão em andamento neste projeto.');
    inflight.add(params.slug);
    try {
      // D-094: ingestCore sem lock; a rota segura .ai-pipeline/.lock de forma assíncrona (a validação em dry_run não escreve).
      const r = body.dry_run === true ? ingestCore(root, text, { dryRun: true }) : await app.locked(root, () => ingestCore(root, text));
      const prev = replay.get(key);
      // Resposta perdida: o mesmo texto já foi gravado e a etapa avançou -> devolve o resultado, sem reescrever.
      if (!r.ok && prev && Date.now() - prev.at < REPLAY_TTL_MS && r.errors.some((e) => e.code === 'wrong_stage')) return { ...prev.result, replayed: true };
      if (!r.ok) return { status: 422, body: { ...r, project: params.slug, sha256: sha } };
      const result = { ...r, project: params.slug, sha256: sha, workspace: buildWorkspace(root, { terminal: app.terminal, env: app.env }) };
      if (!r.dryRun) {
        replay.set(key, { at: Date.now(), result });
        for (const [k, v] of replay) if (Date.now() - v.at > REPLAY_TTL_MS) replay.delete(k);
        app.sse.broadcast(params.slug, 'ingested', { file: r.file, stage: r.stage, to: r.to });
      }
      return result;
    } finally {
      inflight.delete(params.slug);
    }
  });
}
