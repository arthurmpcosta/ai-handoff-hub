<!-- HANDOFF:START -->
---
project: ai-handoff-hub
task: T-004
stage: previa
from: gemini
pipeline_version: 1
---
# HANDOFF: Polimento Operacional e Higiene (T-004)

## Objetivo
Eliminar dívidas técnicas e atritos de uso contínuo acumulados entre T-001 e T-003 antes de plugar o AI Handoff Hub em projetos externos: gestão/limpeza de projetos no registro global, persistência verificada do indicador da Dropzone após F5, eliminação do bloqueio síncrono do event loop no servidor (`withLock` assíncrono) e atalhos locais de produtividade (resumo do `git status`, abrir pasta do projeto/Dropzone e abrir no VS Code), preservando D-001 a D-085.

## Proposta

### 1. Gerenciamento e Higiene do Registro Global de Projetos (`registry.js` + Picker + CLI)
- **Problema atual:** `src/core/registry.js` só adiciona ou atualiza entradas em `~/.ai-hub/projects.json`. Projetos descartáveis, movidos ou removidos permanecem na lista (marcados como `available: false`) sem forma de remoção pela UI ou pela CLI.
- **Core, API e CLI:**
  - Adicionar `unregisterProject(slug, env)` e `pruneProjects(env)` (remove entradas cujo `.ai-pipeline/project.json` não existe mais) em `src/core/registry.js`.
  - **Regra de segurança inegociável:** Desregistrar/limpar altera **apenas** `~/.ai-hub/projects.json`; nunca remove nem modifica arquivos no diretório do projeto nem a pasta `.ai-pipeline/`.
  - API: `DELETE /api/projects/:slug` (remove do registro, encerra watcher se ativo e emite evento SSE global `projects`) e `POST /api/projects/prune` (remove apenas indisponíveis).
  - CLI: `aihub projects list|remove <slug>|prune` para paridade com o Picker.
  - UI (`ProjectPicker`): ação explícita de remover da lista (com confirmação simples para projetos disponíveis; direta ou com confirmação leve para indisponíveis) e botão **"Limpar indisponíveis"** quando houver entradas órfãs.

### 2. Persistência Verificada do Indicador da Dropzone após F5 (`dropzone.js` + `/dropzone` + Workspace)
- **Problema atual:** Pela D-053, o indicador de última gravação da Dropzone vive só em memória na aba; após F5, a UI perde a referência de qual tarefa/etapa/perfil está gravado em `~/.ai-hub/dropzone/<slug>.md` e nem verifica se o arquivo ainda existe no disco.
- **Proposta (evolução controlada de D-053):**
  - Manter o repositório do projeto 100% limpo (nenhum arquivo dentro de `.ai-pipeline/`).
  - Gravar metadados leves fora do repositório, em um índice global `~/.ai-hub/dropzone/meta.json` (mapa por `slug`: `{ task, stage, profile, saved_at, bytes, tokens_full, tokens_prompt }`), atualizado atomicamente pelo `saveToDropzone()`.
  - `GET /api/projects/:slug/dropzone` (e/ou campo `dropzone` em `buildWorkspace`) cruza `meta.json` com o disco real (`fs.existsSync` + `statSync`):
    - Se o arquivo `<slug>.md` não existir mais, retorna `exists: false` e `meta: null` (nunca exibe estado fantasma).
    - Se o arquivo existir mas `bytes` diferir do registrado em `meta.json` (editado externamente), sinaliza `modified_externally: true` ou omite metadados de tarefa/etapa para não afirmar dado desatualizado.

### 3. Lock Assíncrono no Servidor (`fsutil.js` + `ingest.js` + `server/index.js`)
- **Problema atual:** `withLock` em `src/core/fsutil.js` usa `Atomics.wait(...)` em loop síncrono. Quando o servidor chama `app.locked(root, fn)` ou `ingestHandoff()` (que chama `withLock` internamente) enquanto a CLI segura `.ai-pipeline/.lock`, o event loop inteiro do servidor congela por até 5 s (travando SSE, `/api/health` e outros projetos).
- **Proposta:**
  - Implementar `withLockAsync(lockFile, fn, opts)` em `src/core/fsutil.js` usando espera assíncrona (`setTimeout`/Promise, mesmo padrão já validado em `withServerLock` de `hub-client.js`, com expiração de lock órfão em 30 s e `finally`).
  - Atualizar `app.locked` em `src/server/index.js` para usar `withLockAsync` (o roteador HTTP já faz `await handler(ctx)`).
  - Em `src/core/ingest.js`, permitir que `ingestHandoff` receba `{ locked: true }` (quando o chamador já adquiriu `withLockAsync` no servidor) ou expor `ingestHandoffAsync`, eliminando qualquer uso de `Atomics.wait` no processo do servidor.
  - Manter `withLock` síncrono apenas para fluxos puramente síncronos da CLI, se necessário, sem quebrar a assinatura atual.

