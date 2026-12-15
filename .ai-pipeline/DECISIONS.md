# DECISIONS

> Registro permanente de decisões do projeto. Só cresce: não edite entradas antigas.
> Formato: `- D-NNN — data — origem — decisão`. Novas decisões chegam nos handoffs como `D-NEW`
> e o `aihub` atribui o próximo número (D-021).

- D-001 — 2026-12-15 — Análise (claude-web) — Transporte uniforme para Gemini, Claude Web e ChatGPT: pacote via clipboard. GitHub só como contexto profundo opcional; sem commits só para sincronizar.
- D-002 — 2026-12-15 — Análise (claude-web) — Ingestão no Hub (Ctrl+V); o Claude Code lê o resultado do disco.
- D-003 — 2026-12-15 — Análise (claude-web) — CLI única (`aihub`) com toda a lógica; slash commands e servidor apenas a chamam.
- D-004 — 2026-12-15 — Análise (claude-web) — Um arquivo .md por handoff; sem history.jsonl.
- D-005 — 2026-12-15 — Revisão (gemini) — STATE.md com seções fixas (~150 linhas), alterado só pela CLI (escritor único). Ajuste da revisão: existe `aihub state edit` como válvula de escape manual (só "Próximo passo" e "Bloqueios" são editáveis; o resto é regenerado).
- D-006 — 2026-12-15 — Análise (claude-web) — HANDOFF com cabeçalho YAML, dentro de bloco de código de 4 crases; o parser usa os marcadores HANDOFF:START/END.
- D-007 — 2026-12-15 — Análise (claude-web) — Pipeline declarada como dado em arquivo (pipeline.json, ver D-011).
- D-008 — 2026-12-15 — Análise (claude-web) — Contrato (CONTRACT.md) colado uma vez nas instruções fixas de cada ferramenta.
- D-009 — 2026-12-15 — Análise (claude-web) — Multiprojeto via cadastro global + .ai-pipeline/ por repositório; dropzone por projeto só como alternativa.
- D-010 — 2026-12-15 — Análise (claude-web) — Perfis de contexto excluem segredos por padrão (.env*, *.pem, *.key, node_modules/, .git/).
- D-011 — 2026-12-15 — Análise (claude-web) — Pipeline por projeto em .ai-pipeline/pipeline.json, versionada; tarefas mantêm a versão com que começaram (snapshot em tasks/T-NNN/pipeline.snapshot.json).
- D-012 — 2026-12-15 — Análise (claude-web) — Pipeline linear por padrão; o campo `next` do handoff permite voltar ou pular etapas.
- D-013 — 2026-12-15 — Análise (claude-web) — HANDOFF = núcleo YAML fixo + required_sections da etapa; "Decisões Travadas" é sempre lida, em qualquer etapa.
- D-014 — 2026-12-15 — Análise (claude-web) — CONTRACT.md gerado por projeto a partir da pipeline; o Hub avisa quando fica defasado.
- D-015 — 2026-12-15 — Revisão (gemini) — Decisões em DECISIONS.md, que só cresce, IDs D-NNN por projeto. Ajuste da revisão (ver D-021): os modelos emitem `D-NEW` e o state-writer numera; ID explícito duplicado ou fora de sequência é renumerado com aviso, não é erro.
- D-016 — 2026-12-15 — Análise (claude-web) — Handoffs isolados por tarefa em tasks/T-NNN-slug/handoffs/ (nomes NNN-<etapa>-<ferramenta>.md). Handoffs 001 e 002 de T-001 são históricos legados (briefing e pacote, sem envelope validável).
- D-017 — 2026-12-15 — Análise (claude-web) — Três níveis de pasta: ferramenta (repo do Hub), global (~/.ai-hub/ e ~/.claude/commands/) e projeto (<repo>/.ai-pipeline/).
- D-018 — 2026-12-15 — Revisão (gemini) — O Hub abre na tela "Escolher projeto" apenas na raiz (localhost:PORT). Com `?project=<slug>` (ex.: `aihub open` dentro de um repositório) vai direto ao Workspace, com seletor rápido Ctrl+K. Um projeto por aba.
- D-019 — 2026-12-15 — Análise (claude-web) — Slash commands globais em ~/.claude/commands/; o projeto é resolvido pelo cwd.
- D-020 — 2026-12-15 — Análise (claude-web) — .ai-pipeline/ versionado no git, exceto inbox/, tasks/*/packs/ e o arquivo de lock.
- D-021 — 2026-12-15 — Revisão (gemini) — Auto-numeração de decisões na ingestão: modelos emitem `D-NEW` e o state-writer atribui o próximo D-NNN sequencial.
- D-022 — 2026-12-15 — Revisão (gemini) — Regra de sessão nos chats: um chat novo e limpo por etapa; reuso da conversa só para correções dentro da mesma etapa.
- D-023 — 2026-12-15 — Revisão (gemini) — Múltiplas tarefas abertas por projeto, com exatamente uma `active_task` em foco por vez (alternável no Hub ou via `/task switch`).
- D-024 — 2026-12-15 — Revisão (gemini) — Inserção no CLAUDE.md sempre mediante confirmação explícita do usuário (checkbox do assistente, desmarcado por padrão; confirmação no `aihub init`).
- D-025 — 2026-12-15 — Revisão (gemini) — Fluxo pós-ingestão: após Ctrl+V e validação, o Hub foca o botão "Copiar próximo pacote" para disparo por Enter (a Clipboard API exige gesto do usuário).
- D-026 — 2026-12-15 — UI/UX (chatgpt) — Workspace único como centro operacional; Picker e Wizard dedicados, demais ferramentas em overlays ou painel auxiliar responsivo; uma tarefa em foco (D-023).
- D-027 — 2026-12-15 — UI/UX (chatgpt) — Prioridade para 360–480px e operação por teclado; stepper informativo sem avanço manual e um CTA dominante por estado.
- D-028 — 2026-12-15 — UI/UX (chatgpt) — Clipboard escrito somente por gesto explícito; após paste aceito, preparar o snapshot e focar o próximo CTA conforme D-025; nunca copiar automaticamente.
- D-029 — 2026-12-15 — UI/UX (chatgpt) — Estado persistido e avanço vêm do backend existente; a UI não numera decisões, não altera schemas, não presume sucesso nem reaplica handoff sem reconciliação.
- D-030 — 2026-12-15 — UI/UX (chatgpt) — Faixas de tokens: verde <80%, amarelo 80–100% (inclusive), vermelho >100%; Dropzone em destaque acima do limite, com segundo gesto de cópia se a gravação for assíncrona.
- D-031 — 2026-12-15 — UI/UX (chatgpt) — Tema claro/escuro/sistema com tokens semânticos e identidade de ferramenta independente; acessibilidade e mensagens de erro acionáveis obrigatórias.
- D-032 — 2026-12-15 — UI/UX (chatgpt) — Editor de pipeline usa rascunho e salvamento explícito; histórico e decisões são somente leitura; sem modificação implícita de tarefa ativa ou do CLAUDE.md.
