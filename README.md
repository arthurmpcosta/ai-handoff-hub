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
3. Na etapa do Claude Code, rode `/hub-run` no terminal do projeto (marca a execução com `aihub stage start`; lê só `aihub brief`: decisões relevantes da tarefa + último handoff, ou a parte pedida com `/hub-run <parte>`) e termine com `/hub-ingest <arquivo>`.
4. `/hub-pack`, `/hub-state` e `/hub-task` espelham `aihub pack`, `aihub state` e `aihub task`.
5. Trabalho grande: o handoff de revisão/UI-UX pode trazer `## Plano de Execução` com `### Parte: <nome>`. Rode `/hub-run <parte>`; ao fim de cada parte, `aihub stage checkpoint --part <parte> -` (até 4 KB, efêmero, fora do git) e `/clear` antes da próxima. Os checkpoints somem quando o handoff final é ingerido. `aihub brief [parte] [--full-decisions] [--json]` mostra o briefing sem gravar nada.

## MCP opcional para o Claude Code (T-006)
`aihub install-mcp` imprime (ou copia com `--copy`) o comando `claude mcp add --scope user aihub -- node <bin/aihub.js> mcp`; você o executa conscientemente (o Hub não grava a configuração do Claude Code). O servidor `aihub mcp` (stdio, projeto = cwd) expõe só `aihub_brief`, `aihub_stage_start`, `aihub_checkpoint` e `aihub_ingest`. O `/hub-run` prefere essas ferramentas quando existem e usa o CLI como fallback; atualize os comandos com `aihub install-commands --force`.

## Extensão Chromium opcional (T-008)

Pasta instalável: `extension/` (Manifest V3, sem dependências). Ela lê o texto da aba ativa, pega o **último** par `HANDOFF:START`/`HANDOFF:END`, mostra projeto/tarefa/etapa/origem e, ao clicar em **Enviar para a Inbox**, grava o envelope em `.ai-pipeline/inbox/` pelo Hub. **Nada é ingerido**: a ingestão continua sendo um gesto seu na Inbox do Hub (ou `aihub ingest`).

1. Chrome/Edge → `chrome://extensions` → ativar *Modo do desenvolvedor* → *Carregar sem compactação* → escolher a pasta `extension/` deste repositório.
2. No Hub: ⚙ Configurações › Web › habilitar a integração (desligada por padrão).
3. Opções da extensão: porta do Hub (padrão `4317`, a mesma de `aihub open`) e *Testar conexão* (só prova que o Hub responde).
4. Numa aba de chat com a resposta pronta, abra o popup e envie.

Segurança: a extensão só fala com `http://127.0.0.1`; o Hub aceita a origem `chrome-extension://…` apenas em `POST /api/projects/:slug/inbox/drop`, só com a integração habilitada, sem cabeçalhos CORS, com dry-run sob o lock e deduplicação por conteúdo. Clipboard, Dropzone e MCP seguem funcionando. Se a plataforma não expuser os marcadores no texto renderizado (`innerText`), use o fluxo manual.

## Comandos

`aihub --help`. Principais: `init`, `open`, `serve`, `pack` (`--dropzone` grava o pacote em arquivo e copia só o prompt), `brief`, `ingest`, `task` (`new`, `list`, `switch`, `close`, `reopen`), `projects` (`list`, `remove`, `prune`), `stop`, `restart`, `stage` (`status`, `next`, `back`, `set`, `start [--part]`, `checkpoint`), `state`, `pipeline`, `contract`, `install-commands`, `profiles`, `template`.

## Controle de contexto e perfis (T-003)

