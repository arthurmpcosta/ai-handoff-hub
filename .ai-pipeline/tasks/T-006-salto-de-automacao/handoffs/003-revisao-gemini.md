<!-- HANDOFF:START -->
---
project: ai-handoff-hub
task: T-006
stage: revisao
from: gemini
pipeline_version: 1
---
# HANDOFF: Revisão de trade-offs e contratos — T-006 Salto de Automação

## Aprovado

Todas as decisões de **D-144 a D-157** estão **aprovadas** na direção arquitetural:

- **Escopo (D-144):** cortar runners headless, APIs de modelo, extensão de navegador e `auto_ingest_inbox` mantém T-006 enxuta, 100% local e sem credenciais.
- **MCP mínimo sobre stdio (D-145 a D-151):** implementação própria sem `@modelcontextprotocol/sdk`, 4 ferramentas estritas, resolução apenas por `cwd`, trava de `stage.tool === 'claude-code'` no `aihub_ingest`, lock assíncrono (`withLockAsync`) e `aihub install-mcp` apenas imprimindo/copiando o comando são escolhas sólidas e seguras.
- **`tool_urls` locais e âncora secundária (D-152 a D-154):** manter URLs pessoais fora do git em `~/.ai-hub/settings.json`, separar cópia de abertura no Hub e abandonar `cmd /c start` no Windows evitam vazamento de links, corrida de foco no clipboard e injeção de metacaracteres.
- **Inbox assistida com 1 clique e reconciliação (D-155 a D-157):** dry-run no watcher + `sha256` na ingestão + função de core compartilhada com a CLI fecham as condições de corrida sem gravar decisões permanentes sem ciência do usuário.

## Ajustes

1. **Formato exato de `tool_urls` em `~/.ai-hub/settings.json` (refina D-152):**
   - Evitar mapa plano onde um slug chamado `"default"` colidiria com o padrão global. Estrutura canônica:
     ```json
     {
       "tool_urls": {
         "default": { "gemini": "https://...", "claude-web": "https://...", "chatgpt": "https://..." },
         "projects": { "<slug>": { "gemini": "https://..." } }
       }
     }
     ```
   - Resolução: `projects[slug][tool]` → `default[tool]` → `null`. Chaves inválidas ou não-`https:` são ignoradas com aviso/erro isolado por chave, sem afetar `editor`.
   - `buildWorkspace` deve expor `stage_tool_url` (string `https:` ou `null`, já resolvida para o projeto/etapa atual) e `settings_path`, evitando uma requisição extra na abertura do Workspace.

2. **Hidratação inicial da Inbox via `GET` (complementa D-155):**
   - Além do evento SSE `inbox`, adicionar `GET /api/projects/:slug/inbox` retornando a lista de arquivos `*.md` na raiz de `inbox/` com `{ file, bytes, sha256, ok, stage, to, decisions, errors, warnings }` (resultado do dry-run). Isso garante que dar F5 ou abrir o Hub com um arquivo já presente em `inbox/` exiba o banner imediatamente (mesmo padrão de `GET /dropzone` em D-107).
   - Aplicar limite de tamanho (`MAX_BODY`, 6 MB) antes de ler o arquivo no dry-run e na ingestão da Inbox, marcando arquivos acima do limite como rejeitados (`too_large`) sem derrubar o servidor.

3. **Detalhes de protocolo e erros no servidor MCP (refina D-145/D-148/D-149):**
   - `tools/call` deve retornar erros de negócio/validação (`no_project`, `wrong_stage`, `bad_stage`, `checkpoint_too_large`, handoff rejeitado) dentro do payload MCP `{ content: [{ type: 'text', text }], isError: true }` — reservando erros JSON-RPC (`-32601`, `-32602`) para método desconhecido ou argumentos mal tipados.
   - Notificações JSON-RPC (mensagens sem `id`, como `notifications/initialized`) não devem produzir resposta.
   - `aihub_stage_start` e `aihub_checkpoint` também devem executar sob `withLockAsync` (além de `aihub_ingest`).
   - Em `src/cli/index.js`, o comando `mcp` não entra em `NOTIFY` e não escreve nada em `stdout` fora do protocolo.

4. **Abertura de URL sem shell (refina D-154):**
   - Extrair `openUrl(rawUrl, { allowHttpLocalhost = false })` em `src/core/open-in.js` (Windows: `rundll32.exe` com `['url.dll,FileProtocolHandler', href]`, `shell: false`, `windowsHide: false`; macOS: `open`; Linux: `xdg-open`), validando com `new URL` (`https:` obrigatório para URLs externas). Reaproveitar em `aihub pack --open` e opcionalmente em `aihub open`.

5. **Colisão no mesmo segundo em `inbox/processed/` (refina D-156):**
   - Ao mover para `inbox/processed/YYYYMMDD-HHMMSS-<file>`, se o destino já existir, acrescentar sufixo incremental (`-2`, `-3`...) antes de `.md` para garantir que nunca haja sobrescrita.

## Restrições Aplicáveis

Restrições aplicáveis: D-001, D-003, D-010, D-019, D-020, D-022, D-024, D-027, D-028, D-029, D-050, D-055, D-057, D-076, D-088, D-094, D-095, D-099, D-107, D-120, D-128, D-131, D-132, D-140, D-141, D-142, D-143, D-144, D-145, D-146, D-147, D-148, D-149, D-150, D-151, D-152, D-153, D-154, D-155, D-156, D-157.

## Plano de Execução

