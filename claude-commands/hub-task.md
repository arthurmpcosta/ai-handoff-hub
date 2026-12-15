---
description: Gerencia tarefas do AI Handoff Hub (new, list, switch, close)
argument-hint: "new \"título\" | list | switch T-002 | close"
allowed-tools: Bash(aihub:*)
---

Execute `aihub task $ARGUMENTS` (sem argumentos, `aihub task list`) e mostre a saída real.

- `new "<título>"` cria e põe a tarefa em foco; `switch <id>` troca a tarefa em foco; `close` encerra.
- Depois de criar ou trocar, rode `aihub stage status` e informe a etapa e a ferramenta de destino.
- Se o comando falhar, mostre o erro; não crie pastas de tarefa à mão.
