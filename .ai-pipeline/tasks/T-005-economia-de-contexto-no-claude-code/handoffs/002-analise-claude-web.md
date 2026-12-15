<!-- HANDOFF:START -->
---
project: ai-handoff-hub
task: T-005
stage: analise
from: claude-web
pipeline_version: 1
---
# HANDOFF: Análise de T-005 — brief enxuto, execução em partes e correção do "Abrir pasta"

## Resumo
As propostas da Prévia são aprovadas com ajustes:
(a) as decisões de cada tarefa passam a ser identificadas pelo campo de origem (`T-NNN · etapa`), sem mudar o formato do DECISIONS.md e sem depender de o handoff salvo ter os IDs reescritos;
(b) a divisão em partes vem de um plano opcional nos handoffs das etapas web, o que permite `brief --part` entregar só a parte pedida;
(c) checkpoints vão para `tasks/T-NNN/run/`, com limite de tamanho, e são limpos também na troca manual de etapa;
(d) o aviso de sessão longa por tempo é cortado, porque o Hub não mede atividade real do Claude Code;
(e) entra a correção do bug "Abrir pasta não abre o Explorer", relatado pelo usuário.

## Bug Reportado pelo Usuário (incluir na revisão)
- Sintoma: no Windows, "Abrir pasta" mostra mensagem de sucesso, mas o Explorer não aparece; "Abrir no VS Code" funciona. Na gravação analisada na Prévia já havia uma janela do Explorer aberta, o que mascarou o problema.
- Causa provável: a D-104 aplica `windowsHide: true` a todo processo iniciado pelo servidor, inclusive `explorer.exe`. Essa opção é repassada ao Explorer, que abre a janela oculta; o VS Code ignora a opção e aparece. O `spawn` termina sem erro, então o servidor reporta sucesso.
- Verificação sugerida: Gerenciador de Tarefas após alguns cliques (processos `explorer.exe` extras sem janela); teste isolado de `spawn('explorer.exe', [dir])` com e sem `windowsHide`.

## Respostas às Dúvidas da Prévia
1. Sem fallback de "últimas N decisões": as etapas web citam os IDs antigos que restringem a implementação; o `hub-run.md` orienta a procurar no DECISIONS.md com grep pelo nome do módulo, em vez de lê-lo inteiro.
2. Checkpoints em `tasks/T-NNN/run/checkpoint-NN-<parte>.md` (fora do git), não no `run.json` (único por projeto e sobrescrito a cada `stage start`).
3. Sem seletor livre: o card lista as partes do plano do último handoff, com ✓ nas que têm checkpoint; o botão principal copia `/hub-run <próxima parte>`, ou `/hub-run` sem plano.
4. Regras de economia no `hub-run.md`, não no `CLAUDE.md`, com aviso quando os comandos instalados estão desatualizados.
5. Plano de execução opcional, sem entrar em `required_sections`; o brief avisa quando ele falta.

