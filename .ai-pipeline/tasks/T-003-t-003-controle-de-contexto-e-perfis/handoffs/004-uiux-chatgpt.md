<!-- HANDOFF:START -->
---
project: ai-handoff-hub
task: T-003
stage: uiux
from: chatgpt
next: implementacao
pipeline_version: 1
---
# HANDOFF: UI/UX — Controle de Contexto, Perfis e Templates

## Telas

### 0. Diretrizes gerais

Implementar T-003 incrementalmente.

Preservar:

- Decisões D-001 a D-074.
- Design System da T-001.
- Melhorias operacionais da T-002.
- Workspace como centro operacional.
- Prioridade de largura 360–480px.
- Um CTA dominante por estado.
- Temas claro, escuro e sistema.
- Atalhos e comportamento de clipboard.
- Comando /hub-run, conforme D-054.
- Arquitetura CLI/core/server existente.

Não reconstruir o frontend.

Não adicionar dependências pesadas ou novas telas
dedicadas para os recursos desta tarefa.

As decisões técnicas do Gemini continuam
obrigatórias e não são substituídas por este handoff.

### 1. Workspace — Raio-X do pacote

Transformar o TokenMeter em ponto de acesso
para uma seção expansível inline.

A barra de progresso continua informativa.
Adicionar botão nativo associado:

"Raio-X do pacote"

Com chevron de expansão e aria-expanded.

Não abrir drawer ou modal.

Estado inicial: recolhido.

Wireframe em 400px:

```text
┌────────────────────────────────────┐
│ [ChatGPT]          Acima do limite │
│ UI/UX · Etapa atual                │
│                                    │
│ 132.779 / 120.000 tokens      111% │
│ ██████████████████████████████████ │
│                                    │
│ [ Raio-X do pacote             ▴ ]│
│ ┌────────────────────────────────┐ │
│ │ Composição do pacote          │ │
│ │ Estado                 N      │ │
│ │ Decisões               N      │ │
│ │ Último handoff         N      │ │
│ │ Diff                   N      │ │
│ │ Arquivos               N      │ │
│ │ Template               N      │ │
│ │                                │ │
│ │ ARQUIVOS · 75 incluídos        │ │
│ │ [ Buscar arquivo...          ]│ │
│ │                                │ │
│ │ ☑ package-lock.json    36.563 │ │
│ │   web/                         │ │
│ │ ☑ task-cycle.test.tsx   5.865 │ │
│ │ ☑ workspace.flow...     5.521 │ │
│ │ ☑ index-CAvwlIm7.css    5.474 │ │
│ │                                │ │
│ │ [ Mostrar mais arquivos      ]│ │
│ │ [ Incluir diff          ON   ]│ │
│ │                                │ │
│ │ Arquivos omitidos          ▾  │ │
│ │ Exclusões temporárias: 0      │ │
│ │ [Restaurar] [Tornar permanente]│
│ └────────────────────────────────┘ │
│                                    │
│ Perfil de contexto                 │
│ [ frontend                     ▾ ]│
│                                    │
│ [ Salvar na Dropzone             ]│
│ Copiar pacote completo mesmo assim │
└────────────────────────────────────┘
```

Valores do wireframe ilustrativos.

Usar dados reais retornados pelo packer.

#### 1.1. Composição por bloco

Mostrar os seis campos de breakdown:

| Campo | Rótulo |
|---|---|
| state | Estado da tarefa |
| decisions | Decisões travadas |
| last_handoff | Último handoff |
| diff | Alterações Git |
| files | Arquivos |
| template | Template e estrutura |

Cada linha contém:

- Rótulo.
- Tokens estimados.
- Percentual do pacote, quando calculável.
- Barra horizontal proporcional.

Exibir os campos obrigatórios mesmo se forem zero.

Não permitir excluir STATE, DECISIONS, último
handoff ou partes obrigatórias do template pelo Raio-X.

O usuário controla arquivos e inclusão de diff,
não a integridade do contrato.

Breakdown é aproximado.

Não exigir que a soma das estimativas arredondadas
seja matematicamente idêntica ao total.

Respeitar piso zero de template (D-072).

Se breakdown estiver indisponível, exibir
"Composição indisponível", não valores fictícios.

#### 1.2. Lista de arquivos

Ordenar por consumo estimado de tokens decrescente.

Em empate, ordenar por caminho.

Não modificar a ordenação retornada pela API.

Cada item mostra:

- Checkbox de inclusão.
- Nome do arquivo.
- Caminho relativo.
- Tokens estimados.
- Barra discreta de contribuição.

Checkbox marcado = arquivo incluído.

Checkbox desmarcado = exclusão temporária.

Usar rótulo acessível contendo caminho completo.

Paths longos devem quebrar linha sem provocar
overflow horizontal.

Pesquisar por nome ou caminho.

Filtros opcionais de visualização:

- Todos.
- Incluídos.
- Excluídos nesta sessão.

A busca não altera o pacote.

Mostrar inicialmente os 8 maiores arquivos.
"Mostrar mais" acrescenta 20 por acionamento.

Manter arquivos excluídos disponíveis na lista.

IMPORTANTE:

Após recalcular o pacote, a API pode devolver apenas
os arquivos ainda incluídos.

Não substituir a lista inteira de forma que arquivos
desmarcados desapareçam e fiquem impossíveis
de selecionar novamente.

Manter catálogo-base do contexto atual e registros
dos itens excluídos, em memória.

- Atualizar estimativas dos itens incluídos com a
  resposta real mais recente.
- Identificar estimativa anterior em itens excluídos.
- Não somar excluídos ao total atual.
- Reconciliar catálogo quando arquivos reais mudarem.
- Limpar catálogo ao trocar contexto.
- Permitir reincluir qualquer exclusão temporária
  válida sem precisar trocar perfil.

Não criar arquivo persistente para esse catálogo.

#### 1.3. Diff

Controle com label:

"Incluir alterações Git (diff)"

Mostrar consumo do diff no breakdown.

Se o perfil tiver diff desativado por padrão,
iniciar com o estado correspondente.

Usar a semântica real de override aprovada pelo core.

Não oferecer ativação que o backend não suporte.

Se apenas --no-diff for suportado, permitir
restaurar o padrão do perfil, mas não simular
inclusão quando o próprio perfil não permite.

O toggle é temporário.

Não gravar project.json.

#### 1.4. Arquivos omitidos

Área colapsável independente.

Mostrar quantidade e lista de omitidos.

Mapeamento:

- size: arquivo acima do limite de tamanho.
- binary: arquivo binário.

Não confundir arquivos omitidos automaticamente
com exclusões pontuais do usuário.

Arquivos omitidos não têm checkbox de inclusão
forçada.

Exclusões de segurança são inegociáveis.

Não revelar conteúdos de arquivos sensíveis.

#### 1.5. Resumo das exclusões

Mostrar somente quando houver alterações
temporárias relevantes:

"2 arquivos excluídos temporariamente"

ou:

"2 arquivos excluídos · diff desativado"

Mostrar economia estimada quando comparável
com o pacote-base do mesmo contexto.

Se o conteúdo do repositório mudou entre as
estimativas, não atribuir toda diferença aos filtros.

Ações:

- Restaurar padrão.
- Tornar permanente.

Restaurar padrão limpa filtros efêmeros,
recalcula e atualiza CTA.

Tornar permanente abre a aba Perfis,
com o perfil atual selecionado.

Nenhuma das ações grava automaticamente.

### 2. Comportamento do CTA e Dropzone

O Raio-X não substitui o card principal.

Manter CTA dominante:

| Condição | CTA |
|---|---|
| Pacote válido dentro do limite | Copiar pacote |
| Pacote próximo do limite | Copiar pacote |
| Pacote acima do limite | Salvar na Dropzone |
| Dropzone gravada e atual | Copiar só o prompt |
| Aguardando retorno | Área de colagem |
| Etapa Claude Code | Copiar /hub-run |
| Recalculando | Preparando pacote... |

Preservar "Copiar pacote completo mesmo assim"
como alternativa despriorizada, conforme D-040.

Durante recálculo causado por filtros:

- Manter posição e dimensões gerais do card.
- Manter lista de arquivos interativa.
- Identificar contagem anterior como desatualizada.
- Desabilitar todas as ações de cópia do pacote
  anterior e de gravação da Dropzone.
- Desabilitar cópia de prompt associado a
  configuração anterior.
- Não roubar foco do checkbox ou toggle.

Quando resposta mais recente chegar:

- Atualizar tokens.
- Atualizar breakdown.
- Atualizar estado do limite.
- Restaurar CTA correto.
- Não copiar automaticamente.
- Não focar CTA por alteração de checkbox.

Se a economia fizer o pacote passar de 111%
para menos de 100%, trocar naturalmente o
CTA dominante para Copiar pacote.

Não manter Dropzone como opção principal
quando o pacote não exceder mais o limite.

Preservar ação alternativa existente de Dropzone,
caso prevista pelo fluxo atual.

A interface não deve apresentar o anexo como
forma de ampliar a janela de contexto do modelo.

### 3. Configuração do projeto — drawer de três abas

Evoluir PipelineEditor existente para shell de
configuração com três abas:

Pipeline | Perfis | Templates

Manter um único drawer.

Desktop: largura máxima de 640px.
Estreito: largura total.

Wireframe:

```text
┌────────────────────────────────────┐
│ Configuração do projeto        [×] │
│                                    │
│ [Pipeline] [Perfis] [Templates]    │
├────────────────────────────────────┤
│                                    │
│ Conteúdo da aba ativa              │
│                                    │
│                                    │
├────────────────────────────────────┤
│ [Cancelar]        [Salvar perfil]  │
└────────────────────────────────────┘
```

O botão Pipeline do Workspace continua acessível
e abre a aba Pipeline.

Opcionalmente atualizar seu rótulo para
"Pipeline e contexto", se couber sem comprometer
o layout existente.

Não criar três novos atalhos no Workspace.

O Raio-X abre diretamente a aba Perfis
por Tornar permanente.

Abas acessíveis:

- tablist.
- tab.
- tabpanel.
- aria-selected.
- Navegação por setas.
- Home/End quando aplicável.
- Tab para conteúdo.

Rodapé acompanha a aba ativa.

Não apresentar simultaneamente três CTAs
de salvamento.

#### 3.1. Proteção de rascunho

Cada aba possui referência salva e rascunho.

Mudança de aba, perfil ou template com alterações
não salvas deve apresentar opções:

- Salvar e continuar, quando válido.
- Descartar e continuar.
- Continuar editando.

Reutilizar mecanismo de confirmação existente.

Não empilhar drawers.

Não trocar o conteúdo enquanto salvamento
estiver em andamento.

Não perder rascunho por SSE, mudança de aba
do navegador ou atualização externa.

Se usuário optar por salvar e houver erro,
permanecer na edição original.

Fechar drawer exige confirmação se houver
rascunho não salvo.

Corrigir eventual caminho de fechamento
durante saving que permita descartar a tela
antes da confirmação da operação.

### 4. Aba Pipeline

Preservar:

- StageList.
- StageForm.
- Reordenação.
- Validação.
- Presets de pipeline.
- PipelineImpactNotice.
- Rascunho e salvamento explícito.
- Aviso de tarefas que manterão snapshots antigos.

Atualizar lista de perfis após criação, remoção
ou edição pela aba Perfis.

Não alterar snapshots de tarefas abertas.

Adicionar orientação curta:

"A estrutura da pipeline é congelada por tarefa.
Perfis e templates são configurações vivas."

### 5. Aba Perfis

Wireframe em 400px:

```text
┌────────────────────────────────────┐
│ Configuração do projeto        [×] │
│ [Pipeline] [Perfis] [Templates]    │
│                                    │
│ Perfil                             │
│ [ frontend                     ▾ ]│
│ [+ Novo] [Duplicar] [Remover]      │
│                                    │
│ Chave: frontend                    │
│ A chave não pode ser renomeada.    │
│                                    │
│ INCLUIR                            │
│ [ web/src/**                  ][×] │
│ [ web/package.json            ][×] │
│ [+ Adicionar padrão]               │
│                                    │
│ EXCLUIR                            │
│ [ web/dist/**                 ][×] │
│ [ web/package-lock.json       ][×] │
│ [+ Adicionar padrão]               │
│                                    │
│ Incluir diff                 [ON]  │
│                                    │
│ 🔒 Segredos sempre excluídos       │
│                                    │
│ IMPACTO DO SALVAMENTO              │
│ T-003 · Controle de Contexto       │
│ UI/UX · Pipeline v1                │
│                                    │
│ Alterações terão efeito imediato   │
│ nas próximas gerações de pacote.  │
│                                    │
│ [Aplicar preset de stack]          │
├────────────────────────────────────┤
│ [Cancelar]        [Salvar perfil]  │
└────────────────────────────────────┘
```

#### 5.1. Seleção

Usar select nativo ou componente Select existente.

Exibir chave real do perfil.

A chave permanece imutável, conforme D-062.

Não oferecer renomeação.

Não criar alias adicional de apresentação
que confunda identidade.

#### 5.2. Novo perfil

Formulário inline:

- Chave.
- Lista include.
- Lista exclude.
- Diff.

Validar chave conforme schema do core.

Não inventar restrições diferentes.

Salvar explicitamente.

#### 5.3. Duplicação

Ação Duplicar.

Solicitar nova chave.

Criar rascunho copiando include/exclude/diff.

Não salvar automaticamente.

Não alterar original.

Colisão de chave deve apresentar erro.

#### 5.4. Edição de padrões

Usar lista de inputs de texto com um padrão
por linha.

Ações:

