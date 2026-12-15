# PACOTE DE REVISÃO — AI HANDOFF HUB

```yaml
project: ai-handoff-hub
task: T-001
stage: revisao
from: claude-web
to: gemini
pipeline_version: 1
```

> **Etapa Atual da Pipeline:** Gemini (Prévia) ➔ Claude Web (Análise & Fluxograma) ➔ **Gemini (Revisão)** ➔ ChatGPT (UI/UX) ➔ Claude Code (Implementação)

---

## 0. Instruções para o Gemini (leia primeiro)

Você está na etapa de **Revisão**. Este pacote consolida:
1. O briefing original (contexto e restrições).
2. A análise de arquitetura feita pelo Claude Web (transporte, fluxo e atritos).
3. O desenho de projetos, pipelines dinâmicas e estrutura de pastas.
4. As decisões propostas (D-001 a D-020) e os pontos abertos.

**O que fazer:**
- Valide cada decisão: aprovar, ajustar ou rejeitar (com motivo).
- Responda aos pontos abertos da seção 7 com uma recomendação objetiva.
- Aponte riscos ou lacunas que impediriam a etapa de UI/UX (ChatGPT) de começar.
- Não redesenhe a arquitetura do zero: refine o que está aqui.

**Formato de retorno obrigatório:** encerre a resposta com o bloco HANDOFF da seção 8, preenchido, **dentro de um bloco de código** (use 4 crases ou `~~~`), para que ele possa ser copiado com um clique.

---

## 1. Contexto e Objetivo

Rotina de desenvolvimento com múltiplos modelos: **Gemini Web**, **ChatGPT Web**, **Claude Web** e **Claude Code (CLI)**. A qualidade é alta, mas há atrito de troca de contexto: copiar arquivos, manter estado entre abas, lembrar onde cada decisão foi tomada e levar prompts de volta ao Claude Code.

**Objetivo:** uma ponte local (CLI + mini dashboard) que reduza ao máximo janelas, abas e cliques, mantendo as interfaces web originais (sem substituir os chats por chamadas de API).

**Restrições:**
- Claude Web e ChatGPT Web já têm integração com o GitHub.
- Sem Google Drive nesta fase: apenas GitHub + pastas locais.
- Stack alvo: Node.js + Vite/React, rodando como aba fixada no mesmo navegador dos chats, integrada a slash commands do Claude Code.
- Meta: operar o ciclo com o mínimo de janelas (idealmente navegador + terminal).

**Proposta inicial (Gemini, etapa Prévia):** `.ai-pipeline/` no repo como fonte única de verdade; híbrido GitHub (Claude/ChatGPT) + dropzone local (Gemini); comandos `/pack` e `/ingest`; contrato HANDOFF padronizado.

---

## 2. Parecer do Claude Web sobre a proposta inicial

### Manter
- `.ai-pipeline/` no repositório como fonte única de verdade.
- Contrato HANDOFF padronizado (peça mais valiosa do sistema).
- Slash commands no Claude Code como entrada no terminal.
- Hub como aba fixada no mesmo navegador dos chats.

### Simplificar
- **`history.jsonl` + `history/` é redundante.** Usar só arquivos `.md` por handoff, indexados pelo Hub.
- **Dois mecanismos de transporte (GitHub para uns, pasta para outro).** O GitHub só mostra o que foi commitado e enviado; o estado real (diff não commitado, decisões recentes) não aparece lá. Isso forçaria commits só para sincronizar, poluindo histórico e gerando conflitos. **Proposta: um transporte único para os três chats — pacote colado via clipboard.** GitHub fica como contexto profundo opcional.
- **`/ingest` lendo clipboard pelo terminal é frágil** (pbpaste/xclip/WSL/Wayland) e obriga voltar ao terminal. Como o usuário já está no navegador ao copiar a resposta, **a ingestão acontece no Hub com Ctrl+V**; o Claude Code lê o resultado do disco.
- **Dropzone global única quebra com vários projetos.** Vira alternativa para pacotes grandes demais, nomeada por projeto.

### Faltava
- Pipeline declarada como dado (cada etapa com template), não só na cabeça do usuário.
- Identidade de projeto e de tarefa.
- Regra de quem escreve o estado (escritor único: a CLI).
- Cabeçalho legível por máquina no HANDOFF.
- HANDOFF dentro de bloco de código: comentários HTML somem ao selecionar texto renderizado; o botão "copiar" do bloco pega o conteúdo exato em 1 clique.
- Filtro de segredos (`.env*`, chaves) antes de qualquer coisa ir para o clipboard.

