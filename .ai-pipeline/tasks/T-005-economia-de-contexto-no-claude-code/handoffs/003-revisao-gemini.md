<!-- HANDOFF:START -->
---
project: ai-handoff-hub
task: T-005
stage: revisao
from: gemini
pipeline_version: 1
---
# HANDOFF: Revisão — Economia de Contexto no Claude Code e Correção do Explorer (T-005)

## Restrições Aplicáveis
D-003, D-011, D-014, D-015, D-020, D-024, D-027, D-028, D-029, D-054, D-087, D-098, D-099, D-104 (revisada por D-120), D-115.

## Aprovado
- **D-120** (`windowsHide: true` só para processos de console; `windowsHide: false` para processos com janela como `explorer.exe`, `Code.exe`, `open`, `xdg-open`, revisando D-104): aprovado sem ressalvas.
- **D-121** (resposta de `open-in` e UI reportam "Solicitado" ao sistema, sem afirmar janela visível): aprovado sem ressalvas.
- **D-122** (prefixo `T-NNN · ` no campo de origem de novas entradas em `DECISIONS.md`, mantendo `D-NNN — data — origem — decisão` da D-015): aprovado sem ressalvas — compatível com a regex `ENTRY` atual de `src/core/state-writer.js`.
- **D-123** (decisões relevantes no `aihub brief` = origem com tarefa ativa + "Decisões Travadas" dos handoffs da tarefa + IDs citados nos handoffs da tarefa, sem fallback de últimas N): aprovado com ajuste para ignorar faixas `D-NNN a D-MMM` antes de extrair IDs.
- **D-124** (`aihub brief` imprime no stdout sem gravar arquivo, com cabeçalho, decisões relevantes, último handoff ou parte, checkpoints em ordem e rodapé com total de decisões): aprovado com suporte a posicional `[parte]` e flag `--full-decisions`.
- **D-125** (templates de `analise`, `revisao` e `uiux` pedindo linha/seção "Restrições aplicáveis"): aprovado sem ressalvas.
- **D-126** (templates de `revisao` e `uiux` orientando `## Plano de Execução` opcional com `### Parte: <nome>`, Arquivos Alvo e Casos de Teste, sem alterar `required_sections` nem `CONTRACT.md`): aprovado sem ressalvas.
- **D-127** (`aihub brief --part <nome>` recorta só a subseção correspondente + seções fora do plano; fallback para handoff inteiro com aviso): aprovado com normalização tolerante de nome da parte.
- **D-128** (checkpoints em `.ai-pipeline/tasks/T-NNN/run/checkpoint-NN-<parte>.md`, limite 4 KB, limpos em `ingestCore` e `setTaskStage`): aprovado com sanitização do nome da parte, limpeza por tarefa e inclusão de `tasks/*/run/` no `.gitignore` e `watcher.js`.
- **D-129** (`aihub stage start --part <nome>` grava `part` em `run.json`; `claudeCodeStatus` expõe `part` e partes com checkpoint): aprovado sem ressalvas.
- **D-130** (card do Claude Code listando partes do plano com ✓, botão copiando `/hub-run <próxima parte sem checkpoint>` ou `/hub-run`, dica fixa "`/clear` entre partes", sem aviso por tempo): aprovado sem ressalvas.
- **D-131** (`hub-run.md` usando `aihub brief $ARGUMENTS` + regras de economia de tokens, sem alterar `CLAUDE.md`): aprovado sem ressalvas.
- **D-132** (`aihub open` e Hub avisando quando `hub-*.md` instalados diferem dos embutidos, sugerindo `aihub install-commands --force`): aprovado com isolamento via `commandsTarget` (`AIHUB_CLAUDE_COMMANDS_DIR`) e distinção limpa entre "desatualizado" e "não instalado".

