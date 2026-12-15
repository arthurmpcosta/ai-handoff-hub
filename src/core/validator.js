import { validateSchema } from './fsutil.js';
import { getStage } from './pipeline.js';
import { findSection } from './handoff-parser.js';

/**
 * Valida um handoff já parseado contra o contexto (D-013, seção 5.4).
 * ctx: { project: <slug>, taskId, expectedStage: <id>, pipeline: <snapshot da tarefa> }
 * Retorna { ok, errors[], warnings[] }; cada erro: { code, message, field?, expected?, received?, sections? }.
 */
export function validateHandoff(parsed, ctx) {
  const errors = [];
  const warnings = [];
  const err = (e) => errors.push(e);

  if (!parsed.envelope) {
    err({ code: 'no_envelope', message: 'Marcadores <!-- HANDOFF:START --> / <!-- HANDOFF:END --> não encontrados.' });
    return { ok: false, errors, warnings };
  }
  if (parsed.metaError || !parsed.meta) {
    err({ code: 'bad_header', message: parsed.metaError ? `Cabeçalho YAML inválido: ${parsed.metaError}` : 'Cabeçalho YAML (--- ... ---) ausente.' });
    return { ok: false, errors, warnings };
  }
  const schemaErrs = validateSchema('handoff', parsed.meta);
  if (schemaErrs.length) {
    err({ code: 'bad_header', message: `Cabeçalho inválido: ${schemaErrs.join('; ')}` });
    return { ok: false, errors, warnings };
  }
  const m = parsed.meta;
  if (m.project !== ctx.project) err({ code: 'wrong_project', field: 'project', expected: ctx.project, received: m.project, message: `Projeto esperado "${ctx.project}", recebido "${m.project}".` });
  if (m.task !== ctx.taskId) err({ code: 'wrong_task', field: 'task', expected: ctx.taskId, received: m.task, message: `Tarefa esperada "${ctx.taskId}", recebida "${m.task}".` });
  if (m.stage !== ctx.expectedStage) err({ code: 'wrong_stage', field: 'stage', expected: ctx.expectedStage, received: m.stage, message: `Etapa esperada "${ctx.expectedStage}", recebida "${m.stage}".` });

  const stage = getStage(ctx.pipeline, ctx.expectedStage);
  if (m.next && !getStage(ctx.pipeline, m.next)) err({ code: 'bad_next', field: 'next', received: m.next, message: `next "${m.next}" não existe na pipeline.` });

  if (stage && m.stage === ctx.expectedStage) {
    const missing = stage.required_sections.filter((r) => !findSection(parsed, r)?.content);
    if (missing.length) err({ code: 'missing_sections', sections: missing, message: `Seções obrigatórias ausentes ou vazias: ${missing.join(', ')}.` });
    if (m.from !== stage.tool) warnings.push({ code: 'tool_mismatch', message: `from "${m.from}" difere da ferramenta da etapa ("${stage.tool}").` });
  }
  if (m.pipeline_version != null && m.pipeline_version !== ctx.pipeline.version) {
    warnings.push({ code: 'pipeline_version', message: `pipeline_version ${m.pipeline_version} difere da versão da tarefa (${ctx.pipeline.version}).` });
  }
  return { ok: errors.length === 0, errors, warnings };
}

/** Texto para colar no chat pedindo que o modelo reemita o bloco no formato do contrato. */
export function buildReformatRequest({ project, taskId, stage, errors }) {
  const lines = errors.map((e) => `- ${e.message}`);
  const missing = errors.find((e) => e.code === 'missing_sections')?.sections ?? [];
  return [
    'O HANDOFF que você enviou foi rejeitado na validação. Reemita o bloco HANDOFF completo, preservando todo o conteúdo e corrigindo apenas o formato, conforme o CONTRACT.md.',
    '',
    `Projeto esperado: ${project}`,
    `Tarefa esperada: ${taskId}`,
    `Etapa esperada: ${stage}`,
    '',
    'Problemas encontrados:',
    ...lines,
    ...(missing.length ? ['', `Seções que precisam existir (com conteúdo): ${missing.join(', ')}`] : []),
    '',
    'Devolva o bloco entre <!-- HANDOFF:START --> e <!-- HANDOFF:END -->, com cabeçalho YAML, dentro de um bloco de código com 4 crases.',
  ].join('\n');
}
