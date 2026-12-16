<!-- HANDOFF:START -->
---
project: ai-handoff-hub
task: T-008
stage: revisao
from: gemini
pipeline_version: 1
---
# HANDOFF: Revisão Técnica e Plano de Execução — T-008

Restrições aplicáveis: D-001, D-003, D-006, D-018, D-028, D-029, D-031, D-050, D-088, D-089, D-099, D-113, D-120, D-126, D-141, D-142, D-143, D-152, D-155, D-156, D-158, D-159, D-161, D-162, D-163, D-165, D-166, D-167, D-168, D-169, D-170, D-171, D-172, D-173, D-174, D-175, D-176, D-177, D-178, D-179, D-180, D-181, D-182.

## Aprovado

- **D-171 (Extensão Chromium MV3 mínima):** aprovada. `activeTab` + `scripting.executeScript` sob clique explícito evita `host_permissions` nos chats e elimina fragilidade de seletores CSS. Descartar bookmarklet (CSP/PNA) e Firefox é a escolha correta.
- **D-172 e D-173 (Rota `POST /api/inbox/drop` + opt-in):** aprovadas. Encaminhar sempre para a Inbox (nunca ingestão direta), exigir `web_integration.enabled: true` e filtrar por dry-run sob `withLockAsync` antes de gravar protege contra reenvio acidental de handoffs antigos presentes no histórico do chat.
- **D-174 (Exceção estreita de `Origin` sem CORS):** aprovada. ID fixo via `key` no manifest permite restringir `chrome-extension://<id>` exclusivamente a `POST /api/inbox/drop` (e `GET /api/health`), sem enviar cabeçalhos `Access-Control-*` nem introduzir token de pareamento.
- **D-175, D-176 e D-177 (Notificações no navegador):** aprovadas. Limitar a `external_ingest` e `inbox_ready` (sem ruído de `run`/checkpoint e sem opção de som), exigir baseline após carga/F5/reconexão de SSE, ignorar ações da própria aba e deduplicar por `tag` cobre todos os casos reais sem complexidade extra.
- **D-178, D-179, D-180 e D-181 (Core, API, watcher e CLI de `settings.json`):** aprovadas. Unificar `readEditorSetting` em `src/core/settings.js`, usar `base_sha256` sobre os bytes do arquivo, preservar chaves desconhecidas, recusar escrita em JSON malformado (`422 settings_unparseable`) e observar apenas `settings.json` no diretório global (ignorando `server.log`) garante consistência total.
- **D-182 (Drawer global de Configurações):** aprovada. Separar configurações globais do drawer por projeto (Pipeline/Perfis/Templates) e editar `editor` como lista de argumentos evita bugs com espaços em caminhos.

## Ajustes

1. **Extração do último par `START`/`END` na extensão (D-171):** o script injetado deve localizar `end = text.lastIndexOf('<!-- HANDOFF:END -->')` e, a partir dele, `start = text.lastIndexOf('<!-- HANDOFF:START -->', end)` — nunca `indexOf(START)`, pois o pacote colado no início da conversa frequentemente contém o último handoff com marcadores.
2. **Remoção explícita de `editor` em `PUT /api/settings` (D-178/D-179):** permitir `set: { editor: null }` para remover a chave `editor` de `settings.json` e voltar à detecção automática do VS Code (D-099), sem exigir edição manual do JSON.
3. **Ciclo de vida do watcher global de `settings.json` (D-180):** o watcher deve garantir a existência de `globalDir(env)` (ou lidar com `ENOENT` sem derrubar a subida do servidor em ambientes limpos como testes com `AIHUB_HOME` temporário) e ser encerrado em `hub.close()`.
4. **Mapeamento de erros e resolução de projeto em `POST /api/inbox/drop` (D-172/D-179):**
   - Registrar em `src/server/http.js` os status para `settings_changed` (`409`), `settings_unparseable` (`422`), `bad_settings` (`422`) e `web_integration_disabled` (`403`).
   - Como `POST /api/inbox/drop` não tem `:slug` na URL, a rota deve validar `content` (string não vazia, limite `MAX_BODY`), extrair `project` do YAML, validar existência no registro (`404 unknown_project`) e `.ai-pipeline/project.json` no disco (`409 project_missing`) antes de adquirir `app.locked(root, ...)`.
   - Em idempotência por `sha256` (arquivo com mesmo hash já presente em `inbox/`), responder `200` com `{ ok: true, deduplicated: true, file }` sem gravar duplicata.

## Plano de Execução