- **Raio-X do pacote** (Workspace, seção expansível sob a barra de tokens): composição aproximada (estado, decisões, último handoff, diff, arquivos, template), lista dos maiores arquivos com busca, exclusão pontual de arquivos, opção de desligar o diff e lista de arquivos omitidos (tamanho/binário). Os filtros são **efêmeros**: valem só para a montagem atual (cópia e Dropzone usam exatamente os mesmos), nunca vão para `project.json`. "Tornar permanente" apenas abre o perfil com uma proposta de rascunho.
- **Painel de configuração** (botão Pipeline): abas **Pipeline**, **Perfis** e **Templates**. A estrutura da pipeline é congelada por tarefa (snapshot); **perfis e templates são configuração viva** e valem para tarefas abertas a partir da próxima geração de pacote.
- **CLI:** `aihub pack --xray` (só relatório, sem copiar/gravar), `--exclude-file <caminho>` (repetível), `--no-diff`; `aihub profiles list|show|edit|presets|apply-stack <preset> [--replace]`; `aihub template list|vars|show|edit|reset <etapa>`; `aihub init --stack web-ts|unity-csharp|node-backend|generico`.
- **API:** `POST /api/projects/:slug/pack` e `/dropzone` aceitam `exclude_files` (lista de caminhos) e `include_diff: false` (não é possível ligar o diff se o perfil o desliga). A resposta traz `breakdown`, `omitted`, `excluded`, `unknown_excludes`. Perfis: `GET/PUT /profiles` (PUT exige `base_sha256`); templates: `GET/PUT /templates/:etapa`, `POST /templates/:etapa/reset` (exigem `base_sha256`; conflito 409 devolve o conteúdo do disco).
- **Varredura:** o pacote não percorre pastas pesadas (`node_modules`, `dist`, `build`, `.git`…) a menos que um `include` aponte explicitamente para elas; segredos são sempre excluídos. O diff do pacote ignora `.ai-pipeline/`.

## Higiene operacional (T-004)

- **Registro de projetos** (`~/.ai-hub/projects.json`): `aihub projects list|remove <slug>|prune [--yes]`. Remover/limpar altera **somente** o registro; nunca apaga a pasta do projeto, `.ai-pipeline/`, handoffs ou a Dropzone. `prune` sem `--yes` só lista; só entram entradas cuja pasta **não tem** `.ai-pipeline/project.json` (um `project.json` inválido não conta como remoção). No dashboard: menu "Ações" de cada projeto no Picker (Remover da lista) e "Limpar indisponíveis (N)" com confirmação nominal. Reabrir a pasta recadastra o projeto. A escrita do registro é serializada por `~/.ai-hub/.registry.lock`.
- **Dropzone persistente:** cada gravação escreve `~/.ai-hub/dropzone/<slug>.meta.json` (tarefa, etapa, perfil, exclusões, diff, `saved_at`, `bytes`, `sha256`) depois do `.md`. `GET /api/projects/:slug/dropzone` cruza metadados e arquivo real: **verificado**, **defasado** (outra tarefa/etapa/pasta), **modificado externamente** (hash diferente) ou **legado** (sem metadados). O estado sobrevive a F5/reinício do servidor; prompt, filtros e "aguardando" nunca são restaurados. "Verificado" confirma origem e integridade do arquivo, não que o conteúdo seja igual ao pacote que seria montado agora.
- **Status do Git:** `GET /api/projects/:slug/git` (assíncrono, `git status --porcelain=v1 -z -b`, total real, até 100 mudanças, `truncated`, `secret_like`). O cabeçalho mostra "Sem alterações", "N arquivo(s) alterado(s)", "N a enviar" ou "Sem upstream" — nunca "Sincronizado". "A receber" reflete o último `fetch`. Somente leitura.
- **Abrir pasta / VS Code:** `POST /api/projects/:slug/open-in` com `{"target":"folder|dropzone|vscode"}`; o caminho é resolvido no servidor. Sem shell, sem janela de console (`windowsHide`). Editor: `~/.ai-hub/settings.json` com `{"editor": ["C:\\...\\Code.exe", "--arg"]}` (argv; `.cmd/.bat` são recusados); sem configuração, tenta caminhos fixos do VS Code no Windows, `where code`, `open -a` (macOS) e `code` (Linux). Falha → 422 `tool_unavailable` ou `bad_editor_config`.
- **Concorrência:** rotas do servidor não bloqueiam o event loop; o lock da pipeline é assíncrono (`409 locked` após ~5 s; ingestão mantém `409 busy` imediato). A CLI continua com lock síncrono.
- Chamadas `DELETE` exigem corpo JSON (`{}`) por causa da defesa CSRF do servidor.

## Desenvolvimento e testes

```bash
npm test               # core, CLI e servidor (node --test)
npm run test:web       # Vitest + Testing Library em web/
npm run build:web      # tsc + vite build
```

`web/scripts/browser-audit.mjs` roda uma auditoria em Chromium real (viewports, contraste, foco, clipboard); veja o cabeçalho do arquivo. Variáveis de teste: `AIHUB_HOME`, `AIHUB_CLIPBOARD_FILE`, `AIHUB_PORT`, `AIHUB_CLAUDE_COMMANDS_DIR`.

Metodologia e decisões: `.ai-pipeline/DECISIONS.md` e os handoffs em `.ai-pipeline/tasks/T-001-mvp/handoffs/`.
