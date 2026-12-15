<!-- HANDOFF:START -->
---
project: ai-handoff-hub
task: T-005
stage: implementacao
from: claude-code
pipeline_version: 1
---
# HANDOFF: Implementação — Economia de Contexto no Claude Code

## Arquivos Alvo
- Backend (checkpoint 01): `src/core/{run,brief,commands-status,open-in,ingest,state-writer}.js`, `src/server/{workspace,watcher}.js`, `src/cli/commands/{brief,stage,open}.js`, `claude-commands/hub-run.md`, templates de etapa, gitignores, README.
- Web: `web/src/api/types.ts`, `web/src/features/workspace/ClaudeCodeCard.tsx`, `Workspace.tsx` (feedback "Solicitado"), novo `ClaudeCodeCard.test.tsx`.

## Instruções (o que foi feito)
- `aihub brief [parte]`, `stage start --part`, `stage checkpoint` (4 KB, `tasks/*/run/`, limpos na ingestão), aviso de slash commands desatualizados, `windowsHide:false` para processos com janela (D-120).
- ClaudeCodeCard: lista informativa de partes (✓ só com checkpoint), contagem e barra de progresso com nome acessível, comando único (exibido = CTA = clipboard = toast) `/hub-run <primeira parte sem checkpoint>` ou `/hub-run` (sem plano / todos com checkpoint), dica de `/clear` após o checkpoint, Notice inline de comandos desatualizados com cópia de `aihub install-commands --force` (sem executar). Campos novos opcionais: servidor antigo cai no card legado. Sem parser de Markdown nem polling na UI; o SSE existente atualiza o card sem escrever no clipboard.
- Feedback de open-in: "Solicitado ao sistema abrir …".

## Critérios de Validação (resultados reais)
- `npm test` (core/CLI/server): 159 pass / 0 fail.
- `npx vitest run --reporter=dot` (web): 152 pass / 0 fail (17 arquivos; 7 testes novos do card).
- `npm run build:web` (tsc + vite): OK.
- Não executados: auditoria Chromium 360–480px (não pedida); validação visual do Explorer/VS Code no Windows real (pendente, requer confirmação manual do usuário; spawn não prova janela visível).
- Benchmark de contexto (estimador do `aihub brief`): fluxo legado ≈ 13.318 tokens vs. briefing ≈ 7.643 (-42,6%), medição informada pelo usuário na sessão. Medições nesta sessão (com checkpoint backend presente): `brief` ≈ 7.891, `brief web` ≈ 6.734 tokens; 139 decisões no total, 48 relevantes. Redução do briefing inicial não comprova redução da sessão inteira.
- Limitação: o estimador é aproximado; sem consumo real medido.

## Decisões Travadas
- D-140: O `hub-run.md` chama `aihub brief <parte>` passando apenas o nome da parte, nunca `$ARGUMENTS` livre (observações do usuário), para evitar injeção de texto arbitrário no comando de shell.
<!-- HANDOFF:END -->
