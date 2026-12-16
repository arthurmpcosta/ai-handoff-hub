<!-- HANDOFF:START -->
---
project: ai-handoff-hub
task: T-008
stage: previa
from: gemini
pipeline_version: 1
---
# HANDOFF: Arquitetura Inicial — Notificações, Configurações e Integração Web

## Objetivo

Estruturar a arquitetura inicial da tarefa **T-008** para entregar três capacidades integradas ao AI Handoff Hub sem comprometer o modelo local-first (`127.0.0.1`), a autoridade do `src/core/` (D-003) e o fluxo manual como fallback garantido (D-001, D-141):

1. **Notificações:** avisar o usuário no navegador (e/ou aba) quando eventos assíncronos relevantes ocorrerem enquanto o Hub está em segundo plano (ex.: ingestão externa via CLI/MCP, chegada de arquivo válido na Inbox, conclusão de etapa do Claude Code).
2. **Configurações:** expor leitura, validação e edição segura de `~/.ai-hub/settings.json` pela UI, API REST e CLI, eliminando a necessidade de editar JSON à mão para `editor`, `tool_urls` e preferências de notificação (evolução direta de D-099, D-152, D-158 e D-161).
3. **Integração Web:** encurtar a ponte entre o Hub local e as abas de Gemini, ChatGPT e Claude Web (captura/envio assistido de handoffs ou atalhos de integração), preservando as defesas de `Host`/`Origin` do servidor e sem exigir nuvem, login ou API keys.

## Proposta

### 1. Configurações (`src/core/settings.js`, API, CLI e UI)

- **Core (`src/core/settings.js`):**
  - Centralizar leitura e escrita atômica de `~/.ai-hub/settings.json` sob lock global dedicado (`~/.ai-hub/.settings.lock`), com versão síncrona para CLI e assíncrona (`withLockAsync`) para o servidor (alinhado a D-088/D-089).
  - Validar seções de forma independente (`editor`, `tool_urls`, `notifications`), mantendo proteção otimista por `base_sha256` (como em Perfis/Templates, D-069/D-083) e preservando compatibilidade com `readEditorSetting` (D-099) e `readToolUrls` (D-152/D-158).
- **API (`src/server/routes/settings.js`):**
  - `GET /api/settings`: retorna o estado validado, `sha256`, `settings_path` e avisos de chaves inválidas.
  - `PUT /api/settings`: grava alterações sob lock assíncrono com verificação de `base_sha256` (`409 settings_changed` em conflito) e emite evento SSE global `settings` para sincronizar abas abertas.
- **CLI (`src/cli/commands/settings.js`):**
  - `aihub settings show [--json]`, `aihub settings path`, `aihub settings edit` (abre em `$VISUAL/$EDITOR` e valida antes de gravar).
- **UI:**
  - Painel/drawer de **Configurações** acessível pelo cabeçalho do Picker e do Workspace (sem poluir o fluxo principal do ActionCard), com seções para **Editor local**, **URLs das ferramentas** (padrão global + override por projeto, HTTPS apenas) e **Notificações**.

### 2. Notificações (SSE + Web Notifications + Indicador de Aba)

- **Fonte de eventos:** reaproveitar integralmente os eventos SSE já emitidos pelo servidor (`ingested`, `changed` com `kinds: ['inbox']`, `changed` com `kinds: ['run']`), evitando criar canais paralelos.
- **Regras de disparo no cliente (`web/`):**
  - Disparar notificação do navegador (`Notification API`) apenas quando a aba não estiver em foco (`document.visibilityState !== 'visible'`), a permissão tiver sido concedida por gesto explícito do usuário e a categoria estiver habilitada em `settings.notifications`.
  - Atualizar o título da aba (badge textual discreto, ex.: `(1) AI Handoff Hub`) quando houver evento pendente fora de foco, limpando automaticamente ao retornar à aba.
  - Clicar na notificação traz o foco para a janela/aba do Hub (`window.focus()`).
