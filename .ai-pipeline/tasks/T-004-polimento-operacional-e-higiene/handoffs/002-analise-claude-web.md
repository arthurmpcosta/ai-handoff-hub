<!-- HANDOFF:START -->
---
project: ai-handoff-hub
task: T-004
stage: analise
from: claude-web
pipeline_version: 1
---
# HANDOFF: Análise de T-004 — registro, Dropzone persistente, lock assíncrono e atalhos locais

## Resumo
As quatro frentes da Prévia são aprovadas, com correções vindas do código:
(a) `ingestHandoff` adquire lock internamente, então a rota do servidor precisa de uma versão sem lock, ou trava esperando a si mesma;
(b) `projects.json` é lido, alterado e regravado sem lock, e remove/prune agravam a perda de escritas;
(c) `changed_files` fica limitado a 100 porque a lista é cortada antes da contagem;
(d) no Windows, `code.cmd` não executa sem shell e o `explorer.exe` devolve código 1 mesmo com sucesso;
(e) o arquivo da Dropzone fica defasado após o ingest e precisa do indicador `stale`;
(f) `git status --porcelain` sem `-z` quebra caminhos com espaço ou acento.

## Respostas às Dúvidas da Prévia
1. VS Code: configuração `editor` opcional (argv, sem shell) → `Code.exe` resolvido no Windows → `open -a` no macOS → `code` no Linux → 422 `tool_unavailable`. Nunca `.cmd` via shell.
2. Metadados da Dropzone num arquivo por projeto (`<slug>.meta.json`), com `sha256` e indicador `stale`; revisão explícita da D-053.
3. Mutações em fila (mutex em memória por projeto + lock de arquivo assíncrono, ~5 s e depois 409 `locked`); a ingestão mantém o 409 `busy` imediato.
4. Mostrar o status real; caminhos com aparência de segredo levam `secret_like` e aviso, sem serem escondidos.
5. Menu "⋯" no cabeçalho do projeto para pasta e VS Code; status do git a partir do indicador existente; "Mostrar na pasta" junto ao aviso da Dropzone; remover e limpar no Picker.

