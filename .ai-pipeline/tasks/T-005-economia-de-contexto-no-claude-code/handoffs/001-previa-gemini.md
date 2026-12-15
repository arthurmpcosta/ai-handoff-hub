<!-- HANDOFF:START -->
---
project: ai-handoff-hub
task: T-005
stage: previa
from: gemini
pipeline_version: 1
---
# HANDOFF: Economia de Contexto no Claude Code (T-005)

## Objetivo
Reduzir drasticamente o consumo semanal de tokens no Claude Code durante a etapa de implementação, atacando os quatro gargalos reais observados em uso: leitura integral de `DECISIONS.md` (116+ entradas e crescente), sessões longas sem `/clear`, retomada de sessões antigas com *prompt cache* expirado e turnos de exploração repetida no repositório — mantendo D-001 a D-116 intactas.

## Proposta

### 1. Briefing enxuto de execução (`src/core/brief.js` + `aihub brief`)
- **Problema atual:** O `/hub-run` instrui o Claude Code a ler `STATE.md`, `DECISIONS.md` inteiro e o último handoff separadamente. Em projetos maduros, `DECISIONS.md` cresce indefinidamente e infla cada turno da sessão.
- **Solução sem quebrar `DECISIONS.md` (D-015/D-021):**
  - Criar `buildBrief(root, { part, fullDecisions })` em `src/core/brief.js` e o comando `aihub brief [--part <nome>] [--full-decisions] [--json]`.
  - **Filtragem automática de decisões:** Sem alterar o formato de `DECISIONS.md`, varrer os handoffs da tarefa ativa (`tasks/T-NNN/handoffs/*.md`) para extrair:
    1. Decisões criadas na tarefa atual (presentes em `## Decisões Travadas` dos handoffs da tarefa);
    2. Decisões antigas explicitamente citadas (`D-\d{3,}`) em qualquer handoff da tarefa atual.
  - Entregar um único Markdown compacto contendo: resumo do estado/objetivo da tarefa (`task.md`), apenas as decisões relevantes (com contador indicando quantas existem no total em `.ai-pipeline/DECISIONS.md`, caso precise consultar), o último handoff da tarefa e, se existir, o checkpoint da parte anterior.
  - Opcionalmente expor `GET /api/projects/:slug/brief` para diagnóstico/inspeção consistente com a CLI (D-003).

### 2. Execução em sub-etapas com `/clear` e checkpoints (`run.js` + `stage.js` + `/hub-run`)
- **Problema atual:** Tarefas full-stack (Core + CLI + Server + Web + Testes) rodam numa única sessão longa de 40–70 turnos, causando crescimento quadrático de tokens e impedindo `/clear` no meio sem perder contexto.
- **Solução:**
  - Estender `aihub stage start [--part <nome>]` para registrar a parte atual em `run.json` (mantendo compatibilidade total com `claudeCodeStatus` em `src/server/workspace.js`).
  - Adicionar `aihub stage checkpoint "<resumo>"` (ou `--file <arq>`) para gravar um checkpoint efêmero da parte concluída (ex.: arquivos alterados, testes executados e o que falta para a próxima parte) em `tasks/T-NNN/packs/checkpoint.md` (já coberto pelo `.gitignore` conforme D-020).
  - Ao concluir uma sub-etapa (ex.: `/hub-run backend`), o Claude Code grava o checkpoint, não roda `aihub ingest` ainda, e orienta o usuário a executar `/clear` e seguir para a próxima parte (`/hub-run web`).
  - Quando o handoff final da etapa é ingerido (`ingestCore`), o checkpoint é limpo automaticamente junto com `clearRun(root)`.

### 3. Regras de baixo consumo no `/hub-run` e nos templates das etapas web
- **Atualização de `claude-commands/hub-run.md`:**
  - Trocar a leitura manual de `STATE.md` + `DECISIONS.md` + último handoff por `aihub brief` (com eventual argumento `$ARGUMENTS` repassado como `--part`).
  - Embutir diretrizes objetivas de economia de tokens direto no slash command (beneficiando todos os projetos após `aihub install-commands --force`, sem inflar `CLAUDE.md`):
    - Rodar primeiro apenas os testes do módulo alterado e usar reporters compactos (ex.: `--reporter=dot` no Vitest), rodando a suíte completa uma única vez ao final;
    - Não subir auditoria em Chromium/Playwright por padrão (apenas quando explicitamente solicitado na tarefa);
    - Retornar relatório final curto e objetivo, sem repetir diffs ou código já escrito.
