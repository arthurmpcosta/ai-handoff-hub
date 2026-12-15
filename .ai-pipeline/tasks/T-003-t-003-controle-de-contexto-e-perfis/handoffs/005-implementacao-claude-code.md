<!-- HANDOFF:START -->
---
project: ai-handoff-hub
task: T-003
stage: implementacao
from: claude-code
pipeline_version: 1
---
# HANDOFF: Implementação T-003 — Controle de Contexto e Perfis

## Arquivos Alvo

Core (novos): `src/core/templates.js`, `src/core/profiles.js`, `src/core/context-usage.js`. Core (alterados): `src/core/packer.js` (poda da varredura, `breakdown`, `omitted`, `excludeFiles`, `includeDiff`, `normalizePattern`), `src/core/git.js` (diff sem `.ai-pipeline`), `src/core/dropzone.js`, `src/core/pipeline.js`, `src/core/task.js`, `src/core/scaffold.js`.
Servidor: `src/server/routes/context.js` (novo), `src/server/routes/pack.js`, `src/server/http.js`, `src/server/index.js`. CLI: `src/cli/commands/profiles.js` e `template.js` (novos), `pack.js`, `init.js`, `src/cli/index.js`. Schemas: `schemas/pipeline.schema.json`, `schemas/project.schema.json`.
Frontend (novos): `features/workspace/{PackXRay,PackBreakdown,PackFileList,OmittedFileList,packFilters}.ts(x)`, `features/pipeline/{ConfigDrawer,PipelineTab (ex-PipelineEditor, via git mv),ProfileEditor,ProfilePatternList,StackPresetPicker,TemplateEditor,TemplateVariables,TemplateConflict,LiveImpactNotice,configShell}`, `components/ui/UnsavedDialog.tsx`. Alterados: `Workspace.tsx`, `ReadyCard.tsx`, `ActionCard.tsx`, `machine.ts`, `hooks/useWorkspaceState.ts`, `ProjectWizard.tsx`, `api/{client,types}.ts`.
Testes novos: `test/t003.context.test.js`, `test/t003.config.test.js`, `web/src/features/workspace/packxray.test.tsx`, `web/src/features/pipeline/config.test.tsx`, `web/src/features/projects/wizard.stack.test.tsx`; `pipeline.test.tsx` adaptado ao ConfigDrawer. Docs: `README.md`. Config viva do repo: `.ai-pipeline/project.json` (perfil `frontend`).

## Instruções

