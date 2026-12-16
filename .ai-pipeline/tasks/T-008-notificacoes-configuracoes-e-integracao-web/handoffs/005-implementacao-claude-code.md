<!-- HANDOFF:START -->
---
project: ai-handoff-hub
task: T-008
stage: implementacao
from: claude-code
next: implementacao
pipeline_version: 1
---
# HANDOFF: Implementação — Notificações, Configurações e Integração Web

## Arquivos Alvo

- Configurações (core/servidor/CLI): src/core/settings.js, src/core/open-in.js, src/server/routes/settings.js, src/server/settings-watcher.js, src/server/index.js, src/server/http.js, src/cli/commands/settings.js, src/cli/index.js.
- Web: web/src/api/{types,client}.ts, web/src/features/settings/*, web/src/hooks/{useSettings,useNotifications,useWorkspaceState}.ts, web/src/lib/notifyDetect.ts, AppShell, ProjectPicker, WorkspaceHeader, Workspace, ActionCard, ReadyCard, ToolLink, test/fake.ts.
- Extensão: extension/ (manifest.json, background.js, popup.*, options.*, extract.js, lib.js, ext.css); src/core/envelope.js; src/core/inbox.js (dropToInbox); src/server/routes/inbox.js (POST /api/projects/:slug/inbox/drop).
- Testes: test/settings.test.js, server-settings.test.js, cli-settings.test.js, inbox-drop.test.js, web/src/features/settings/settings.test.tsx, web/src/features/workspace/notifications.test.tsx; correção em test/server.api.test.js.

## Instruções

Implementadas as quatro partes (settings-core, settings-ui, notificacoes, extensao) com checkpoints 01–04, e a finalização integrada.

**Configurações.** Editor global implementado (drawer com abas Geral/Links/Avisos/Web). Editáveis sem JSON: editor, tool_urls (global e por projeto, com herança), categorias de notificação e opt-in da integração web. JSON inválido no disco: leitura sem substituir por defaults, drawer somente leitura, PUT recusado com 422. Conflito de hash: 409 preserva rascunho. Lock em ~/.ai-hub/.settings.lock (CLI síncrono, servidor assíncrono). SSE `settings` por hash; server.log não gera evento.

**Notificações.** Categorias: ingestão externa (handoff) e inbox pronta; baseada em deltas reconciliados, sem linha de base na 1ª carga/reconexão/troca de projeto. Dedup por tag aihub:<slug>:<cat>:<id> e supressão de eco de operações locais, testadas com mocks de Notification/EventSource. NÃO houve teste com notificação real do navegador. Só funcionam com o dashboard aberto (aba oculta/sem foco). Hook `aihub notify` para Claude Code não foi implementado nesta tarefa (pendência).

**Extensão.** Pasta: extension/ (Chromium). Instalação: chrome://extensions (ou edge://extensions) → Modo do desenvolvedor → Carregar sem compactação → pasta extension/. Porta padrão 4317 (configurável nas opções; teste GET /api/health). Habilitar no Hub: Configurações → aba Web → ativar e salvar (sem isso a rota responde 403 web_integration_disabled). Arquivos chegam à Inbox sem ingestão automática (ingested:false), com dedupe por sha. Navegador real e chats reais de Gemini, Claude Web e ChatGPT: NÃO testados (só unitários/HTTP). Limitação: extração via innerText depende de a plataforma renderizar os marcadores; há fallback manual. Reutilizar/focar aba já aberta do chat da etapa: não verificado/implementado em navegador real.

**Experiência operacional.** Antes: copiar resposta, salvar arquivo e soltar na Dropzone/ingerir. Agora: botão Enviar para Inbox no popup (após opt-in). Ainda explícitas: ingestão e avanço da etapa. Clipboard, Dropzone e MCP preservados. Redução de cliques não é redução comprovada de tokens. D-081 (primeiro uso real da Dropzone) preservado; não se declara primeiro uso real da extensão.

## Critérios de Validação

- npm test: 213 testes, 213 pass, 0 fail (antes da correção: 212/1).
- web: tsc --noEmit limpo; vitest 21 arquivos / 194 testes passando; npm run build:web OK.
- Correção do teste do navegador de pastas: a falha vinha do limite de 500 entradas de /api/fs/browse com o tmp compartilhado (1606 itens); o teste agora usa pasta-pai isolada. Não é bug do servidor.
- Desvios/pendências: hook aihub notify e foco de aba existente sem evidência; payload >6 MB faz o servidor cortar a conexão (comportamento prévio); web_integration aceita chaves extras.
- Capacidades não verificadas: popup/background em Chrome/Edge, notificações reais, chats reais.

## Decisões Travadas

- D-194: O limite de 500 entradas de /api/fs/browse permanece; testes que listam o tmp compartilhado devem usar pasta-pai isolada.
- D-195: A rota de drop da extensão só aceita Origin chrome-extension/moz-extension nessa rota, sem cabeçalhos Access-Control-*, e exige web_integration.enabled.
<!-- HANDOFF:END -->