- **Preferências persistidas em `settings.json`:**
  - `notifications: { enabled: boolean, on_external_ingest: boolean, on_inbox_ready: boolean, sound: boolean }` (desligado ou conservador por padrão até ativação explícita).

### 3. Integração Web (Ponte Leve com Chats Web)

- **Abordagem recomendada — Extensão de Navegador opcional (Manifest V3) em `extension/`:**
  - Sem dependência de loja (carregável via "Load unpacked") e totalmente opcional: o Hub continua 100% funcional sem ela.
  - **O que faz:** detecta blocos contendo `<!-- HANDOFF:START -->` e `<!-- HANDOFF:END -->` nas páginas do Gemini, ChatGPT e Claude Web e injeta um botão discreto **"Enviar para o Hub"** próximo ao bloco.
  - **Fluxo seguro:** o envio vai para um endpoint dedicado do servidor local (ou `POST /api/projects/:slug/inbox` para cair na Inbox assistida, ou `POST /api/projects/:slug/ingest` com `dry_run` prévio), autenticado por um **token local opcional** ou validado via `background` service worker da extensão (evitando abrir CORS amplo para sites arbitrários).
  - **Alternativa/complemento sem extensão:** melhorar a integração direta já existente (`tool_urls` configuráveis na UI + suporte a deep-link/reuso de aba ou cópia assistida) caso a extensão fique fora do escopo imediato.

### 4. Impacto e Restrições Aplicáveis

- **Core:** `src/core/settings.js` (escrita atômica, lock, schema de `notifications`), `src/core/open-in.js` (consumir `settings.js` unificado).
- **Servidor:** nova rota `src/server/routes/settings.js`, eventual endpoint de recepção para a extensão (ex.: gravar na `inbox/`), registro em `src/server/index.js`.
- **CLI:** `src/cli/commands/settings.js` e atualização do `HELP` em `src/cli/index.js`.
- **Restrições aplicáveis:** D-001, D-003, D-010, D-028, D-088, D-089, D-099, D-141, D-142, D-152, D-153, D-155, D-158, D-161.

## Dúvidas

1. **Escopo exato de "Integração Web":** o objetivo em T-008 inclui entregar uma **extensão de navegador (Manifest V3)** em `extension/` para capturar handoffs direto do Gemini/ChatGPT/Claude Web, ou prefere focar em integração sem extensão (ex.: deep-links/gestão de `tool_urls` + endpoint local de envio para Inbox / bookmarklet)?
2. **Destino do envio via Integração Web:** quando um handoff vier de uma integração web externa (extensão/bookmarklet), ele deve ser **gravado na `inbox/`** (exigindo confirmação explícita no Hub, conforme D-155/D-162) ou **ingerido diretamente** via `POST /ingest`?
3. **Notificações nativas do SO vs. Navegador:** notificações apenas via **Web Notifications API + badge na aba do navegador** atendem ao uso diário, ou há necessidade de notificações nativas disparadas pelo processo Node (CLI/servidor) quando o dashboard não está aberto?
4. **Chaves desconhecidas em `settings.json`:** ao salvar pelo editor de Configurações da UI (`PUT /api/settings`), o servidor deve **preservar chaves extras** editadas manualmente pelo usuário ou restringir estritamente ao schema conhecido?

## Decisões Travadas

- D-168: Toda escrita em `~/.ai-hub/settings.json` (CLI e servidor) deve ser serializada por lock global dedicado (`~/.ai-hub/.settings.lock`), usando lock assíncrono (`withLockAsync`) no servidor e síncrono na CLI, alinhado a D-088 e D-089.
- D-169: A permissão da Web Notifications API no dashboard só pode ser solicitada mediante gesto explícito do usuário na interface de Configurações, nunca automaticamente no carregamento da página.
- D-170: Qualquer integração web externa (como extensão de navegador) deve ser estritamente opcional, sem abrir CORS amplo para origens arbitrárias da web e mantendo o fluxo manual via clipboard/Dropzone (D-001/D-141) intacto.
<!-- HANDOFF:END -->
