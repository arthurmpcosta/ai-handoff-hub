<!-- HANDOFF:START -->
---
project: ai-handoff-hub
task: T-003
stage: analise
from: claude-web
pipeline_version: 1
---
# HANDOFF: Análise de T-003 — poda do walk, Raio-X, perfis e templates

## Resumo
As três frentes da Prévia são aprovadas com correções vindas do código: (a) a poda que importa é pelas bases do `include`, não só pelo `exclude`; (b) o `packer.js` hoje lê `stage.template` sem validar o caminho, o que permite incluir arquivos fora de `templates/` sem passar pelo filtro de segredos; (c) remover perfil referenciado por snapshot aberto quebra o pack dessa tarefa, então precisa ser bloqueado; (d) presets de stack precisam manter as chaves `default/frontend/full` para a pipeline padrão continuar válida; (e) o diff duplica `.ai-pipeline/` dentro do pacote.

## Respostas às Dúvidas da Prévia
1. Poda em camadas: bases estáticas do `include` + lista padrão de pastas pesadas (sem diferenciar maiúsculas), ignorada quando um `include` aponta explicitamente para dentro dela. Exclusões de segredos (D-010/D-055) continuam fixas.
2. `/pack` e `/dropzone` recebem os mesmos `exclude_files` e `include_diff`. A seleção zera ao trocar tarefa, etapa ou perfil e após ingest aceito; não é persistida.
3. Chaves de perfil imutáveis; sem renomear (duplicar + reapontar etapas + remover).
4. Raio-X expansível a partir da barra de tokens; Perfis e Templates como abas do painel de configuração da Pipeline.
5. Templates ausentes são criados ao salvar a pipeline, sem sobrescrever existentes.

## Decisões Travadas
- D-058: O `walk()` só desce em pastas que estejam no caminho das bases estáticas dos padrões `include` (via `picomatch.scan`). Se algum `include` não tiver base (ex.: `**`), percorre a árvore toda, sujeito às demais podas.
- D-059: Lista padrão de pastas pesadas podadas no `walk()`, comparadas sem diferenciar maiúsculas (dist, build, out, .next, .nuxt, coverage, target, Library, Temp, Obj, Logs, .venv, __pycache__, .gradle, .vs). Uma pasta da lista é percorrida quando a base de algum `include` aponta para dentro dela. Exclusões de segredos (D-010/D-055) permanecem fixas.
- D-060: Poda por `exclude` só para padrões terminados em `/**`, testando o prefixo contra o caminho da pasta; os demais padrões continuam filtrando arquivo a arquivo.
- D-061: Presets de stack sempre definem as chaves `default`, `frontend` e `full` com conteúdo adequado à stack. `aihub profiles apply-stack` mescla por nome; conflito exige `--replace` (CLI) ou confirmação explícita (Hub).
- D-062: Chaves de perfil são imutáveis (sem renomear). Remover perfil é recusado com 409 quando referenciado pela `pipeline.json` atual ou pelo `pipeline.snapshot.json` de qualquer tarefa aberta.
- D-063: Perfis e templates são vivos (não entram no snapshot); editar o conteúdo afeta tarefas abertas, e o Hub mostra quais tarefas usam o perfil ou template antes de salvar.
- D-064: `workingDiff` exclui `.ai-pipeline/` via pathspec, porque STATE, DECISIONS e o último handoff já entram no pacote pelas seções próprias.
- D-065: `buildPack` devolve `breakdown` em tokens (state, decisions, last_handoff, diff, files, template = restante) e `omitted: [{ path, reason: 'size'|'binary' }]`. A API mantém `files` em ordem de caminho; a UI ordena por tokens.
- D-066: CLI do Raio-X: `aihub pack --exclude-file <caminho>` (repetível), `--no-diff` e `--xray`, que imprime breakdown, maiores arquivos e omitidos sem copiar nem salvar. `exclude_files` desconhecidos são ignorados com aviso.
- D-067: Validação do caminho de template (dentro de `.ai-pipeline/templates/`, D-057) também no `packer.js` e no `scaffold.js`; o schema da pipeline restringe `template` a `^templates/[a-z0-9][a-z0-9-]*\.md$`.
- D-068: Salvar a pipeline (Hub e `aihub pipeline edit`) cria, sob `.lock`, os templates ausentes a partir de `templates/stages/<id>.md` ou `generico.md`, sem sobrescrever existentes.
- D-069: `PUT /api/projects/:slug/templates/:stageId` exige `base_sha256` da versão lida; divergência no disco retorna 409 com o conteúdo atual. Avisos não bloqueantes para variáveis desconhecidas e para ausência de `{{required_sections}}` ou `{{state}}`.
- D-070: A nota de anexo da Dropzone é inserida pelo packer no topo do prompt, independente do template, em vez de depender de `{{state}}`.
- D-071: Na UI, o Raio-X é área expansível a partir da barra de tokens do card principal; Perfis e Templates são abas do painel de configuração da Pipeline; "Tornar permanente" no Raio-X abre a aba Perfis no perfil em uso.