### Arquitetura técnica
Uma **CLI única (`aihub`)** contém toda a lógica (pack, ingest, state, validate). Os slash commands do Claude Code só chamam `aihub ...`. O servidor do Hub usa a mesma CLI, observa `.ai-pipeline/` e atualiza a interface via SSE. A CLI funciona mesmo com o dashboard fechado.

---

## 3. Fluxo fim a fim

```mermaid
flowchart TD
  subgraph TERM["Terminal · Claude Code"]
    PK["/pack — gera pacote da etapa atual"]
    RUN["/run — executa o último HANDOFF"]
  end

  subgraph HUB["Hub local · aba fixada"]
    BUILD["Monta pacote<br/>STATE + DECISIONS + git diff + arquivos do perfil<br/>+ template da etapa"]
    COPY["1 clique: Copiar pacote<br/>(mostra destino e tokens estimados)"]
    PASTE["Ctrl+V: cola retorno do chat"]
    VALID{"HANDOFF válido?"}
    FIX["1 clique: copiar pedido de<br/>reformatação do bloco"]
    SAVE["Salva handoff · atualiza STATE e DECISIONS<br/>avança etapa"]
  end

  subgraph CHATS["Abas dos chats"]
    GEM["Gemini"]
    CLW["Claude Web"]
    GPT["ChatGPT"]
  end

  GH[("GitHub<br/>branch da tarefa")]

  PK --> BUILD
  BUILD --> COPY
  COPY -->|"Ctrl+V no chat da etapa"| GEM & CLW & GPT
  GEM & CLW & GPT -->|"botão copiar do bloco HANDOFF"| PASTE
  PASTE --> VALID
  VALID -->|não| FIX --> CHATS
  VALID -->|sim| SAVE
  SAVE -->|"próxima etapa = chat"| BUILD
  SAVE -->|"próxima etapa = Claude Code"| RUN
  RUN -->|"commit + push normais"| GH
  RUN -->|"pede revisão"| PK
  GH -.->|"contexto profundo opcional"| CLW & GPT
```

**Ciclo de uma etapa de chat (≈4 ações, zero arquivos manipulados):**
1. Hub: clicar em **Copiar pacote** (o botão mostra destino, etapa e tokens).
2. Chat: Ctrl+V e enviar.
3. Chat: botão **copiar** do bloco HANDOFF.
4. Hub: Ctrl+V. Valida, salva, avança e prepara o próximo pacote.

Quando a próxima etapa é o Claude Code: `/run` no terminal.

**Fase 2 (fora do MVP):**
- **Userscript** nos chats com botão "→ Hub" ao lado do bloco HANDOFF (elimina os passos 3 e 4). Frágil a mudanças nas páginas.
- **Terminal embutido no Hub** (xterm.js + node-pty): uma janela só. Custo: dependência nativa e complexidade.

---

## 4. Atritos ocultos e soluções

| Gargalo | Solução |
|---|---|
| Modelo esquece o formato do HANDOFF | `CONTRACT.md` colado uma vez nas instruções fixas (Claude Project, ChatGPT Project, Gemini Gem); botão "pedir reformatação" no Hub. |
| Bloco de código dentro do HANDOFF quebra o bloco externo | Delimitador externo de 4 crases ou `~~~`; parser usa os marcadores `HANDOFF:START/END`. |
| GitHub do chat desatualizado | Pacote colado é a verdade; GitHub só para navegar. Hub avisa commits não enviados. |
| Conflitos de branch | Sem commits só para sincronizar; `.ai-pipeline/` vai junto nos commits normais. |
| Vários projetos | Cadastro global + `.ai-pipeline/` por repo; projeto resolvido pelo diretório atual. |
| Pacote grande demais | Estimativa de tokens antes de copiar; acima do limite, cortar perfil ou usar dropzone do projeto. |
| `STATE.md` cresce | Limite de ~150 linhas + `/state compact`. |
| Esquecer a etapa atual | Etapa e destino sempre em destaque no Hub; hook opcional no Claude Code avisando handoff pendente. |
| Clipboard bloqueado após colar | Usar o próprio Ctrl+V (gesto do usuário) para gravar o próximo pacote; se bloqueado, 1 clique. A testar. |

---

## 5. Projetos e pipelines dinâmicas

