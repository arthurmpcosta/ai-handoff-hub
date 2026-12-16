<!-- HANDOFF:START -->
---
project: ai-handoff-hub
task: T-006
stage: previa
from: gemini
pipeline_version: 1
---
# HANDOFF: Arquitetura inicial — T-006 Salto de Automação

## Objetivo

Reduzir a fricção operacional entre o **AI Handoff Hub**, os chats web (Gemini, Claude Web, ChatGPT) e o **Claude Code**, automatizando as transições repetitivas do ciclo diário (descoberta de contexto, abertura das ferramentas, ingestão de arquivos e execução assistida) sem introduzir dependências em nuvem, escrita automática no clipboard (D-028) ou perda de rastreabilidade dos handoffs (D-004/D-005).

## Proposta

Arquitetura modular em **4 pilares combináveis**, todos apoiados diretamente em `src/core/` (D-003) e compatíveis com o lock assíncrono do servidor (D-088/D-095):

### 1. Servidor MCP local (`aihub mcp`) para agentes de código
Em vez de depender apenas de slash commands em Markdown e chamadas de shell (que exigem cuidado contra injeção de argumentos, conforme D-140), expor o core do `aihub` via **Model Context Protocol (stdio)** para o Claude Code e qualquer cliente MCP compatível:
- **Ferramentas expostas (read/write controlado):**
  - `aihub_brief(part?, full_decisions?)` — retorna o briefing enxuto (D-117/D-124) diretamente no contexto da ferramenta.
  - `aihub_state()` / `aihub_decisions(query?)` — leitura de `STATE.md` e busca filtrada em `DECISIONS.md`.
  - `aihub_stage_start(part?)` e `aihub_stage_checkpoint(part, content)` — marca execução e grava checkpoints (D-128/D-129) sem redirecionamento de stdin/arquivo temporário.
  - `aihub_ingest(content, dry_run?)` — valida e ingere o handoff final da etapa sob lock, devolvendo erros estruturados e `reformatRequest` caso falhe.
- **Resolução de projeto:** via `cwd` do processo MCP (mesma regra de D-019) ou argumento opcional `project_path`.
- **Instalação assistida:** comando `aihub install-mcp` (ou flag no `init`/CLI) com confirmação explícita, sem sobrescrever configurações existentes em silêncio.

### 2. Links diretos de ferramenta por projeto (`tool_urls`)
Eliminar a busca manual pela aba/Gem/Project correto após copiar o pacote ou gravar a Dropzone:
- **Configuração:** mapa opcional `tool_urls` em `.ai-pipeline/project.json` (ex.: `{ "gemini": "https://gemini.google.com/gem/...", "claude-web": "https://claude.ai/project/...", "chatgpt": "https://chatgpt.com/g/..." }`), validado por schema (apenas `http://` ou `https://`).
- **Ação no Hub e CLI:**
  - No Workspace, botão secundário **"Abrir `<ferramenta>`"** ao lado do CTA principal (e após copiar o pacote/Dropzone), abrindo a URL em nova aba por gesto explícito do usuário.
  - Na CLI, `aihub pack --open` (ou `aihub open-tool`) abre a URL da ferramenta da etapa atual no navegador após montar o pacote.

### 3. Automação da Inbox (`inbox/`) com pré-validação no servidor
O `watcher.js` já classifica alterações em `.ai-pipeline/inbox/` como `'inbox'` e `ingestInbox` já existe em `src/core/ingest.js`, mas o fluxo ainda exige disparo manual na CLI:
- **Pré-validação automática (somente leitura):** quando um `.md` entra em `inbox/`, o servidor executa `ingestCore(..., { dryRun: true })` e publica o resultado via SSE (`inbox_ready`), sem mutar o estado automaticamente por padrão.
- **Ingestão em 1 clique no Workspace:** um banner contextual no Workspace mostra o arquivo detectado, se passou na validação (com contagem de `D-NEW` e próxima etapa) e oferece o botão **"Ingerir da Inbox"** (`POST /api/projects/:slug/inbox/ingest`), movendo o arquivo aceito para `inbox/processed/`.
- **Modo opt-in `auto_ingest_inbox` (opcional):** configuração explícita por projeto para ingerir automaticamente arquivos válidos da `inbox/` sem clique, mantendo o modo seguro (1 clique) como padrão.

### 4. Extensibilidade para Runners Headless (opcional / preparatório)
Para equipes ou etapas que queiram eliminar totalmente o copiar/colar usando CLIs locais ou APIs:
- **Contrato de Runner:** interface desacoplada em `src/core/runner.js` capaz de receber o texto do pacote (`buildPack`) e devolver o texto bruto para `ingestCore`, mantendo o fluxo manual via clipboard (D-001) como padrão universal.
- **Segurança:** nenhuma chave de API é armazenada dentro de `.ai-pipeline/` (D-010/D-055); credenciais ficam apenas em variáveis de ambiente ou `~/.ai-hub/settings.json` fora do repositório.

## Dúvidas

1. **Qual é o foco principal desejado para T-006?** Devemos priorizar **Pilar 1 (MCP local) + Pilar 2 (`tool_urls`) + Pilar 3 (Inbox assistida)** como um pacote fechado de automação local sem custo de API, ou o objetivo central de T-006 já inclui **execução headless via CLI/API** (ex.: `claude -p`, Gemini/OpenAI API) ou **extensão de navegador** para injetar/capturar handoffs direto nos chats web?
2. **Sobre a Inbox (`inbox/`):** o comportamento padrão ao detectar um arquivo `.md` válido deve ser **pré-validar + botão de 1 clique no Workspace** (mais previsível) ou **ingestão automática imediata**?
3. **Sobre `tool_urls`:** essas URLs devem viver em `.ai-pipeline/project.json` (versionadas no git, úteis para o mesmo projeto em mais de uma máquina) ou em `~/.ai-hub/settings.json` indexadas por `slug` (privadas da máquina local, já que URLs de Projects/Gems podem ser pessoais)?
4. **Sobre MCP:** o projeto prefere zero dependências novas (implementação leve do protocolo JSON-RPC sobre stdio em Node 22) ou aceitar o pacote oficial `@modelcontextprotocol/sdk`?

## Decisões Travadas

- D-141: Toda automação introduzida em T-006 deve reutilizar `src/core/` como fonte única de verdade (D-003) e manter o fluxo manual via clipboard/Dropzone (D-001/D-028) totalmente funcional como fallback padrão.
- D-142: Nenhuma credencial, token de API ou segredo usado por automações ou runners pode ser armazenado dentro de `.ai-pipeline/` (reforça D-010 e D-055).
- D-143: Mutações disparadas por automação no servidor (como ingestão via Inbox ou ferramentas MCP/HTTP) devem respeitar o lock assíncrono por projeto (`withLockAsync`, D-088/D-095) e nunca escrever no clipboard sem gesto explícito do usuário (D-028).
<!-- HANDOFF:END -->