Implementado conforme D-055..D-081, na ordem aprovada em 003-revisao-gemini:
1. **Segurança de template + diff + varredura (D-055, D-057/D-067, D-058..D-060, D-064):** caminho de template confinado a `templates/<slug>.md` (packer, scaffold, schema); `workingDiff` com pathspec `:(exclude).ai-pipeline`; `walk()` podado pelas bases estáticas dos `include` (`picomatch.scan`), lista de pastas pesadas case-insensitive (inclui `Builds`), `include` explícito para dentro dela vence, poda por `exclude` só em padrões terminados em `/**`; segredos sempre excluídos.
2. **breakdown/omitted/flags (D-065, D-066, D-070, D-072, D-076):** `breakdown` com 6 blocos (piso 0 em `template`), `omitted` com `size|binary`, `exclude_files` normalizado (`\`→`/`, sem `./`), `include_diff:false` (só desliga), `unknown_excludes`, nota de anexo da Dropzone no topo independente do template; CLI `pack --xray`, `--exclude-file` (repetível), `--no-diff`; pacote e Dropzone usam exatamente os mesmos filtros.
3. **Raio-X (D-056, D-071, D-075, D-076, D-078):** seção expansível inline sob a barra de tokens (recolhida por padrão), composição, lista com busca/paginação (8 + 20), filtro Todos/Incluídos/Excluídos, checkbox por arquivo, omitidos, switch do diff, "Restaurar padrão" e "Tornar permanente" (proposta de rascunho com padrão literal escapado; nunca salva sozinha). Filtros são estado de UI efêmero (reset ao mudar projeto/tarefa/etapa/perfil e após ingestão); mudar filtro invalida o pacote na hora (CTA "Preparando pacote…"), debounce 200 ms, revisão monotônica e descarte de respostas antigas; nada escreve no clipboard fora de gesto explícito (D-025/D-028).
4. **Perfis, Templates, presets, Wizard (D-061..D-063, D-068, D-069, D-073, D-074, D-077, D-079, D-080):** painel "Configuração do projeto" com abas Pipeline | Perfis | Templates (tablist com setas/Home/End, uma aba montada, rodapé único, proteção de rascunho na troca de aba e no fechar, nada fecha durante salvamento); editor de perfis (criar/duplicar/chave imutável/remoção bloqueada com motivo/erros 422 inline/409 `profiles_changed`); editor de templates (variáveis no cursor, avisos não bloqueantes, "Salvo com avisos", restaurar padrão com confirmação, conflito 409 sem retry automático, resposta perdida reconciliada); presets de stack (`web-ts`, `unity-csharp`, `node-backend`, `generico`; sempre `default/frontend/full`; `apply-stack` com `--replace`); Wizard passo 3 com seletor de preset que altera só o rascunho (confirma antes de substituir perfis já editados) e `ProfilePatternList`; `createTask` remove prefixo `T-NNN —` do título; salvar a pipeline cria templates ausentes.
5. **Perfil do próprio repositório (config viva, via `replaceProfiles` do core):** `frontend` agora tem `exclude: ["**/package-lock.json","web/dist/**","**/*.test.*"]`. `default` e `full` inalterados.

## Critérios de Validação

Resultados reais (Windows 11, Node 26 local; projeto exige ≥22):
- `npm test` (raiz): 119 testes, 119 passam, 0 falham (inclui 36 novos em `t003.context` e `t003.config`).
- `npm run test:web` (Vitest): 14 arquivos, 132 testes, todos passam (eram 11/112; +20 novos).
- `cd web && npx tsc --noEmit`: sem erros. `npm run build:web`: sucesso (apenas o aviso padrão de chunk > 500 kB).
- Chromium real (playwright-core, projeto descartável `audit`, `AIHUB_HOME` isolado, porta 4398, encerrado por PID): 12/12 verificações — claro e escuro em 360/400/480/768/1440 px: Raio-X com 6 blocos, omitidos (binário e tamanho) listados, exclusão de arquivo recalculando, caminho longo quebrando, drawer com 3 abas sem overflow horizontal (página e diálogo), navegação por setas com proteção de rascunho, sem erro de JS; regressão do stepper (sem `break-all`); Ctrl+V cola no textarea de template (D-042). O Hub real do usuário (porta 4317) não foi tocado.
- Medição do pacote (`measure.mjs` / `aihub pack --xray`, contexto da T-003 etapa implementacao):

| Cenário (perfil frontend, contexto atual) | Tokens | Arquivos |
|---|---|---|
| Perfil original do repo, núcleo novo (efeito A já aplicado) | 186.659 | 92 |
| + perfil ajustado (exclui lockfile, dist, testes) — efeito C | 121.304 | 77 |
| + Raio-X/CLI: `--no-diff` e `--exclude-file web/scripts/browser-audit.mjs` — efeito D | 96.236 | 76 |

Atribuição: **A** (poda do núcleo) removeu `web/dist` (no contexto de 15/12 baseline: 144.076 → 141.677 tokens, só A+B); **B** (diff sem `.ai-pipeline`) ≈ 9,5 mil caracteres (~2,4 mil tokens) do diff atual; **C** (perfil) ≈ −65,3 mil tokens, dos quais `web/package-lock.json` = 36.554; **D** (Raio-X) −25,1 mil neste exemplo (diff 21.388 + arquivo 3.669); **E** (mudança natural de contexto) é grande: o código novo da própria T-003 inflou arquivos, diff e último handoff, então comparar totais absolutos entre dias engana — por isso as linhas acima comparam no MESMO contexto.

Verificações manuais pendentes (não executadas): Dropzone real com anexo em ChatGPT/Gemini após o novo pacote; leitores de tela (VoiceOver/NVDA) nas abas e no Raio-X; cenários de Windows com caminhos de projeto com acentos/espaços na UI de perfis; teste do Hub real do usuário em execução com a versão nova (precisa `aihub restart`); resolução de conflito de template com edição concorrente por editor externo em uso humano. Limitações: a UI não interpreta globs (valida só o core); o `breakdown` é estimativa (~4 chars/token) e a soma pode diferir do total; filtros do Raio-X não sobrevivem a recarga da página (por desenho, D-056).

## Retorno sobre o primeiro uso da Dropzone

Registro histórico (D-081): primeiro uso real da Dropzone em 15/12/2026, na etapa UI/UX da T-003 — pacote de 132.779 tokens estimados, 75 arquivos, perfil `frontend`, limite 120.000 (110,65%).

| Indicador | Antes | Depois | Observação |
|---|---|---|---|
| Tokens estimados | 132.779 | 121.304 (perfil novo, mesmo perfil e contexto atual); 96.236 com Raio-X | Contextos diferem (E); comparação válida só nas linhas da tabela acima |
| Arquivos | 75 | 77 (perfil novo); 76 com Raio-X | Código novo da T-003 acrescentou arquivos; lockfile saiu |
| Perfil | frontend | frontend (alterado) | `exclude` de lockfile, dist e testes |
| Limite | 120.000 | 120.000 (etapa uiux); implementacao usa `full` sem limite | |
| Consumo | 110,65% | 101,09% (121.304/120.000); 80,2% com Raio-X | Medido |
| Package-lock | Incluído | Excluído | `web/package-lock.json` valia 36.554 tokens |
| Build/dist | Incluído | Excluído | Poda do núcleo (D-059) + exclude `web/dist/**` |
| Necessidade de Dropzone | Sim | Não com Raio-X; ainda marginal só com o perfil | Medido no contexto atual |

Respostas:
1. **Ciclo concluído até a implementação?** Sim quanto ao que verifico: o handoff 004 (UI/UX) chegou à etapa de implementação e foi lido por mim integralmente nos arquivos da tarefa. Não consigo observar o lado do chat (anexo, resposta da IA); isso consta nas verificações pendentes. O handoff chegou íntegro e ingerido.
2. **Causa técnica dos arquivos volumosos:** o perfil `frontend` tinha `include: ["web/**", ...]` sem nenhum `exclude`, e a varredura entrava em qualquer pasta. Entraram `web/package-lock.json` (36.554 tokens) e `web/dist/assets` (bundle gerado). Além disso o diff incluía os próprios arquivos de `.ai-pipeline`.
3. **Contexto economizado:** no mesmo contexto atual, 186.659 → 121.304 tokens só pelo ajuste do perfil (−35%); −25.068 adicionais com Raio-X. A poda do núcleo (A) sozinha removeu dist (144.076 → 141.677 na medição de linha de base).
4. **`frontend` adequado para UI/UX?** Agora é razoável (exclui lockfile, dist e testes), mas ainda inclui toda `web/**`; uma etapa de UI/UX costuma precisar só de `web/src/features/**` e estilos. Recomendo, se quiserem mais folga, um perfil `ui` mais estreito (decisão do usuário).
5. **Raio-X resolve sem editar o perfil?** Sim: exclusão pontual de arquivos e desligar o diff derrubaram o pacote de 121.304 para 96.236 sem tocar o perfil; "Tornar permanente" abre uma proposta quando o corte vale sempre.
6. **Dropzone funcional quando o pacote realmente excede o limite?** Sim: testes (`dropzone.test.tsx`, `packxray.test.tsx`) cobrem pacote acima do limite com Salvar na Dropzone, mesmos filtros do pacote e aviso de configuração alterada; sem copiar nada sozinho. Não testei de novo com um chat real.
7. **Ergonomia adicional identificada:** (a) a etapa `implementacao` usa o perfil `full` sem limite — qualquer pacote para o Claude Code vira ~262 mil tokens; sugiro limite ou perfil menor; (b) mostrar o impacto estimado de cada exclusão antes do recálculo; (c) lembrar de reiniciar o Hub (`aihub restart`) após atualizar para a nova versão; (d) o aviso de perfil vivo ajuda quando tarefas abertas usam o mesmo perfil.
8. **O que realmente rodou vs. pendente:** rodaram `npm test` (119/119), `npm run test:web` (132/132), `tsc --noEmit`, `build:web`, auditoria Chromium (12/12) e medições do pacote; pendentes: Dropzone com chat real, leitores de tela, Hub real do usuário (restart) e demais itens da seção anterior.

## Decisões Travadas

- D-082: `POST /pack` e `/dropzone` aceitam `exclude_files` (array de caminhos, normalizado no servidor) e `include_diff` booleano; `include_diff:true` não liga um diff que o perfil desliga (a UI mostra o switch desabilitado); `422` com `bad_exclude_files`/`bad_include_diff` para formatos inválidos.
- D-083: `PUT /api/projects/:slug/profiles` exige `base_sha256` do estado lido (`409 profiles_changed` se mudou); em padrões de perfil, `\` antes de `[ ] { } ( ) ! + @ \` é escape e `\*`/`\?` valem como separador; a UI só gera padrões literais escapados para "Tornar permanente" e deixa caminhos com `* ? \` para edição manual.
- D-084: O seletor de preset de stack no Wizard (passo 3) atua apenas no rascunho do assistente; nada vai ao disco antes de "Criar projeto", e perfis já editados exigem confirmação para serem substituídos.
- D-085: O perfil `frontend` do repositório ai-handoff-hub passa a excluir `**/package-lock.json`, `web/dist/**` e `**/*.test.*`.
<!-- HANDOFF:END -->
