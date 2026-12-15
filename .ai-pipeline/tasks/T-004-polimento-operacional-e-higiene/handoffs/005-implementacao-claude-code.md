<!-- HANDOFF:START -->
---
project: ai-handoff-hub
task: T-004
stage: implementacao
from: claude-code
pipeline_version: 1
---
# HANDOFF: Implementação T-004 — Polimento Operacional e Higiene

## Arquivos Alvo

Core: `src/core/fsutil.js` (`withLockAsync`), `src/core/ingest.js` (`ingestCore` sem lock + `ingestHandoff`), `src/core/registry.js` (reescrito: lock do registro, `unregister/prune`, versões sync e async), `src/core/git.js` (`total`, `gitStatus` assíncrono), `src/core/dropzone.js` (metadados, `dropzoneStatus`), `src/core/open-in.js` (novo).
Servidor: `src/server/index.js`, `sse.js`, `http.js`, `workspace.js`, rotas `tasks.js`, `pipeline.js`, `ingest.js`, `projects.js`, `pack.js`, e `routes/local.js` (novo; ex-`git.js`: `GET /git`, `POST /open-in`).
CLI: `src/cli/commands/projects.js` (novo), `src/cli/index.js` (HELP).
Frontend (novos): `components/ui/ActionMenu.tsx`, `features/workspace/GitStatusDrawer.tsx`, `hooks/useProjectsEvents.ts`. Reescritos/alterados: `features/projects/ProjectPicker.tsx`, `features/workspace/{WorkspaceHeader,DropzoneStatus,Workspace,ActionCard,ReadyCard,machine}.ts(x)`, `hooks/useWorkspaceState.ts`, `app/AppShell.tsx`, `api/{client,types}.ts`.
Testes: `test/t004.backend.test.js` (novo, 25), `test/server-helpers.js`, `test/t003.context.test.js` (ajuste D-092); web: `app/registry-actions.test.tsx`, `features/workspace/git-open-in.test.tsx` (novos), `dropzone-status.test.tsx` (reescrito), `app/appshell.test.tsx` e `workspace.flow.test.tsx` (ajustes); `web/scripts/browser-audit.mjs` (seletor do Picker). Docs: `README.md`.

## Instruções

Implementado em 5 blocos, na ordem aprovada em 003-revisao-gemini (D-086..D-110):
1. **Concorrência (D-088, D-089, D-094, D-095):** `withLockAsync` (fila em memória por caminho normalizado + arquivo `.lock` com espera assíncrona ~5 s → `409 locked`, expiração de órfão 30 s, liberação em `finally`); rotas de tarefa/pipeline/ingestão não usam mais `Atomics.wait`. Ingestão mantém `409 busy` imediato. CLI segue com lock síncrono; `ingestCore` é compartilhado. Registro escrito sob `~/.ai-hub/.registry.lock`.
2. **Git (D-096, D-097, D-106):** `GET /api/projects/:slug/git` assíncrono (`status --porcelain=v1 -z -b`), `total` real, até 100 mudanças, `truncated`, `secret_like`, erros tipados. Cabeçalho com microcopy sem "Sincronizado"; botão abre o Drawer somente leitura.
3. **Dropzone (D-092, D-093, D-103, D-107, D-108):** sidecar `~/.ai-hub/dropzone/<slug>.meta.json` gravado depois do `.md` (sha256, tarefa, etapa, perfil, exclusões, diff, `saved_at`); `GET /dropzone` cruza meta e disco (verificado/defasado/modificado externamente/legado); a UI hidrata por GET (não pela memória da aba) e invalida o prompt local só com evidência do servidor (hash diferente do gravado por esta aba).
4. **Registro (D-086, D-090, D-091, D-102, D-109, D-110):** `aihub projects list|remove|prune [--yes]`; `DELETE /api/projects/:slug` (não exige project.json no disco, fecha watcher, SSE `removed`); `POST /api/projects/prune` (prévia por `dry_run`, aplica só `slugs` confirmados e ainda candidatos); `GET /projects` traz `unavailable_reason` e `prune_candidate`. Picker: lista semântica (sem botão dentro de option), menu "Ações" por linha, confirmação por diálogo, "Limpar indisponíveis (N)" com lista nominal do servidor; remoção externa leva ao Picker com aviso sem laço.
5. **Abrir em (D-087, D-098, D-099, D-104, D-105):** `POST /open-in` com alvos enumerados (`folder|dropzone|vscode`), caminhos resolvidos no servidor, sem shell, `windowsHide`, resolução de editor (settings.json → caminhos fixos → `where code` → macOS/Linux) e erros `tool_unavailable`/`bad_editor_config`; menus de projeto e tarefa independentes (`ActionMenu`) e "Mostrar na pasta" na Dropzone.

## Critérios de Validação

