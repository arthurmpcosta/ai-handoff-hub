<!-- HANDOFF:START -->
---
project: ai-handoff-hub
task: T-002
stage: analise
from: claude-web
pipeline_version: 1
---
# HANDOFF: Análise dos Ajustes Pós-MVP — Hub em segundo plano, Dropzone na CLI e ciclo de tarefas

## Resumo
As 5 propostas da Prévia são aprovadas, com correções vindas do código: (a) no Windows o SIGTERM é término forçado, então o `aihub stop` precisa de encerramento por rota com token; (b) um Hub em segundo plano pode rodar código defasado, então o health expõe a versão e existe `aihub restart`; (c) o Ctrl+V global não pode capturar paste em campos editáveis; (d) encerrar tarefa precisa ter volta (`task reopen`); (e) o aviso do PipelineEditor precisa de `pipeline_version` por tarefa no Workspace para aparecer antes de salvar.

## Respostas às Dúvidas da Prévia
1. `aihub open` passa a rodar em segundo plano por padrão; `aihub serve` fica em primeiro plano; `open --foreground` é opcional.
2. Windows: processo filho via `process.execPath` + `bin/aihub.js serve`, com `detached`, `windowsHide` e stdout/stderr em `~/.ai-hub/server.log`. O stop usa `POST /api/shutdown` com token; o kill pelo PID só como alternativa, após a verificação da D-034.
3. Formulário inline (título obrigatório, objetivo opcional) no QuickSwitcher e no estado sem tarefa ou "Concluída". Sem tela nova.

## Decisões Travadas
- D-035: `aihub open` roda o Hub em segundo plano por padrão e libera o terminal; `aihub serve` permanece em primeiro plano; `aihub open --foreground` existe como opção.
- D-036: O processo em segundo plano é iniciado com `process.execPath` (sem shell), `detached`, `windowsHide` e saída em `~/.ai-hub/server.log`. O pai só mostra a URL e abre o navegador depois de `/api/health` responder (timeout ~5 s; em falha, mostra o caminho do log). A sequência checar → subir → esperar fica sob lock global para evitar dois servidores.
- D-037: Encerramento por `POST /api/shutdown` com token aleatório gravado em `server.json` na subida; o servidor fecha watchers e SSE e remove o próprio `server.json`. O kill pelo PID só ocorre após timeout (~3 s) e após a confirmação da D-034. `server.json` órfão é limpo.
- D-038: `/api/health` inclui `version` (package.json + identificador do build); `aihub open` avisa quando a versão em execução difere da local; `aihub restart` = stop + open.
- D-039: O PipelineStepper rola apenas o contêiner da trilha via `scrollTo` com posição calculada (centro do item `[aria-current="step"]`), nunca `scrollIntoView`. Sem animação na primeira renderização e com `prefers-reduced-motion`; suave nas trocas de `task.id` ou `stage.id`.
- D-040: `aihub pack --dropzone`: erro na etapa do Claude Code; respeita `--no-copy`; com `--print`, imprime o prompt reduzido. Acima do limite e sem a flag, ainda copia, com aviso apontando para `--dropzone`.
- D-041: `aihub task reopen <T-NNN>` e `POST /api/projects/:slug/tasks/:id/reopen` voltam a tarefa para `open`, mantendo etapa e snapshot. Com isso, encerrar no Workspace usa só confirmação simples.
- D-042: O handler global de Ctrl+V do Workspace ignora eventos cujo alvo é editável (input, textarea, contenteditable); ingestão só por paste fora de campos.
- D-043: `buildWorkspace` inclui `pipeline_version` em cada item de `tasks`, para o PipelineEditor listar, antes de salvar um rascunho com etapas alteradas, quais tarefas abertas continuam na versão anterior.
- D-044: Documentação (README) não fixa intervalos de decisões; aponta para `.ai-pipeline/DECISIONS.md`.

## Fluxograma
```mermaid
flowchart TD
  subgraph OPEN["aihub open (padrão: segundo plano)"]
    O1["aihub open"] --> O2{"Hub saudável?<br/>/api/health"}
    O2 -->|"sim, mesma versão"| O6["Abre navegador em ?project=slug<br/>terminal liberado"]
    O2 -->|"sim, versão diferente"| O3["Aviso: rode aihub restart"] --> O6
    O2 -->|não| O4["Lock global · subir processo detached<br/>windowsHide · log em server.log"]
    O4 --> O5{"health OK em até 5 s?"}
    O5 -->|sim| O6
    O5 -->|não| OE["Erro + caminho do server.log"]
  end
  subgraph STOP["aihub stop"]
    S1["Lê server.json"] --> S2{"health confirma<br/>service + pid?"}
    S2 -->|não| S5["Limpa server.json órfão"]
    S2 -->|sim| S3["POST /api/shutdown com token"]
    S3 --> S4{"Encerrou em 3 s?"}
    S4 -->|sim| S6["Servidor remove o próprio server.json"]
    S4 -->|não| S7["Kill do PID confirmado"] --> S5
  end
  subgraph WS["Workspace · ciclo de tarefas"]
    W1["Tarefa concluída ou sem tarefa"] --> W2["Botão principal: + Nova tarefa<br/>(ou Ctrl+K)"]
    W2 --> W3["Form inline: título obrigatório · objetivo"]
    W3 --> W4["POST /tasks → foco na nova tarefa<br/>trilha rola até a etapa atual"]
    W5["Encerrar tarefa"] --> W6["Confirmação simples"] --> W7["POST /close → foco na próxima aberta"]
    W7 -.->|engano| W8["Reabrir (task reopen)"]
  end
```

## Pontos de Atenção
- Testar no Windows real (PowerShell e terminal do VS Code) se `detached` + `windowsHide` não abre janela de console; se abrir, avaliar iniciar sem `detached` e com `unref()`, ou um wrapper.
- `withLock` usa `Atomics.wait`, que bloqueia o event loop do servidor por até 5 s sob contenção. Aceitável no uso local; registrar como dívida.
- A Dropzone usa um arquivo único por projeto (`<slug>.md`) e é sobrescrita entre tarefas e etapas. Aceitável com uma tarefa em foco (D-023), mas o Hub deve mostrar a qual tarefa/etapa o arquivo atual pertence.
- O token de shutdown fica em `server.json`, legível só pelo usuário local; confirmar permissões do arquivo no Windows.
- T-001 foi encerrada sem o handoff final do Claude Code (status `closed` na etapa `implementacao`). Confirmar se é intencional ou se o `/run` deve lembrar do `/ingest` ao terminar.
- Escopo: `aihub restart` e `task reopen` são pequenos, mas ampliam a superfície da CLI; validar na Revisão se entram em T-002 ou ficam para T-003.
<!-- HANDOFF:END -->