### 4. Atalhos de Produtividade e Visibilidade de Git (`git.js` + `projects.js` + Workspace)
- **Detalhes do Git sem sair do Hub:**
  - `gitSignals(root)` em `src/core/git.js` já coleta `changes` (`git status --porcelain`, até 100 linhas), mas `buildWorkspace` só devolve `changed_files` (contagem).
  - Expor `GET /api/projects/:slug/git` (ou incluir resumo estruturado `changes: [{ code, path }]` limitado a 100 itens + `truncated: boolean`) para que o botão **"Ver status"** no banner/header do Git exiba branch, upstream, commits `ahead` e a lista real de arquivos modificados/não rastreados — mantendo a regra de nunca executar `git push` nem `git commit` pelo Hub.
- **Abrir pasta do projeto, pasta da Dropzone e VS Code:**
  - `POST /api/projects/:slug/open-in` com `{ target: 'folder' | 'dropzone' | 'vscode' }` (escopo estrito: o servidor resolve o caminho exclusivamente a partir do projeto registrado ou de `dropzonePath(slug)`, nunca aceitando caminho arbitrário do cliente).
  - Execução via `spawn` com `detached: true`, `stdio: 'ignore'`, `windowsHide: true` e `unref()` (garantindo zero janelas pretas piscando no Windows):
    - `folder` / `dropzone`: `explorer.exe` (Windows), `open` (macOS), `xdg-open` (Linux). Para `dropzone`, verificar se o diretório/arquivo existe (ou selecionar o arquivo no Explorer com `/select,<arquivo>` no Windows / `-R` no macOS).
    - `vscode`: abrir a pasta raiz do projeto com `code` (retornando erro claro `tool_unavailable` se o executável não estiver disponível no ambiente).
- **Higiene menor na CLI:** Atualizar o texto de ajuda (`HELP`) em `src/cli/index.js` para listar `reopen` em `task new|list|switch|close|reopen` (esquecido na T-002).

## Dúvidas
1. **Abertura do VS Code no Windows sem piscar terminal:** No Windows, o comando `code` costuma ser um script `code.cmd` (que exige `shell: true` ou `cmd /c`, arriscando piscar console se mal invocado). Qual a forma mais limpa e segura de detectar/chamar o VS Code sem shell ou sem janela preta (ex.: resolver `Code.exe` / testar `cmd /c` com `windowsHide: true`), ou vale oferecer uma configuração opcional de editor?
2. **Persistência da Dropzone vs. D-053:** Evoluir D-053 usando `~/.ai-hub/dropzone/meta.json` (fora do repo, cruzado com `fs.statSync` do `<slug>.md`) resolve o problema de F5 sem reintroduzir sidecars no projeto? Algum risco de concorrência se dois projetos gravarem `meta.json` ao mesmo tempo (exigindo lock leve ou um arquivo por projeto em `~/.ai-hub/dropzone/`)?
3. **Contenção de `withLockAsync` no servidor:** Ao tornar `app.locked` assíncrono, duas requisições simultâneas no mesmo projeto (ex.: dois cliques rápidos) entram em fila no lock ou devem manter `409 busy` imediato na ingestão (como já existe em `routes/ingest.js`) e enfileirar apenas o resto?
4. **Exposição de `git status`:** Alguma restrição de privacidade/segurança em listar caminhos de arquivos modificados (incluindo arquivos ignorados? Não — `git status --porcelain` já respeita `.gitignore`, mas arquivos `.env` não ignorados apareceriam apenas como nome de arquivo)? Devemos filtrar `isSecretPath` na lista de `changes` ou mostrar o status real do Git?
5. **Onde encaixar os atalhos na UI (360–480px):** Os botões **Abrir pasta** e **VS Code** ficam melhor no cabeçalho/menu do projeto (ou dentro do `QuickSwitcher` / rodapé do Workspace) para não poluir o card principal de ação (D-027)? E o botão **Abrir pasta da Dropzone** deve aparecer direto junto ao feedback de gravação da Dropzone?

## Decisões Travadas
- D-086: Desregistrar ou limpar projetos (`DELETE /api/projects/:slug`, `POST /api/projects/prune` e `aihub projects remove|prune`) altera apenas `~/.ai-hub/projects.json` e nunca apaga arquivos no disco do projeto nem a pasta `.ai-pipeline/`.
- D-087: O endpoint de abertura local (`POST /api/projects/:slug/open-in`) aceita apenas alvos enumerados (`folder`, `dropzone`, `vscode`) e resolve os caminhos exclusivamente no servidor a partir do projeto registrado, nunca aceitando caminhos livres vindos do cliente.
- D-088: Nenhuma rota do servidor local pode bloquear o event loop com `Atomics.wait`; toda escrita do servidor em `.ai-pipeline/` deve adquirir o lock de forma assíncrona (`withLockAsync`).
<!-- HANDOFF:END -->
