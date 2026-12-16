---
description: Executa a etapa de implementação atual (Claude Code) seguindo o AI Handoff Hub
argument-hint: "[parte] [observações opcionais]"
allowed-tools: Bash(aihub:*), Read, Edit, Write, Bash
---

Você vai executar a etapa atual do pipeline do AI Handoff Hub neste projeto.

## 0. Ferramentas MCP (preferência, D-151)
Se as ferramentas `aihub_brief`, `aihub_stage_start`, `aihub_checkpoint` e `aihub_ingest` estiverem disponíveis nesta sessão (servidor MCP `aihub`, registrado com `aihub install-mcp`), **prefira-as** aos comandos de shell equivalentes. Se não estiverem, ou se uma chamada falhar por indisponibilidade do servidor, use o CLI (`aihub ...` via Bash), que é o fallback obrigatório e funciona igual.
- Passe `part` só com o nome da parte; nunca coloque o texto livre das observações em argumentos de shell nem de ferramenta.
- Erros de negócio vêm como `isError`: mostre-os e pare. **Não repita às cegas** uma mutação (`aihub_stage_start`, `aihub_checkpoint`, `aihub_ingest`) que falhou ou ficou sem resposta; confira antes o estado (`aihub_brief` / `aihub state`).
- `aihub_ingest`: rode primeiro com `dry_run: true`, corrija o que for rejeitado e só então ingira de verdade (uma vez).

## 1. Marcar a execução (obrigatório, antes de qualquer outra ação)
Execute `aihub stage start` (ou `aihub_stage_start`) (com `--part <parte>` se o usuário indicou uma parte do Plano de Execução). Esse é o único sinal de "executando" que o dashboard mostra.
- Se falhar (a etapa atual não é do Claude Code, não há tarefa ativa, parte inexistente ou ambígua etc.), mostre o erro real e **pare**; não execute nada.

## 2. Ler o contexto
Rode **uma vez** `aihub brief` (ou `aihub brief <parte>` quando o usuário nomeou uma parte; passe só o nome da parte, nunca o texto livre das observações). Ele já traz tarefa, etapa, objetivo, decisões relevantes, o último handoff (ou só a parte pedida) e os checkpoints da etapa.
- **Não releia** `STATE.md`, `DECISIONS.md` nem o handoff, a menos que precise de algo que o briefing não trouxe. Para outra decisão, use `grep` por ID/módulo em `.ai-pipeline/DECISIONS.md`; `aihub brief --full-decisions` só em último caso.
- Se o aviso do briefing disser que a parte não existe, confirme com o usuário antes de implementar o handoff inteiro.
- Se houver conflito entre handoffs, o mais recente prevalece nas áreas que ele cobre; registre divergências relevantes como `D-NEW`, sem decidir sozinho.

## 3. Executar
Implemente o que a etapa (ou a parte) pede, respeitando as decisões e o escopo. Leia só o código do módulo que vai mexer. Observações do usuário: $ARGUMENTS

Economia de contexto (D-119/D-131):
- Rode primeiro os testes do módulo alterado com saída compacta: `node --test --test-reporter=dot <arquivos>` (e `vitest --reporter=dot` no `web/`); a suíte completa só uma vez, no fim, salvo necessidade técnica justificada.
- Auditoria de navegador (Chromium/Playwright) só se o usuário pedir.
- Relate resultados reais; nunca declare testes que não rodou. Relatório final curto.
- Ao terminar **uma parte** de um plano com várias: valide-a e grave um checkpoint de até 4 KB (`aihub stage checkpoint --part <parte> -`, texto no stdin ou `--file <arq>`: objetivo, arquivos alterados, contratos novos, testes e resultados, pendências; sem logs longos, código integral ou segredos). Só então oriente o usuário a rodar `/clear` e `/hub-run <próxima parte>`. **Não** ingira handoff nem avance a etapa antes da última parte.
- Com todas as partes em checkpoint, `/hub-run` sem argumento faz só a finalização: validação integrada e handoff final (não reimplemente as partes).

## 4. Encerrar (obrigatório; não termine sem isto)
A etapa só termina quando o handoff final é gerado **e ingerido**. Ao concluir a implementação:
1. Escreva o handoff de retorno no envelope `<!-- HANDOFF:START -->` … `<!-- HANDOFF:END -->` com os campos e seções exigidos pela etapa (ver `CONTRACT.md`) e salve-o em arquivo.
2. Com MCP: `aihub_ingest` (dry-run, depois real). Sem MCP: `/hub-ingest <arquivo>` (ou `aihub ingest <arquivo>`) e confira que foi aceito.
3. Se faltar tempo ou a ingestão for rejeitada, diga isso claramente ao usuário e deixe o arquivo salvo; não encerre a tarefa manualmente antes de ingerir o handoff final.
Estado e decisões só mudam via `aihub`.