### 5.1 Princípios
1. **Cada projeto tem sua própria pipeline**, criada na abertura e editável.
2. **Handoff com núcleo fixo + seções definidas pela etapa.**
3. **Handoffs isolados por projeto e por tarefa.**
4. **Três níveis de pasta:** ferramenta (repo do Hub), global (`~/.ai-hub/` + `~/.claude/commands/`) e projeto (`<repo>/.ai-pipeline/`).

### 5.2 Abertura de projeto no Hub

```mermaid
flowchart TD
  START["Abre o Hub (localhost)"] --> PICK["Tela: Escolher projeto<br/>recentes + último usado destacado (Enter abre)"]
  PICK -->|projeto existente| CHECK{".ai-pipeline/ existe na pasta?"}
  PICK -->|"+ Novo / Abrir pasta"| BROWSE["Navegador de pastas do servidor<br/>ou colar caminho"]
  BROWSE --> CHECK
  CHECK -->|sim| WS["Workspace do projeto"]
  CHECK -->|não| W1["Assistente 1/4: nome e slug"]
  W1 --> W2["2/4: montar pipeline<br/>(modelo salvo, duplicar de outro projeto ou do zero)"]
  W2 --> W3["3/4: perfil de contexto<br/>(pastas incluídas/excluídas, limite de tokens)"]
  W3 --> W4["4/4: gera estrutura + CONTRACT.md<br/>botão: copiar contrato p/ Project/Gem"]
  W4 --> REG["Registra em ~/.ai-hub/projects.json"]
  REG --> WS
  WS --> TASK{"Tem tarefa ativa?"}
  TASK -->|não| NT["Criar tarefa T-001"]
  TASK -->|sim| LOOP["Ciclo: copiar pacote ↔ colar retorno"]
  NT --> LOOP
```

**Regras:**
- Toda abertura do Hub começa na tela de escolha, com o último projeto pré-selecionado (Enter).
- O navegador não entrega caminhos reais ao servidor: o Hub oferece navegador de pastas pelo backend e aceita colar o caminho. Pelo terminal, `aihub init` faz o mesmo cadastro.
- Pasta com `.ai-pipeline/` mas fora do cadastro (repo clonado em outra máquina) é só registrada.
- Um projeto por aba; outro projeto em outra aba via `?project=<slug>`.
- Se o diretório do terminal for de outro projeto que não o aberto no Hub, ambos avisam.

### 5.3 `pipeline.json` (exemplo com a pipeline atual)

```json
{
  "version": 1,
  "stages": [
    { "id": "previa", "label": "Prévia", "tool": "gemini",
      "role": "Esboçar arquitetura inicial", "template": "templates/previa.md",
      "required_sections": ["Objetivo", "Proposta", "Dúvidas"],
      "context_profile": "default", "token_limit": 100000 },
    { "id": "analise", "label": "Análise & Fluxograma", "tool": "claude-web",
      "role": "Análise crítica e fluxograma", "template": "templates/analise.md",
      "required_sections": ["Decisões Travadas", "Fluxograma", "Pontos de Atenção"],
      "context_profile": "default", "token_limit": 150000 },
    { "id": "revisao", "label": "Revisão", "tool": "gemini",
      "role": "Validar trade-offs", "template": "templates/revisao.md",
      "required_sections": ["Aprovado", "Ajustes", "Decisões Travadas"],
      "context_profile": "default", "token_limit": 100000 },
    { "id": "uiux", "label": "UI/UX", "tool": "chatgpt",
      "role": "Desenhar interface", "template": "templates/uiux.md",
      "required_sections": ["Telas", "Fluxos", "Componentes", "Critérios de Validação"],
      "context_profile": "frontend", "token_limit": 120000 },
    { "id": "implementacao", "label": "Implementação", "tool": "claude-code",
      "role": "Implementar e validar", "template": "templates/implementacao.md",
      "required_sections": ["Arquivos Alvo", "Instruções", "Critérios de Validação"],
      "context_profile": "full", "token_limit": null }
  ]
}
```

**Regras:**
- `tool`: `gemini`, `claude-web`, `chatgpt`, `claude-code` ou `outro`. O mesmo modelo pode aparecer em várias etapas.
- Linear por padrão; o handoff pode indicar `next` para voltar ou pular etapas.
- Editar a pipeline incrementa `version`; tarefas em andamento mantêm a versão com que começaram.
- "Salvar como modelo" grava em `~/.ai-hub/presets/pipelines/`.