Resultados reais (Windows 11, Node 26 local):
- `npm test` (raiz): 144 testes, 144 passam, 0 falham (119 anteriores + 25 novos em `t004.backend`).
- `npm run test:web`: 16 arquivos, 145 testes, 145 passam (133 anteriores adaptados + novos `registry-actions`, `git-open-in`, `dropzone-status` reescrito).
- `npx tsc --noEmit` (em `web/`): limpo. `npm run build:web`: OK.
- Auditoria em Chromium real (`pw/t004-audit.mjs`, projeto descartável + `AIHUB_HOME` isolado, porta 4398): 10/10 combinações (claro/escuro × 360/400/480/768/1440): sem overflow horizontal em Picker, diálogo de limpeza, Workspace, Drawer Git (134 alterações, caminhos longos, truncamento "até 100 de 134"), menus de projeto/tarefa sem sobreposição, alvos ≥ 40px, Dropzone persiste após F5. O script antigo `web/scripts/browser-audit.mjs` teve só o seletor do Picker atualizado e NÃO foi reexecutado nesta etapa.
- Concorrência: teste com lock da CLI mantido por outro processo — o servidor continua respondendo (`/health`) e devolve `busy`/`locked` sem congelar; filas por caminho serializam escritas concorrentes (`t004.backend`).
- Validação real no Windows: resolução do VS Code confirmada por existência de `Code.exe` em caminho fixo (via `fixed`) e `launchDetached` real testado com ENOENT/pid. **Pendente:** abrir de fato o Explorer (`/select,`) e o VS Code com pastas com espaços/acentos e conferir ausência de janela de console — não executado para não abrir janelas na área de trabalho do usuário.

## Evolução da Dropzone após a T-003

1. **Persistência após F5:** o indicador vem de `GET /dropzone` (metadados + arquivo), não da memória da aba; auditoria em Chromium recarregou a página e a região "Dropzone" voltou. Prompt, filtros e "aguardando" nunca são restaurados.
2. **Verificação de integridade:** sha256 do arquivo é recalculado só em `GET /dropzone` e comparado ao gravado no sidecar; "Integridade verificada" prova origem e hash do arquivo, não igualdade com o pacote que seria montado agora (D-108).
3. **Arquivos legados:** `.md` sem sidecar → `exists:true, meta:null, modified_externally:false, stale:false`; UI "Arquivo sem metadados"; a próxima gravação pelo Hub passa a registrá-los.
4. **Detecção de defasagem:** `stale` quando tarefa/etapa gravadas diferem das atuais ou o `project_path` do sidecar difere da pasta atual (comparação case-insensitive); UI "Arquivo de outro contexto".
5. **Invalidação de prompt incompatível:** mudança externa só invalida o prompt local quando o servidor informa hash diferente do gravado por esta aba (`missing|modified|stale|replaced`); o eco do próprio SSE não invalida; nenhuma escrita no clipboard fora de gesto.
6. **Abrir a pasta em ambiente real:** `POST /open-in {target:'dropzone'}` com fallback para a pasta; botão "Mostrar na pasta" no indicador e na confirmação de gravação. Execução real no Explorer **pendente** (ver acima).
7. **Preservação após remoção do projeto:** `unregister/prune/DELETE` tocam só `projects.json`; o `.md` e o `.meta.json` da Dropzone permanecem (D-091); testado em `t004.backend` e informado no toast ("seus arquivos foram preservados").
8. **Testes executados:** `t004.backend` (estados verified/stale/modified/legacy, sidecar ausente/inválido, escrita após o `.md`, falha de sidecar), `t003.context` ajustado, `dropzone-status.test.tsx` (9 casos), auditoria Chromium (persistência após F5).
9. **Limitações pendentes:** sha256 lido a cada GET (arquivos muito grandes custam leitura); sidecar não detecta renomeação de pasta do projeto além do `project_path`; sem rascunho recuperável no painel de Configuração se o projeto for removido externamente; CLI `projects remove` não emite SSE (outras abas reconciliam ao voltar o foco ou ao receber 404 confirmado); `buildWorkspace` ainda usa git/varredura síncronos (fora do escopo); comparação de benchmark: os números controlados da T-003 estão no handoff 005 (perfil frontend no mesmo contexto 186.659 → 121.304 tokens pelo perfil, → 96.236 com Raio-X); a estimativa indicativa do ChatGPT (132.779 → ~91.317) não é benchmark controlado e não foi reutilizada. Nenhum benchmark novo foi medido na T-004.

Divergências de contrato em relação a 004-uiux: Picker usa `list`/`listitem` com botão de linha + menu irmão (em vez de listbox/option), conforme o próprio 004 §6; `DELETE` exige corpo JSON `{}` pela defesa CSRF do servidor.

## Decisões Travadas

- D-111: `POST /api/projects/prune` aceita `{dry_run:true}` (devolve `candidates`) ou `{slugs:[...]}` (aplica só entradas confirmadas que ainda são candidatas; devolve `removed`, `skipped`, `still_candidates`); sem `slugs` confirmados nada é removido.
- D-112: `GET /api/projects` inclui `unavailable_reason` (`missing|invalid`) e `prune_candidate` (true só quando a pasta não tem `.ai-pipeline/project.json`); a UI nunca infere candidatos a limpeza de `available:false`.
- D-113: Requisições não-GET exigem `Content-Type: application/json`, inclusive `DELETE`; o cliente envia corpo `{}`.
- D-114: Evento SSE `removed` (por projeto) e `projects {removed:[slug]}` (global) avisam remoções; `sse.drop(slug)` encerra os fluxos do projeto removido.
- D-115: Contrato de erro do open-in: `422 tool_unavailable` (com `details.settings_path`), `422 bad_editor_config`, `404 dropzone_not_found`, `500 open_failed`, `400 bad_args` para alvo fora da enumeração; caminhos/comandos enviados pelo cliente são ignorados.
- D-116: Em `git status`, "A receber" (`behind`) reflete o último `fetch` local; o Hub não executa `fetch`. Untracked é exibido no modo padrão do git (diretórios novos agrupados).
<!-- HANDOFF:END -->
