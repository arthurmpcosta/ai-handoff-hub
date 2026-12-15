---
description: Valida e grava um handoff no AI Handoff Hub (aihub ingest)
argument-hint: "[arquivo.md | --dry-run]"
allowed-tools: Bash(aihub:*), Read
---

Ingira um handoff pela CLI; ela é a autoridade de validação e a única que grava estado.

1. Se `$ARGUMENTS` tiver um arquivo, execute `aihub ingest $ARGUMENTS`.
   Se estiver vazio, execute `aihub ingest` (processa `.ai-pipeline/inbox/`). Se o usuário colou o texto do handoff, salve-o primeiro em um arquivo temporário e passe o caminho; não o altere.
   Use `--dry-run` para apenas validar.
2. Sucesso: informe o arquivo gravado, a nova etapa e as decisões `D-NEW` numeradas pelo backend (com os IDs reais da saída).
3. Rejeição (código de saída 2): mostre os erros estruturados e o pedido de reformatação da saída, e ofereça corrigir o handoff. Não tente gravar por outro caminho nem edite `STATE.md`/`DECISIONS.md`.
