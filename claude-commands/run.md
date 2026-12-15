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

## 4. Encerrar
Escreva o handoff de retorno no envelope `<!-- HANDOFF:START -->` … `<!-- HANDOFF:END -->` com os campos e seções exigidos pela etapa (ver `CONTRACT.md`), salve-o em arquivo e rode `/ingest <arquivo>`. Estado e decisões só mudam via `aihub`.
