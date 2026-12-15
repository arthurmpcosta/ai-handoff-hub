# Etapa: {{stage_label}}

Você está na etapa **{{stage_label}}** ({{tool}}) do projeto **{{project_name}}**, tarefa **{{task}} — {{task_title}}** (pipeline v{{pipeline_version}}). Papel: {{role}}.

**Objetivo da etapa:** produza o que o papel acima descreve, usando o contexto abaixo.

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

Decisões novas em `## Decisões Travadas` como `- D-NEW: texto` (não numere).
