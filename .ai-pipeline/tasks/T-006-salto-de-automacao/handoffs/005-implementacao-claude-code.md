<!-- HANDOFF:START -->
---
project: ai-handoff-hub
task: T-006
stage: implementacao
from: claude-code
pipeline_version: 1
---
# HANDOFF: Implementação — Salto de Automação

## Arquivos Alvo
- MCP: src/mcp/server.js, src/mcp/tools.js, src/cli/commands/mcp.js, src/cli/commands/install-mcp.js, src/cli/index.js, claude-commands/hub-run.md, README.md.
- Links: src/core/settings.js, src/core/open-in.js, src/cli/commands/pack.js, src/server/workspace.js, web ToolLink.tsx, ReadyCard.tsx.
- Inbox: src/core/inbox.js, src/core/ingest.js, src/cli/commands/ingest.js, src/server/routes/inbox.js, src/server/index.js, src/server/http.js; web InboxPanel.tsx, InboxItem.tsx, useWorkspaceState.ts, machine.ts, Workspace.tsx, api/client.ts, api/types.ts, ClaudeCodeCard.tsx.
- Testes: test/mcp.test.js, test/inbox.test.js, test/tool-urls.test.js, test/cli.e2e.test.js, web inbox.test.tsx, tool-link.test.tsx, ClaudeCodeCard.test.tsx.

## Instruções
Implementado em cinco partes com checkpoint (mcp, hub-run, tool-urls, inbox-core, inbox-ui) e esta validação integrada. Nenhuma ingestão automática; clipboard nunca é alterado por abertura de links.

## Critérios de Validação
Resultados reais desta execução:
- `npm test`: 187 testes, 186 passam, 1 falha: server.api "navegador de pastas" (TypeError is_project em undefined). Já falhava sem as mudanças da tarefa (verificado no checkpoint inbox-core); não corrigida.
- web: `tsc --noEmit` sem erros; vitest 19 arquivos / 166 testes passam; `npm run build:web` OK (aviso de chunk > 500 kB, não bloqueante).
- Não executado: navegador real, Claude Code real com MCP, abertura real de URL no Windows.

## Retorno sobre o salto de automação
1. MCP: servidor testado por stdio com spawn real de `aihub mcp` (7 testes: lock, dry-run -> ingestão real -> segunda ingestão sem duplicar, etapa incompatível, stdout limpo). NÃO testado no Claude Code real, só por processo de teste. Fallback CLI intacto e obrigatório no hub-run; install-mcp apenas imprime/copia o comando `claude mcp add`.
2. Links: configuração por projeto e global em ~/.ai-hub/settings.json (projeto > global > nenhum), só https sem credenciais, validação por chave. Windows: openUrl (rundll32, sem shell) testado só com launch mockado; navegador real não aberto. Abrir link não toca no clipboard. Sem editor de settings na UI.
3. Inbox: ingestão por arquivo testada em disco (13 testes), com hash divergente rejeitado (inbox_changed 409), concorrência coberta pelas reconferências de nome/tamanho/hash/contexto e pelo lock do servidor, arquivo rejeitado preservado, e falha de arquivamento -> 200 com archived=false, registro em .ingested.json e reingestão recusada (D-167). UI coberta por 10 testes vitest, não por navegador real.
4. Experiência: Claude Code via MCP elimina o copiar/colar de comandos shell (brief, stage start, checkpoint, ingest viram chamadas de ferramenta); link da etapa elimina localizar a aba/Gem/Project; Inbox elimina colar o handoff manualmente quando o arquivo já está na pasta. Continuam manuais: gerar/copiar pacote, colar na ferramenta web, salvar o handoff em inbox/ (ou colar), clicar Ingerir, rodar /clear entre partes, registrar o MCP uma vez. Sem contagem medida de cliques. Limitação: userscript/botão "Enviar para o Hub" nas páginas web NÃO foi implementado (fora do plano aprovado e do escopo do MVP).
5. Contexto: `aihub brief` usado uma vez por parte; execução em cinco partes com checkpoints de até 4 KB. Estimativa do briefing ~17,7k tokens (estimativa do pacote, não consumo real do modelo); consumo real não obtido.
6. Dropzone: preservado o registro histórico da D-081; testes web de Dropzone seguem passando e os guards agora também respeitam a Inbox. Validação apenas automatizada, sem uso real pelo usuário nesta tarefa. A Inbox não substitui a Dropzone.
7. Limitações/desvios: sem bloqueios; sem desvio do plano; hub-run instalado exige `aihub install-commands --force`; falha pré-existente citada acima.

## Decisões Travadas
- Nenhuma decisão nova; conforme D-145 a D-167.
<!-- HANDOFF:END -->
