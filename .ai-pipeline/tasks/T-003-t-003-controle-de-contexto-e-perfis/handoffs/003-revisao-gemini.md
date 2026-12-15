<!-- HANDOFF:START -->
---
project: ai-handoff-hub
task: T-003
stage: revisao
from: gemini
pipeline_version: 1
---
# HANDOFF: Revisão — Controle de Contexto, Perfis e Templates (T-003)

## Aprovado
- **D-058** (poda do `walk()` pelas bases estáticas de `include` via `picomatch.scan`): aprovado com ajuste para presets sem chaves.
- **D-059** (lista padrão de pastas pesadas case-insensitive + `include` explícito vence + D-010/D-055 fixos): aprovado com inclusão de `Builds` na lista padrão.
- **D-060** (poda por `exclude` apenas em padrões terminados em `/**`): aprovado sem ressalvas.
- **D-061** (presets de stack sempre definindo `default`, `frontend` e `full`; `apply-stack` com mesclagem e `--replace`/confirmação em conflito): aprovado sem ressalvas.
- **D-062** (chaves de perfil imutáveis; remoção bloqueada com 409 se referenciada na `pipeline.json` ou em `pipeline.snapshot.json` de tarefa aberta): aprovado sem ressalvas.
- **D-063** (perfis e templates vivos; aviso de tarefas abertas afetadas antes de salvar): aprovado sem ressalvas.
- **D-064** (`workingDiff` excluindo `.ai-pipeline/` via pathspec): aprovado sem ressalvas.
- **D-065** (`breakdown` em tokens + `omitted` com motivo `'size'|'binary'`; API ordenada por caminho e UI por tokens): aprovado com ajuste de piso zero em `template`.
- **D-066** (CLI `--exclude-file`, `--no-diff`, `--xray` e aviso para caminhos desconhecidos): aprovado com ajuste de normalização de separadores no Windows.
- **D-067** (validação do caminho de template no `packer.js`, `scaffold.js` e schema `^templates/[a-z0-9][a-z0-9-]*\.md$`): aprovado sem ressalvas — prioridade #1 na implementação.
- **D-068** (salvar a pipeline cria templates ausentes sob `.lock`, sem sobrescrever existentes): aprovado sem ressalvas.
- **D-069** (`PUT /templates/:stageId` com `base_sha256` + 409 em conflito + avisos não bloqueantes de variáveis): aprovado com extensão do `base_sha256` para o `reset`.
- **D-070** (nota de anexo da Dropzone inserida no topo do prompt independente do template): aprovado sem ressalvas.
- **D-071** (Raio-X expansível na barra de tokens; Perfis e Templates como abas do painel da Pipeline; "Tornar permanente" abre a aba Perfis): aprovado sem ressalvas.