## Ajustes
- **D-123 (faixas de decisões no texto):** Antes de extrair IDs individuais (`\bD-\d{3,}\b`) dos handoffs da tarefa, remover trechos de intervalo no formato `\bD-\d{3,}\s*(?:a|até|-|–|—)\s*D-\d{3,}\b` (case-insensitive) para evitar que citações genéricas como "D-001 a D-116" puxem as pontas `D-001` e `D-116` sem necessidade.
- **D-124 / D-131 (ergonomia do `aihub brief` com `$ARGUMENTS`):** Aceitar a parte tanto via `--part <nome>` quanto como argumento posicional opcional (`aihub brief [parte]`), além das flags `--full-decisions` e `--json`. Assim, `aihub brief $ARGUMENTS` no `hub-run.md` funciona tanto para `/hub-run` quanto para `/hub-run backend` sem parsing extra no slash command.
- **D-127 / D-128 (sanitização, `.gitignore`, `watcher.js` e limpeza isolada):**
  - Sanitizar o nome da parte com `slugify(part)` ao gravar `checkpoint-NN-<parte>.md` (rejeitando nome vazio com `bad_args`) e usar a mesma normalização ao casar `--part` com `### Parte: <nome>` (tolerando prefixos numéricos como `Parte 1: Backend` ou `Parte: 1 — Backend`).
  - Adicionar `tasks/*/run/` em `templates/gitignore.txt` **e** no `.ai-pipeline/.gitignore` deste repositório para evitar que checkpoints apareçam em `git status`.
  - Em `src/server/watcher.js`, ignorar o diretório `tasks/<dir>/run` (assim como `handoffs`) e classificar arquivos `tasks/<dir>/run/checkpoint-*.md` como `'run'` para que o card do Claude Code atualize via SSE imediatamente após `aihub stage checkpoint`.
  - Criar `clearTaskRun(root, taskId)` em `src/core/run.js` (chamada por `ingestCore` e `setTaskStage`) para apagar apenas `.ai-pipeline/tasks/<taskId>/run/`, sem afetar checkpoints de outras tarefas abertas.
- **D-132 (detecção de `hub-*.md` sem poluir testes):** Centralizar a comparação em `src/core/commands-status.js` (reutilizando `commandsTarget` com `AIHUB_CLAUDE_COMMANDS_DIR`), retornando `{ installed, outdated: string[], missing: string[] }`. O aviso de desatualização dispara apenas quando `outdated.length > 0` (ou `missing.length > 0` quando ao menos um `hub-*.md` já existe no destino), evitando falso positivo para quem nunca instalou comandos ou em ambientes de teste isolados.
- **Templates do próprio repositório:** Atualizar tanto `templates/stages/{analise,revisao,uiux}.md` (embutidos) quanto `.ai-pipeline/templates/{analise,revisao,uiux}.md` (deste repo) para que a T-006 já use o formato novo imediatamente.

## Respostas aos Pontos de Atenção
1. **Confirmação do bug do Explorer no Windows real:** Mantida como verificação obrigatória antes de encerrar T-005 (testar `explorer.exe` sem `windowsHide` com nenhuma janela prévia aberta e confirmar que o processo pai desanexado do Hub não bloqueia a abertura).
2. **Handoffs antigos com `D-NEW` não reescrito:** Coberto por teste unitário específico em `brief.test.js` (handoff legado sem prefixo `T-NNN` na origem).
3. **Detecção tolerante de `### Parte:`:** Parser compartilhado em `src/core/brief.js` (usado por `aihub brief` e `claudeCodeStatus`), tolerando variações de acento, maiúsculas e separadores, com fallback seguro para o handoff inteiro + aviso.
4. **Medição de ganho de tokens:** Obrigatório registrar no handoff final de implementação da T-005 a comparação real de tokens estimados: `aihub brief` vs. leitura legada (`STATE.md` + `DECISIONS.md` inteiro + último handoff) na própria T-005.
5. **Ordem sugerida de implementação:** Aprovada integralmente e refletida no Plano de Execução abaixo.

## Decisões Travadas
- D-133: Na extração de decisões citadas em `aihub brief` (D-123), intervalos (`D-NNN a D-MMM`, `D-NNN–D-MMM`) são removidos antes de coletar IDs individuais; `aihub brief` aceita parte como argumento posicional ou `--part <nome>` e suporta `--full-decisions`.
- D-134: `tasks/*/run/` é adicionado a `templates/gitignore.txt` e `.ai-pipeline/.gitignore`; `watcher.js` classifica arquivos `tasks/*/run/checkpoint-*.md` como `'run'`; nomes de parte em checkpoints são normalizados via `slugify` e a limpeza de checkpoints é isolada por `taskId`.
- D-135: A checagem de slash commands (D-132) respeita `AIHUB_CLAUDE_COMMANDS_DIR` e reporta `{ outdated, missing }`, exibindo aviso de atualização quando houver arquivos `hub-*.md` divergentes ou instalação parcial.

## Requisitos para a Etapa de UI/UX (ChatGPT)
- **Card do Claude Code no Workspace (360–480px prioritário, D-027/D-028/D-130):**
  - Quando `claude_code.plan` tiver partes: exibir lista compacta de partes com marcador visual de concluída (✓ quando houver checkpoint) e destaque discreto na parte em execução (`claude_code.part`) ou próxima pendente; o CTA dominante copia `/hub-run <id da primeira parte sem checkpoint>` (ou `/hub-run` quando todas já têm checkpoint ou não há plano).
  - Exibir dica curta e fixa de higiene de sessão (`Rode /clear antes de colar /hub-run entre partes`), sem exibir aviso baseado em tempo decorrido.
  - Garantir que o botão nunca escreva no clipboard fora de gesto explícito (D-028).