### 5.4 Contrato HANDOFF adaptável

Núcleo YAML fixo + `required_sections` da etapa de origem:

````markdown
<!-- HANDOFF:START -->
---
project: ai-handoff-hub
task: T-001
stage: analise
from: claude-web
next: revisao            # opcional; se ausente, segue a ordem da pipeline
pipeline_version: 1
---
# HANDOFF: <título curto>

## Resumo
...

## Decisões Travadas
- D-011: ...

## <demais seções obrigatórias da etapa>
...
<!-- HANDOFF:END -->
````

**Validação ao colar no Hub:**
1. `project` = projeto aberto (senão: abrir o correto ou recusar).
2. `task` existe e `stage` é a etapa aguardada.
3. Seções obrigatórias presentes (senão: botão de reformatação).
4. Decisões `D-xxx` novas vão para `DECISIONS.md`; ID repetido é erro.

**`CONTRACT.md`:** gerado a partir da pipeline (núcleo + tabela etapa → seções). Colado uma vez nas instruções de cada ferramenta do projeto. Pipeline alterada → Hub avisa para recolar.

---

## 6. Estrutura de pastas

### 6.1 Repositório da ferramenta

```text
ai-handoff-hub/
├── package.json
├── README.md
├── bin/
│   └── aihub.js                  # ponto de entrada da CLI
├── src/
│   ├── cli/
│   │   ├── index.js              # roteador de comandos
│   │   └── commands/
│   │       ├── init.js           # cria .ai-pipeline/ + registra projeto
│   │       ├── open.js           # sobe o servidor e abre o Hub
│   │       ├── pack.js           # monta pacote da etapa e copia p/ clipboard
│   │       ├── ingest.js         # valida e grava handoff
│   │       ├── task.js           # new / list / switch / close
│   │       ├── stage.js          # status / avançar / voltar
│   │       ├── state.js          # show / compact
│   │       └── pipeline.js       # show / edit / save-preset
│   ├── core/
│   │   ├── registry.js           # ~/.ai-hub/projects.json
│   │   ├── project.js            # project.json; resolve projeto pelo cwd
│   │   ├── pipeline.js           # carrega, valida e versiona pipeline.json
│   │   ├── packer.js             # STATE + DECISIONS + diff + arquivos + template
│   │   ├── handoff-parser.js     # extrai START/END, YAML, seções
│   │   ├── validator.js          # schemas + seções obrigatórias por etapa
│   │   ├── state-writer.js       # único escritor de STATE.md e DECISIONS.md
│   │   ├── contract.js           # gera CONTRACT.md
│   │   ├── scaffold.js           # cria .ai-pipeline/ a partir de templates/
│   │   ├── secrets-filter.js     # bloqueia .env*, chaves, tokens
│   │   ├── tokens.js             # estimativa de tokens
│   │   ├── git.js                # diff, branch, commits não enviados
│   │   └── clipboard.js          # escrita no clipboard (CLI)
│   └── server/
│       ├── index.js              # servidor em localhost
│       ├── sse.js                # eventos para o dashboard
│       ├── watcher.js            # observa .ai-pipeline/ do projeto aberto
│       └── routes/
│           ├── projects.js       # listar, abrir, registrar, navegar pastas
│           ├── pipeline.js
│           ├── tasks.js
│           ├── pack.js
│           └── ingest.js
├── web/                          # Vite + React (UI vem da etapa ChatGPT)
│   ├── index.html
│   └── src/
│       ├── main.tsx
│       ├── App.tsx
│       ├── api.ts
│       └── screens/
│           ├── ProjectPicker.tsx
│           ├── ProjectWizard.tsx
│           └── Workspace.tsx
├── schemas/
│   ├── project.schema.json
│   ├── pipeline.schema.json
│   ├── handoff.schema.json
│   └── registry.schema.json
├── templates/                    # base do scaffold de projeto novo
│   ├── project.json
│   ├── STATE.md
│   ├── DECISIONS.md
│   ├── gitignore.txt
│   ├── claude-md-snippet.md
│   ├── pipelines/
│   │   └── padrao-5-etapas.json
│   └── stages/
│       ├── generico.md
│       ├── analise.md
│       ├── revisao.md
│       ├── uiux.md
│       └── implementacao.md
└── claude-commands/              # copiados para ~/.claude/commands/ pelo instalador
    ├── pack.md
    ├── run.md
    ├── ingest.md
    ├── state.md
    └── task.md
```

### 6.2 Global

