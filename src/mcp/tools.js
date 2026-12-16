import { pipelinePath } from '../core/paths.js';
import { AihubError, withLockAsync } from '../core/fsutil.js';
import { buildBrief, planSource, resolvePart } from '../core/brief.js';
import { requireActiveTask, loadTaskPipeline } from '../core/task.js';
import { getStage } from '../core/pipeline.js';
import { markRunning, saveCheckpoint } from '../core/run.js';
import { ingestCore } from '../core/ingest.js';

/** Erro de argumentos malformados (vira erro JSON-RPC -32602, distinto de erro de negócio; D-160). */
export class InvalidParams extends Error {}

const lockFile = (root) => pipelinePath(root, '.lock');

function checkArgs(args, spec) {
  if (args == null) args = {};
  if (typeof args !== 'object' || Array.isArray(args)) throw new InvalidParams('"arguments" deve ser um objeto.');
  for (const k of Object.keys(args)) if (!(k in spec)) throw new InvalidParams(`Argumento desconhecido: ${k}.`);
  for (const [k, { type, required }] of Object.entries(spec)) {
    if (args[k] == null) {
      if (required) throw new InvalidParams(`Argumento obrigatório ausente: ${k}.`);
      continue;
    }
    if (typeof args[k] !== type) throw new InvalidParams(`Argumento ${k} deve ser ${type}.`);
  }
  return args;
}

function claudeCodeStage(root) {
  const task = requireActiveTask(root);
  const pipeline = loadTaskPipeline(root, task.id);
  const cur = task.data.current_stage;
  const stage = cur ? getStage(pipeline, cur) : null;
  if (!stage || stage.tool !== 'claude-code') throw new AihubError('A etapa atual não é do Claude Code.', 'bad_stage');
  return { task, stage };
}

const text = (t) => ({ content: [{ type: 'text', text: t }] });

/** Definições (D-146): exatamente quatro ferramentas. */
export const TOOLS = [
  {
    name: 'aihub_brief',
    description: 'Briefing enxuto da etapa atual (equivale a `aihub brief`): decisões relevantes, handoff (ou só a parte) e checkpoints.',
    inputSchema: { type: 'object', properties: { part: { type: 'string', description: 'Nome da parte do Plano de Execução.' }, full_decisions: { type: 'boolean' } }, additionalProperties: false },
    spec: { part: { type: 'string' }, full_decisions: { type: 'boolean' } },
    async handler(root, a) {
      const b = buildBrief(root, { part: a.part ?? null, fullDecisions: Boolean(a.full_decisions) });
      return text(b.text);
    },
  },
  {
    name: 'aihub_stage_start',
    description: 'Marca a etapa atual (Claude Code) como em execução, opcionalmente para uma parte (`aihub stage start`).',
    inputSchema: { type: 'object', properties: { part: { type: 'string' } }, additionalProperties: false },
    spec: { part: { type: 'string' } },
    handler: (root, a) => withLockAsync(lockFile(root), () => {
      const { task, stage } = claudeCodeStage(root);
      let part = null;
      if (a.part != null) part = resolvePart(planSource(root, task.id)?.plan ?? null, a.part).id;
      markRunning(root, { task: task.id, stage: stage.id, part });
      return text(`Execução marcada: ${task.id} / ${stage.id}${part ? ` / parte ${part}` : ''}`);
    }),
  },
  {
    name: 'aihub_checkpoint',
    description: 'Grava o checkpoint (até 4 KB) de uma parte do Plano de Execução. Não avança a etapa nem ingere nada.',
    inputSchema: { type: 'object', properties: { part: { type: 'string' }, content: { type: 'string' } }, required: ['part', 'content'], additionalProperties: false },
    spec: { part: { type: 'string', required: true }, content: { type: 'string', required: true } },
    handler: (root, a) => withLockAsync(lockFile(root), () => {
      const { task } = claudeCodeStage(root);
      const id = resolvePart(planSource(root, task.id)?.plan ?? null, a.part).id;
      const r = saveCheckpoint(root, task.id, id, a.content);
      return text(`Checkpoint ${r.replaced ? 'atualizado' : 'gravado'}: ${r.file} (${r.bytes} bytes)`);
    }),
  },
  {
    name: 'aihub_ingest',
    description: 'Valida e grava o handoff final da etapa do Claude Code (`aihub ingest`). Use dry_run primeiro; uma segunda ingestão do mesmo texto é recusada.',
    inputSchema: { type: 'object', properties: { content: { type: 'string' }, dry_run: { type: 'boolean' } }, required: ['content'], additionalProperties: false },
    spec: { content: { type: 'string', required: true }, dry_run: { type: 'boolean' } },
    handler(root, a) {
      const run = () => {
        claudeCodeStage(root); // D-148
        const r = ingestCore(root, a.content, { dryRun: Boolean(a.dry_run) });
        if (r.ok) return text(JSON.stringify(r, null, 2));
        return { isError: true, content: [{ type: 'text', text: `REJEITADO\n${r.errors.map((e) => `- ${e.message}`).join('\n')}\n\nPedido de reformatação:\n${r.reformatRequest}` }] };
      };
      // dry-run não escreve (como na CLI); a ingestão real roda sob lock (D-149/D-160).
      return a.dry_run ? run() : withLockAsync(lockFile(root), run);
    },
  },
];

/** Executa uma ferramenta. Lança InvalidParams para argumentos ruins; erros de negócio viram isError. */
export async function callTool(root, name, rawArgs) {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) throw new InvalidParams(`Ferramenta desconhecida: ${name}.`);
  const args = checkArgs(rawArgs, tool.spec);
  if (!root) return { isError: true, content: [{ type: 'text', text: 'no_project: nenhum projeto (.ai-pipeline/project.json) encontrado a partir do diretório do servidor MCP.' }] };
  try {
    return await tool.handler(root, args);
  } catch (e) {
    if (e instanceof AihubError) return { isError: true, content: [{ type: 'text', text: `${e.code}: ${e.message}` }] };
    return { isError: true, content: [{ type: 'text', text: `internal: ${e?.message ?? e}` }] };
  }
}
