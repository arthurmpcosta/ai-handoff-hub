<!-- HANDOFF:START -->
---
project: ai-handoff-hub
task: T-002
stage: implementacao
from: claude-code
pipeline_version: 1
---
# HANDOFF: Implementação T-002 — Ajustes pós-MVP

## Arquivos Alvo

Backend / CLI (novos): `src/core/version.js`, `src/cli/commands/stop.js`, `src/cli/commands/restart.js`, `test/t002.backend.test.js`.
Backend / CLI (alterados): `src/core/hub-client.js` (reescrito), `src/core/task.js` (`reopenTask`), `src/core/state-writer.js`, `src/server/index.js` (health `version`, token, `POST /api/shutdown`), `src/server/routes/tasks.js` (`POST .../tasks/:id/reopen`), `src/server/workspace.js` (`pipeline_version`, `/hub-run`), `src/cli/commands/{open,pack,task,stage}.js`, `src/cli/index.js`.
Slash commands: `claude-commands/{run,pack,ingest,state,task}.md` renomeados para `hub-*.md` via `git mv`.
Frontend (novos): `web/src/features/projects/TaskCreateForm.tsx`, `web/src/features/workspace/DropzoneStatus.tsx`, `web/src/features/pipeline/PipelineImpactNotice.tsx`, `web/src/app/task-cycle.test.tsx`, `web/src/features/workspace/pipeline-stepper.test.tsx`, `web/src/features/workspace/dropzone-status.test.tsx`.
Frontend (alterados): `PipelineStepper.tsx`, `QuickSwitcher.tsx` (reescrito), `WorkspaceHeader.tsx`, `ActionCard.tsx`, `ReadyCard.tsx`, `ClaudeCodeCard.tsx`, `Workspace.tsx`, `machine.ts`, `PipelineEditor.tsx`, `hooks/useWorkspaceState.ts`, `app/AppShell.tsx`, `api/{client,types}.ts`, `lib/handoff.ts`, `components/ui/{misc,Overlay}.tsx`, testes existentes e `test/fake.ts`. `web/src/app/NewTaskDialog.tsx` removido (substituído por `TaskCreateForm`).
Docs / testes raiz: `README.md`, `test/{cli.e2e,server.api,server.sse}.test.js`, `web/scripts/browser-audit.mjs` (inalterado nesta etapa).

## Instruções

Implementado conforme D-033..D-053 e 004-uiux:
- **CLI/Hub:** `pack --dropzone` (D-033/D-040); `aihub open` em segundo plano por padrão, `--foreground` e `serve` em foreground (D-035); processo destacado com `execPath`, `windowsHide`, log em `~/.ai-hub/server.log` truncado, lock global `~/.ai-hub/.server.lock` com expiração de 30 s (D-036/D-045); `aihub stop` confirma identidade e PID via `/api/health` e encerra por `POST /api/shutdown` com token, caindo para kill do PID confirmado (D-034/D-037/D-046); health com `version` `<pacote>+<hash do index.html|dev>`, aviso e `aihub restart` (D-038); `task reopen` (D-041/D-047); `tasks[].pipeline_version` (D-043).
- **Dashboard:** ciclo de tarefa (aberta/encerrada/concluída) com `TaskCreateForm` único e reutilizável (D-048), encerrar com confirmação simples e reabrir no QuickSwitcher (D-049), coordenação/ocupado nas mutações de contexto (D-050), centralização da trilha por `scrollTo` calculado, nunca `scrollIntoView` (D-039/D-051), aviso de impacto antes de salvar a pipeline (D-052), indicador da última gravação da Dropzone separado do prompt operacional (D-053), Ctrl+V ignora alvos editáveis (D-042).
- **Extras pedidos:** slash commands com prefixo `hub-`, e o comando exibido/copiado passa a ser `/hub-run` (workspace.js, state-writer.js, README, testes); quebra de palavra do rótulo no `PipelineStepper` corrigida (`[overflow-wrap:break-word] [word-break:normal]` no lugar de `break-anywhere`, `min-w-[84px] max-w-[120px]`, trilha com `relative`).
- README atualizado: `open` em segundo plano, `stop`/`restart`, `pack --dropzone`, `task reopen`, comandos `hub-*` e a nota de que os arquivos antigos sem prefixo continuam em `~/.claude/commands/` (reinstalar com `aihub install-commands`, `--force` se diferirem).

## Critérios de Validação

Resultados reais desta execução (Windows 11, Node ≥22):
- `npm test` (raiz): 83 testes, 83 passam, 0 falham (inclui 12 novos em `test/t002.backend.test.js`).
- `npm run test:web` (Vitest): 11 arquivos, 112 testes, todos passam.
- `npm run build:web` (tsc + vite build): sucesso, `web/dist` regenerado.
- Chromium real (playwright-core, projeto descartável, `AIHUB_HOME` isolado): trilha em 360/400/480/768/1440 px com a etapa atual visível, sem overflow horizontal nem rolagem vertical da página/trilha, rótulo `Implementação` em uma linha sem quebra no meio da palavra (a 400 px), verificado com etapa inicial (T-002 descartável) e intermediária (T-001); QuickSwitcher e formulário de nova tarefa a 360/400 px sem corte nem overflow.
- `aihub open` / `restart` / `stop` em segundo plano na porta 4417 com `AIHUB_HOME` isolado: `open` devolveu o terminal em ~0,6 s, `restart` trocou o PID, `stop` encerrou e `server.json` foi removido, `stop` repetido informa "O Hub não está rodando". O Hub real do usuário (PID 34296) não foi tocado.

Verificações manuais pendentes (não executadas aqui): ausência de janela de console com `detached`+`windowsHide` no PowerShell real e no terminal do VS Code; modo `0o600` de `server.json` em POSIX (não testável no Windows); etapa final (`implementacao`) como etapa atual no navegador (coberta só por teste unitário de limites da rolagem); cenários de pipeline com 1 e 10+ etapas no navegador (cobertos só por testes unitários).

Limitações: a existência do arquivo da Dropzone não é consultada após recarregar a página (o indicador vale para a sessão); `Esc` na tela de criação volta à lista, e o X fecha o diálogo.

## Decisões Travadas

- D-054: Os slash commands do Claude Code usam o prefixo `hub-` (`/hub-run`, `/hub-pack`, `/hub-ingest`, `/hub-state`, `/hub-task`); o comando exibido e copiado pelo Hub para a etapa do Claude Code é `/hub-run`.
<!-- HANDOFF:END -->
