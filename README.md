# AI Handoff Hub

Ponte local entre **Gemini, ChatGPT, Claude Web e Claude Code**: monta o pacote de contexto de cada etapa, valida o retorno colado e mantém `STATE.md`/`DECISIONS.md` por uma única CLI (`aihub`) e um dashboard em `localhost`. Sem terminal embutido, login ou nuvem; o servidor escuta só em `127.0.0.1`.

Requisitos: Node ≥ 22 e Git.

## Instalação global

```bash
git clone <este-repo> && cd ai-handoff-hub
npm install
npm --prefix web install
npm run build:web          # gera web/dist, servido pelo Hub
npm link                   # disponibiliza `aihub` no terminal
aihub install-commands     # copia /hub-pack /hub-run /hub-ingest /hub-state /hub-task para ~/.claude/commands/
```

`install-commands` não sobrescreve em silêncio: arquivos já existentes e diferentes são pulados (saída 3) e `--force` os substitui. `--dry-run` só mostra o que faria; `--dir <pasta>` muda o destino.

Se você já tinha os comandos antigos (`run.md`, `pack.md`, `ingest.md`, `state.md`, `task.md`), eles continuam em `~/.claude/commands/`: apague-os à mão e rode `aihub install-commands` para instalar os `hub-*.md`.

## Inicializar um projeto

- **CLI:** na pasta do projeto, `aihub init` (opções: `--name`, `--slug`, `--preset`, `--claude-md`; o `CLAUDE.md` só é tocado com `--claude-md`). Depois `aihub task new "título"`.
- **Wizard:** `aihub open`, depois "+ Novo / Abrir pasta" (4 passos; o trecho no `CLAUDE.md` vem desmarcado).
- Cole `.ai-pipeline/CONTRACT.md` (`aihub contract --copy` ou o botão do Wizard) nas instruções fixas de cada Project/Gem. Copiar não o instala nos chats.

## Abrir o Hub

```bash
aihub open                # sobe o Hub em segundo plano (porta 4317, AIHUB_PORT), devolve o terminal e abre o navegador
aihub open --foreground   # mantém o Hub preso ao terminal
aihub serve               # foreground, sem abrir o navegador
aihub stop                # encerra o Hub (confirma identidade e PID via /api/health)
aihub restart             # reinicia o Hub (use depois de atualizar o aihub)
```

O log do Hub em segundo plano fica em `~/.ai-hub/server.log`. Se o Hub em execução tiver versão diferente da CLI, `aihub open` avisa para rodar `aihub restart`.


A raiz mostra o seletor de projetos (último pré-selecionado, Enter abre); `?project=<slug>` abre direto o Workspace; `Ctrl+K` troca projeto/tarefa.

## Ciclo diário

1. No Workspace, **Copiar pacote** (ou Enter) e cole na conversa da ferramenta indicada (uma conversa nova por etapa). Acima do limite de tokens, use **Salvar na Dropzone**, anexe o arquivo e cole só o prompt.
2. Copie a resposta da ferramenta e cole no Workspace com **Ctrl+V** (ou `aihub ingest arquivo.md`). O Hub valida, grava o handoff, numera as `D-NEW` e avança a etapa. O Hub nunca escreve no clipboard sozinho.
3. Na etapa do Claude Code, rode `/hub-run` no terminal do projeto (marca a execução com `aihub stage start`, lê `STATE.md`, `DECISIONS.md` e o último handoff) e termine com `/hub-ingest <arquivo>`.
4. `/hub-pack`, `/hub-state` e `/hub-task` espelham `aihub pack`, `aihub state` e `aihub task`.

## Comandos

`aihub --help`. Principais: `init`, `open`, `serve`, `pack` (`--dropzone` grava o pacote em arquivo e copia só o prompt), `ingest`, `task` (`new`, `list`, `switch`, `close`, `reopen`), `stop`, `restart`, `stage`, `state`, `pipeline`, `contract`, `install-commands`.

## Desenvolvimento e testes

```bash
npm test               # core, CLI e servidor (node --test)
npm run test:web       # Vitest + Testing Library em web/
npm run build:web      # tsc + vite build
```

`web/scripts/browser-audit.mjs` roda uma auditoria em Chromium real (viewports, contraste, foco, clipboard); veja o cabeçalho do arquivo. Variáveis de teste: `AIHUB_HOME`, `AIHUB_CLIPBOARD_FILE`, `AIHUB_PORT`, `AIHUB_CLAUDE_COMMANDS_DIR`.

Metodologia e decisões: `.ai-pipeline/DECISIONS.md` e os handoffs em `.ai-pipeline/tasks/T-001-mvp/handoffs/`.