```text
~/.ai-hub/
├── projects.json                 # slug, nome, caminho, último acesso
├── settings.json                 # porta, limites por ferramenta, tema
├── presets/
│   └── pipelines/
│       └── padrao-5-etapas.json
└── dropzone/
    └── <slug-do-projeto>.md      # alternativa para pacotes grandes

~/.claude/commands/               # globais; projeto resolvido pelo cwd
├── pack.md                       # /pack [etapa]  → aihub pack
├── run.md                        # /run           → lê STATE + último handoff e executa
├── ingest.md                     # /ingest        → processa inbox/ (alternativa)
├── state.md                      # /state         → resumo da tarefa e etapa
└── task.md                       # /task new|list|switch
```

### 6.3 Dentro de cada projeto

```text
<repo-do-projeto>/
├── CLAUDE.md                     # recebe trecho: "leia .ai-pipeline/STATE.md antes de agir"
└── .ai-pipeline/
    ├── project.json              # slug, nome, perfis de contexto, tarefa ativa
    ├── pipeline.json             # etapas deste projeto (versionado)
    ├── CONTRACT.md               # contrato gerado; colar nos Projects/Gems
    ├── STATE.md                  # curto: tarefa ativa, etapa, próximo passo
    ├── DECISIONS.md              # D-001, D-002…; só cresce
    ├── templates/
    │   └── <stage-id>.md         # um por etapa; editáveis
    ├── tasks/
    │   └── T-001-<slug>/
    │       ├── task.md           # título, objetivo, versão da pipeline, status
    │       ├── handoffs/
    │       │   ├── 001-previa-gemini.md
    │       │   ├── 002-analise-claude-web.md
    │       │   └── 003-revisao-gemini.md
    │       └── packs/            # pacotes gerados (gitignored)
    ├── inbox/                    # handoffs vindos do terminal (gitignored)
    └── .gitignore                # ignora inbox/ e tasks/*/packs/
```

**Nomenclatura:** tarefas `T-NNN-slug`; handoffs `NNN-<stage-id>-<tool>.md` (sequência dentro da tarefa); decisões `D-NNN` (sequência dentro do projeto).

**Git:** versiona tudo em `.ai-pipeline/`, exceto `inbox/` e `packs/`.

### 6.4 Arquivos iniciais do scaffold

| Arquivo | Conteúdo inicial |
|---|---|
| `project.json` | `slug`, `name`, `created_at`, `active_task: null`, `profiles` (default, frontend, full) |
| `pipeline.json` | Do modelo escolhido ou montado no assistente; `version: 1` |
| `STATE.md` | Seções fixas: Projeto, Tarefa ativa, Etapa atual → próxima, Próximo passo, Bloqueios (~150 linhas máx.) |
| `DECISIONS.md` | Cabeçalho; entradas no formato `D-NNN — data — origem — decisão` |
| `CONTRACT.md` | Núcleo YAML + tabela de seções por etapa + regra do bloco de código |
| `templates/<stage-id>.md` | Prompt da etapa com variáveis `{{state}}`, `{{decisions}}`, `{{last_handoff}}`, `{{diff}}`, `{{files}}`, `{{required_sections}}` |
| `.gitignore` | `inbox/` e `tasks/*/packs/` |
| Trecho no `CLAUDE.md` | Aponta para STATE, DECISIONS e último handoff; estado só muda via `aihub` |

**Perfis de contexto (em `project.json`):**
```json
"profiles": {
  "default":  { "include": ["src/**", "README.md"], "exclude": ["**/*.test.*"], "diff": true },
  "frontend": { "include": ["web/**", "src/server/routes/**"], "diff": true },
  "full":     { "include": ["**"], "diff": true }
}
```
Exclusões sempre aplicadas: `.env*`, `*.pem`, `*.key`, `node_modules/`, `.git/`.

---

## 7. Decisões propostas e pontos abertos

### 7.1 Decisões para validar