### Parte: settings-core
- **Arquivos Alvo:**
  - `src/core/settings.js` (leitor/escritor único, migração de `readEditorSetting`, validação de `editor`, `tool_urls`, `notifications`, `web_integration`, `base_sha256`, `.settings.lock` síncrono e assíncrono)
  - `src/core/open-in.js` (consumir `readEditorSetting` de `settings.js`)
  - `src/server/http.js` (novos códigos de status HTTP)
  - `src/server/routes/settings.js` (`GET /api/settings`, `PUT /api/settings`)
  - `src/server/index.js` (registrar rota `settings`, watcher global de `settings.json` com SSE `settings { sha256 }` e fechamento em `close()`)
  - `src/cli/commands/settings.js` e `src/cli/index.js` (`aihub settings show|path|edit` e `HELP`)
- **Casos de Teste:**
  - `test/settings.test.js` (leitura tolerante por seção, `parse_error`, preservação de chaves desconhecidas, `editor: null`, rejeição de `.cmd`/`.bat` no Windows, conflito `409 settings_changed`, `422 settings_unparseable`, lock concorrente)
  - `test/server-settings.test.js` (`GET`/`PUT /api/settings`, evento SSE `settings` ao alterar arquivo e ausência de evento quando `server.log` muda)
  - `test/cli-settings.test.js` (`show`, `show --json`, `path`, `edit` com validação e conflito de sha256)

### Parte: settings-ui
- **Arquivos Alvo:**
  - `web/src/api.ts` (tipos e chamadas `getSettings`, `updateSettings`)
  - `web/src/components/SettingsDrawer.tsx` (drawer global com rascunho, salvamento explícito, editor de `argv`, `tool_urls` globais e por projeto, toggles de `notifications` + botão de permissão do navegador, toggle de `web_integration.enabled`, tratamento de `409 settings_changed` e `parse_error`)
  - `web/src/App.tsx`, `web/src/components/ProjectPicker.tsx`, `web/src/components/Workspace.tsx` (gatilho do drawer global e reação ao evento SSE `settings`)
- **Casos de Teste:**
  - `web/src/components/SettingsDrawer.test.tsx` (rascunho e proteção ao fechar, adição/remoção de itens de `editor` preservando espaços, validação de URL HTTPS, conflito 409 mantendo rascunho, estado somente leitura em `parse_error`, pedido de permissão só por clique)

### Parte: notificacoes
- **Arquivos Alvo:**
  - `web/src/hooks/useNotifications.ts` (baseline em carga/F5/reconexão SSE, detecção de delta para `external_ingest` e `inbox_ready`, supressão para ações da própria aba, contador no `document.title` com limpeza ao focar, disparo de `Notification` com `tag` estável quando aba oculta/sem foco)
  - `web/src/hooks/useWorkspaceState.ts` (integração com `useNotifications` e marcação de mutações locais)
- **Casos de Teste:**
  - `web/src/hooks/useNotifications.test.ts` (carga inicial/F5/reconexão não notificam; ingestão local não notifica; ingestão externa e novo arquivo válido na Inbox notificam quando `document.hidden` ou sem foco; `tag` estável; respeito a `settings.notifications`; contador do título zera ao retornar foco)

### Parte: extensao
- **Arquivos Alvo:**
  - `src/server/index.js` (exceção de `Origin` estrita para `chrome-extension://<id>` apenas em `POST /api/inbox/drop`, sem cabeçalhos CORS)
  - `src/server/routes/inbox.js` (`POST /api/inbox/drop` com checagem de `web_integration.enabled`, parsing, resolução no registro, dry-run sob `withLockAsync`, gravação idempotente por `sha256` em `inbox/`)
  - `extension/manifest.json`, `extension/background.js`, `extension/popup.html`, `extension/popup.js`, `extension/options.html`, `extension/options.js` (MV3 com `key` fixa, `activeTab` + `scripting`, extração do último par `START`/`END`, configuração de porta em `chrome.storage`)
  - `README.md` (seção de Configurações, Notificações e instalação "Load unpacked" da extensão)
- **Casos de Teste:**
  - `test/inbox-drop.test.js` (`403 web_integration_disabled`, `Origin` da extensão aceito só em `/api/inbox/drop` e recusado nas demais rotas de escrita, `Origin` de site web recusado, ausência de `Access-Control-Allow-*`, `422` sem gravar quando etapa errada, gravação com nome seguro, deduplicação por `sha256`, `404`/`409` para projeto ausente)

## Decisões Travadas

- D-183: Na extração da extensão (D-171), o bloco é capturado pelo último `<!-- HANDOFF:END -->` e o último `<!-- HANDOFF:START -->` anterior a ele (`lastIndexOf`), evitando englobar handoffs antigos presentes no histórico do chat.
- D-184: `PUT /api/settings` aceita `set: { editor: null }` para remover a chave `editor` de `settings.json` e restaurar a detecção automática (D-099).
- D-185: Em `POST /api/inbox/drop`, se já existir na `inbox/` um arquivo com o mesmo `sha256`, o servidor responde `200 { ok: true, deduplicated: true, file }` sem criar arquivo duplicado.
<!-- HANDOFF:END -->
