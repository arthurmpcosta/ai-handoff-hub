<!-- HANDOFF:START -->
---
project: ai-handoff-hub
task: T-002
stage: revisao
from: gemini
pipeline_version: 1
---
# HANDOFF: Revisão — Ajustes Pós-MVP (T-002)

## Aprovado
- **D-035** (`aihub open` em segundo plano por padrão, `serve` em primeiro plano, `open --foreground` opcional): aprovado sem ressalvas.
- **D-036** (processo filho sem shell, `detached`, `windowsHide`, `server.log`, espera por `/api/health` sob lock global): aprovado com ajuste operacional de log/lock abaixo.
- **D-037** (`POST /api/shutdown` com token aleatório em `server.json`, fallback kill após timeout): aprovado com ajuste de resposta HTTP e comparação segura de token.
- **D-038** (`version` em `/api/health`, aviso de divergência no `open`, `aihub restart`): aprovado — entra em T-002.
- **D-039** (`PipelineStepper` via `scrollTo` calculado no contêiner, sem `scrollIntoView`): aprovado sem ressalvas.
- **D-040** (`aihub pack --dropzone` com regras de `--no-copy`, `--print` e erro na etapa Claude Code): aprovado sem ressalvas.
- **D-041** (`aihub task reopen` + endpoint `/reopen` viabilizando confirmação simples no Workspace): aprovado com definição de borda para tarefas `done` — entra em T-002.
- **D-042** (handler global de `Ctrl+V` ignorando campos editáveis): aprovado sem ressalvas.
- **D-043** (`pipeline_version` em cada item de `tasks` no `buildWorkspace`): aprovado sem ressalvas.
- **D-044** (README sem intervalos fixos de decisões): aprovado sem ressalvas.

## Ajustes
- **D-036 (log e lock global):** Sobrescrever (truncar) `~/.ai-hub/server.log` a cada nova subida em segundo plano para evitar crescimento infinito em disco, e garantir que o lock global (`~/.ai-hub/.server.lock`) reutilize a mesma expiração de lock órfão (30 s) e seja liberado no `finally` mesmo quando `/api/health` estourar o timeout de 5 s.
- **D-037 (encerramento limpo do socket):** `POST /api/shutdown` deve validar o token com `crypto.timingSafeEqual` (retornando `403` se ausente/inválido), responder `200 { ok: true }` e só disparar `hub.close()` no próximo tick (`setImmediate`), evitando que o cliente `aihub stop` receba `ECONNRESET` como falso erro de rede.
- **D-038 (identificador de build leve):** Compor `version` em `/api/health` como `<package.json version>+<mtime ou hash curto de web/dist/index.html>` (ou `dev` se `web/dist` não existir), evitando dependência de `git` em tempo de execução para detectar frontend reconstruído.
- **D-041 (reabertura de tarefa `done` vs. `closed`):** Ao reabrir uma tarefa `closed`, manter `current_stage` e snapshot intactos e colocá-la em foco; ao reabrir uma tarefa `done` (`current_stage: null`), restaurar `current_stage` para a última etapa do snapshot da tarefa e colocá-la em foco.

## Respostas aos Pontos de Atenção
1. **Windows (`detached` + `windowsHide`):** Mantido como verificação obrigatória em Windows real (PowerShell e terminal integrado do VS Code) na etapa de Implementação.
2. **`withLock` com `Atomics.wait`:** Aceitável no uso local individual; segue registrado como dívida técnica fora de T-002.
3. **Dropzone sobrescrita (`<slug>.md`):** Sem criar arquivo sidecar; a UI exibe tarefa e etapa da gravação atual a partir do retorno de `POST /dropzone` e do evento SSE `dropzone`, informando que uma nova gravação substitui o arquivo anterior do projeto.
4. **Permissões de `server.json`:** Gravar com `mode: 0o600` em sistemas POSIX; no Windows, `%USERPROFILE%\.ai-hub\` já herda ACL restrita ao usuário atual, suficiente para `127.0.0.1`.
5. **T-001 encerrada sem handoff final:** Encerramento manual intencional para iniciar T-002; como melhoria leve, reforçar no `claude-commands/run.md` o lembrete final de gerar/ingerir o handoff ao concluir a implementação.
6. **Escopo de `aihub restart` e `task reopen`:** Confirmados dentro de **T-002**, pois são pequenos e diretamente necessários para a ergonomia do Hub em background e do encerramento seguro de tarefas na UI.

## Decisões Travadas
- D-045: `~/.ai-hub/server.log` é truncado a cada nova subida em segundo plano, e o lock global (`~/.ai-hub/.server.lock`) usa expiração de 30 s e liberação garantida em `finally`.
- D-046: `POST /api/shutdown` valida o token com `crypto.timingSafeEqual` (403 se inválido), responde `200 { ok: true }` antes de chamar `close()` via `setImmediate`, e `server.json` é gravado com permissão `0o600` em POSIX.
- D-047: `aihub task reopen` (e `POST /api/projects/:slug/tasks/:id/reopen`) coloca a tarefa em foco; tarefas `closed` mantêm `current_stage` e snapshot, e tarefas `done` restauram `current_stage` para a última etapa do snapshot.

## Requisitos para a Etapa de UI/UX (ChatGPT)
- **Ciclo rápido de tarefas sem tela nova:** Desenhar o fluxo inline de `+ Nova tarefa` (título obrigatório, objetivo opcional) no `QuickSwitcher` (`Ctrl+K`) e nos estados vazios / `Concluída` do Workspace, mais a ação de encerrar tarefa com confirmação simples e a opção de reabrir tarefa (`closed`/`done`) na lista de tarefas do `QuickSwitcher`, preservando largura prioritária de 360–480px (D-026, D-027) e sem conflitar com o `Ctrl+V` global (D-042).
- **Trilha do `PipelineStepper`:** Validar o comportamento visual de centralização via `scrollTo` (D-039) em 360–480px, incluindo primeira carga sem animação e transições suaves ao trocar tarefa ou etapa.
- **Aviso pré-salvamento no `PipelineEditor`:** Especificar como listar, antes de salvar alterações de etapas, quais tarefas abertas continuarão na versão anterior usando `tasks[].pipeline_version` (D-043).
- **Status do Hub / Dropzone:** Indicar discretamente na UI quando o arquivo da Dropzone foi sobrescrito na sessão (tarefa/etapa gravadas) sem introduzir novos modais ou telas.
<!-- HANDOFF:END -->