## Decisões Travadas
- D-120: `windowsHide: true` só para processos de console (git, where, powershell do clipboard). Processos com janela (`explorer.exe`, `Code.exe`, `open`, `xdg-open`) são iniciados com `windowsHide: false`. Revisa a D-104 e corrige o "Abrir pasta" invisível no Windows.
- D-121: A resposta de `open-in` e a mensagem da UI dizem que o pedido foi enviado ao sistema ("Solicitado"), nunca que a janela foi aberta, porque a criação do processo não comprova janela visível.
- D-122: Decisões novas recebem no campo de origem o prefixo da tarefa (`T-NNN · <etapa> (<ferramenta>)`); o formato `D-NNN — data — origem — decisão` da D-015 não muda e as entradas antigas permanecem como estão.
- D-123: Decisões relevantes no `aihub brief` = origem com o ID da tarefa ativa + IDs em "Decisões Travadas" dos handoffs da tarefa + IDs citados em qualquer handoff da tarefa. Intervalos ("D-001 a D-054") não são expandidos; não há fallback de "últimas N".
- D-124: `aihub brief` só imprime no terminal (sem gravar arquivo): cabeçalho com tarefa, etapa, objetivo do `task.md` e tokens estimados; decisões relevantes; último handoff (ou só a parte pedida); checkpoints da etapa atual em ordem; e a linha "N decisões no total em .ai-pipeline/DECISIONS.md — procure com grep pelo módulo".
- D-125: Os templates de `analise`, `revisao` e `uiux` pedem que o handoff cite os IDs das decisões anteriores que restringem a implementação, numa linha "Restrições aplicáveis".
- D-126: Os templates de `revisao` e `uiux` orientam um `## Plano de Execução` opcional com subseções `### Parte: <nome>`, cada uma com Arquivos Alvo e Casos de Teste. Não entra em `required_sections` (pipeline e CONTRACT.md inalterados).
- D-127: `aihub brief --part <nome>` inclui só a subseção correspondente do Plano de Execução mais as seções fora do plano; se a parte não existir, inclui o handoff inteiro com aviso.
- D-128: Checkpoints em `.ai-pipeline/tasks/T-NNN/run/checkpoint-NN-<parte>.md` (ignorados pelo git: `tasks/*/run/`), criados por `aihub stage checkpoint --part <nome> (--file <arq> | -)`, com limite de 4 KB. São apagados por `ingestCore` e por `setTaskStage` (next/back/set), junto com `clearRun`.
- D-129: `aihub stage start --part <nome>` grava `part` no `run.json`; `claudeCodeStatus` expõe `part` e a lista de partes com checkpoint.
- D-130: Card do Claude Code: com Plano de Execução, lista as partes (✓ quando têm checkpoint) e o botão principal copia `/hub-run <primeira parte sem checkpoint>`; sem plano, copia `/hub-run`. Dica fixa "`/clear` entre partes". Sem aviso de sessão longa por tempo decorrido.
- D-131: `hub-run.md` usa `aihub brief $ARGUMENTS` no lugar da leitura de STATE + DECISIONS + último handoff, e traz as regras de economia: testes do módulo primeiro com reporter compacto (`node --test --test-reporter=dot`, `vitest --reporter=dot`), suíte completa uma vez no fim, auditoria de navegador só se pedida, não reler arquivos já presentes no brief, relatório final curto. O `CLAUDE.md` não é alterado.
- D-132: `aihub open` e o Hub avisam quando os `hub-*.md` em `~/.claude/commands/` diferem dos que acompanham a ferramenta, sugerindo `aihub install-commands --force`.

## Fluxograma
```mermaid
flowchart TD
  subgraph WEB["Etapas web (contexto completo)"]
    W1["Revisão / UI-UX"] --> W2["Handoff com Restrições aplicáveis (D-xxx)<br/>+ Plano de Execução opcional"]
  end
  subgraph CC["Claude Code"]
    C0["Card: copiar /hub-run &lt;próxima parte&gt;"] --> C1["/clear + /hub-run parte"]
    C1 --> C2["aihub stage start --part"]
    C2 --> C3["aihub brief --part<br/>decisões relevantes + parte + checkpoints"]
    C3 --> C4["Implementa · testes do módulo<br/>reporter compacto"]
    C4 --> C5{"Última parte?"}
    C5 -->|não| C6["aihub stage checkpoint --part<br/>(≤ 4 KB, tasks/T-NNN/run/)"]
    C6 --> C0
    C5 -->|sim| C7["Suíte completa uma vez<br/>+ handoff final"]
    C7 --> C8["/hub-ingest"]
    C8 --> C9["ingestCore: avança etapa<br/>apaga run.json e checkpoints"]
  end
  subgraph BUG["Correção do Abrir pasta"]
    B1["open-in folder/dropzone"] --> B2["explorer.exe sem windowsHide"]
    B2 --> B3["UI: Solicitado ao sistema"]
  end
  W2 --> C0
```

## Pontos de Atenção
- O bug do Explorer precisa ser confirmado no Windows real antes de fechar T-005; se persistir sem `windowsHide`, investigar o processo pai desanexado do Hub em segundo plano.
- `rewriteDecisionIds` só reescreve quando os 20 primeiros caracteres batem; handoffs antigos podem conter `D-NEW` não reescrito. O filtro por origem resolve as decisões novas; vale um teste cobrindo esse caso nas antigas.
- A detecção de `### Parte:` depende de os modelos seguirem o formato; o brief deve tolerar variações simples (acentos, maiúsculas) e cair para o handoff inteiro com aviso.
- O ganho real de tokens precisa ser medido: registrar os tokens estimados do brief contra o que o `/hub-run` atual lê (STATE + DECISIONS + último handoff) na própria T-005.
- Ordem sugerida: (1) correção do `windowsHide` e mensagem do `open-in`; (2) origem com ID da tarefa + `aihub brief`; (3) checkpoints e `--part`; (4) `hub-run.md`, templates e aviso de comandos desatualizados; (5) card do Claude Code.
<!-- HANDOFF:END -->
