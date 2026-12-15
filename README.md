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
aihub install-commands     # copia /pack /run /ingest /state /task para ~/.claude/commands/
```

`install-commands` não sobrescreve em silêncio: arquivos já existentes e diferentes são pulados (saída 3) e `--force` os substitui. `--dry-run` só mostra o que faria; `--dir <pasta>` muda o destino.

## Inicializar um projeto

- **CLI:** na pasta do projeto, `aihub init` (opções: `--name`, `--slug`, `--preset`, `--claude-md`; o `CLAUDE.md` só é tocado com `--claude-md`). Depois `aihub task new "título"`.
- **Wizard:** `aihub open`, depois "+ Novo / Abrir pasta" (4 passos; o trecho no `CLAUDE.md` vem desmarcado).
- Cole `.ai-pipeline/CONTRACT.md` (`aihub contract --copy` ou o botão do Wizard) nas instruções fixas de cada Project/Gem. Copiar não o instala nos chats.

## Abrir o Hub

```bash
aihub open      # sobe o servidor local (porta 4317, AIHUB_PORT) e abre o navegador
aihub serve     # igual, sem abrir o navegador
```

A raiz mostra o seletor de projetos (último pré-selecionado, Enter abre); `?project=<slug>` abre direto o Workspace; `Ctrl+K` troca projeto/tarefa.

## Ciclo diário

1. No Workspace, **Copiar pacote** (ou Enter) e cole na conversa da ferramenta indicada (uma conversa nova por etapa). Acima do limite de tokens, use **Salvar na Dropzone**, anexe o arquivo e cole só o prompt.
2. Copie a resposta da ferramenta e cole no Workspace com **Ctrl+V** (ou `aihub ingest arquivo.md`). O Hub valida, grava o handoff, numera as `D-NEW` e avança a etapa. O Hub nunca escreve no clipboard sozinho.
3. Na etapa do Claude Code, rode `/run` no terminal do projeto (marca a execução com `aihub stage start`, lê `STATE.md`, `DECISIONS.md` e o último handoff) e termine com `/ingest <arquivo>`.
4. `/pack`, `/state` e `/task` espelham `aihub pack`, `aihub state` e `aihub task`.

## Comandos

`aihub --help`. Principais: `init`, `open`, `serve`, `pack`, `ingest`, `task`, `stage`, `state`, `pipeline`, `contract`, `install-commands`.

## Desenvolvimento e testes

```bash
npm test               # core, CLI e servidor (node --test)
npm run test:web       # Vitest + Testing Library em web/
npm run build:web      # tsc + vite build
```

`web/scripts/browser-audit.mjs` roda uma auditoria em Chromium real (viewports, contraste, foco, clipboard); veja o cabeçalho do arquivo. Variáveis de teste: `AIHUB_HOME`, `AIHUB_CLIPBOARD_FILE`, `AIHUB_PORT`, `AIHUB_CLAUDE_COMMANDS_DIR`.

Metodologia e decisões: `.ai-pipeline/DECISIONS.md` (D-001 a D-032) e os handoffs em `.ai-pipeline/tasks/T-001-mvp/handoffs/`.
