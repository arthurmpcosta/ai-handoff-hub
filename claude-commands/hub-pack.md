---
description: Monta o pacote de contexto da etapa atual do AI Handoff Hub (aihub pack)
argument-hint: "[--profile nome] [--print]"
allowed-tools: Bash(aihub:*)
---

Monte o pacote da etapa atual com a CLI do Hub. Não edite `.ai-pipeline/` à mão.

1. Execute: `aihub pack $ARGUMENTS`
   - Sem argumentos o pacote é copiado para a área de transferência; use `--print` para ver o texto aqui, `--profile <nome>` para trocar o perfil de contexto e `--no-copy` para não copiar.
2. Informe ao usuário: projeto, tarefa, etapa, ferramenta de destino, tokens estimados vs. limite e se houve trechos mascarados (segredos).
3. Se estiver acima do limite, diga isso claramente e sugira a Dropzone no dashboard (`aihub open`) ou outro perfil. Não invente números: use só a saída do comando.
4. Se o comando falhar, mostre a mensagem de erro real e pare.
