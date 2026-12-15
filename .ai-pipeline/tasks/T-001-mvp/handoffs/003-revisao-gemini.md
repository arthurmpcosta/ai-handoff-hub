# REVISÃO DE ARQUITETURA — AI HANDOFF HUB (T-001)

> **Etapa:** Revisão (Gemini) ➔ Próxima: UI/UX (ChatGPT)

## Análise Geral
A evolução proposta pelo Claude Web resolve o principal gargalo da versão anterior: **unificar o transporte via clipboard** elimina a necessidade de commits artificiais no GitHub só para sincronizar contexto, e mover o `/ingest` para o Hub (via `Ctrl+V`) elimina a fragilidade de ler o clipboard pelo terminal em diferentes sistemas operacionais. A separação entre `STATE.md` (curto/volátil) e `DECISIONS.md` (permanente) também é excelente.

Foram identificados **3 ajustes pontuais** (para evitar atritos reais no uso diário com LLMs) e **5 novas decisões travadas (`D-021` a `D-025`)** fechando todos os pontos abertos antes de seguir para o ChatGPT.

---

## Bloco de Retorno (HANDOFF)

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
- D-001, D-002, D-003, D-004, D-006, D-007, D-008, D-009, D-010, D-011, D-012, D-013, D-014, D-016, D-017, D-019, D-020.

## Ajustes
- **D-005 (STATE.md alterado só pela CLI):** Aprovada com ajuste — manter a CLI como escritora padrão, mas prever comando `aihub state edit` (ou destrava manual segura) para o usuário não ficar preso caso um estado precise de correção rápida.
- **D-015 (IDs D-NNN em DECISIONS.md — ID repetido é erro):** Ajustar — LLMs frequentemente repetem ou erram numeração sequencial. Em vez de travar o `/ingest` com erro de ID duplicado, o `CONTRACT.md` deve instruir o modelo a usar `D-NEW` (ou qualquer prefixo provisório) e o `state-writer.js` atribui automaticamente o próximo `D-NNN` determinístico ao salvar.
- **D-018 (Hub sempre abre na tela "Escolher projeto"):** Ajustar — abrir na tela "Escolher projeto" apenas ao acessar a raiz (`localhost:PORT`). Quando aberto via CLI (`aihub open` dentro de um repositório, passando `?project=<slug>`), ir direto para o Workspace do projeto, mantendo um seletor rápido (`Ctrl+K`) no topo.

## Respostas aos Pontos Abertos
1. **Clipboard vs. GitHub:** O trade-off se sustenta totalmente. O pacote colado garante o estado real (diffs não commitados + `STATE.md`), enquanto o GitHub permanece como apoio opcional sem poluir o histórico de commits.
2. **Terminal embutido no Hub:** **Fase 2** (fora do MVP). `node-pty` + `xterm.js` adicionam complexidade nativa desnecessária para a v1.
3. **Userscript "→ Hub":** **Fase 2** (confirmado). Alta fragilidade a mudanças de DOM nas interfaces web dos chats.
4. **Novo chat por etapa vs. continuar conversa:** **Novo chat por etapa (contexto limpo)** como regra padrão, pois o pacote já carrega o resumo consolidado. Continuar na mesma conversa apenas para ajustes rápidos ou pedido de reformatação dentro da mesma etapa.
5. **Gemini Web + GitHub:** Não altera D-001. Mesmo com importação de repositório, o transporte uniforme via clipboard é mais rápido e reflete alterações locais ainda não enviadas.
6. **Escolha de pasta no assistente:** Campo de texto para **colar caminho como padrão** + botão secundário "Procurar pasta" (navegador via backend).
7. **Tarefas ativas por projeto:** Permitir **múltiplas tarefas abertas**, mas apenas **1 tarefa em foco (`active_task`)** por vez, alternável em 1 clique no Hub ou via `/task switch`.
8. **Editar pipeline com tarefas em andamento:** **Manter a versão antiga** nas tarefas em andamento (sem motor de migração no MVP).
9. **Trecho no `CLAUDE.md`:** Inserir **apenas com confirmação explícita** (checkbox no assistente / confirmação no `aihub init`).
10. **Gravar próximo pacote no clipboard durante o evento `paste`:** **Não depender disso.** Navegadores bloqueiam `clipboard.writeText()` assíncrono após validação. **Solução:** ao colar (`Ctrl+V`) e validar o handoff, focar automaticamente o botão primário **"Copiar próximo pacote (Enter)"** — apertar `Enter` garante a cópia em 100% dos navegadores.

## Decisões Travadas
- **D-001 a D-020:** Consolidadas conforme aprovações e ajustes acima (D-005, D-015, D-018).
- **D-021:** Auto-numeração de decisões na ingestão: modelos emitem novas decisões como `D-NEW` e o `state-writer.js` gera o próximo `D-NNN` sequencial automaticamente.
- **D-022:** Regra de sessão nos chats: 1 novo chat limpo por etapa da pipeline (reuso de chat apenas para correções intra-etapa).
- **D-023:** Múltiplas tarefas abertas por projeto, com exatamente 1 `active_task` em foco por vez.
- **D-024:** Inserção no `CLAUDE.md` sempre mediante confirmação explícita do usuário.
- **D-025:** Fluxo pós-ingestão seguro: após `Ctrl+V` validar o handoff, o Hub foca o botão "Copiar próximo pacote" para disparo instantâneo via tecla `Enter` (evitando bloqueios de permissão de clipboard).

## Requisitos Finais para a Etapa de UI/UX (ChatGPT)
- Interface otimizada para **aba fixada estreita** (largura típica de 360px a 480px em split-screen ou aba lateral) e também responsiva em tela cheia.
- **Operação 100% por teclado** no fluxo principal (`Ctrl+V` para ingerir ➔ `Enter` para copiar o próximo pacote; `Ctrl+K` para trocar de projeto/tarefa).
- **Telas do MVP:** (1) Seletor de Projeto, (2) Assistente de Novo Projeto (4 passos enxutos), (3) Workspace Principal (foco absoluto no ciclo Copiar ↔ Colar), (4) Editor de Pipeline, (5) Histórico da Tarefa.
- **Feedback visual imediato:** destino da etapa atual (Gemini / ChatGPT / Claude Web / Claude Code), estimativa de tokens com semáforo de limite, lista colapsável de `DECISIONS.md` e banners de alerta não-intrusivos (contrato desatualizado, projeto do terminal diferente, handoff inválido com botão de 1 clique "Copiar pedido de reformatação").
- Tema claro/escuro, somente `localhost`, sem login.

## Riscos Remanescentes
- **Pacotes que excedem o limite de colagem do navegador:** A UI precisa deixar muito claro o botão alternativo "Salvar na Dropzone e copiar só o prompt" quando o contador de tokens ficar vermelho.
- **Complexidade do Editor de Pipeline em tela estreita:** O ChatGPT precisa desenhar um editor de etapas limpo (ex: cards empilhados com reordenação simples) que não exija tela widescreen para ser editado.
<!-- HANDOFF:END -->
````