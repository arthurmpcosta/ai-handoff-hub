# AI Handoff Hub

Ponte local (CLI `aihub` + dashboard) entre Gemini, ChatGPT, Claude Web e Claude Code. Este repositório usa a própria metodologia.

## Leia antes de agir
1. `.ai-pipeline/STATE.md` (estado vivo), `.ai-pipeline/DECISIONS.md` (D-001 a D-032, só cresce).
2. O último handoff em `.ai-pipeline/tasks/T-001-mvp/handoffs/`. Precedência: `003-revisao-gemini.md` vence 002 em arquitetura/backend; `004-uiux-chatgpt.md` vence em UI/UX.

## Regras
- Estado só muda via `aihub` (`ingest`, `stage`, `state`, `task`). Não edite `STATE.md` nem `DECISIONS.md` à mão; novas decisões entram como `D-NEW`.
- Escopo do MVP: sem terminal embutido, userscript, Google Drive, login, nem edição de STATE/DECISIONS pela UI.
- Nunca declare testes que não rodou. Relate resultados reais.

## Estrutura
- `bin/aihub.js`, `src/cli/` — CLI. `src/core/` — toda a lógica (único escritor de STATE/DECISIONS: `state-writer.js`).
- `src/server/` — Hub local (REST + SSE + watcher, só 127.0.0.1; `aihub open`/`serve`). `web/` (dashboard Vite+React+TS+Tailwind; `npm run build:web` gera `web/dist`, servido por `aihub serve`; `npm run test:web`), `claude-commands/` (Fase 4).
- `schemas/` (ajv), `templates/` (scaffold de projetos novos).

## Comandos
- `npm test` — testes (`node --test`, Node >= 22).
- `node bin/aihub.js --help`.
- Variáveis de teste: `AIHUB_HOME` (pasta global), `AIHUB_CLIPBOARD_FILE` (clipboard em arquivo).

<!-- aihub:begin -->
## AI Handoff Hub

- Antes de agir, leia `.ai-pipeline/STATE.md`, `.ai-pipeline/DECISIONS.md` e o último arquivo em `.ai-pipeline/tasks/<tarefa ativa>/handoffs/`.
- O estado só muda via `aihub` (`aihub ingest`, `aihub stage`, `aihub state`). Não edite `STATE.md` nem `DECISIONS.md` à mão.
- Decisões novas entram nos handoffs como `D-NEW`; a numeração é do `aihub`.
- Formato dos handoffs: `.ai-pipeline/CONTRACT.md`.
<!-- aihub:end -->
