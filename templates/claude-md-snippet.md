## AI Handoff Hub

- Antes de agir, leia `.ai-pipeline/STATE.md`, `.ai-pipeline/DECISIONS.md` e o último arquivo em `.ai-pipeline/tasks/<tarefa ativa>/handoffs/`.
- O estado só muda via `aihub` (`aihub ingest`, `aihub stage`, `aihub state`). Não edite `STATE.md` nem `DECISIONS.md` à mão.
- Decisões novas entram nos handoffs como `D-NEW`; a numeração é do `aihub`.
- Formato dos handoffs: `.ai-pipeline/CONTRACT.md`.
