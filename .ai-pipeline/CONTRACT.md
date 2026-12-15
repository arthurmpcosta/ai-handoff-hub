# CONTRACT — AI Handoff Hub

> Gerado por `aihub` a partir da pipeline v1. Cole este texto **uma vez** nas instruções fixas
> do Claude Project, do ChatGPT Project e do Gemini Gem deste projeto. Se a pipeline mudar, cole de novo.

## Regra principal

Ao terminar sua etapa, encerre a resposta com **um único bloco HANDOFF** dentro de um **bloco de código de
4 crases** (````markdown), para que o botão "copiar" do bloco devolva o conteúdo exato. Dentro do HANDOFF
você pode usar blocos de 3 crases normalmente.

## Formato

````markdown
<!-- HANDOFF:START -->
---
project: ai-handoff-hub
task: T-001            # a tarefa informada no pacote
stage: <id da etapa>   # a etapa informada no pacote
from: <ferramenta>     # gemini | claude-web | chatgpt | claude-code | outro
next: <id da etapa>    # opcional; sem ele, segue a ordem da pipeline
pipeline_version: 1
---
# HANDOFF: <título curto>

## <seção obrigatória da etapa>
...

## Decisões Travadas
- D-NEW: <decisão nova, em uma linha>
<!-- HANDOFF:END -->
````

## Seções obrigatórias por etapa

| Etapa (`stage`) | Nome | Ferramenta | Seções obrigatórias (títulos `##`) |
|---|---|---|---|
| `previa` | Prévia | Gemini | `Objetivo`, `Proposta`, `Dúvidas` |
| `analise` | Análise & Fluxograma | Claude Web | `Decisões Travadas`, `Fluxograma`, `Pontos de Atenção` |
| `revisao` | Revisão | Gemini | `Aprovado`, `Ajustes`, `Decisões Travadas` |
| `uiux` | UI/UX | ChatGPT | `Telas`, `Fluxos`, `Componentes`, `Critérios de Validação` |
| `implementacao` | Implementação | Claude Code | `Arquivos Alvo`, `Instruções`, `Critérios de Validação` |

## Regras

1. Cabeçalho YAML com `project`, `task`, `stage` e `from` iguais aos do pacote recebido.
2. Todas as seções obrigatórias da etapa devem existir, com conteúdo, como títulos `##`.
3. **Decisões novas:** liste em `## Decisões Travadas` como `- D-NEW: texto`. **Não numere**: o Hub atribui o próximo `D-NNN`.
4. Não repita decisões já registradas; cite o ID existente (ex.: "conforme D-012").
5. Não inclua segredos, tokens ou chaves.
6. Uma conversa nova por etapa (D-022); reutilize a conversa só para corrigir o formato dentro da mesma etapa.