- **Templates das etapas `revisao` e `uiux` (`templates/stages/`):**
  - Orientar Gemini e ChatGPT (onde há folga de cota) a incluir uma seção concisa de **Arquivos Alvo e Casos de Teste** (caminhos exatos + cenários críticos de teste), reduzindo drasticamente os turnos de busca/exploração do Claude Code.
- **Snippet de `CLAUDE.md` (`templates/claude-md-snippet.md`):**
  - Atualizar a referência para apontar `aihub brief` / `/hub-run` mantendo o trecho curto e respeitando D-024 (nunca alterar `CLAUDE.md` automaticamente sem confirmação explícita).

### 4. Higiene de sessão no card do Claude Code (Workspace UI)
- **Alerta de sessão antiga / lembrete de `/clear`:**
  - No card da etapa do Claude Code (360–480px, D-027), exibir uma nota discreta lembrando de rodar `/clear` antes de colar `/hub-run` ao trocar de tarefa.
  - Quando `claude_code.status === 'running'` e `started_at` já passou de um limiar (ex.: 2 horas), exibir aviso discreto de sessão longa (cache possivelmente expirado, sugerindo `/clear` + continuação via checkpoint).
  - Avaliar se vale incluir um seletor opcional de parte (ou manter apenas o CTA dominante `Copiar /hub-run` conforme D-027/D-028).

## Dúvidas
1. **Filtro de decisões no `aihub brief`:** Incluir apenas decisões criadas ou citadas nos handoffs da tarefa ativa cobre bem o contexto da implementação, ou vale adicionar também um fallback (ex.: últimas 5 decisões globais caso a tarefa não cite nenhuma antiga)?
2. **Armazenamento do checkpoint:** Gravar o checkpoint em `.ai-pipeline/tasks/T-NNN/packs/checkpoint.md` (já gitignored por D-020) ou como campo estruturado dentro de `run.json` (que já é limpo por `clearRun` no `ingest`)?
3. **Sub-etapas na UI do card Claude Code:** Vale colocar um seletor simples de parte no card (ex.: `Completa` / `Parte 1` / `Parte 2` ou campo curto opcional) ou manter o card limpo com `/hub-run` e deixar sub-etapas apenas via argumento no terminal (`/hub-run backend`) para não acoplar o Hub a projetos web/full-stack?
4. **Economia de tokens em `hub-run.md` vs. `CLAUDE.md`:** Concentrar as regras de testes compactos e "sem Chromium por padrão" apenas em `claude-commands/hub-run.md` (evitando gastar tokens fixos em toda sessão fora do Hub) é a melhor divisão?
5. **Seção "Arquivos Alvo e Casos de Teste" nos templates:** Mantê-la como orientação no template de `revisao`/`uiux` (sem torná-la `required_section` em `pipeline.json`) evita quebrar `CONTRACT.md` e snapshots existentes (D-011/D-014) — faz sentido manter opcional na validação?

## Decisões Travadas
- D-117: `aihub brief` monta um briefing enxuto para execução no Claude Code a partir dos arquivos em disco, filtrando `DECISIONS.md` apenas para as decisões criadas ou citadas nos handoffs da tarefa ativa (sem alterar o formato de `DECISIONS.md` definido em D-015).
- D-118: Checkpoints de execução em sub-etapas (para uso com `/clear` entre partes) são efêmeros, ficam fora do versionamento git (D-020) e são limpos automaticamente quando o handoff final da etapa é ingerido.
- D-119: Diretrizes de economia de tokens (testes com saída compacta, execução direcionada e auditoria de navegador apenas sob demanda) são aplicadas no comando `/hub-run` e nos templates de etapa, sem exigir alteração automática no `CLAUDE.md` (D-024).
<!-- HANDOFF:END -->
