<!-- HANDOFF:START -->
---
project: ai-handoff-hub
task: T-004
stage: revisao
from: gemini
pipeline_version: 1
---
# HANDOFF: Revisão — Polimento Operacional e Higiene (T-004)

## Aprovado
- **D-089** (lock global `~/.ai-hub/.registry.lock` em toda escrita de `projects.json`: assíncrono no servidor, síncrono na CLI): aprovado sem ressalvas.
- **D-090** (`prune` remove só entradas sem `.ai-pipeline/project.json`; `project.json` inválido não conta; lista prévia obrigatória): aprovado sem ressalvas.
- **D-091** (remover do registro não apaga Dropzone; reabrir registra novamente): aprovado com complemento de limpeza de watcher/SSE no servidor.
- **D-092** (metadados da Dropzone em `~/.ai-hub/dropzone/<slug>.meta.json`, gravados após o `.md`, revisando D-053): aprovado sem ressalvas.
- **D-093** (`GET /dropzone` cruza meta e disco com `exists`, `modified_externally` e `stale`): aprovado com definição do caso legado (`.md` sem `.meta.json`).
- **D-094** (`ingestCore` sem lock + `ingestHandoff` síncrono + rota do servidor com `withLockAsync`): aprovado sem ressalvas.
- **D-095** (`withLockAsync` com fila em memória + arquivo `.lock` assíncrono ~5 s → `409 locked`; ingestão mantém `409 busy` imediato): aprovado com generalização da chave da fila por caminho normalizado do lock.
- **D-096** (`GET /api/projects/:slug/git` com `git status --porcelain=v1 -z -b` assíncrono com timeout e correção de `changed_files` total): aprovado com exigência explícita de `windowsHide: true`.
- **D-097** (`secret_like: true` nos itens de `git status`, visíveis com aviso e nunca ocultados): aprovado sem ressalvas.
- **D-098** (`open-in` sem shell; Windows ignora código de saída do `explorer.exe` e usa `/select,` com `windowsVerbatimArguments`; fallback para pasta `dropzone/`): aprovado com tratamento para pasta `dropzone/` inexistente.
- **D-099** (ordem de resolução do editor: `settings.json` → `Code.exe` → `open -a` → `code` → `422 tool_unavailable`): aprovado com validação de `settings.json` e `windowsHide: true` no `where`.
- **D-100** (UI: menu "⋯" no cabeçalho do projeto, detalhes git no indicador existente, "Mostrar na pasta" na Dropzone, remover/limpar no Picker): aprovado sem ressalvas.
- **D-101** (ajuda da CLI com `task reopen` e `projects list|remove|prune`): aprovado sem ressalvas.

## Ajustes
- **Bloqueio em `src/server/index.js` para `DELETE /api/projects/:slug`:** Hoje o middleware de `params.slug` em `src/server/index.js` retorna `409 project_missing` sempre que `.ai-pipeline/project.json` não existe no disco. Isso impediria remover projetos indisponíveis via `DELETE /api/projects/:slug`. A rota `DELETE /api/projects/:slug` deve exigir apenas que o `slug` exista no registro (sem exigir `.ai-pipeline/project.json` no disco), encerrar o watcher ativo (`watchers.unwatch(slug)`) e emitir o evento SSE global `projects`.
- **D-093 (caso legado e custo de `sha256`):** O cálculo de `sha256` fica concentrado em `GET /api/projects/:slug/dropzone` (não dentro de `buildWorkspace`, evitando I/O pesado em todo refresh). Se `<slug>.md` existir sem `<slug>.meta.json` (arquivo gravado antes de T-004 ou sem metadados), retornar `exists: true`, `meta: null`, `modified_externally: false` e `stale: false` — sem inventar tarefa/etapa nem acusar modificação externa.
- **D-095 (reuso de `withLockAsync`):** Indexar a fila em memória pelo caminho normalizado do `lockFile` (case-insensitive no Windows), permitindo reutilizar a mesma função `withLockAsync` tanto para `.ai-pipeline/.lock` quanto para `~/.ai-hub/.registry.lock`.
- **D-096 e D-099 (`windowsHide: true` obrigatório no Windows):** Tanto o `execFile` assíncrono de `GET /api/projects/:slug/git` quanto eventual chamada a `where` na resolução do `Code.exe` devem passar `windowsHide: true`, preservando a correção contra janelas de console piscando quando o Hub roda em segundo plano. Em `D-099`, validar que `editor` em `settings.json` é um array não vazio de strings (rejeitar formatos inválidos com erro claro, nunca usar `shell: true`) e checar caminhos fixos do `Code.exe` antes de chamar `where`.
- **D-098 (alvo `dropzone` sem pasta criada):** Se nem o arquivo `<slug>.md` nem a pasta `~/.ai-hub/dropzone/` existirem no disco, retornar `404 dropzone_not_found` em vez de abrir erro do explorador ou criar pasta vazia silenciosamente.

