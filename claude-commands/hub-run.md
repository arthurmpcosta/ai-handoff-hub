---
description: Executa a etapa de implementação atual (Claude Code) seguindo o AI Handoff Hub
argument-hint: "[observações opcionais]"
allowed-tools: Bash(aihub:*), Read, Edit, Write, Bash
---

Você vai executar a etapa atual do pipeline do AI Handoff Hub neste projeto.

## 1. Marcar a execução (obrigatório, antes de qualquer outra ação)
Execute `aihub stage start`. Esse é o único sinal de "executando" que o dashboard mostra.
- Se falhar (a etapa atual não é do Claude Code, não há tarefa ativa etc.), mostre o erro real e **pare**; não execute nada.

## 2. Ler o contexto
Leia, nesta ordem:
1. `.ai-pipeline/STATE.md` (estado vivo; não edite)
2. `.ai-pipeline/DECISIONS.md` (decisões vigentes; só cresce)
3. O handoff mais recente em `.ai-pipeline/tasks/<tarefa-ativa>/handoffs/` (maior número). Rode `aihub task list` e `aihub stage status` para saber a tarefa/etapa.
Se houver conflito entre handoffs, o mais recente prevalece nas áreas que ele cobre; registre divergências relevantes como `D-NEW`, sem decidir sozinho.

## 3. Executar
Implemente o que a etapa pede, respeitando as decisões e o escopo. Rode os testes do projeto e relate os resultados reais; nunca declare testes que não rodou. Observações do usuário: $ARGUMENTS

## 4. Encerrar (obrigatório; não termine sem isto)
A etapa só termina quando o handoff final é gerado **e ingerido**. Ao concluir a implementação:
1. Escreva o handoff de retorno no envelope `<!-- HANDOFF:START -->` … `<!-- HANDOFF:END -->` com os campos e seções exigidos pela etapa (ver `CONTRACT.md`) e salve-o em arquivo.
2. Rode `/hub-ingest <arquivo>` (ou `aihub ingest <arquivo>`) e confira que foi aceito.
3. Se faltar tempo ou a ingestão for rejeitada, diga isso claramente ao usuário e deixe o arquivo salvo; não encerre a tarefa manualmente antes de ingerir o handoff final.
Estado e decisões só mudam via `aihub`.