- Adicionar padrão.
- Remover padrão.
- Editar padrão.

Permitir colagem normal de texto.

Exibir exemplos:

- web/src/**
- **/*.tsx
- web/dist/**

Explicar glob em texto curto.

Não usar editor JSON bruto como interface principal.

Não usar interpretação independente de glob
no frontend para determinar elegibilidade real.

O core permanece autoridade.

Não fazer substituições silenciosas em padrões
customizados.

#### 5.5. Segurança

Nota fixa, próxima à seção Excluir:

"Arquivos sensíveis são sempre excluídos,
independentemente destas regras."

Exemplos de D-010/D-055:

- .env*
- *.pem
- *.key
- node_modules/
- .git/

A lista não deve ser apresentada como
necessariamente exaustiva.

Não oferecer toggle para desativar segurança.

Include explícito de pasta pesada não pode
suplantar exclusões obrigatórias de segurança.

Distinguir poda de pastas pesadas de
exclusão inegociável de segredos.

#### 5.6. Impacto antes de salvar

Perfis são vivos, conforme D-063.

Mostrar tarefas abertas que referenciam
o perfil em seus snapshots.

Considerar todas as etapas do snapshot,
não apenas a etapa atual.

Informar:

- ID da tarefa.
- Título.
- Versão do snapshot.
- Etapas afetadas, quando fornecidas.
- Indicação de tarefa em foco.

Usar informação autoritativa da implementação
aprovada pelo Gemini.

Não inferir referências antigas consultando
somente pipeline.json atual.

Exemplo:

"T-003 · v1 · UI/UX utiliza frontend."

Microcopy:

"Esta alteração afeta as próximas gerações
de pacote das tarefas listadas. A estrutura
da pipeline de cada tarefa permanece intacta."

Se nenhuma tarefa usar o perfil:

"Nenhuma tarefa aberta referencia este perfil."

Somente após consulta confirmada.

Falha de consulta não equivale a zero tarefas.

Exibir erro, ação de tentar novamente e
bloquear confirmação até o impacto obrigatório
poder ser apresentado.

#### 5.7. Remoção

Não oferecer exclusão irreversível sem
confirmação simples.

Se houver referências:

- Desabilitar remoção quando conhecidos bloqueios.
- Explicar quais referências impedem a operação.
- Mostrar referências na pipeline atual.
- Mostrar tarefas abertas e snapshots envolvidos.

Não oferecer remoção forçada.

O servidor é autoridade final e pode retornar 409
caso referências tenham mudado.

Preservar edição e exibir bloqueio atualizado.

Não trocar automaticamente o perfil de uma etapa
para contornar a restrição.

### 6. Presets de stack

Disponíveis na aba Perfis e no Wizard.

Usar catálogo real:

- web-ts
- unity-csharp
- node-backend
- generico

Rótulos amigáveis:

- Web / TypeScript.
- Unity / C#.
- Node.js / Backend.
- Genérico.

Exibir descrição curta da finalidade de cada preset.

Os presets definem default, frontend e full.

Exibir prévia dos nomes e padrões antes de aplicar.

Não usar presets embutidos com brace expansion
nos includes, conforme revisão Gemini.

#### 6.1. Aplicação sem conflito

Mostrar quais perfis serão adicionados.

Exigir ação explícita Aplicar preset.

Preservar perfis customizados não envolvidos.

#### 6.2. Aplicação com conflito

Mostrar diferenças por chave existente.

Exemplo:

```text
Aplicar preset Web / TypeScript?

Serão substituídos:
- default
- frontend

Serão adicionados:
- full

Outros perfis serão preservados.

Tarefas abertas que utilizam estes perfis
serão afetadas nas próximas gerações.

[Cancelar] [Substituir e aplicar]
```

Usar confirmação explícita conforme D-061.

Não usar replace implicitamente.

Se for conveniente, permitir expansão inline
da lista de padrões antes/depois.

Não introduzir mesclagem campo a campo
se não estiver prevista no core.

Não alterar referências de etapa.

Não modificar snapshots.

Não criar nova versão da pipeline apenas
porque o conteúdo de um perfil vivo mudou.

### 7. Aba Templates

Wireframe em 400px:

```text
┌────────────────────────────────────┐
│ Configuração do projeto        [×] │
│ [Pipeline] [Perfis] [Templates]    │
│                                    │
│ Etapa                              │
│ [ UI/UX · ChatGPT              ▾ ]│
│                                    │
│ templates/uiux.md                  │
│                                    │
│ Variáveis disponíveis           ▾  │
│ {{state}}                          │
│ {{required_sections}}              │
│ Outras conforme catálogo real     │
│                                    │
│ ┌────────────────────────────────┐ │
│ │ # Etapa: {{stage_label}}       │ │
│ │                                │ │
│ │ ...                            │ │
│ │                                │ │
│ │ {{state}}                      │ │
│ │                                │ │
│ └────────────────────────────────┘ │
│                                    │
│ Tarefas abertas afetadas           │
│ T-003 · Pipeline v1                │
│                                    │
│ [Restaurar padrão]                 │
├────────────────────────────────────┤
│ [Cancelar]      [Salvar template]  │
└────────────────────────────────────┘
```

Variáveis no wireframe são ilustrativas,
exceto state e required_sections já citadas
nas decisões.

Usar somente variáveis realmente suportadas
pelo template renderer.

Não inventar catálogo.

#### 7.1. Seletor de etapa

Mostrar nome e ferramenta.

Caminho real do template abaixo.

Não permitir edição manual de path.

Se snapshots abertos referenciarem templates
de etapas removidas da pipeline atual,
respeitar o catálogo autorizado pela API.

Não perder avisos de impacto por considerar
somente etapas atuais.

#### 7.2. Editor

Textarea nativo.

Fonte monoespaçada.

Altura inicial sugerida: 240px.

Redimensionamento vertical.

Quebra de linhas longas.

Sem HTML executável.

Sem editor pesado de código.

Não oferecer visualização que execute
expressões ou código do template.

Preservar quebras de linha e conteúdo original.

Ctrl+V deve permanecer nativo.

#### 7.3. Referência de variáveis

Área expansível.

Cada variável mostra:

- Nome exato.
- Descrição.
- Exemplo de significado, quando disponível.

Clicar insere a variável no cursor do textarea,
preservando seleção e foco.

Não copiar variável automaticamente
para o clipboard.

Respeitar catálogo autorizado pelo core.

Variáveis desconhecidas não devem ser
interpretadas pelo frontend.

#### 7.4. Avisos

Avisos não bloqueantes:

- Variáveis desconhecidas.
- Ausência de {{state}}.
- Ausência de {{required_sections}}.

Renderizar resposta real do backend.

Não tratar aviso como erro fatal.

Quando salvamento retornar avisos:

- Confirmar que o template foi salvo.
- Atualizar referência e hash.
- Manter aba visível para leitura dos avisos.
- Exibir "Salvo com avisos".
- Permitir correção posterior.

Não fechar automaticamente o drawer
e esconder o aviso.

#### 7.5. Impacto de template vivo

Mesmo comportamento da aba Perfis.

Listar tarefas abertas que utilizam
o template nas etapas do snapshot.

Considerar caminho/referência real,
não apenas coincidência de nome.

Explicar que o próximo pacote gerado
usará o conteúdo atualizado.

Não alterar pipeline.snapshot.json.

### 8. Restaurar template padrão

Ação secundária:

"Restaurar padrão"

Confirmação:

"O conteúdo salvo deste template será
substituído pelo padrão. As tarefas abertas
que o utilizam serão afetadas."

Se houver rascunho, informar que ele também
poderá ser perdido com essa ação.

Usar endpoint reset aprovado em D-073.

Enviar base_sha256 da versão lida.

Nunca sobrescrever conteúdo externo
sem verificar hash.

Somente após confirmação do backend:

- Atualizar conteúdo.
- Atualizar base_sha256.
- Limpar dirty.
- Mostrar resultado.
- Invalidar pacote afetado.

### 9. Wizard — passo 3

Preservar os quatro passos existentes.

No passo 3, acrescentar:

"Preset de stack"

Opções:

- Manter perfis atuais/padrão.
- Web / TypeScript.
- Unity / C#.
- Node.js / Backend.
- Genérico.

Aplicar preset ao rascunho do Wizard,
não ao projeto no disco.

Permitir edição dos perfis resultantes.

Reutilizar editor de padrões da aba Perfis.

Se houver alterações no rascunho:

- Avisar antes de substituí-las por outro preset.
- Permitir cancelar.

Preservar checkbox de autorização CLAUDE.md
desmarcado por padrão.

Não criar o projeto antes da confirmação
final existente.

## Fluxos

### 1. Raio-X e filtros temporários

Fluxo:

```text
Pacote preparado
        |
Abrir Raio-X
        |
Desmarcar arquivo / alterar diff
        |
Invalidar pacote e prompt anteriores
        |
Debounce curto
        |
POST /pack com filtros
        |
Resposta correspondente à revisão atual?
       / \
     Não Sim
      |   |
Ignorar   Atualizar pacote e CTA
```

Usar debounce sugerido de 200ms.

Agrupar alterações rápidas.

AbortController para cancelar leituras obsoletas.

Cancelamento sozinho não é suficiente.

Usar identificador monotônico de requisição
ou revisão de configuração.

Somente aceitar resposta correspondente
à configuração mais recente.

A chave atual do pacote deve considerar:

- Projeto.
- Tarefa.
- Etapa.
- Perfil.
- Exclusões temporárias normalizadas.
- Override de diff.
- Revisão de invalidação quando necessário.

Ordenar e deduplicar exclude_files na chave.

Preservar normalização de caminhos da D-072.

A autoridade da normalização e comparação
permanece no core.

IMPORTANTE:

Desabilitar cópia imediatamente ao alterar
a configuração, inclusive antes de useEffect
ou do debounce disparar.

Usar guarda no handler além de disabled visual.

O código atual tem dependência de key e
AbortController, mas a T-003 precisa proteger
também respostas fora de ordem com a mesma
combinação projeto/tarefa/etapa/perfil.

Não permitir copiar snapshot obsoleto
no intervalo entre alteração e novo fetch.

### 2. Escopo de exclusões efêmeras

Zerar filtros em:

- Troca de projeto.
- Troca de tarefa.
- Troca de etapa.
- Troca de perfil.
- Ingestão aceita.
- Desmontagem da sessão do Workspace.
- Restaurar padrão.

Não zerar em:

- Abrir/fechar Raio-X.
- Pesquisa de arquivos.
- Paginação da lista.
- Alternância de tema.
- Atualização SSE sem mudança de contexto.
- Retorno à aba do navegador.

Em atualização de conteúdo do repositório:

- Manter filtros ainda válidos.
- Reconciliar arquivos removidos.
- Mostrar avisos reais de caminhos desconhecidos.

Não persistir filtros em localStorage
ou project.json.

### 3. Paridade entre pacote e Dropzone

POST /pack e POST /dropzone devem usar
os mesmos filtros e perfil.

Contrato atual do pacote recebido:

api.pack(slug, profile, signal)

api.dropzone(slug, profile)

Evoluir essas assinaturas conforme
contrato técnico implementado na T-003.

Não criar nomes de campos divergentes
entre CLI, core, API e frontend.

D-066 define exclude_files e --no-diff.

Usar exatamente a representação de diff
definida pela implementação do core/API.

Ao salvar Dropzone:

- Capturar configuração imutável.
- Garantir que coincide com o pacote atual.
- Bloquear alterações de contexto durante gravação.
- Usar os mesmos filtros enviados ao packer.
- Confirmar a gravação.
- Focar Copiar só o prompt.
- Enter copia por gesto explícito.

Se configuração mudar depois de gravar:

- Invalidar prompt operacional antigo.
- Preservar indicador histórico de sessão da
  última gravação conforme D-053.
- Informar que é necessário gerar novo arquivo
  para a configuração atual.

Não apagar automaticamente o arquivo anterior.

Não reutilizar prompt de outro perfil ou filtro.

Não escrever no clipboard em effect,
timer, callback SSE ou conclusão do fetch.

Preservar D-070:

A instrução de anexar o arquivo deve ficar
no início do prompt reduzido,
independentemente do template.

### 4. Tornar permanente

Ação disponível quando existirem
alterações temporárias efetivas.

Fluxo:

1. Capturar perfil e filtros atuais.
2. Abrir drawer existente na aba Perfis.
3. Selecionar perfil correspondente.
4. Apresentar proposta de alteração de rascunho.
5. Incorporar exclusões temporárias como
   padrões literais seguros.
6. Propor diff desativado, se aplicável.
7. Listar tarefas abertas afetadas.
8. Aguardar salvamento explícito.

Não adicionar padrões amplos automaticamente.

Exemplo:

Excluir web/package-lock.json não implica
excluir todos os package-lock.json do projeto.

Garantir escape correto de caracteres especiais
para que o padrão corresponda ao caminho
pretendido conforme glob do core.

Se caminho não puder ser convertido
com segurança, apresentar aviso e exigir
edição manual do padrão.

Não sobrescrever rascunho já existente.

O usuário deve poder revisar cada padrão.

Cancelar preserva perfil salvo e filtros
temporários anteriores.

Após salvar:

- Atualizar perfil e listas.
- Limpar apenas filtros que foram
  efetivamente incorporados.
- Manter exclusões temporárias restantes.
- Recalcular pacote.
- Não copiar automaticamente.

### 5. Alterações externas em perfis e templates

Perfis e templates são vivos.

Monitorar eventos existentes que indiquem
mudança nos arquivos de configuração.

Em alteração confirmada:

- Invalidar pacote preparado afetado.
- Invalidar prompt operacional incompatível.
- Atualizar lista de perfis.
- Preservar rascunhos em edição.
- Recalcular contexto atual.

Não resetar toda interface desnecessariamente.

Se perfil atualmente selecionado deixar
de existir por mudança externa:

- Explicar a alteração.
- Reconciliar referências.
- Restaurar perfil válido da etapa,
  quando autorizado pelos dados reais.
- Bloquear cópia se não houver perfil válido.

Não inventar perfil fallback.

### 6. Conflito 409 de template

D-069/D-073 exigem base_sha256.

Fluxo:

```text
Editar template
       |
PUT com base_sha256
       |
      409
       |
Preservar rascunho e mostrar conflito
       |
Consultar conteúdo atual retornado
       |
Usuário compara e decide
```

Interface inline:

"A versão deste template mudou no disco.
Seu rascunho foi preservado."

Ações:

- Ver versão do disco.
- Copiar meu rascunho.
- Usar versão do disco.
- Usar versão do disco como nova referência.

A comparação pode utilizar dois blocos
de texto empilhados em viewport estreito.

Não criar editor de merge complexo.

"Usar versão do disco" descarta rascunho
somente após confirmação.

"Usar versão do disco como nova referência"
mantém rascunho, atualiza referência/hash
e permite ao usuário revisar e salvar novamente.

Não sobrescrever automaticamente.

Nunca executar retry do PUT/reset
apenas atualizando o hash em background.

Se novo conflito ocorrer, repetir recuperação.

O mesmo fluxo vale para reset.

### 7. Falhas de salvamento

Para perfis, presets, templates e pipeline:

- Não repetir mutação automaticamente
  quando resposta for perdida.
- Consultar estado real salvo.
- Reconciliar conteúdo quando possível.
- Preservar rascunho em caso de dúvida.
- Não declarar sucesso sem confirmação.

Usar guards síncronos para prevenir
duplicidade de operações.

Integrar com coordenação de contexto D-050.

Impedir mutações conflitantes iniciadas
na mesma UI enquanto ingestão ou gravação
Dropzone estiverem em andamento.

Não presumir que busy local protege
outras abas ou operações da CLI.

### 8. Clipboard e acessibilidade

Preservar D-025, D-028, D-042 e D-050.

Testar Ctrl+V nos seguintes alvos:

- Busca de arquivos.
- Inputs de include.
- Inputs de exclude.
- Nome/chave do perfil.
- Textarea de template.
- Campos do Wizard.
- Áreas contenteditable existentes.
- Rascunho em recuperação de conflito.

Não ingerir HANDOFF colado nesses campos.

Não bloquear colagem textual normal.

Quando drawer estiver aberto, handler
global do Workspace permanece desabilitado.

Enter no textarea insere quebra de linha.

Não instalar atalho global que salve
template durante edição de texto.

Atalhos de teclado permanecem previsíveis.

Foco do usuário não deve ser deslocado
a cada recálculo.

### 9. Primeiro uso real da Dropzone — registro histórico

IMPORTANTE PARA O CLAUDE CODE E FUTURAS IAs.

Em 15/12/2026, durante a tarefa T-003,
etapa UI/UX, ferramenta ChatGPT,
o usuário precisou utilizar a Dropzone
pela primeira vez em operação real.

Dados observados no screenshot:

- Projeto: ai-handoff-hub.
- Tarefa: T-003.
- Etapa: UI/UX (4 de 5).
- Pipeline: v1.
- Perfil: frontend, padrão da etapa.
- Arquivos: 75.
- Tokens estimados: 132.779.
- Limite configurado: 120.000.
- Consumo mostrado pela UI: 111%.
- Excesso: 12.779 tokens.
- Decisões registradas: 74.
- Branch mostrada: main.
- Status Git mostrado: Sincronizado.

Fluxo observado:

1. O Hub identificou pacote acima do limite.
2. A opção de Dropzone foi disponibilizada.
3. O usuário gravou o pacote.
4. A UI mostrou "Pacote gravado".
5. O CTA passou a "Copiar só o prompt".
6. O arquivo ai-handoff-hub.md foi anexado
   ao ChatGPT.
7. O ChatGPT recebeu e conseguiu acessar
   o conteúdo do arquivo.
8. Este handoff foi elaborado usando
   o pacote recebido pela Dropzone.

Estado da validação:

- Gravação local: confirmada pela UI.
- Transporte do arquivo: confirmado.
- Leitura do anexo: confirmada.
- Ingestão deste handoff: ainda não confirmada
  no momento de elaboração.
- Implementação final: pendente.

Não declarar validação ponta a ponta completa
até confirmar ingestão e retorno.

Não confundir limite configurado do Hub
com limite real de upload ou contexto do modelo.

#### 9.1. Diagnóstico do pacote recebido

O ChatGPT inspecionou o arquivo anexado.

Composição observada:

- 75 seções de arquivos de código/configuração.
- Aproximadamente 531 mil caracteres.
- Aproximadamente 11,1 mil linhas.

Maiores contribuintes, pela estimativa len/4
das seções do pacote:

| Arquivo | Tokens aproximados |
|---|---:|
| web/package-lock.json | 36563 |
| web/src/app/task-cycle.test.tsx | 5865 |
| web/src/features/workspace/workspace.flow.test.tsx | 5521 |
| web/dist/assets/index-CAvwlIm7.css | 5474 |
| web/src/features/projects/ProjectWizard.tsx | 3812 |
| web/scripts/browser-audit.mjs | 3680 |

O package-lock.json representa cerca de 27,5%
do pacote original sozinho.

O lockfile e CSS compilado juntos representam
aproximadamente 42 mil tokens.

Simulação do pacote sem esses dois arquivos:

- Antes: 132.779 tokens.
- Depois estimado: 90.742 tokens.
- Redução estimada: 31,7%.
- Consumo estimado: 75,6% do limite.

Esta simulação não foi executada pelo packer
e não constitui benchmark oficial.

A presença de web/dist e package-lock.json
no perfil frontend é evidência de oportunidade
de otimização de contexto.

Não significa que lockfiles e testes devam
ser globalmente proibidos.

Podem ser necessários em outras tarefas.

Respeitar D-059:

Pasta pesada pode entrar quando include
explicitamente autorizado aponta para ela.

Verificar os padrões reais do perfil para
determinar a causa da inclusão de dist.

Não presumir que a poda padrão sozinha
resolverá todos os perfis existentes.

#### 9.2. Observação cosmética confirmada

O cabeçalho mostra:

"T-003 · T-003 — Controle de Contexto e Perfis"

Isso confirma a situação que motivou D-074.

Implementar a limpeza de prefixo na criação
de novas tarefas conforme revisão Gemini.

Não alterar retroativamente títulos ou
renomear diretórios de tarefas existentes
sem autorização ou operação definida.

#### 9.3. Solicitação expressa do usuário

O usuário solicita que este primeiro uso
real da Dropzone seja registrado para:

- Claude Code.
- Histórico do projeto.
- Futuras interações das IAs na pipeline.

Preservar este registro no handoff da T-003.

No handoff final de implementação, incluir
uma seção dedicada:

"Retorno sobre o primeiro uso da Dropzone"

A seção deve registrar:

- Se o ciclo de transporte foi completado.
- Diagnóstico da composição do pacote.
- Causa da inclusão de arquivos volumosos.
- Mudanças realizadas no controle de contexto.
- Resultado real antes/depois.
- Limitações e testes pendentes.
- Recomendações de uso da Dropzone.
- Possíveis melhorias de UX identificadas.

Registrar a informação de forma recuperável
nas interações futuras do projeto, usando
o mecanismo existente de handoffs e decisões.

Não criar sistema adicional de telemetria.

Não enviar dados para serviços externos.

Não criar sidecar de Dropzone.

## Componentes

### 1. Arquitetura incremental

Estrutura proposta, adaptada aos arquivos
efetivamente existentes no pacote:

```text
web/src/
├── api/
│   ├── client.ts                   ALTERAR
│   └── types.ts                    ALTERAR
├── features/
│   ├── workspace/
│   │   ├── ReadyCard.tsx           ALTERAR
│   │   ├── TokenMeter.tsx          ALTERAR
│   │   ├── PackXRay.tsx            NOVO
│   │   ├── PackBreakdown.tsx       NOVO
│   │   ├── PackFileList.tsx        NOVO
│   │   ├── OmittedFileList.tsx     NOVO
│   │   ├── ContextProfileSelect.tsx
│   │   ├── DropzoneStatus.tsx      PRESERVAR
│   │   ├── machine.ts              ALTERAR
│   │   └── Workspace.tsx           ALTERAR
│   ├── pipeline/
│   │   ├── PipelineEditor.tsx      EVOLUIR
│   │   ├── ConfigTabs.tsx          NOVO
│   │   ├── PipelineImpactNotice.tsx
│   │   ├── ProfileEditor.tsx       NOVO
│   │   ├── ProfilePatternList.tsx  NOVO
│   │   ├── StackPresetPicker.tsx   NOVO
│   │   ├── LiveImpactNotice.tsx    NOVO
│   │   ├── TemplateEditor.tsx      NOVO
│   │   ├── TemplateVariables.tsx   NOVO
│   │   └── TemplateConflict.tsx    NOVO
│   └── projects/
│       ├── ProjectWizard.tsx       ALTERAR
│       └── wizardDraft.ts          ALTERAR
├── hooks/
│   ├── useWorkspaceState.ts        ALTERAR
│   ├── usePackFilters.ts           NOVO OU INLINE
│   └── useHandoffPaste.ts          PRESERVAR
└── styles/
    └── tokens.css                  PRESERVAR
```

Nomes são sugestões de organização.

Não criar arquitetura paralela.

Aproveitar Button, Field, Notice, Drawer,
ConfirmDialog, TextInput e demais primitives.

Compartilhar ProfilePatternList e
StackPresetPicker com o Wizard.

### 2. Tipos de apresentação

Estender PackResult com os campos
autorizados em D-065:

```ts
interface PackBreakdown {
  state: number;
  decisions: number;
  last_handoff: number;
  diff: number;
  files: number;
  template: number;
}

interface OmittedFile {
  path: string;
  reason: 'size' | 'binary';
}
```

Usar tipos correspondentes aos contratos reais.

Não esconder ausência de dados com valores zero.

Durante integração, distinguir resposta
incompatível/desatualizada de resposta válida.

Estado de filtros pode incluir:

```ts
interface PackFilters {
  excludedFiles: string[];
  diffOverride: boolean | null;
}
```

É estado de UI sugerido.

Não constitui schema de API ou disco.

Mapear para contrato aprovado do backend.

Estado local de catálogo deve distinguir:

- Arquivos incluídos na resposta atual.
- Arquivos temporariamente excluídos.
- Estimativa anterior.
- Arquivos omitidos pelo packer.

### 3. Máquina de estados

Evoluir machine.ts e useWorkspaceState.

Adicionar representação de pacote
desatualizado/recalculando, sem destruir
desnecessariamente a lista renderizada.

Garantir que todo handler de copiar ou salvar
verifique configuração válida e atual.

Não confiar somente no botão disabled.

Operação de Dropzone mantém:

A. Registro da última gravação do projeto.
B. Prompt operacional do snapshot atual.

Somente B é invalidado pela mudança de filtro.

Preservar D-053.

### 4. Design System

Não alterar paleta estabelecida.

Reutilizar tokens atuais:

| Uso | Token |
|---|---|
| Fundo | canvas |
| Card | surface |
| Área expandida | raised |
| Texto | fg |
| Metadados | muted |
| Controles | control |
| CTA | primary / on-primary |
| Informação | info / info-bg |
| Atenção | warning / warning-bg |
| Sucesso | success / success-bg |
| Erro | danger / danger-bg |

Raio-X:

- Barras de composição com cor primária neutra.
- Não usar vermelho para arquivo grande
  simplesmente por consumir muitos tokens.
- Vermelho reservado a erro/limite excedido.
- Checkbox marcado com cor primária.
- Excluído identificado por texto e estado,
  não apenas por redução de opacidade.

Editor:

- Labels de 14px.
- Metadados de 12px.
- Texto do template monoespaçado.
- Alvos interativos de 44px.
- Espaçamento base de 4px.
- Padding de 12–16px.
- Radius existentes.
- Foco visível.
- Reduced motion.

Sem novos tokens de cor, salvo necessidade
demonstrada e documentada.

### 5. Estados vazios e recuperação

Raio-X:

- Nenhum arquivo incluído.
- Nenhum resultado da busca.
- Breakdown indisponível.
- Nenhum arquivo omitido.
- Recalculando.
- Falha de recálculo.

Perfis:

- Carregando.
- Perfil inválido.
- Chave duplicada.
- Remoção bloqueada.
- Impacto indisponível.
- Salvo.

Templates:

- Carregando.
- Template indisponível.
- Erro de leitura.
- Rascunho alterado.
- Salvo com avisos.
- Conflito.
- Reset confirmado.

Nenhum erro deve se apresentar
como estado vazio bem-sucedido.

## Decisões Travadas

- D-075: O Raio-X permanece inline no card principal,
  acessível pela área de tokens, com composição por
  bloco, arquivos ordenados por consumo estimado,
  busca e recuperação de exclusões temporárias.
  Não permite remover seções obrigatórias do pacote.

- D-076: Alterações temporárias invalidam imediatamente
  o pacote e prompt operacionais anteriores; usar
  debounce curto, identificação de revisão e descarte
  de respostas obsoletas. Copiar e salvar Dropzone
  exigem snapshot correspondente à configuração atual.

- D-077: O painel de configuração reúne Pipeline,
  Perfis e Templates no drawer existente, com proteção
  de rascunho ao trocar aba, entidade ou fechar,
  preservando salvamento explícito e um CTA dominante.

- D-078: Tornar permanente transfere exclusões pontuais
  para uma proposta de rascunho do perfil atual,
  utilizando padrões literais seguros e revisão
  explícita. Nunca salva project.json implicitamente.

- D-079: Perfis e Templates mostram referências das
  tarefas abertas antes de salvar, distinguindo
  configurações vivas dos snapshots congelados.
  Falha de consulta não é apresentada como ausência
  de tarefas afetadas.

- D-080: Conflitos de template por base_sha256 mantêm
  o rascunho e oferecem comparação com conteúdo do
  disco e recuperação explícita, sem retry automático
  que sobrescreva mudanças externas.

- D-081: Preservar como marco histórico o primeiro uso
  real da Dropzone ocorrido em T-003/UI-UX, em
  15/12/2026, com 132.779 tokens estimados,
  limite 120.000, perfil frontend e 75 arquivos.
  O handoff final de implementação deve apresentar
  retorno específico sobre o ciclo, comparação de
  contexto antes/depois e limitações verificadas.

## Critérios de Validação

### 1. Ordem de implementação

Respeitar ordem aprovada pelo Gemini:

Bloco 1:
- Validação de templates e path traversal.
- Diff sem .ai-pipeline/.
- Poda do walk.
- Pastas pesadas e exclusões obrigatórias.

Bloco 2:
- Breakdown.
- Omitted.
- Flags CLI.
- Normalização de caminhos.
- Paridade de filtros entre pack e Dropzone.

Bloco 3:
- Raio-X na UI.
- Estados de recálculo.
- Snapshot e proteção de clipboard.

Bloco 4:
- Perfis.
- Templates.
- Presets de stack.
- Wizard passo 3.
- Limpeza de prefixo em createTask.

Não inverter a prioridade de segurança
para adiantar recursos visuais.

### 2. Raio-X

- [ ] Expande inline.
- [ ] Não abre novo modal.
- [ ] Estado inicial recolhido.
- [ ] Breakdown mostra seis blocos.
- [ ] Template nunca negativo.
- [ ] Total permanece estimativa.
- [ ] Arquivos ordenados por tokens.
- [ ] Busca não modifica inclusão.
- [ ] Checkbox desmarca arquivo.
- [ ] Arquivo excluído permanece recuperável.
- [ ] Reincluir restaura arquivo elegível.
- [ ] Paginação mantém seleções.
- [ ] Toggle diff funciona conforme core.
- [ ] Omitidos distinguem size e binary.
- [ ] Segredos nunca podem ser reincluídos.
- [ ] Restaurar padrão limpa filtros.
- [ ] Tornar permanente abre perfil correto.
- [ ] Nenhuma gravação implícita de perfil.

### 3. Recálculo e concorrência

- [ ] Alteração invalida pacote imediatamente.
- [ ] CTA antigo indisponível durante debounce.
- [ ] Handler impede cópia obsoleta.
- [ ] Vários cliques rápidos são agrupados.
- [ ] Resposta antiga não substitui resposta nova.
- [ ] Resposta fora de ordem com mesma etapa
      e perfil também é rejeitada.
- [ ] Checkbox mantém foco durante recálculo.
- [ ] Falha não habilita pacote antigo.
- [ ] Alteração de perfil limpa filtros.
- [ ] Alteração de tarefa limpa filtros.
- [ ] Alteração de etapa limpa filtros.
- [ ] Ingestão aceita limpa filtros.
- [ ] Pesquisa não limpa filtros.
- [ ] Atualização irrelevante não limpa filtros.
- [ ] Retorno à aba não limpa filtros.
- [ ] Projeto diferente não recebe filtros antigos.

### 4. Dropzone

- [ ] Pack e Dropzone recebem filtros equivalentes.
- [ ] Arquivo gravado contém contexto correto.
- [ ] Prompt reduzido tem instrução de anexo no topo.
- [ ] Instrução independente do template.
- [ ] Alteração de filtro invalida prompt anterior.
- [ ] Última gravação conhecida permanece registrada.
- [ ] Gravação não copia automaticamente.
- [ ] Enter copia prompt atual.
- [ ] Falha de cópia não regrava arquivo.
- [ ] Falha de gravação não declara sucesso.
- [ ] Copiar pacote completo continua disponível
      conforme D-040.
- [ ] Nenhum sidecar criado.
- [ ] Testes usam ambiente temporário isolado
      e não sobrescrevem a Dropzone real do usuário.

### 5. Perfis

- [ ] Criar perfil.
- [ ] Duplicar perfil.
- [ ] Chave imutável.
- [ ] Editar include/exclude.
- [ ] Editar diff.
- [ ] Validar padrões.
- [ ] Cancelar preserva original.
- [ ] Salvar é explícito.
- [ ] Chave duplicada apresenta erro.
- [ ] Referências da pipeline atual bloqueiam remoção.
- [ ] Referências de snapshots abertos bloqueiam remoção.
- [ ] 409 explica bloqueio.
- [ ] Não alterar snapshot.
- [ ] Não desativar exclusões de segurança.
- [ ] Mostrar impacto antes de salvar.
- [ ] Considerar etapas futuras do snapshot.
- [ ] Falha de consulta não simula zero referências.
- [ ] Pack usa perfil atualizado após salvamento.

### 6. Presets de stack

- [ ] web-ts.
- [ ] unity-csharp.
- [ ] node-backend.
- [ ] generico.
- [ ] Cada preset contém default/frontend/full.
- [ ] Presets embutidos sem brace expansion.
- [ ] Aplicação sem conflito funciona.
- [ ] Conflito exige confirmação.
- [ ] Cancelar não substitui perfil.
- [ ] Perfis customizados não envolvidos preservados.
- [ ] Impacto em tarefas abertas informado.
- [ ] Wizard recebe preset editável.
- [ ] Troca de preset não perde draft silenciosamente.
- [ ] Autorização CLAUDE.md preservada.

### 7. Templates

- [ ] Selecionar etapa.
- [ ] Caminho real visível.
- [ ] Editor monoespaçado.
- [ ] Colagem nativa.
- [ ] Variáveis reais disponíveis.
- [ ] Inserção no cursor.
- [ ] Aviso de variável desconhecida.
- [ ] Aviso de ausência de state.
- [ ] Aviso de ausência de required_sections.
- [ ] Avisos não bloqueiam salvamento válido.
- [ ] Resultado salvo com avisos permanece visível.
- [ ] Impacto de template vivo informado.
- [ ] PUT envia base_sha256.
- [ ] Reset envia base_sha256.
- [ ] Reset exige confirmação.
- [ ] 409 preserva rascunho.
- [ ] Comparação com disco funciona.
- [ ] Retry não sobrescreve conteúdo silenciosamente.
- [ ] Path traversal bloqueado.
- [ ] Templates ausentes criados conforme D-068.
- [ ] Templates existentes não sobrescritos
      pela criação de etapas.
- [ ] Próximo pacote usa template salvo.

### 8. Drawer e responsividade

- [ ] Pipeline/Perfis/Templates no mesmo drawer.
- [ ] Troca de aba preserva ou confirma descarte.
- [ ] Troca de perfil protege rascunho.
- [ ] Troca de template protege rascunho.
- [ ] Fechamento durante saving protegido.
- [ ] Falha de salvar não troca aba.
- [ ] Ctrl+V não ingere em campos editáveis.
- [ ] Navegação por teclado.
- [ ] Foco visível.
- [ ] Tema claro.
- [ ] Tema escuro.
- [ ] Tema sistema.
- [ ] Reduced motion.
- [ ] Zoom 200%.
- [ ] 360px.
- [ ] 400px.
- [ ] 480px.
- [ ] 768px.
- [ ] 1440px.
- [ ] Sem overflow horizontal da página.
- [ ] Caminhos longos quebram linha.
- [ ] CTA acessível.
- [ ] Sem regressão no PipelineStepper.

### 9. Regressões da T-001 e T-002

- [ ] Criar tarefa.
- [ ] Trocar tarefa.
- [ ] Encerrar tarefa.
- [ ] Reabrir tarefa.
- [ ] Clipboard e D-025.
- [ ] Dropzone e D-053.
- [ ] Histórico e decisões.
- [ ] Pipeline snapshots.
- [ ] QuickSwitcher.
- [ ] Comando /hub-run.
- [ ] Servidor background.
- [ ] SSE e reconexão.
- [ ] Limpeza de prefixo redundante em novas tarefas.
- [ ] Título vazio após limpeza rejeitado.

### 10. Validação obrigatória do primeiro uso real

Pedido explícito do usuário.

Utilizar o caso T-003 como referência
de comparação.

Baseline histórica:

132.779 tokens / 120.000
75 arquivos
perfil frontend

Se possível, medir novamente o perfil antes
de aplicar mudanças no packer.

Registrar:

- Revisão do repositório.
- Perfil real.
- Filtros.
- Etapa.
- Total.
- Breakdown.
- Quantidade de arquivos.
- Omitidos.
- Maiores contribuintes.

Após implementação, repetir cenário comparável.

Separar:

A. Efeito da poda e otimização do core.
B. Efeito de excluir .ai-pipeline/ do diff.
C. Efeito do perfil/preset.
D. Efeito das exclusões manuais do Raio-X.
E. Efeito da mudança natural de contexto
   após novos handoffs ou código.

Não atribuir toda redução à T-003
se os conjuntos de arquivos ou handoffs
forem diferentes.

Se não houver baseline reproduzível:

- Usar o registro histórico como referência.
- Identificar diferenças de contexto.
- Executar comparação controlada em fixture.
- Informar claramente a limitação.

Não exigir que a T-003 produza exatamente
90.742 tokens.

Esse número é simulação do ChatGPT,
não meta contratual.

Testar também cenário deliberadamente acima
do limite para confirmar que a Dropzone
continua disponível e operacional.

### 11. Retorno final obrigatório do Claude Code

Ao finalizar T-003, fornecer ao usuário,
além do relatório normal de implementação:

## Retorno sobre o primeiro uso da Dropzone

Usar estrutura equivalente:

| Indicador | Antes | Depois | Observação |
|---|---|---|---|
| Tokens estimados | 132779 | Medido | |
| Arquivos | 75 | Medido | |
| Perfil | frontend | Real | |
| Limite | 120000 | Real | |
| Consumo | 110,65% | Medido | |
| Package-lock | Incluído | Real | |
| Build/dist | Incluído | Real | |
| Necessidade de Dropzone | Sim | Real | |

Responder explicitamente:

1. O primeiro uso da Dropzone concluiu
   corretamente o ciclo até a implementação?

2. Qual foi a causa técnica da inclusão
   de arquivos volumosos?

3. Quanto contexto foi economizado
   pelas melhorias implementadas?

4. O perfil frontend atual está adequado
   para uma etapa de UI/UX?

5. O Raio-X consegue resolver o cenário
   sem edição permanente do perfil?

6. A Dropzone permanece funcional quando
   o pacote realmente precisa exceder o
   limite configurado?

7. Quais melhorias adicionais de ergonomia
   foram identificadas no uso real?

8. Quais testes foram efetivamente executados
   e quais dependem de validação manual?

Não declarar ingestão ou teste concluído
sem verificar.

Preservar o registro no handoff final,
de forma que as próximas IAs possam recuperar
o acontecimento e seu resultado.

O usuário deverá receber esse retorno
também de maneira legível ao final da
implementação, não somente em logs.

### 12. Testes e entrega

Utilizar infraestrutura já existente:

- Testes core/CLI.
- Testes de servidor.
- Vitest.
- Testing Library.
- Typecheck.
- Build.
- Browser audit.

Estender testes de:

- machine.test.ts
- workspace.flow.test.tsx
- dropzone.test.tsx
- dropzone-status.test.tsx
- pipeline.test.tsx
- wizard.test.tsx
- browser-audit.mjs

Adicionar conforme necessário:

- pack-xray.test.tsx
- pack-filters.test.ts
- profile-editor.test.tsx
- template-editor.test.tsx
- template-conflict.test.tsx

Nomes sugeridos.

Não afirmar que testes passaram
sem execução real.

Reportar:

- Arquivos alterados.
- Decisões respeitadas.
- Resultados dos testes.
- Resultado de typecheck.
- Resultado de build.
- Auditoria responsiva.
- Verificações pendentes.
- Benchmark de contexto.
- Retorno específico sobre Dropzone.

Não ampliar escopo para:

- Telemetria externa.
- Histórico adicional de Dropzone.
- Sidecar.
- Terminal embutido.
- Integrações automáticas com chats.
- Editor de código pesado.

### Nota de origem e limitações

Este handoff foi produzido a partir do
arquivo ai-handoff-hub.md recebido pela Dropzone,
contendo STATE.md, DECISIONS.md D-001 a D-074,
revisão Gemini e 75 arquivos do perfil frontend.

O screenshot fornecido pelo usuário comprova
o estado visual de pacote acima do limite,
a confirmação de gravação e a disponibilidade
do CTA de cópia do prompt.

O conteúdo do anexo foi acessado e inspecionado.

Não houve execução do repositório nesta etapa.

Estimativas de contribuição por arquivo e
simulação de redução devem ser confirmadas
pelo packer real.

Wireframes, organização dos componentes,
microcopy e debounce são propostas de UI/UX.

Preservar decisões técnicas anteriores,
documentar incompatibilidades e não
inventar resultados.

<!-- HANDOFF:END -->