## Respostas aos Pontos de Atenção
1. **`execFileSync('git')` no `buildWorkspace` e `walk` síncrono:** Mantido fora de T-004 (candidato a tarefa futura com cache curto), mas o `GET /api/projects/:slug/git` já nasce 100% assíncrono.
2. **Fila em memória vs. `.lock` com a CLI:** Comportamento esperado e suficiente (mutex em memória serializa concorrência interna do servidor sem ocupar event loop; `.lock` coordena com a CLI).
3. **Discos removíveis/rede no `prune`:** Aprovação mantida — lista prévia explícita com confirmação é a proteção correta, sem heurísticas frágeis.
4. **Validação em Windows real:** Obrigatória na etapa de Implementação (`Code.exe`, `explorer /select,` com espaços/acentos e zero janelas pretas com Hub em segundo plano).
5. **Ordem de implementação sugerida:** Aprovada integralmente — (1) `ingestCore` + `withLockAsync` + lock do registro; (2) rota de git + correção da contagem; (3) metadados da Dropzone; (4) `projects remove/prune` + isenção no middleware do `DELETE`; (5) `open-in` e resolução do editor.

## Decisões Travadas
- D-102: `DELETE /api/projects/:slug` não exige existência de `.ai-pipeline/project.json` no disco (permite remover entradas indisponíveis do registro), encerra eventual watcher ativo do `slug` e emite o evento SSE global `projects`.
- D-103: Quando `<slug>.md` existe na Dropzone sem `<slug>.meta.json` correspondente, `GET /api/projects/:slug/dropzone` devolve `exists: true`, `meta: null`, `modified_externally: false` e `stale: false`; a verificação de `sha256` ocorre apenas na rota `/dropzone`, nunca em `buildWorkspace`.
- D-104: Toda chamada de subprocesso adicionada no servidor em T-004 (`execFile` do Git, `where` do editor e `spawn` de `open-in`) deve usar `windowsHide: true` sem shell; no alvo `dropzone` de `open-in`, se nem o arquivo nem a pasta `dropzone/` existirem, responde `404 dropzone_not_found`.

## Requisitos para a Etapa de UI/UX (ChatGPT)
- **Menu "⋯" no cabeçalho do projeto (Workspace, 360–480px):**
  - Ações **Abrir pasta** e **Abrir no VS Code** (`POST /open-in`), com feedback claro em caso de erro `422 tool_unavailable` (exibindo a dica de configuração em `~/.ai-hub/settings.json`) sem quebrar o layout estreito nem competir com o CTA principal (D-027, D-100).
- **Detalhes do Git (drawer/popover a partir do indicador existente no header/banner):**
  - Exibe branch, upstream, `ahead`/`behind`, contagem total real (`total`), lista de até 100 alterações (`code`, `path`, `orig_path` em renames) com aviso de truncamento quando `truncated: true`, destaque de alerta para itens com `secret_like: true` (D-097) e nenhuma ação destrutiva/escrita de Git.
- **Indicador persistente da Dropzone após F5:**
  - Hidratado por `GET /api/projects/:slug/dropzone` (além do retorno de `POST /dropzone` e evento SSE `dropzone`), distinguindo claramente 4 estados: (a) válido para a tarefa/etapa atual (`task`, `stage`, `profile`, `saved_at` + botão **Mostrar na pasta**), (b) `stale: true` (aviso visível de que o arquivo pertence a outra tarefa/etapa/caminho antes de anexar), (c) `modified_externally: true` (aviso sem afirmar tarefa/etapa) e (d) `exists: true` com `meta: null` (arquivo sem metadados de origem).
- **Higiene do registro no `ProjectPicker`:**
  - Ação **Remover da lista** por projeto (deixando explícito na confirmação que nenhum arquivo do disco será apagado, D-086/D-091) e botão **Limpar indisponíveis** visível apenas quando houver projetos com `available: false` e pasta sem `project.json`, listando nominalmente as entradas antes de confirmar (D-090).
  - Tratar graciosamente caso o projeto aberto no Workspace seja removido em outra aba/CLI (evento SSE `projects` → aviso e retorno ao Picker sem loop de 404).

## Riscos Remanescentes
- **Espaços e acentos no `explorer /select,` no Windows:** `windowsVerbatimArguments` com aspas manuais precisa ser validado em caminho real com espaços (ex.: `C:\Users\...\Web Projects\...`) na etapa de Implementação.
- **Reconciliação após remoção de projeto em aba paralela:** Garantir que a UI interrompa reconexões SSE do projeto removido ao receber `404 unknown_project` ou evento global `projects`.
<!-- HANDOFF:END -->
