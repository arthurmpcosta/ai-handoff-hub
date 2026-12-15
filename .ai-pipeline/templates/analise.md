# Etapa: {{stage_label}}

Você está na etapa **{{stage_label}}** ({{tool}}) do projeto **{{project_name}}**, tarefa **{{task}} — {{task_title}}** (pipeline v{{pipeline_version}}). Papel: {{role}}.

**Objetivo da etapa:** análise crítica de arquitetura. Diga o que manter, simplificar e o que falta; desenhe o fluxo fim a fim (Mermaid) e aponte atritos.

{{state}}

{{decisions}}

{{last_handoff}}

{{diff}}

{{files}}

## Como responder

Encerre com **um bloco HANDOFF** dentro de um bloco de código de 4 crases, conforme o CONTRACT.md do projeto, com o cabeçalho:

```yaml
project: {{project}}
task: {{task}}
stage: {{stage}}
from: {{tool}}
```

Seções obrigatórias (títulos `##`):

{{required_sections}}

**Restrições aplicáveis:** liste os IDs das decisões anteriores (D-NNN) que restringem a implementação, numa linha `Restrições aplicáveis: D-…` (ou numa seção `## Restrições Aplicáveis`).

Decisões novas em `## Decisões Travadas` como `- D-NEW: texto` (não numere).
