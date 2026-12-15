import fs from 'node:fs';
import path from 'node:path';
import { PIPELINE_DIR, pipelinePath, TOOL_ROOT } from './paths.js';
import { exists, readText, writeFileAtomic, validateSchema, AihubError } from './fsutil.js';
import { checkPipeline, loadPreset } from './pipeline.js';
import { slugify } from './project.js';
import { generateContract } from './contract.js';
import { DECISIONS_HEADER } from './state-writer.js';
import { resolveTemplatePath } from './templates.js';

const T = (...p) => path.join(TOOL_ROOT, 'templates', ...p);
export const CLAUDE_MD_BEGIN = '<!-- aihub:begin -->';
export const CLAUDE_MD_END = '<!-- aihub:end -->';

export const DEFAULT_PROFILES = {
  default: { include: ['src/**', 'README.md'], exclude: ['**/*.test.*'], diff: true },
  frontend: { include: ['web/**', 'src/server/routes/**'], diff: true },
  full: { include: ['**'], diff: true },
};

/**
 * Cria `.ai-pipeline/` (002, §6.3/6.4). Nunca sobrescreve arquivo existente — pode completar
 * uma pasta parcial. Retorna { created[], skipped[], claudeMd: 'added'|'present'|'skipped' }.
 * `claudeMd` precisa ser true explicitamente (D-024).
 */
export function scaffoldProject(root, { name, slug, pipeline, profiles = DEFAULT_PROFILES, claudeMd = false, now = new Date() } = {}) {
  if (!fs.existsSync(root)) throw new AihubError(`Pasta inexistente: ${root}`, 'no_dir');
  const finalName = name ?? path.basename(path.resolve(root));
  const finalSlug = slug ?? slugify(finalName);
  if (!/^[a-z0-9][a-z0-9-]*$/.test(finalSlug)) throw new AihubError(`Slug inválido: "${finalSlug}"`, 'bad_slug');
  const pl = pipeline ?? loadPreset('padrao-5-etapas');
  const errs = checkPipeline(pl, { profiles });
  if (errs.length) throw new AihubError(`Pipeline inválida: ${errs.join('; ')}`, 'invalid_pipeline');

  const created = [];
  const skipped = [];
  const put = (rel, content) => {
    const f = pipelinePath(root, rel);
    if (exists(f)) return skipped.push(rel);
    writeFileAtomic(f, content);
    created.push(rel);
  };
  fs.mkdirSync(pipelinePath(root, 'tasks'), { recursive: true });

  const project = { slug: finalSlug, name: finalName, created_at: now.toISOString(), active_task: null, contract_version: pl.version, profiles };
  const projErrs = validateSchema('project', project);
  if (projErrs.length) throw new AihubError(`Projeto inválido: ${projErrs.join('; ')}`, 'invalid_project');
  put('project.json', JSON.stringify(project, null, 2) + '\n');
  put('pipeline.json', JSON.stringify(pl, null, 2) + '\n');
  put('CONTRACT.md', generateContract(project, pl));
  put('.gitignore', readText(T('gitignore.txt')));
  const fill = (s) => s.replaceAll('{{project_name}}', finalName).replaceAll('{{project_slug}}', finalSlug);
  put('STATE.md', fill(readText(T('STATE.md'))));
  put('DECISIONS.md', DECISIONS_HEADER);
  for (const s of pl.stages) {
    const src = exists(T('stages', `${s.id}.md`)) ? T('stages', `${s.id}.md`) : T('stages', 'generico.md');
    resolveTemplatePath(root, s.template); // D-067: nunca grava fora de .ai-pipeline/templates/
    put(s.template, readText(src));
  }

  let claude = 'skipped';
  if (claudeMd) {
    const f = path.join(root, 'CLAUDE.md');
    const cur = exists(f) ? readText(f) : '';
    if (cur.includes(CLAUDE_MD_BEGIN)) claude = 'present';
    else {
      const snippet = `${CLAUDE_MD_BEGIN}\n${readText(T('claude-md-snippet.md')).trim()}\n${CLAUDE_MD_END}\n`;
      writeFileAtomic(f, cur ? `${cur.replace(/\s*$/, '')}\n\n${snippet}` : snippet);
      claude = 'added';
    }
  }
  return { slug: finalSlug, name: finalName, created, skipped, claudeMd: claude, pipelineDir: PIPELINE_DIR };
}