- **Aviso de slash commands desatualizados (D-132):**
  - Exibir alerta discreto e acionável (ex.: no `AlertStrip` ou no topo do card do Claude Code) apenas quando o backend sinalizar `commands.outdated.length > 0` (ou instalação parcial), orientando `aihub install-commands --force` (com botão opcional de copiar o comando sob gesto explícito).
- **Feedback do `open-in` (D-121):**
  - Ajustar os toasts/mensagens de sucesso de "Abrir pasta", "Mostrar na pasta" e "Abrir no VS Code" para linguagem honesta ("Solicitado ao sistema abrir pasta / VS Code"), sem afirmar que a janela está visível.

## Plano de Execução

### Parte: backend
- **Arquivos Alvo:**
  - `src/core/open-in.js` (remover `windowsHide: true` de processos GUI em `launchDetached` mantendo em `where`; ajustar mensagens se necessário)
  - `src/core/ingest.js` (prefixo `${task.data.id} · ` em `origin`; limpar checkpoints da tarefa via `clearTaskRun`)
  - `src/core/run.js` (suporte a `part` em `markRunning`; `saveCheckpoint`, `listCheckpoints`, `clearTaskRun` em `tasks/<dir>/run/` com limite de 4 KB e `slugify`)
  - `src/core/state-writer.js` (chamar `clearTaskRun` em `setTaskStage`)
  - `src/core/brief.js` (novo: parser de `## Plano de Execução` / `### Parte:`, extração de decisões relevantes ignorando intervalos, `buildBrief`)
  - `src/core/commands-status.js` (novo: comparação de `claude-commands/hub-*.md` com destino de `commandsTarget`)
  - `src/cli/commands/brief.js`, `src/cli/commands/stage.js`, `src/cli/commands/open.js`, `src/cli/index.js`
  - `src/server/watcher.js`, `src/server/workspace.js` (classificar checkpoints como `'run'`, expor `plan`, `part`, `checkpoints` em `claude_code` e `commands` status)
  - `claude-commands/hub-run.md`, `templates/gitignore.txt`, `.ai-pipeline/.gitignore`, `templates/stages/{analise,revisao,uiux}.md`, `.ai-pipeline/templates/{analise,revisao,uiux}.md`, `README.md`
- **Casos de Teste:**
  - `open-in`: verificar `windowsHide: false` no `launch` de `explorer.exe`/`Code.exe` e `windowsHide: true` no `where`.
  - `ingest`: origem gravada em `DECISIONS.md` com `T-NNN · Etapa (ferramenta)` e compatibilidade com `readDecisions`.
  - `brief`: filtro de decisões por origem + `Decisões Travadas` + citações individuais; intervalos `D-001 a D-054` não expandidos nem puxando pontas; `--part` e posicional recortando só a parte pedida; fallback com aviso quando parte não existe; `--full-decisions`; handoff legado sem prefixo.
  - `checkpoint` / `run`: gravação em `tasks/T-NNN/run/checkpoint-01-<slug>.md`, rejeição > 4 KB, limpeza em `ingestCore` e `setTaskStage` sem apagar checkpoints de outra tarefa.
  - `watcher` e `commands-status`: classificação `'run'` para checkpoint; detecção de `outdated`/`missing` respeitando `AIHUB_CLAUDE_COMMANDS_DIR`.

### Parte: web
- **Arquivos Alvo:**
  - `web/src/lib/types.ts` (novos campos em `claude_code` e status de `commands`)
  - `web/src/features/workspace/` (card do Claude Code com lista de partes + ✓ + comando `/hub-run <parte>` + dica fixa `/clear`; aviso discreto de comandos desatualizados; mensagens "Solicitado" no `open-in`)
  - Testes Vitest em `web/src/features/workspace/`
- **Casos de Teste:**
  - Card Claude Code sem plano (copia `/hub-run`) vs. com plano de 2 partes (copia `/hub-run backend`, após checkpoint da parte 1 copia `/hub-run web`, com todas concluídas volta para `/hub-run`).
  - Dica fixa de `/clear` visível e ausência de alerta por tempo decorrido.
  - Aviso de slash commands desatualizados exibido apenas quando `outdated` não vazio (ou parcial).
  - Mensagens de `open-in` exibindo "Solicitado" sem afirmar janela aberta.
  - Sem overflow horizontal em 360–480px.
<!-- HANDOFF:END -->
