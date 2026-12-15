import path from 'node:path';
import { globalDir } from './paths.js';
import { writeFileAtomic, AihubError } from './fsutil.js';
import { buildPack } from './packer.js';
import { loadProject } from './project.js';
import { estimateTokens } from './tokens.js';

export const dropzonePath = (slug, env = process.env) => path.join(globalDir(env), 'dropzone', `${slug}.md`);

/**
 * Dropzone (D-009, 004 §3): grava o pacote completo em ~/.ai-hub/dropzone/<slug>.md e devolve
 * só o prompt da etapa, que aponta para o arquivo anexo. Nada é copiado aqui: a cópia do prompt
 * é um gesto separado do usuário (D-028).
 */
export function saveToDropzone(root, { profile, excludeFiles, includeDiff } = {}, env = process.env) {
  const slug = loadProject(root).slug;
  const file = dropzonePath(slug, env);
  // Paridade com /pack (D-066/D-076): o arquivo e o prompt usam exatamente os mesmos filtros efêmeros.
  const full = buildPack(root, { profile, excludeFiles, includeDiff });
  const prompt = buildPack(root, { profile, excludeFiles, includeDiff, attachment: path.basename(file) });
  try {
    writeFileAtomic(file, full.text);
  } catch (e) {
    throw new AihubError(`Falha ao gravar na Dropzone (${file}): ${e.code ?? e.message}`, 'dropzone_failed');
  }
  return {
    path: file,
    name: path.basename(file),
    bytes: Buffer.byteLength(full.text, 'utf8'),
    prompt: prompt.text,
    tokens: { full: full.tokens, prompt: estimateTokens(prompt.text) },
    stage: full.stage,
    tool: full.tool,
    profile: full.profile,
    taskId: full.taskId,
    files: full.files.length,
    excluded: full.excluded.length,
    unknownExcludes: full.unknownExcludes,
    diff: full.diff,
  };
}
