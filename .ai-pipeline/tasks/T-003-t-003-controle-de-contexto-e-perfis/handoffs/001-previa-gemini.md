<!-- HANDOFF:START -->
---
project: ai-handoff-hub
task: T-003
stage: previa
from: gemini
pipeline_version: 1
---
# HANDOFF: Controle de Contexto, Perfis e Templates (T-003)

## Objetivo
Dar controle fino sobre o que entra em cada pacote antes de plugar o AI Handoff Hub em projetos de diferentes stacks (Web/React/TS, Unity/C#, Node, etc.): permitir criar/editar perfis de contexto após a inicialização com presets por stack, inspecionar e filtrar pontualmente os arquivos pesados do pacote (Raio-X) e editar os templates de prompt das etapas direto pelo Hub e pela CLI, preservando D-001 a D-054.

## Proposta

### 1. Editor de Perfis de Contexto + Presets de Stack (`src/core/profiles.js`)
- **Problema atual:** `DEFAULT_PROFILES` em `src/core/scaffold.js` é fixo no layout deste repositório (`src/**`, `web/**`) e `project.profiles` só pode ser definido no passo 3 do Wizard, sem edição posterior via UI ou CLI.
- **Presets de stack embutidos:** Criar catálogo de presets de perfis (ex.: `templates/profiles/*.json` ou módulo `src/core/profiles.js`) cobrindo:
  - `web-ts` (React/Vite/Next/TypeScript: `src/**`, `app/**`, `package.json`, excluindo `dist/**`, `build/**`, `.next/**`, `coverage/**`, lockfiles e testes).
  - `unity-csharp` (`Assets/Scripts/**`, `Assets/**/Scripts/**`, `Packages/manifest.json`, excluindo `Library/**`, `Temp/**`, `Obj/**`, `Builds/**`, `Logs/**`, `*.meta`, assets binários).
  - `node-backend` (`src/**`, `bin/**`, `schemas/**`, `package.json`, `README.md`, excluindo testes e `dist/**`).
  - `generico` (`default` + `full` mínimos).
- **Otimização crítica no `walk()` de `src/core/packer.js`:** Hoje `walk()` só pula `node_modules`, `.git` e `.ai-pipeline` antes de descer nas pastas. Em projetos Unity (`Library/`, `Temp/`) ou builds grandes (`dist/`, `.next/`, `target/`), percorrer diretórios ignorados trava o empacotamento. O `walk()` deve podar diretórios pesados conhecidos ou diretórios explicitamente excluídos pelo perfil (`dir/**`) antes de recursar, mantendo D-010 intacta (segredos sempre bloqueados, não removíveis pelo usuário).
- **Persistência e integridade referencial:**
  - `PUT /api/projects/:slug/profiles` (sob `.lock`) + `aihub profiles list|show|edit|apply-stack <preset>` para editar `project.profiles` em `project.json` validado pelo schema.
  - **Regra de remoção/renomeação de perfil:** Não permitir remover um perfil que ainda esteja referenciado por alguma etapa da `pipeline.json` atual (ou exigir substituição explícita), e avisar se alguma tarefa aberta usa esse perfil no `pipeline.snapshot.json`.
  - No Wizard (Passo 3) e `aihub init --stack <preset>`, permitir escolher um preset de stack como ponto de partida editável.

### 2. Raio-X do Pacote e Exclusão Pontual (`packer.js` + `/pack` + `/dropzone`)
- **Base já existente:** `buildPack()` e `POST /api/projects/:slug/pack` já devolvem `files: [{ path, tokens }]` e `redactions`.
- **Detalhamento de tokens (breakdown):** Estender o retorno de `buildPack` com `breakdown: { state, decisions, last_handoff, diff, files, template }` (em tokens estimados) e `files` ordenado do maior para o menor consumo de tokens (ou com flag de ordenação), permitindo identificar rapidamente se o peso vem de um arquivo específico, do `git diff` ou do `last_handoff`.
- **Exclusão pontual efêmera (sem alterar `project.json`):**
  - `buildPack(root, { profile, attachment, excludeFiles, includeDiff })` aceita uma lista efêmera de caminhos relativos (`exclude_files` no body de `POST /pack` e `POST /dropzone`, e `--exclude-file` na CLI) e opcionalmente omitir o `diff` naquele pacote.
  - A exclusão pontual vale **apenas para a montagem atual na sessão** (recalcula tokens e texto do pacote/Dropzone), sem sujar `project.json`. Se o usuário quiser tornar permanente, o Hub oferece o atalho de editar o perfil.
  - Respeitar D-028: qualquer mudança de exclusão pontual invalida o snapshot copiado anterior e recalcula antes de habilitar o CTA de cópia.

### 3. Editor de Templates de Etapa (`.ai-pipeline/templates/<stage-id>.md`)
- **Problema atual:** Os prompts das etapas são gerados no scaffold (`templates/stages/*.md`) e o watcher já classifica mudanças em `templates/` como `'templates'`, mas o usuário precisa abrir os arquivos `.md` manualmente no editor para ajustar instruções ou variáveis.
- **API e CLI:**
  - `GET /api/projects/:slug/templates` (lista templates da pipeline atual) e `GET/PUT /api/projects/:slug/templates/:stageId` (lê/salva sob `.lock`) + `POST /api/projects/:slug/templates/:stageId/reset` (restaura o template embutido padrão).
  - CLI equivalente: `aihub template show <stageId>`, `aihub template edit <stageId>`, `aihub template reset <stageId>`.
- **Segurança e validação:**
  - Resolver o caminho sempre a partir do `stage.template` da pipeline validando que o destino resolvido permanece estritamente dentro de `.ai-pipeline/templates/` (bloquear path traversal).
  - Retornar avisos não bloqueantes se o template salvo omitir variáveis essenciais (ex.: `{{state}}`, `{{required_sections}}`) ou usar variáveis desconhecidas `{{foo}}`, e exibir a lista de variáveis suportadas como referência rápida na edição.

## Dúvidas
1. **Poda de diretórios no `walk()`:** Além dos diretórios excluídos pelo perfil (`exclude`), devemos manter uma lista base de diretórios pesados ignorados por padrão (ex.: `Library`, `Temp`, `dist`, `.next`, `build`, `target`) ou delegar 100% disso aos presets de stack para não surpreender projetos que queiram inspecionar algum arquivo em `build/`?
2. **Escopo do `exclude_files` na Dropzone e na troca de etapa:** Se o usuário desmarcar 3 arquivos no Raio-X e clicar em **Salvar na Dropzone**, o `POST /dropzone` deve receber os mesmos `exclude_files` (e `include_diff`), mas ao avançar de etapa ou trocar de tarefa essa seleção efêmera deve ser sempre zerada?
3. **Renomear perfil referenciado na pipeline:** No editor de perfis, vale suportar renomeação atômica (atualizando `context_profile` na `pipeline.json` atual e incrementando versão conforme D-011) ou manter perfis com chave imutável após criação (permitindo criar/duplicar/editar/remover se não usado) para evitar complexidade e efeitos colaterais em `CONTRACT.md`?
4. **Onde encaixar os editores na UI (respeitando D-026/D-027 em 360–480px):** O Editor de Perfis e o Editor de Templates devem viver como abas/seções dentro do drawer de configuração da Pipeline (ou drawers dedicados acessíveis do Workspace/Pipeline) e o Raio-X como um drawer/expansível direto a partir da barra de tokens no card principal?
5. **Template de etapa quando `pipeline.json` cria uma etapa nova:** Hoje, ao adicionar uma etapa no `PipelineEditor`, o arquivo `templates/<novo-id>.md` não é criado automaticamente no disco (cai no `FALLBACK_TEMPLATE` do `packer.js`). Devemos criar o arquivo a partir de `generico.md` ao salvar a pipeline ou sob demanda ao abrir o editor de templates?

## Decisões Travadas
- D-055: Exclusões de segredos (D-010) são inegociáveis e sempre aplicadas pelo `packer.js`, mesmo quando o usuário edita perfis de contexto ou usa presets de stack.
- D-056: Exclusões pontuais feitas no Raio-X do pacote (`exclude_files` e toggle de `diff`) são efêmeras por montagem/sessão e nunca alteram `project.json` implicitamente.
- D-057: Leitura e gravação de templates de etapa via API/CLI devem validar que o caminho resolvido permanece estritamente dentro de `.ai-pipeline/templates/`, bloqueando path traversal.
<!-- HANDOFF:END -->
