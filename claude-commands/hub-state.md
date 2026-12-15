---
description: Mostra ou atualiza o STATE.md do AI Handoff Hub via CLI
argument-hint: "[show | refresh | compact | edit]"
allowed-tools: Bash(aihub:*), Read
---

Execute `aihub state $ARGUMENTS` (se vazio, `aihub state show`) e resuma o resultado: tarefa, etapa, próximo passo e bloqueios.

- `show` (padrão) apenas exibe; `refresh` regenera o STATE.md a partir dos dados; `compact` compacta o histórico.
- Só "Próximo passo" e "Bloqueios" são editáveis, e apenas por `aihub state edit` (interativo, no terminal do usuário). Nunca edite `STATE.md` nem `DECISIONS.md` diretamente.