## Fluxograma
```mermaid
flowchart TD
  subgraph PACK["Montagem do pacote (Hub e CLI)"]
    P1["Perfil da etapa ou escolhido"] --> P2["walk podado<br/>bases do include · lista padrão · exclude dir/**"]
    P2 --> P3["Filtro de segredos (D-055)<br/>tamanho/binário → omitidos com motivo"]
    P3 --> P4["Diff sem .ai-pipeline/"]
    P4 --> P5["Template com caminho validado<br/>+ nota de anexo se Dropzone"]
    P5 --> P6["Pacote + breakdown + omitidos"]
  end
  subgraph XRAY["Raio-X (efêmero)"]
    X1["Barra de tokens → expandir Raio-X"] --> X2["Desmarcar arquivos · desligar diff"]
    X2 --> X3["Recalcula com os mesmos parâmetros"] --> X4{"Acima do limite?"}
    X4 -->|não| X5["Copiar pacote (gesto do usuário)"]
    X4 -->|sim| X6["Salvar na Dropzone<br/>mesmos exclude_files e include_diff"]
    X7["Troca de tarefa, etapa ou perfil<br/>ou ingest aceito"] --> X8["Zera a seleção"]
  end
  subgraph CFG["Painel de configuração"]
    E1["Aba Perfis"] --> E2{"Remover perfil?"}
    E2 -->|"referenciado na pipeline<br/>ou em snapshot aberto"| E3["409 bloqueado"]
    E2 -->|livre| E4["Grava project.json sob .lock"]
    T1["Aba Templates"] --> T2{"base_sha256 confere?"}
    T2 -->|não| T3["409: recarregar do disco"]
    T2 -->|sim| T4["Grava + avisos de variáveis"]
    PL["Aba Pipeline: salvar"] --> PL2["Cria templates ausentes"]
  end
  P6 --> X1
  X2 -.->|"Tornar permanente"| E1
```

## Pontos de Atenção
- `picomatch.scan` devolve base vazia para padrões com chaves ou alternância no primeiro segmento (ex.: `{src,app}/**`); nesse caso o walk volta a percorrer tudo. Avaliar expandir chaves antes de extrair bases.
- A comparação sem diferenciar maiúsculas da lista padrão é necessária no Windows, mas pode podar por engano uma pasta legítima chamada `Build` em Linux; a regra "include explícito vence" é a válvula.
- A semântica "perfis e templates vivos, pipeline com snapshot" precisa estar visível na UI e no README para não surpreender quem edita com tarefa aberta.
- O caminho de template sem validação no `packer.js` já existe no código atual; tratar como correção prioritária dentro de T-003, mesmo antes dos editores.
- Escopo grande. Ordem sugerida de implementação: (1) segurança do template + diff sem `.ai-pipeline/` + poda do walk; (2) breakdown/omitidos e flags da CLI; (3) Raio-X na UI; (4) editores de Perfis e Templates.
- Cosmético: o título da tarefa ficou "T-003 — T-003 — Controle de Contexto e Perfis". Avaliar se `createTask` deve remover um prefixo `T-NNN —` redundante do título.
<!-- HANDOFF:END -->