## Ajustes
- **D-058 / D-059 (presets e pasta `Builds`):** Os presets embutidos nunca devem usar chaves `{a,b}/**` no `include` (usar entradas separadas no array para garantir bases estáticas no `picomatch.scan`). Incluir `Builds` (plural, padrão Unity) na lista padrão de pastas pesadas da D-059.
- **D-065 (arredondamento do `breakdown`):** Calcular `breakdown.template` como `Math.max(0, total - (state + decisions + last_handoff + diff + files))`, garantindo que arredondamentos de `Math.ceil(len / 4)` por seção nunca produzam valor negativo.
- **D-066 (normalização de `exclude_files`):** Normalizar os caminhos recebidos em `exclude_files` (converter `\` para `/` e remover `./` inicial) tanto na CLI quanto na API antes de comparar com os arquivos coletados, evitando falsos avisos de arquivo desconhecido no Windows.
- **D-069 (proteção de concorrência no `reset`):** `POST /api/projects/:slug/templates/:stageId/reset` também deve aceitar/validar `base_sha256` (retornando 409 com o conteúdo atual em caso de divergência no disco), impedindo que uma aba desatualizada sobrescreva uma edição feita no editor local.
- **Cosmético em `createTask`:** Remover automaticamente prefixo redundante `^T-\d{3,}\s*[-—:]\s*` do título ao criar tarefa (ex.: evitar `T-003 — T-003 — ...`); se o título ficar vazio após a limpeza, recusar com erro de título obrigatório.

## Respostas aos Pontos de Atenção
1. **`picomatch.scan` com chaves `{src,app}/**`:** Resolvido mantendo os presets embutidos sem chaves; para perfis customizados do usuário que usem chaves, o fallback para walk completo (ainda protegido pela lista de pastas pesadas D-059 e `exclude /**` D-060) é seguro e evita implementar parser de brace expansion.
2. **Pastas pesadas case-insensitive no Linux (`Build`):** Mantida a regra de D-059 ("include explícito vence") como válvula de escape limpa.
3. **Semântica vivo vs. snapshot:** Obrigatório destacar na UI (nas abas Perfis e Templates, antes de salvar) que a alteração vale imediatamente para as tarefas abertas listadas, e registrar a diferença no README.
4. **Prioridade de implementação:** Ordem sugerida em 4 blocos aprovada integralmente: (1) validação de template + diff sem `.ai-pipeline/` + poda do `walk()`; (2) `breakdown`/`omitted` e flags da CLI; (3) Raio-X na UI; (4) editores de Perfis e Templates + limpeza de título em `createTask`.
5. **`workingDiff` no Windows:** Passar `['diff', 'HEAD', '--', '.', ':(exclude).ai-pipeline']` diretamente no array de argumentos do `execFileSync` (sem shell), evitando problemas de aspas no PowerShell/cmd.

## Decisões Travadas
- D-072: `breakdown.template` é calculado com piso zero (`Math.max(0, ...)`) e `exclude_files` tem separadores normalizados (`\` → `/`, sem `./` inicial) antes da comparação na CLI e na API.
- D-073: `POST /api/projects/:slug/templates/:stageId/reset` valida `base_sha256` contra o disco (409 com conteúdo atual em conflito), alinhado à proteção otimista de `PUT /templates/:stageId` (D-069).
- D-074: `createTask` remove automaticamente prefixo redundante de ID (`^T-\d{3,}\s*[-—:]\s*`) do título informado, preservando a validação de título obrigatório após a limpeza.

## Requisitos para a Etapa de UI/UX (ChatGPT)
- **Raio-X expansível no Workspace (360–480px prioritário):**
  - Expansível a partir da barra de tokens no card principal sem abrir modal nem quebrar a hierarquia do CTA dominante (D-027, D-071).
  - Mostrar `breakdown` por bloco (`state`, `decisions`, `last_handoff`, `diff`, `files`, `template`), lista de arquivos ordenada por maior consumo de tokens com checkbox para exclusão pontual (`exclude_files`), toggle de `diff`, lista colapsável de arquivos omitidos (`size`/`binary`) e link discreto **"Tornar permanente"** que abre a aba Perfis já focada no perfil atual.
  - Respeitar D-028 e D-050: alterar checkboxes/diff invalida o snapshot do pacote e recalcula antes de reabilitar **Copiar pacote** ou **Salvar na Dropzone** (e envia os mesmos filtros para `/dropzone`); troca de tarefa/etapa/perfil ou ingest aceito zera os filtros efêmeros.
- **Painel de Configuração da Pipeline com 3 abas (`Pipeline` | `Perfis` | `Templates`):**
  - Reaproveitar o mesmo drawer (até 640px em desktop, 100% em viewport estreito) com proteção contra perda de rascunho não salvo ao trocar de aba ou fechar.
  - **Aba Perfis:** criar, duplicar, editar (`include`, `exclude`, `diff`), aplicar preset de stack (`web-ts`, `unity-csharp`, `node-backend`, `generico`) com confirmação explícita em caso de conflito (D-061), remover (bloqueado/explicado se referenciado em pipeline ou snapshot aberto, D-062), e aviso pré-salvamento listando tarefas abertas que usam o perfil (D-063) + nota fixa de que segredos (D-010/D-055) são sempre excluídos.
  - **Aba Templates:** seletor de etapa, editor de texto monoespaçado do `.md`, referência clicável/visível das variáveis suportadas, avisos não bloqueantes retornados ao salvar (variáveis desconhecidas ou ausência de `{{state}}`/`{{required_sections}}`), botão **Restaurar padrão** com confirmação, e fluxo de recuperação claro para conflito `409` (`base_sha256` divergente do disco, D-069).
- **Wizard (Passo 3):** Permitir selecionar um preset de stack como ponto de partida editável para os perfis iniciais.

## Riscos Remanescentes
- **Latência ao alternar checkboxes no Raio-X:** Recalcular `POST /pack` a cada clique pode causar piscadas ou respostas fora de ordem em repositórios grandes; a UI deve aplicar debounce curto ou fila com descarte de respostas obsoletas (D-029) enquanto bloqueia o CTA de cópia até a resposta mais recente chegar.
- **Conflito de `Ctrl+V` global nas novas abas/campos:** Garantir que D-042 cubra também o textarea do editor de templates e os inputs de globs da aba Perfis.
<!-- HANDOFF:END -->