## Decisões Travadas
- D-089: Toda escrita em `~/.ai-hub/projects.json` (register, touch, unregister, prune) ocorre sob o lock global `~/.ai-hub/.registry.lock`: assíncrono no servidor, síncrono na CLI.
- D-090: `prune` remove só entradas cuja pasta não tem `.ai-pipeline/project.json` (`project.json` inválido não conta). Sempre mostra a lista antes de aplicar: `aihub projects prune` apenas lista e `--yes` aplica; no Picker, a confirmação nomeia as entradas afetadas.
- D-091: Remover projeto do registro não apaga o arquivo da Dropzone; `aihub open` ou "Abrir pasta" no projeto o registram novamente.
- D-092: Metadados da Dropzone em `~/.ai-hub/dropzone/<slug>.meta.json` (um arquivo por projeto, fora do repositório; revisa a D-053), gravados depois do `.md`: `project_path`, `task`, `stage`, `profile`, `excluded_count`, `include_diff`, `saved_at`, `bytes`, `sha256`.
- D-093: `GET /dropzone` cruza meta e disco: sem `.md` → `exists: false`; `sha256` divergente → `modified_externally: true` sem metadados de tarefa ou etapa; `task`/`stage` diferentes dos atuais ou `project_path` diferente → `stale: true`. A UI não oferece arquivo defasado como anexo da etapa atual sem aviso.
- D-094: A ingestão é separada em `ingestCore` (sem lock), `ingestHandoff` (lock síncrono, CLI) e a rota do servidor (`withLockAsync`). Nenhuma função chamada sob lock adquire o mesmo lock de novo.
- D-095: `withLockAsync` usa primeiro uma fila em memória por projeto e depois o arquivo `.lock` com espera assíncrona (expiração de órfão em 30 s, liberação em `finally`); espera até ~5 s e depois responde 409 `locked`. A ingestão mantém o 409 `busy` imediato.
- D-096: `GET /api/projects/:slug/git` usa `git status --porcelain=v1 -z -b` via `execFile` assíncrono com timeout. Devolve `branch`, `upstream`, `ahead`, `behind`, `total`, `changes` (até 100: `code`, `path`, `orig_path`, `secret_like`) e `truncated`. `buildWorkspace.git.changed_files` passa a ser a contagem total.
- D-097: Caminhos com aparência de segredo (`isSecretPath`) aparecem no status do git com `secret_like: true` e aviso de que não estão ignorados; nunca são ocultados.
- D-098: `open-in` sempre sem shell. No Windows, o código de saída do `explorer.exe` é ignorado e `/select,` usa `windowsVerbatimArguments` com aspas manuais. Alvo `dropzone` sem arquivo abre a pasta `dropzone/`.
- D-099: Ordem de resolução do editor: `editor` em `~/.ai-hub/settings.json` (lista de argumentos) → Windows: `Code.exe` em `%LOCALAPPDATA%\Programs\Microsoft VS Code\`, `%ProgramFiles%\Microsoft VS Code\` ou acima do `bin\code.cmd` do `where code` → macOS: `open -a "Visual Studio Code"` → Linux: `code` → 422 `tool_unavailable` com dica de configuração.
- D-100: UI: menu "⋯" no cabeçalho do projeto com "Abrir pasta" e "Abrir no VS Code"; detalhes do git a partir do indicador existente; "Mostrar na pasta" junto ao aviso da Dropzone; no Picker, "Remover da lista" no menu de cada linha e "Limpar indisponíveis" só quando houver entradas órfãs.
- D-101: A ajuda da CLI lista `task new|list|switch|close|reopen` e `projects list|remove <slug>|prune [--yes]`.

## Fluxograma
```mermaid
flowchart TD
  subgraph LOCK["Escrita no servidor"]
    L1["Requisição de mutação"] --> L2["Fila em memória do projeto"]
    L2 --> L3{"Arquivo .lock livre<br/>em até 5 s?"}
    L3 -->|não| L4["409 locked"]
    L3 -->|sim| L5["Função do core sem lock<br/>(ingestCore, savePipeline…)"]
    L5 --> L6["Libera em finally"]
  end
  subgraph DZ["Dropzone após F5"]
    D1["GET /dropzone"] --> D2{"slug.md existe?"}
    D2 -->|não| D3["exists: false"]
    D2 -->|sim| D4{"sha256 = meta?"}
    D4 -->|não| D5["modified_externally<br/>sem tarefa ou etapa"]
    D4 -->|sim| D6{"tarefa, etapa e<br/>caminho = atuais?"}
    D6 -->|não| D7["stale: aviso antes de anexar"]
    D6 -->|sim| D8["Indicador válido<br/>+ Mostrar na pasta"]
  end
  subgraph REG["Registro de projetos"]
    R1["Limpar indisponíveis"] --> R2["Lista entradas sem project.json"]
    R2 --> R3{"Usuário confirma?"}
    R3 -->|sim| R4["Remove sob .registry.lock<br/>nada é apagado no disco"]
    R3 -->|não| R5["Nada muda"]
  end
  subgraph OPEN["Atalhos locais"]
    O1["Menu ⋯ → VS Code"] --> O2{"Editor resolvido?"}
    O2 -->|"settings · Code.exe · open -a · code"| O3["spawn sem shell, detached"]
    O2 -->|nenhum| O4["422 tool_unavailable + dica"]
    O5["Abrir pasta / Mostrar na pasta"] --> O6["explorer, open ou xdg-open<br/>código de saída ignorado no Windows"]
  end
```

## Pontos de Atenção
- A D-088 cobre só o `Atomics.wait`. O `buildWorkspace` ainda roda vários `execFileSync('git')` por chamada e o `walk` do packer é síncrono, o que pode travar o event loop por centenas de ms no Windows. Candidato a uma tarefa futura (git assíncrono com cache curto).
- A fila em memória só serializa dentro do processo do servidor; a coordenação com a CLI continua dependendo do arquivo `.lock`.
- Projetos em disco removível ou rede aparecem como indisponíveis quando desconectados; a lista prévia do `prune` é a proteção, sem heurística adicional.
- Validar em Windows real: `Code.exe` aceitando pasta como argumento, `explorer /select,` com espaços e acentos, e nenhuma janela de console ao abrir a partir do Hub em segundo plano.
- Ordem sugerida de implementação: (1) `ingestCore` + `withLockAsync` + lock do registro; (2) rota de git + correção da contagem; (3) metadados da Dropzone; (4) `projects remove/prune`; (5) `open-in` e resolução do editor.
<!-- HANDOFF:END -->
