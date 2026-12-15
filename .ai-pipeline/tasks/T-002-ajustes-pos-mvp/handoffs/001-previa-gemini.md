<!-- HANDOFF:START -->
---
project: ai-handoff-hub
task: T-002
stage: previa
from: gemini
pipeline_version: 1
---
# HANDOFF: Ajustes Pós-MVP — Ergonomia do Hub e CLI

## Objetivo
Eliminar os atritos reais identificados no primeiro uso em produção do AI Handoff Hub (auto-scroll da trilha em viewport estreito, bloqueio da aba do terminal pelo `aihub open`, gestão rápida de tarefas sem sair do Workspace e paridade da Dropzone na CLI), mantendo o recorte enxuto do MVP (D-001 a D-032).

## Proposta

### 1. Auto-scroll automático no `PipelineStepper` (UI)
- **Problema observado:** Em ~400px, quando a tarefa está em etapas finais (ex.: 5 de 5), o indicador ativo (`[aria-current="step"]`) fica fora da área visível à direita na carga inicial.
- **Ajuste:** No `PipelineStepper.tsx`, adicionar `useEffect` que rola apenas o container horizontal da trilha até o item `[aria-current="step"]` usando `scrollIntoView({ inline: 'center', block: 'nearest', behavior })` (com `behavior: 'auto'` quando `prefers-reduced-motion: reduce` estiver ativo, e `'smooth'` caso contrário), sempre que `stage.id` ou `task.id` mudar.

### 2. Modo em segundo plano e parada limpa na CLI (`aihub open` / `aihub stop`)
- **Problema observado:** Rodar `aihub open` prende a aba atual do terminal (VS Code / PowerShell), obrigando a abrir um segundo terminal para rodar `aihub task`, `aihub pack` ou `claude`.
- **Ajuste:**
  - Adicionar `aihub open --bg` (ou `--daemon`) e `aihub serve --bg` usando `spawn(..., { detached: true, stdio: 'ignore' }).unref()` (já que `server.json` guarda `pid` e `port` em `~/.ai-hub/server.json`).
  - Adicionar `aihub stop` para encerrar o servidor registrado em `server.json` (validando via `/api/health` que o PID pertence ao `ai-handoff-hub` antes de enviar o sinal) e limpar `server.json`.
  - Manter o modo em primeiro plano como padrão (ou avaliar na etapa de Análise se `--bg` deve ser o padrão do `open` e `--foreground` a opção).

### 3. Paridade da Dropzone na CLI (`src/cli/commands/pack.js`)
- **Problema observado:** Na linha de aviso de `over_limit` em `src/cli/commands/pack.js`, a mensagem ainda diz `"use a Dropzone (Fase 2)"`, apesar de `src/core/dropzone.js` já estar implementado.
- **Ajuste:**
  - Adicionar a flag `--dropzone` em `aihub pack`, chamando `saveToDropzone(root, { profile })`, informando o caminho salvo em `~/.ai-hub/dropzone/<slug>.md` e copiando apenas o prompt reduzido para o clipboard (salvo `--no-copy`).
  - Atualizar a mensagem de aviso de `over_limit` para orientar `aihub pack --dropzone`.

### 4. Ciclo rápido de tarefas direto no Workspace (UI)
- **Problema observado:** Os endpoints `POST /api/projects/:slug/tasks` e `POST /api/projects/:slug/tasks/:id/close` já existem no backend, mas o usuário precisou voltar ao terminal para encerrar `T-001` e criar `T-002`.
- **Ajuste:** Garantir ações leves e diretas no Workspace/QuickSwitcher para:
  - Criar nova tarefa (`+ Nova tarefa`) a partir do estado `Concluída`, estado sem tarefa ativa e dentro do `QuickSwitcher` (`Ctrl+K`).
  - Encerrar tarefa atual (com confirmação simples) sem precisar sair do navegador.

### 5. Proteção visual de tarefa em curso no `PipelineEditor`
- **Ajuste leve:** Como `pipeline.snapshot.json` protege tarefas abertas (D-011), reforçar no cabeçalho do `PipelineEditor` quais tarefas abertas continuarão na versão anterior ao salvar, aproveitando `tasks_on_older_version` já retornado por `PUT /api/projects/:slug/pipeline`.

## Dúvidas
1. **Padrão do `aihub open`:** Vale manter o servidor em primeiro plano por padrão (com `--bg` opcional) ou tornar o modo background padrão no `aihub open` (deixando `aihub serve` em primeiro plano) para liberar o terminal imediatamente no Windows/VS Code?
2. **Encerramento do servidor em background no Windows:** Como lidar de forma confiável no Windows (PowerShell/cmd) com `aihub open --bg` sem abrir uma janela preta de console solta (`windowsHide: true`) e garantindo que `aihub stop` encerre apenas o processo do Hub?
3. **Escopo do QuickSwitcher / Nova tarefa:** Um formulário mínimo inline (apenas título obrigatório + objetivo opcional) dentro do dialog/card atende bem, sem precisar criar uma tela nova?

## Decisões Travadas
- D-033: `aihub pack --dropzone` grava o pacote completo na Dropzone do projeto e copia apenas o prompt reduzido para o clipboard, mantendo paridade entre CLI e Hub.
- D-034: O comando `aihub stop` deve verificar `/api/health` (serviço `ai-handoff-hub` e PID correspondente em `server.json`) antes de encerrar o processo em segundo plano, evitando encerrar PIDs reutilizados pelo sistema operacional.
<!-- HANDOFF:END -->
