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
- D-033 — 2026-12-15 — Prévia (gemini) — `aihub pack --dropzone` grava o pacote completo na Dropzone do projeto e copia apenas o prompt reduzido para o clipboard, mantendo paridade entre CLI e Hub.
- D-034 — 2026-12-15 — Prévia (gemini) — O comando `aihub stop` deve verificar `/api/health` (serviço `ai-handoff-hub` e PID correspondente em `server.json`) antes de encerrar o processo em segundo plano, evitando encerrar PIDs reutilizados pelo sistema operacional.
- D-035 — 2026-12-15 — Análise & Fluxograma (claude-web) — `aihub open` roda o Hub em segundo plano por padrão e libera o terminal; `aihub serve` permanece em primeiro plano; `aihub open --foreground` existe como opção.
- D-036 — 2026-12-15 — Análise & Fluxograma (claude-web) — O processo em segundo plano é iniciado com `process.execPath` (sem shell), `detached`, `windowsHide` e saída em `~/.ai-hub/server.log`. O pai só mostra a URL e abre o navegador depois de `/api/health` responder (timeout ~5 s; em falha, mostra o caminho do log). A sequência checar → subir → esperar fica sob lock global para evitar dois servidores.
- D-037 — 2026-12-15 — Análise & Fluxograma (claude-web) — Encerramento por `POST /api/shutdown` com token aleatório gravado em `server.json` na subida; o servidor fecha watchers e SSE e remove o próprio `server.json`. O kill pelo PID só ocorre após timeout (~3 s) e após a confirmação da D-034. `server.json` órfão é limpo.
- D-038 — 2026-12-15 — Análise & Fluxograma (claude-web) — `/api/health` inclui `version` (package.json + identificador do build); `aihub open` avisa quando a versão em execução difere da local; `aihub restart` = stop + open.
- D-039 — 2026-12-15 — Análise & Fluxograma (claude-web) — O PipelineStepper rola apenas o contêiner da trilha via `scrollTo` com posição calculada (centro do item `[aria-current="step"]`), nunca `scrollIntoView`. Sem animação na primeira renderização e com `prefers-reduced-motion`; suave nas trocas de `task.id` ou `stage.id`.
- D-040 — 2026-12-15 — Análise & Fluxograma (claude-web) — `aihub pack --dropzone`: erro na etapa do Claude Code; respeita `--no-copy`; com `--print`, imprime o prompt reduzido. Acima do limite e sem a flag, ainda copia, com aviso apontando para `--dropzone`.
- D-041 — 2026-12-15 — Análise & Fluxograma (claude-web) — `aihub task reopen <T-NNN>` e `POST /api/projects/:slug/tasks/:id/reopen` voltam a tarefa para `open`, mantendo etapa e snapshot. Com isso, encerrar no Workspace usa só confirmação simples.
- D-042 — 2026-12-15 — Análise & Fluxograma (claude-web) — O handler global de Ctrl+V do Workspace ignora eventos cujo alvo é editável (input, textarea, contenteditable); ingestão só por paste fora de campos.
- D-043 — 2026-12-15 — Análise & Fluxograma (claude-web) — `buildWorkspace` inclui `pipeline_version` em cada item de `tasks`, para o PipelineEditor listar, antes de salvar um rascunho com etapas alteradas, quais tarefas abertas continuam na versão anterior.
- D-044 — 2026-12-15 — Análise & Fluxograma (claude-web) — Documentação (README) não fixa intervalos de decisões; aponta para `.ai-pipeline/DECISIONS.md`.
- D-045 — 2026-12-15 — Revisão (gemini) — `~/.ai-hub/server.log` é truncado a cada nova subida em segundo plano, e o lock global (`~/.ai-hub/.server.lock`) usa expiração de 30 s e liberação garantida em `finally`.
- D-046 — 2026-12-15 — Revisão (gemini) — `POST /api/shutdown` valida o token com `crypto.timingSafeEqual` (403 se inválido), responde `200 { ok: true }` antes de chamar `close()` via `setImmediate`, e `server.json` é gravado com permissão `0o600` em POSIX.
- D-047 — 2026-12-15 — Revisão (gemini) — `aihub task reopen` (e `POST /api/projects/:slug/tasks/:id/reopen`) coloca a tarefa em foco; tarefas `closed` mantêm `current_stage` e snapshot, e tarefas `done` restauram `current_stage` para a última etapa do snapshot.
- D-048 — 2026-12-15 — UI/UX (chatgpt) — A criação de tarefa usa um único TaskCreateForm com título obrigatório e objetivo opcional, reutilizado inline no QuickSwitcher e nos estados sem tarefa ou concluído do Workspace, sem nova tela ou segundo modal.
- D-049 — 2026-12-15 — UI/UX (chatgpt) — O ciclo de tarefas diferencia visualmente open, closed e done; encerramento é ação secundária com confirmação simples, e reabertura é ação explícita no QuickSwitcher conforme D-041 e D-047. Não reinicia a pipeline nem altera o snapshot.
- D-050 — 2026-12-15 — UI/UX (chatgpt) — Mutações de contexto iniciadas pela UI são coordenadas com ingestão e gravação Dropzone em voo; bloquear ações concorrentes locais e reconciliar resultados com o servidor antes de repetir operações cujo resultado seja desconhecido.
- D-051 — 2026-12-15 — UI/UX (chatgpt) — PipelineStepper centraliza apenas seu contêiner com scrollTo conforme D-039, reage à identidade da tarefa/etapa, respeita reduced motion e não recentraliza em atualizações SSE sem mudança relevante.
- D-052 — 2026-12-15 — UI/UX (chatgpt) — PipelineEditor apresenta, antes de salvar alterações de etapas, IDs, títulos e versões das tarefas abertas que manterão seus snapshots; não bloqueia edição simplesmente por existirem tarefas abertas, nem migra tarefas existentes.
- D-053 — 2026-12-15 — UI/UX (chatgpt) — A última gravação conhecida da Dropzone é informação de sessão vinculada ao projeto, separada do estado operacional do prompt. Usa resposta HTTP e evento SSE existentes, não cria sidecar, não inventa metadados e não afirma sobrescrita sem evidência.
- D-054 — 2026-12-15 — Implementação (claude-code) — Os slash commands do Claude Code usam o prefixo `hub-` (`/hub-run`, `/hub-pack`, `/hub-ingest`, `/hub-state`, `/hub-task`); o comando exibido e copiado pelo Hub para a etapa do Claude Code é `/hub-run`.
