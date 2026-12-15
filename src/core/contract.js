import { pipelinePath } from './paths.js';
import { writeFileAtomic } from './fsutil.js';
import { loadProject, saveProject } from './project.js';

const TOOL_NAMES = { gemini: 'Gemini', 'claude-web': 'Claude Web', chatgpt: 'ChatGPT', 'claude-code': 'Claude Code', outro: 'Outro' };

/** CONTRACT.md: núcleo YAML + tabela etapa → seções + regras (D-014). Colar uma vez nas instruções fixas de cada ferramenta (D-008). */
export function generateContract(project, pipeline) {
  const rows = pipeline.stages.map(
    (s) => `| \`${s.id}\` | ${s.label} | ${TOOL_NAMES[s.tool] ?? s.tool} | ${s.required_sections.map((x) => `\`${x}\``).join(', ') || '—'} |`,
  );
  return `# CONTRACT — ${project.name}

> Gerado por \`aihub\` a partir da pipeline v${pipeline.version}. Cole este texto **uma vez** nas instruções fixas
> do Claude Project, do ChatGPT Project e do Gemini Gem deste projeto. Se a pipeline mudar, cole de novo.

## Regra principal

Ao terminar sua etapa, encerre a resposta com **um único bloco HANDOFF** dentro de um **bloco de código de
4 crases** (\`\`\`\`markdown), para que o botão "copiar" do bloco devolva o conteúdo exato. Dentro do HANDOFF
você pode usar blocos de 3 crases normalmente.

## Formato

\`\`\`\`markdown
<!-- HANDOFF:START -->
---
project: ${project.slug}
task: T-001            # a tarefa informada no pacote
stage: <id da etapa>   # a etapa informada no pacote
from: <ferramenta>     # gemini | claude-web | chatgpt | claude-code | outro
next: <id da etapa>    # opcional; sem ele, segue a ordem da pipeline
pipeline_version: ${pipeline.version}
---
# HANDOFF: <título curto>

## <seção obrigatória da etapa>
...

## Decisões Travadas
- D-NEW: <decisão nova, em uma linha>
<!-- HANDOFF:END -->
\`\`\`\`

## Seções obrigatórias por etapa

| Etapa (\`stage\`) | Nome | Ferramenta | Seções obrigatórias (títulos \`##\`) |
|---|---|---|---|
${rows.join('\n')}

## Regras

1. Cabeçalho YAML com \`project\`, \`task\`, \`stage\` e \`from\` iguais aos do pacote recebido.
2. Todas as seções obrigatórias da etapa devem existir, com conteúdo, como títulos \`##\`.
3. **Decisões novas:** liste em \`## Decisões Travadas\` como \`- D-NEW: texto\`. **Não numere**: o Hub atribui o próximo \`D-NNN\`.
4. Não repita decisões já registradas; cite o ID existente (ex.: "conforme D-012").
5. Não inclua segredos, tokens ou chaves.
6. Uma conversa nova por etapa (D-022); reutilize a conversa só para corrigir o formato dentro da mesma etapa.
`;
}

/** Regenera CONTRACT.md e registra a versão da pipeline usada (o Hub avisa se ficar defasado). */
export function writeContract(root, pipeline) {
  const project = loadProject(root);
  const text = generateContract(project, pipeline);
  writeFileAtomic(pipelinePath(root, 'CONTRACT.md'), text);
  saveProject(root, { ...project, contract_version: pipeline.version });
  return text;
}

export function contractOutdated(project, pipeline) {
  return project.contract_version !== pipeline.version;
}