### Parte: mcp
- **Objetivo:** implementar o servidor MCP mínimo em `src/mcp/`, os comandos `aihub mcp` e `aihub install-mcp`, e testes de processo real sobre stdio.
- **Arquivos Alvo:**
  - `src/mcp/server.js` (parser NDJSON JSON-RPC 2.0, `initialize`, `tools/list`, `tools/call`, `ping`, notificações sem resposta, logs em `stderr`)
  - `src/mcp/tools.js` (`aihub_brief`, `aihub_stage_start`, `aihub_checkpoint`, `aihub_ingest` com trava `stage.tool === 'claude-code'` e `withLockAsync`)
  - `src/cli/commands/mcp.js`, `src/cli/commands/install-mcp.js`, `src/cli/index.js`
  - `test/mcp.test.js`
- **Casos de Teste:**
  - Processo real via `spawn`: `initialize` → `notifications/initialized` → `tools/list` → `tools/call` sem bytes extras em `stdout`.
  - Sem projeto no `cwd`: ferramentas retornam `isError: true` com `no_project`.
  - `aihub_ingest` recusado em etapas que não são `claude-code`; aceito com `dry_run: true` e depois real na etapa `claude-code`; segunda chamada retorna mensagem clara de já ingerido.
  - `aihub install-mcp` imprime o comando `claude mcp add` e respeita `--copy` sem tocar arquivos do Claude Code.

### Parte: hub-run
- **Objetivo:** atualizar `claude-commands/hub-run.md` para preferir as ferramentas `aihub_*` com `dry_run` antes da ingestão real e manter o fallback por shell (D-140), atualizando também o `README.md`.
- **Arquivos Alvo:**
  - `claude-commands/hub-run.md`
  - `README.md`
  - `test/commands-status.test.js` (se aplicável)
- **Casos de Teste:**
  - Verificar que `hub-run.md` referencia `aihub_brief`, `aihub_stage_start`, `aihub_checkpoint`, `aihub_ingest` (com `dry_run`) e mantém o fallback `aihub brief <parte>` sem `$ARGUMENTS` livre.
  - Verificar que `commandsStatus` detecta divergência quando o `hub-run.md` instalado é anterior.

### Parte: tool-urls
- **Objetivo:** leitura/validação isolada por chave de `tool_urls` em `settings.json`, `openUrl` sem shell, `aihub pack --open` e exposição de `stage_tool_url` no Workspace.
- **Arquivos Alvo:**
  - `src/core/settings.js` (ou expansão modular em `src/core/open-in.js` preservando `readEditorSetting`)
  - `src/core/open-in.js` (`openUrl`)
  - `src/cli/commands/pack.js` (`--open`)
  - `src/server/workspace.js` (`stage_tool_url`, `settings_path`)
  - `web/src/` (âncora secundária no card principal, conforme especificação da etapa UI/UX)
  - `test/tool-urls.test.js`
- **Casos de Teste:**
  - `tool_urls` inválido não quebra `readEditorSetting` e vice-versa.
  - Precedência `projects[slug][tool]` > `default[tool]` > `null`; URLs `http:`/`javascript:`/`file:` são rejeitadas.
  - `aihub pack --open` chama `openUrl` sem shell (`windowsHide: false`); sem URL configurada, avisa e não abre nada.

### Parte: inbox
- **Objetivo:** extrair função de core de inspeção/ingestão por arquivo da Inbox, integrar CLI + rotas HTTP (`GET /inbox`, `POST /inbox/ingest`) + SSE + reconciliação na UI.
- **Arquivos Alvo:**
  - `src/core/inbox.js` (ou em `src/core/ingest.js`: `listInbox`, `inspectInboxFile`, `ingestInboxFile`, `ingestInbox`)
  - `src/server/routes/ingest.js` (`GET /api/projects/:slug/inbox`, `POST /api/projects/:slug/inbox/ingest`)
  - `src/server/index.js` (disparo de dry-run no evento `inbox` do watcher → SSE `inbox`)
  - `web/src/` (banner da Inbox + invalidação de pacote/prompt em avanço externo, conforme especificação da etapa UI/UX)
  - `test/inbox.test.js`
- **Casos de Teste:**
  - Só `*.md` da raiz de `inbox/` com basename seguro; rejeita `..`, subpastas e arquivos > `MAX_BODY`.
  - `POST /inbox/ingest` exige `file` + `sha256`; retorna `409` se o arquivo mudou no disco; move aceito para `inbox/processed/YYYYMMDD-HHMMSS-<file>` sem sobrescrever homônimos; mantém rejeitado no lugar.
  - CLI `aihub ingest` (sem argumento) usa a mesma função de core e preserva prefixo de data/hora.

## Decisões Travadas

- D-158: Em `~/.ai-hub/settings.json`, `tool_urls` usa a estrutura `{ default?: { [tool]: url }, projects?: { [slug]: { [tool]: url } } }` (precedência `projects[slug][tool]` → `default[tool]` → `null`) para evitar colisão de slugs com `"default"`; `buildWorkspace` expõe `stage_tool_url` (já resolvida) e `settings_path`.
- D-159: A Inbox expõe `GET /api/projects/:slug/inbox` para hidratação inicial (F5/abertura do Workspace, alinhado a D-107), aplica limite de tamanho igual a `MAX_BODY` por arquivo antes da leitura e resolve colisões de nome em `inbox/processed/` com sufixo incremental (`-2`, `-3`...).
- D-160: No servidor MCP (`aihub mcp`), erros de negócio/validação em `tools/call` retornam no payload MCP com `isError: true` (sem encerrar a sessão), notificações sem `id` não recebem resposta e todas as mutações (`aihub_stage_start`, `aihub_checkpoint`, `aihub_ingest`) rodam sob `withLockAsync`.
<!-- HANDOFF:END -->