**Transporte e mecânica**
- D-001: Transporte uniforme para Gemini, Claude Web e ChatGPT: pacote via clipboard. GitHub só como contexto profundo opcional; sem commits só para sincronizar.
- D-002: Ingestão no Hub (Ctrl+V); o Claude Code lê o resultado do disco.
- D-003: CLI única (`aihub`) com toda a lógica; slash commands e servidor apenas a chamam.
- D-004: Um arquivo `.md` por handoff; sem `history.jsonl`.
- D-005: `STATE.md` com seções fixas, ~150 linhas, alterado só pela CLI. *(Decisões movidas para `DECISIONS.md` por D-015.)*
- D-006: HANDOFF com cabeçalho YAML, dentro de bloco de código; parser usa marcadores START/END.
- D-007: Pipeline declarada em arquivo (agora `pipeline.json`, ver D-011).
- D-008: Contrato colado uma vez nas instruções fixas de cada ferramenta.
- D-009: Multiprojeto via cadastro global + `.ai-pipeline/` por repo; dropzone por projeto só como alternativa.
- D-010: Perfis de contexto excluem segredos por padrão.

**Projetos e pipelines**
- D-011: Pipeline por projeto em `.ai-pipeline/pipeline.json`, versionada; tarefas mantêm a versão inicial.
- D-012: Pipeline linear por padrão; `next` no handoff permite voltar ou pular.
- D-013: HANDOFF = núcleo YAML fixo + `required_sections` da etapa.
- D-014: `CONTRACT.md` gerado por projeto a partir da pipeline.
- D-015: Decisões em `DECISIONS.md`, só cresce, IDs D-NNN por projeto.
- D-016: Handoffs isolados em `tasks/T-NNN-slug/handoffs/`.
- D-017: Três níveis de pasta: ferramenta, global, projeto.
- D-018: Hub sempre abre na tela "Escolher projeto" (último pré-selecionado); um projeto por aba.
- D-019: Slash commands globais em `~/.claude/commands/`; projeto resolvido pelo cwd.
- D-020: `.ai-pipeline/` versionado no git, exceto `inbox/` e `packs/`.

### 7.2 Pontos abertos (recomende uma resposta para cada)
1. Clipboard como transporte principal vs. GitHub: o trade-off (limite de colagem vs. GitHub desatualizado) se sustenta?
2. Terminal embutido no Hub (uma janela só): MVP ou fase 2?
3. Userscript "→ Hub" nos chats: confirmar como fase 2?
4. Novo chat por etapa (contexto limpo) vs. continuar a conversa nas revisões: qual regra padrão?
5. O Gemini Web consegue importar repositórios do GitHub no plano do usuário? Se sim, muda D-001?
6. Escolha de pasta no assistente: navegador de pastas pelo servidor ou colar caminho como padrão?
7. Uma ou várias tarefas ativas por projeto?
8. Ao editar a pipeline com tarefas em andamento: oferecer migração ou só manter a versão antiga?
9. O trecho no `CLAUDE.md` é inserido automaticamente ou só com confirmação?
10. O navegador permite gravar o próximo pacote no clipboard durante o evento de colar? (Validar ou propor alternativa.)

### 7.3 Requisitos que vão para a etapa de UI/UX (ChatGPT)
- Telas: Escolher projeto, Assistente de novo projeto (4 passos), Workspace, Editor de pipeline, Histórico da tarefa.
- Editor de pipeline é a interação mais complexa: adicionar, reordenar, duplicar e remover etapas; definir ferramenta, template, seções obrigatórias, perfil e limite de tokens.
- Workspace: trilha visual da pipeline com etapa atual, uma ação principal por estado, decisões sempre visíveis, estimativa de tokens antes de copiar.
- Avisos: contrato desatualizado, projeto do terminal diferente do aberto, handoff de projeto ou etapa errados, commits não enviados.
- Tudo operável por teclado em aba estreita fixada; tema claro/escuro; somente localhost, sem login.
- Fora do MVP: userscript, terminal embutido, Google Drive, edição do STATE pela interface.

---

## 8. Bloco de retorno (preencha e entregue dentro de um bloco de código)

````markdown
<!-- HANDOFF:START -->
---
project: ai-handoff-hub
task: T-001
stage: revisao
from: gemini
next: uiux
pipeline_version: 1
---
# HANDOFF: Revisão da Arquitetura — AI Handoff Hub

## Aprovado
- [IDs das decisões aprovadas sem mudança]

## Ajustes
- [D-xxx: ajuste proposto e motivo]
- [D-xxx: rejeitada — motivo e alternativa]

## Respostas aos Pontos Abertos
1. [...]
2. [...]

## Decisões Travadas
- [Lista final consolidada, incluindo novas decisões a partir de D-021]

## Requisitos Finais para a Etapa de UI/UX (ChatGPT)
- [O que a interface precisa resolver]

## Riscos Remanescentes
- [...]
<!-- HANDOFF:END -->
````
