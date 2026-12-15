<!-- HANDOFF:START -->
---
project: ai-handoff-hub
task: T-002
stage: uiux
from: chatgpt
next: implementacao
pipeline_version: 1
---
# HANDOFF: UI/UX — Ajustes Pós-MVP (T-002)

## Telas

### 1. Diretriz geral

Implementar T-002 como evolução incremental do MVP.

Preservar integralmente as decisões D-001 a D-047,
o design system de T-001, os tokens existentes,
a arquitetura CLI/core/server e a navegação atual.

Não reconstruir o frontend.
Não introduzir bibliotecas adicionais sem necessidade.
Não criar novas rotas ou telas dedicadas.
Não alterar a identidade visual.

Prioridade:

- Operação em 360–480px.
- Redução de cliques.
- Continuidade do contexto.
- Operação por teclado.
- Feedback baseado em estado confirmado.
- Um CTA dominante por estado.

O código fornecido já implementa parte dos requisitos.
Reutilizar e completar, em vez de duplicar componentes.

### 2. QuickSwitcher — ciclo completo de tarefas

Evoluir o QuickSwitcher existente.

Organização padrão, sem pesquisa:

1. Nova tarefa.
2. Tarefas abertas.
3. Tarefas encerradas/concluídas.
4. Projetos.

Wireframe conceitual em 400px:

```text
┌────────────────────────────────────┐
│ Trocar projeto ou tarefa       [×] │
│                                    │
│ [ Buscar projeto ou tarefa...    ] │
│                                    │
│ [+ Nova tarefa                   ] │
│                                    │
│ ABERTAS                            │
│ ┌────────────────────────────────┐ │
│ │ T-002 · Ajustes pós-MVP        │ │
│ │ ● Em foco · UI/UX             │ │
│ └────────────────────────────────┘ │
│                                    │
│ ENCERRADAS / CONCLUÍDAS            │
│ ┌────────────────────────────────┐ │
│ │ T-001 · MVP                    │ │
│ │ Encerrada · Implementação     │ │
│ │ Reabrir tarefa                 │ │
│ └────────────────────────────────┘ │
│                                    │
│ PROJETOS                           │
│ AI Handoff Hub · Atual             │
│                                    │
│ ↑↓ Navegar · Enter · Esc           │
└────────────────────────────────────┘
```

Regras:

- Nova tarefa disponível quando existe projeto válido.
- Tarefa em foco identificada textualmente.
- Tarefas abertas que não estão em foco são selecionáveis.
- Tarefas closed e done são reabríveis.
- Tarefas fechadas não podem ser tratadas como concluídas.
- Projetos indisponíveis permanecem desabilitados.
- Não perder a distinção entre projeto e tarefa.
- Busca por nome, ID, etapa e rótulo de estado.
- A ação Nova tarefa permanece acessível mesmo com busca.
- Grupos vazios não ocupam espaço.
- Diferenciar carregamento, lista vazia e erro.
- Não exibir tarefas do projeto anterior enquanto carrega.

Microcopy dos estados:

| Status | Rótulo |
|---|---|
| open + active | Em foco |
| open | Aberta |
| closed | Encerrada |
| done | Concluída |

Na lista, cada tarefa possui uma ação única:

- Aberta: colocar em foco.
- Encerrada: reabrir tarefa.
- Concluída: reabrir última etapa.
- Em foco: indicação não acionável.

Manter semântica acessível de combobox/listbox.
Não aninhar botões interativos dentro de role=option.
O texto da própria opção informa sua ação.

Setas devem ignorar entradas desabilitadas.
Enter executa somente a opção selecionada e habilitada.
Não permitir seleção com índice negativo.
Evitar aria-activedescendant apontando para item inexistente.

Ao abrir, focar busca.
Selecionar inicialmente a primeira opção acionável.
Durante operação, bloquear acionamento duplicado por
mouse ou teclado.

### 3. Nova tarefa — formulário reutilizável

Criar um único componente TaskCreateForm.

Substituir:

- NewTaskDialog como modal independente.
- Formulário duplicado do ActionCard/no_task.

O formulário possui:

- Título obrigatório.
- Objetivo opcional.
- Identificação do projeto.
- Versão atual da pipeline, se disponível.
- Botão Criar tarefa.
- Cancelar/Voltar, conforme contexto.

#### 3.1. Dentro do QuickSwitcher

Ao selecionar Nova tarefa:

- Permanecer no mesmo Dialog.
- Alternar conteúdo de busca para formulário.
- Não abrir segundo overlay.
- Cabeçalho passa a Nova tarefa.
- Exibir ação Voltar.
- Focar título.

```text
┌────────────────────────────────────┐
│ [←] Nova tarefa               [×]  │
│ AI Handoff Hub · Pipeline v1       │
│                                    │
│ Título *                           │
│ [                                ] │
│                                    │
│ Objetivo (opcional)                │
│ [                                ] │
│ [                                ] │
│ [                                ] │
│                                    │
│ A nova tarefa ficará em foco.      │
│ As demais permanecerão salvas.     │
│                                    │
│ [ Criar tarefa                   ] │
│ [ Cancelar                       ] │
└────────────────────────────────────┘
```

Cancelar retorna à lista do QuickSwitcher,
preservando pesquisa e seleção anteriores.

Em sucesso confirmado:

- Fechar QuickSwitcher.
- Atualizar Workspace.
- Exibir nova tarefa em foco.
- Preparar pacote, se etapa web.
- Exibir /run, se etapa Claude Code.
- Solicitar foco no CTA apropriado quando disponível.
- Não copiar nada automaticamente.

#### 3.2. Workspace sem tarefa

Renderizar TaskCreateForm diretamente no ActionCard.

```text
┌────────────────────────────────────┐
│ Nenhuma tarefa em foco             │
│                                    │
│ Crie uma tarefa para começar.      │
│                                    │
│ Título *                           │
│ [                                ] │
│                                    │
│ Objetivo (opcional)                │
│ [                                ] │
│ [                                ] │
│                                    │
│ [ Criar tarefa                   ] │
│                                    │
│ Selecionar tarefa existente        │
│ Ctrl+K                             │
└────────────────────────────────────┘
```

Usar "Nenhuma tarefa em foco", não "Primeira tarefa",
quando houver outras tarefas cadastradas.

A ação para selecionar tarefa existente aparece quando
há tarefas no projeto.

Não roubar o foco do usuário durante atualizações SSE.

#### 3.3. Workspace concluído

Tarefa done:

```text
┌────────────────────────────────────┐
│ ✓ Tarefa concluída                 │
│ T-002 · Ajustes pós-MVP            │
│                                    │
│ Todas as etapas foram concluídas.  │
│                                    │
│ [ + Nova tarefa                  ] │
│ [ Ver histórico                  ] │
│                                    │
│ Trocar tarefa · Ctrl+K             │
└────────────────────────────────────┘
```

Nova tarefa é CTA dominante.

Ao acioná-lo:

- Expandir TaskCreateForm dentro do ActionCard.
- Não abrir modal.
- Focar título.
- Cancelar restaura card concluído.

Ver histórico continua disponível como ação secundária.

Após ingestão final bem-sucedida, manter o foco no
histórico conforme comportamento existente de T-001.
Nova tarefa exige ação explícita.

Nenhuma criação automática após concluir pipeline.

#### 3.4. Workspace encerrado manualmente

Se servidor retornar uma tarefa closed em foco:

```text
┌────────────────────────────────────┐
│ Tarefa encerrada                   │
│ T-001 · MVP                        │
│                                    │
│ Última etapa: Implementação        │
│ O histórico permanece salvo.       │
│                                    │
│ [ Reabrir tarefa                 ] │
│ [ + Nova tarefa                  ] │
│ [ Ver histórico                  ] │
└────────────────────────────────────┘
```

Não mostrar "Todas as etapas foram concluídas".

Se servidor remover active_task após encerramento,
renderizar no_task.

Se servidor colocar outra tarefa em foco,
renderizar o estado real retornado.

Não impor política de seleção automática no frontend.

### 4. Encerramento de tarefa

Adicionar ação discreta no WorkspaceHeader,
junto à identificação da tarefa ativa.

```text
│ T-002 · Ajustes pós-MVP        [⋯] │
```

Menu:

```text
┌────────────────────────────┐
│ Encerrar tarefa            │
└────────────────────────────┘
```

Visível somente para tarefa open em foco.

Usar menu/popover existente ou equivalente acessível.

A ação não deve competir visualmente com Copiar pacote.

Abrir ConfirmDialog existente:

```text
┌────────────────────────────────────┐
│ Encerrar tarefa?                   │
│                                    │
│ T-002 · Ajustes pós-MVP            │
│                                    │
│ O progresso e o histórico serão    │
│ preservados. Você poderá reabrir   │
│ esta tarefa pelo seletor Ctrl+K.   │
│                                    │
│ [ Cancelar ] [ Encerrar tarefa ]   │
└────────────────────────────────────┘
```

Confirmação simples, conforme D-041.

Não exigir:

- Digitar ID.
- Digitar nome da tarefa.
- Confirmar múltiplas vezes.
- Apagar histórico.

Foco inicial em Cancelar.

Ação de encerramento utiliza tratamento visual de
cautela, sem representar exclusão definitiva.

Após resposta confirmada:

- Fechar confirmação.
- Atualizar Workspace.
- Atualizar lista de tarefas.
- Toast: "T-002 encerrada. Você pode reabri-la pelo Ctrl+K."

Não emitir toast de sucesso antes da confirmação.

### 5. PipelineStepper

Preservar aparência do componente atual:

- Círculos.
- Conectores.
- Checks.
- Anel da etapa atual.
- Labels.
- Contador de posição.
- aria-current="step".

Preservar largura-base de 84px por etapa.

Não reduzir tipografia ou comprimir etapas
para encaixar todas artificialmente.

Wireframe conceitual a 400px:

```text
┌────────────────────────────────────┐
│ PIPELINE                    4 de 5 │
│                                    │
│ ... ✓──────✓──────●──────○         │
│   Análise Revisão UI/UX   Código   │
│                                    │
│ Atual: UI/UX                       │
│ Próxima: Implementação             │
└────────────────────────────────────┘
```

Em largura estreita:

- Trilha possui rolagem horizontal independente.
- Etapa atual fica centralizada quando possível.
- Nas extremidades, respeitar limite da rolagem.
- Não inserir etapas falsas ou espaços artificiais.
- Etapa inicial/final permanece totalmente visível.
- Labels extensos quebram linha.
- Anel da etapa atual não pode ficar cortado.
- Texto Atual/Próxima permanece fora da área rolável.

Em desktop:

- Preservar o layout existente.
- Sem rolagem quando todas as etapas couberem.

Stepper continua exclusivamente informativo.
Não clicar em etapas para avançar ou voltar.

### 6. PipelineEditor — impacto de versionamento

Preservar Drawer, StageList e StageForm existentes.

Substituir aviso genérico por aviso dinâmico
de impacto antes de salvar alterações de etapas.

A versão das tarefas vem do buildWorkspace,
conforme D-043.

Aviso compacto no início do editor.

Lista de impacto posicionada depois das etapas
e antes da área de salvamento.

```text
┌────────────────────────────────────┐
│ Editar pipeline               [×]  │
│ Versão atual: v1                   │
│ Alterações não salvas              │
│                                    │
│ 01 · Prévia                        │
│ 02 · Análise                       │
│ 03 · Revisão                       │
│ 04 · UI/UX                         │
│ 05 · Implementação                 │
│ [+ Adicionar etapa]                │
│                                    │
│ IMPACTO DO SALVAMENTO              │
│ ┌────────────────────────────────┐ │
│ │ 1 tarefa aberta manterá seu    │ │
│ │ snapshot atual.                │ │
│ │                                │ │
│ │ T-002 · Ajustes pós-MVP        │ │
│ │ Permanece na v1                │ │
│ │                                │ │
│ │ Novas tarefas usarão a nova    │ │
│ │ versão da pipeline.            │ │
│ └────────────────────────────────┘ │
├────────────────────────────────────┤
│ [ Cancelar ] [ Salvar pipeline ]   │
└────────────────────────────────────┘
```

Listar todas as tarefas open, não apenas active_task.

Cada item mostra:

- ID.
- Título.
- Versão do snapshot.
- Em foco, quando aplicável.

Exemplo:

- T-002 · Ajustes pós-MVP — permanece na v1.
- T-003 · Outra tarefa — permanece na v2.

Usar a versão individual de cada tarefa.

Nunca presumir que todas usam a versão atualmente
editada.

Se houver muitas tarefas, permitir expansão inline:

"Ver todas as tarefas (N)".

Mostrar primeiras três por padrão.
Quando N <= 3, mostrar todas.
Não abrir outro modal para essa lista.

Quando nenhuma tarefa estiver aberta:

"Nenhuma tarefa aberta será afetada.
Novas tarefas usarão a nova versão."

Quando ainda não houver mudanças:

"Alterações futuras serão aplicadas a novas tarefas."

Quando houver falha ao obter informações:

"Não foi possível verificar quais tarefas permanecerão
na versão anterior."

Oferecer Tentar novamente.
Não substituir erro por contagem zero.

Não bloquear salvamento apenas porque existem
tarefas abertas.

D-011 protege os snapshots.
D-043 exige transparência prévia.

Não migrar tarefas existentes.

Usar versão confirmada da resposta de salvamento.
Não inventar número da versão seguinte.

### 7. Status da Dropzone

Criar indicador discreto junto ao ConnectionStatus,
fora do ActionCard.

Motivo:

O arquivo pertence ao projeto, não à etapa ou tarefa.

O estado da última gravação não deve desaparecer
quando o usuário troca de tarefa.

```text
┌────────────────────────────────────┐
│ ● Conectado ao servidor local      │
│                                    │
│ ▤ Dropzone atualizada              │
│ T-002 · UI/UX                      │
│ O arquivo anterior foi substituído.│
│                                    │
│ [Ver caminho]                      │
└────────────────────────────────────┘
```

Indicador somente quando houver informação disponível.

Mostrar:

- Projeto implícito pelo Workspace.
- ID da tarefa gravada.
- Etapa gravada.
- Caminho real, acessível via expansão inline.
- Informação de que o arquivo é único por projeto.

Texto permanente de orientação:

"Uma nova gravação substitui este arquivo."

Se sobrescrita estiver confirmada:

"O arquivo anterior foi substituído."

Se não for possível determinar se já existia arquivo:

"Dropzone atualizada."

Não declarar sobrescrita sem evidência.

Não inventar timestamp de gravação.
Se exibir horário local, identificá-lo como horário
de confirmação recebida nesta sessão.

Não criar sidecar.
Não criar arquivo por tarefa.
Não criar histórico de Dropzone.
Não adicionar modal.

A expansão do caminho pode oferecer ação de cópia,
por gesto explícito.

Em Claude Code, o indicador pode permanecer visível
como informação da última gravação do projeto.

Não disponibilizar a ação de gravar Dropzone
durante etapa Claude Code.

## Fluxos

### 1. Criação de tarefa

```text
Ctrl+K / Nova tarefa no Workspace
                |
                v
       TaskCreateForm
                |
        Validar título
                |
                v
       POST /tasks
          /          \
       Erro        Sucesso
         |             |
   Manter dados   Atualizar Workspace
                       |
                 Preparar pacote
                       |
                  Focar CTA
```

Usar endpoint existente:

POST /api/projects/:slug/tasks

Corpo:

```json
{
  "title": "Título da tarefa",
  "goal": "Objetivo opcional"
}
```

O backend fornecido já aceita body.goal.
O frontend atualmente não envia esse campo.

Alterar api.createTask para aceitar objetivo opcional.

Regras:

- Trim do título.
- Título apenas com espaços é inválido.
- Objetivo vazio pode ser omitido.
- Objetivo preserva múltiplas linhas.
- Slug e ID são resolvidos pelo backend.
- Não incluir campo de slug na interface.
- Não encerrar a tarefa anteriormente em foco.
- Não alterar snapshot de outras tarefas.

Botão de submit indisponível enquanto inválido ou busy.

Enter no título submete formulário válido.
Enter no objetivo insere nova linha.

Não propagar as teclas do formulário para o handler
de navegação do QuickSwitcher.

Respeitar eventos de composição de texto (IME).

Em erro definitivo:

- Manter título e objetivo.
- Mostrar mensagem inline.
- Permitir correção.

Em resposta perdida:

- Não repetir automaticamente POST /tasks.
- Recarregar estado e lista de tarefas.
- Se criação confirmada, concluir fluxo.
- Se houver ambiguidade, informar ao usuário.
- Não inferir identidade de tarefa apenas pelo título.
- Evitar criar tarefa duplicada.

### 2. Encerrar tarefa

```text
WorkspaceHeader
      |
      v
Encerrar tarefa
      |
      v
ConfirmDialog
      |
   Confirmar
      |
      v
POST /tasks/:id/close
      |
Atualizar Workspace
      |
Toast de sucesso
```

Endpoint existente:

POST /api/projects/:slug/tasks/:id/close

Adicionar api.closeTask ao client.ts.

Capturar projeto e ID no momento em que a confirmação
for aberta.

Se a tarefa mudar antes da confirmação:

- Invalidar ação.
- Atualizar contexto.
- Não encerrar tarefa diferente da apresentada.

Durante requisição:

- Bloquear confirmação repetida.
- Impedir troca de projeto/tarefa pela UI.
- Não fechar a confirmação por Esc/backdrop.
- Manter feedback de carregamento.

Em erro de rede, reconciliar com estado do servidor
antes de tentar novamente.

Não depender do conteúdo anterior de ws
para presumir resultado.

### 3. Reabrir tarefa

Endpoint aprovado em D-041 e D-047:

POST /api/projects/:slug/tasks/:id/reopen

Adicionar api.reopenTask.

Regras autoritativas:

| Estado original | Resultado |
|---|---|
| closed | open, mantém current_stage e snapshot |
| done | open, última etapa do snapshot |

Em ambos os casos, tarefa reaberta passa a ficar em foco.

QuickSwitcher:

- Usuário seleciona opção Reabrir.
- Enter ou clique chama a operação.
- Sem confirmação adicional.
- Mostrar busy.
- Aguardar resposta.
- Atualizar Workspace.
- Fechar seletor.
- Exibir toast.

Microcopy:

closed:
"T-001 reaberta · Implementação."

done:
"T-002 reaberta na última etapa."

Usar a etapa realmente retornada.

Não reiniciar pipeline.
Não criar snapshot novo.
Não apagar handoffs.
Não apagar decisões.
Não criar nova tarefa.

Não implementar regra de reabertura apenas no frontend.

### 4. Consistência entre operações

Criação, troca, encerramento, reabertura e ingestão
modificam o contexto ativo do projeto.

Garantir coordenação entre AppShell, QuickSwitcher,
Workspace e useWorkspaceState.

O código atual distribui ações de tarefas entre
AppShell e useWorkspaceState.

Consolidar o controle de mutações de contexto.

A implementação pode manter os componentes existentes,
desde que haja uma autoridade clara para busy,
reconciliação e atualização de Workspace.

Não introduzir estado global pesado.

Requisitos:

- Não trocar tarefa/projeto durante ingestão.
- Não encerrar durante ingestão.
- Não reabrir durante ingestão.
- Não iniciar mutações de contexto enquanto uma
  gravação Dropzone ainda está em voo.
- Não iniciar ingestão durante mutação de contexto.
- Bloquear duplicidade por guard síncrono,
  além de disabled visual.
- Ctrl+K respeita busy e overlays existentes.
- Botão do cabeçalho segue a mesma regra.
- Browser Back/Forward não pode aplicar resposta
  de operação antiga ao novo projeto.

Operações iniciadas por outra aba/CLI:

- Reconciliar estado.
- Ignorar respostas obsoletas.
- Invalidar pacotes incompatíveis.
- Não assumir que bloqueios de UI protegem outras abas.

Se houver conflito, usar o estado autoritativo.

Evitar remount desnecessário de todo Workspace,
especialmente se isso destruir o estado de sessão
da Dropzone.

Não quebrar o comportamento D-025 de foco após ingestão.

### 5. Clipboard e teclado

O useHandoffPaste fornecido já protege:

- Inputs.
- Textareas.
- Selects.
- Contenteditable.
- Overlays abertos.
- Estados não elegíveis.

Preservar essa implementação e reforçar testes.

Caso necessário, aprimorar isEditable para reconhecer
descendentes de áreas editáveis e eventos compostos.

Não interceptar paste quando:

- Busca do QuickSwitcher está focada.
- Título de tarefa está focado.
- Objetivo está focado.
- Campo de PipelineEditor está focado.
- Drawer/Dialog está aberto.
- Usuário está em modo de criação ou confirmação.
- Há mutação de contexto em andamento.

Colar um HANDOFF no objetivo de uma tarefa deve ser
uma colagem textual normal, sem ingestão.

Não executar preventDefault nesses campos.

Atalhos:

| Tecla | Contexto |
|---|---|
| Ctrl+K / Cmd+K | Abrir seletor quando elegível |
| Setas | Navegar lista do seletor |
| Enter | Executar opção ou botão focado |
| Enter no título | Criar tarefa válida |
| Enter no objetivo | Nova linha |
| Esc | Fechar camada ou cancelar edição conforme estado |
| Ctrl+V / Cmd+V | Paste nativo |

Esc no formulário do QuickSwitcher retorna à lista
quando não houver alterações que exijam descarte.

Se título/objetivo preenchidos, preservar rascunho
ao voltar para lista na mesma sessão do seletor.

Ao fechar definitivamente o seletor, descartar
rascunho somente por ação explícita de cancelar/fechar.

Não introduzir confirmação extra para campos vazios.

Nenhum atalho grava no clipboard sem gesto explícito.

### 6. Centralização do PipelineStepper

Implementar D-039.

Arquivo:

web/src/features/workspace/PipelineStepper.tsx

Substituir atribuição direta de scrollLeft
por scrollTo calculado no contêiner.

Nunca usar scrollIntoView no PipelineStepper.

Algoritmo sugerido:

```ts
const container = box.current;

const current = container?.querySelector<HTMLElement>(
  '[aria-current="step"]'
);

if (container && current) {
  const outer = container.getBoundingClientRect();
  const inner = current.getBoundingClientRect();

  const center =
    container.scrollLeft +
    inner.left -
    outer.left -
    container.clientLeft +
    inner.width / 2;

  const max = Math.max(
    0,
    container.scrollWidth - container.clientWidth
  );

  const target = Math.min(
    max,
    Math.max(0, center - container.clientWidth / 2)
  );

  container.scrollTo({
    left: target,
    behavior:
      firstRender || reducedMotion
        ? 'instant'
        : 'smooth'
  });
}
```

Adaptar tipos e fallback à compatibilidade
do ambiente existente.

Garantir ausência de animação inicial.

Usar useLayoutEffect ou medição equivalente antes
da primeira pintura, evitando salto visual.

Dependências relevantes:

- ws.task?.id
- ws.stage?.id
- Identidade/versão do snapshot quando mudar a trilha.
- Mudança real da geometria do contêiner.

Não depender apenas de idx e stages.length.

Dois snapshots podem ter mesma quantidade de etapas
e mesmo índice atual, mas corresponder a tarefas
diferentes.

Política de movimento:

- Primeira renderização: instantâneo.
- Troca de tarefa: suave.
- Troca de etapa: suave.
- Reduced motion: instantâneo.
- Redimensionamento: instantâneo, quando necessário.
- Atualização SSE sem mudança relevante: não recentralizar.

Usar ResizeObserver se necessário,
com cleanup adequado.

Não recentralizar continuamente após rolagem manual.

Não alterar window.scrollY.
Não alterar document.scrollTop.
Não deslocar verticalmente o Workspace.
Não roubar foco.
Não quebrar navegação por teclado.

Sem etapa atual:

- Não tentar centralizar item inexistente.
- Preservar apresentação informativa.
- Tarefa done pode mostrar trilha concluída.
- Tarefa closed não deve simular conclusão.

### 7. Salvamento da pipeline

Usar tarefas fornecidas em Workspace.tasks,
com pipeline_version conforme D-043.

O tipo TaskSummary atualmente não contém esse campo.

Atualizar tipagem conforme contrato real
de buildWorkspace e demais endpoints.

Se algum endpoint não fornecer versão,
não tornar o campo obrigatório indiscriminadamente
sem verificar os retornos.

PipelineEditor recebe informação reativa de tarefas.

Não criar endpoint novo apenas para esse aviso.

A lista de impacto deriva das tarefas open.

Exibir impacto antes do PUT.

Não esperar tasks_on_older_version do resultado
para fazer o primeiro aviso.

O retorno do PUT continua autoritativo para
confirmar tarefas na versão antiga.

Fluxo:

```text
Editar etapas
      |
Detectar draft alterado
      |
Mostrar tarefas que manterão snapshots
      |
Validar draft
      |
Salvar pipeline
      |
PUT existente
      |
Confirmar versão e tarefas retornadas
      |
Atualizar Workspace
```

Endpoint:

PUT /api/projects/:slug/pipeline

Em caso de falha de validação:

- Preservar draft.
- Exibir erros.
- Focar primeiro campo inválido.

Em caso de perda de conexão:

- Não repetir automaticamente PUT.
- Consultar pipeline salva.
- Reconciliar versão/conteúdo antes de tentar novamente.

Se pipeline externa mudar enquanto drawer aberto:

- Não sobrescrever silenciosamente o rascunho.
- Informar alteração externa.
- Permitir recarregar referência preservando
  o rascunho até decisão explícita.
- Usar mecanismos existentes de concorrência.

Não inventar esquema novo para controle de versão.

Atualizar banner de contrato somente com retorno real.

Salvar como preset continua separado de salvar pipeline.

### 8. Dropzone — sessão e sobrescrita

A máquina de estados atual guarda DropzoneResult
vinculado à chave:

projeto|tarefa|etapa|perfil

Esse vínculo continua correto para o prompt copiável,
mas não é suficiente para o indicador de última gravação.

Separar:

A. Estado operacional do prompt:

- Vinculado ao pacote atual.
- Resetado quando contexto mudar.
- Controla Salvar na Dropzone e Copiar só o prompt.

B. Última gravação conhecida:

- Vinculada ao slug do projeto.
- Mantida em memória durante a sessão.
- Sobrevive à troca de tarefa.
- Não mistura projetos.
- Não é histórico persistente.

Tipo de apresentação sugerido:

```ts
interface DropzoneSessionInfo {
  project: string;
  task: string;
  stage: string;
  path: string;
  overwrite: 'confirmed' | 'unknown';
  observedAt?: number;
}
```

Nome e estrutura são sugestões de UI,
não schema de disco.

Fontes autorizadas:

POST /api/projects/:slug/dropzone

Evento SSE:

dropzone

Payload já fornecido:

```json
{
  "path": "caminho real",
  "stage": "id da etapa",
  "task": "T-NNN"
}
```

GET /api/projects/:slug/dropzone:

Retorna path e exists.

Não usar GET para inventar tarefa/etapa gravada.
GET não fornece esses metadados.

Fluxo:

1. Usuário grava pacote.
2. Backend confirma gravação.
3. Atualizar indicador do projeto.
4. Atualizar DropzoneState operacional.
5. Focar Copiar só o prompt.
6. Enter copia mediante gesto explícito.

Em evento SSE dropzone:

- Atualizar indicador.
- Usar slug da inscrição/contexto correspondente.
- Não usar tarefa atualmente em foco como origem.
- Não modificar automaticamente clipboard.
- Não focar CTA por evento externo.
- Não tratar evento como ingestão.

Se gravação anterior foi conhecida na mesma sessão
e nova gravação distinta estiver confirmada,
informar substituição.

Uma resposta HTTP e seu evento SSE correspondente
não representam duas gravações.

Não contar duplicadamente.
Não declarar sobrescrita por causa da duplicação
HTTP/SSE.

Como payload não possui ID de gravação, não presumir
ordenação perfeita entre resposta HTTP e SSE.

Em casos ambíguos, usar "Dropzone atualizada".

Se outra gravação puder ter substituído o arquivo
referenciado pelo prompt local:

- Invalidar prompt copiável antigo.
- Informar que a Dropzone mudou.
- Oferecer nova gravação explícita.
- Não recopiá-lo como se fosse atual.

Não confundir SSE da própria gravação ainda em voo
com sobrescrita externa confirmada.

Se não for possível determinar com segurança
a correspondência, priorizar estado conservador.

Não criar sidecar ou alterar formato de evento
apenas para exibir esse indicador.

Após reload:

- Informação de existência pode ser consultada.
- Sem dados confiáveis, omitir tarefa/etapa anteriores.
- Não reconstruir metadados fictícios.

Falhas:

- Falha de gravação não atualiza indicador.
- Falha de cópia mantém gravação confirmada.
- Recopiar prompt não grava novamente.
- Não sobrescrever clipboard após evento SSE.

### 9. Status do servidor local

Preservar ConnectionStatus existente.

Estados:

- Conectando.
- Conectado.
- Reconectando.

Não adicionar dashboard de servidor.

Não adicionar controles web de stop/restart/shutdown
nesta tarefa.

D-034 a D-038 e D-045/D-046 continuam pertencendo
à implementação técnica já aprovada.

Não expor token de shutdown no frontend.

Versão do servidor pode ser exibida discretamente
se integração existente fornecer esse dado,
mas não é requisito visual para concluir T-002.

Não inventar sinalização de divergência entre builds
sem fonte autoritativa.

## Componentes

### 1. Mapa de alterações

Trabalhar sobre a estrutura real fornecida.

```text
web/src/
├── api/
│   ├── client.ts                    ALTERAR
│   └── types.ts                     ALTERAR
├── app/
│   ├── AppShell.tsx                  ALTERAR
│   └── NewTaskDialog.tsx             SUBSTITUIR/RETIRAR
├── features/
│   ├── projects/
│   │   ├── QuickSwitcher.tsx        ALTERAR
│   │   └── TaskCreateForm.tsx       NOVO
│   ├── pipeline/
│   │   ├── PipelineEditor.tsx       ALTERAR
│   │   └── PipelineImpactNotice.tsx NOVO OU INLINE
│   └── workspace/
│       ├── Workspace.tsx            ALTERAR
│       ├── WorkspaceHeader.tsx      ALTERAR
│       ├── ActionCard.tsx           ALTERAR
│       ├── PipelineStepper.tsx      ALTERAR
│       ├── DropzoneStatus.tsx       NOVO
│       ├── ConnectionStatus.tsx     PRESERVAR
│       ├── ReadyCard.tsx            AJUSTAR INTEGRAÇÃO
│       └── machine.ts               ALTERAR SE NECESSÁRIO
├── hooks/
│   ├── useWorkspaceState.ts         ALTERAR
│   ├── useQuickSwitcher.ts          REVISAR
│   └── useHandoffPaste.ts           PRESERVAR/TESTAR
└── lib/
    └── handoff.ts                   REVISAR isEditable
```

A localização dos componentes novos é sugerida.

Adaptar convenções reais do repositório.

Não criar estrutura paralela.

### 2. TaskCreateForm

Componente reutilizável.

Interface sugerida:

```ts
interface TaskCreateFormProps {
  projectName: string;
  pipelineVersion?: number;
  onSubmit: (
    title: string,
    goal?: string
  ) => Promise<void>;
  onCancel?: () => void;
}
```

O formulário controla:

- Título.
- Objetivo.
- Validação local.
- Estado de submissão.
- Erro.
- Foco inicial quando acionado.

A autoridade para mutações e reconciliação fica
na camada responsável pelo contexto do projeto.

Reutilizar Field, TextInput, Button e estilos
de textarea existentes.

Sem API duplicada dentro de cada tela.

### 3. API Client

Completar operações:

```ts
createTask(slug, title, goal?)
closeTask(slug, id)
reopenTask(slug, id)
```

Preservar focusTask.

Encerramento usa endpoint existente.
Reabertura usa endpoint aprovado em D-041/D-047.

Confirmar formato real de retorno do endpoint reopen
na implementação técnica.

Usar Workspace retornado ou reconciliar
através de api.workspace.

Não presumir sucesso por status local.

### 4. Máquina de estados

Diferenciar explicitamente:

- no_task
- completed / done
- closed
- estados de etapa open já existentes

Pode-se adicionar CardMode 'closed'
ou manter discriminante equivalente.

Não retornar completed indiscriminadamente
para qualquer status diferente de open.

Não deixar tarefa closed/done elegível
para paste de handoff.

TaskCreateForm expandido é estado de apresentação.

Não gravar esse modo em STATE.md.

### 5. Design System

Preservar os tokens existentes.

Não criar nova paleta.

Reutilizar:

| Semântica | Tokens/classes existentes |
|---|---|
| Fundo | canvas |
| Superfície | surface |
| Superfície elevada | raised |
| Texto | fg |
| Texto secundário | muted |
| Bordas | line / control |
| Ação principal | primary / on-primary |
| Informação | info / info-bg |
| Atenção | warning / warning-bg |
| Sucesso | success / success-bg |
| Erro | danger / danger-bg |

Aplicações:

- Tarefa em foco: texto e destaque primário discreto.
- Tarefa aberta: neutro.
- Tarefa encerrada: neutro, não erro.
- Tarefa concluída: sucesso.
- Impacto de versão: informação ou atenção.
- Dropzone confirmada: sucesso discreto.
- Sobrescrita esperada: informação.
- Falha de gravação: danger.

Não usar vermelho para representar tarefa
encerrada normalmente.

Identidade de ferramenta continua independente
da cor de estado.

Geometria:

- Grid de 4px.
- Padding compacto 12px.
- Espaçamento entre grupos 12–16px.
- Altura mínima de ações: 44px.
- Texto de corpo e controles: 14px.
- Metadados: 12px.
- Títulos: 16–20px.
- Bordas e raios já definidos em T-001.

Formulário de criação:

- Campos largura total.
- Textarea inicial de 3–4 linhas.
- Permitir redimensionamento vertical.
- Sem altura fixa incompatível com zoom.
- Labels visíveis.
- Objetivo marcado como opcional.
- Não depender de placeholder como label.

Acessibilidade:

- WCAG AA.
- Foco visível.
- aria-live para resultados assíncronos.
- role=alert em erros importantes.
- Não depender apenas de cor.
- Reduced motion.
- Focus trap apenas em overlays.
- Restaurar foco ao controle apropriado.

## Decisões Travadas

- D-048: A criação de tarefa usa um único TaskCreateForm
  com título obrigatório e objetivo opcional, reutilizado
  inline no QuickSwitcher e nos estados sem tarefa ou
  concluído do Workspace, sem nova tela ou segundo modal.

- D-049: O ciclo de tarefas diferencia visualmente open,
  closed e done; encerramento é ação secundária com
  confirmação simples, e reabertura é ação explícita
  no QuickSwitcher conforme D-041 e D-047. Não reinicia
  a pipeline nem altera o snapshot.

- D-050: Mutações de contexto iniciadas pela UI são
  coordenadas com ingestão e gravação Dropzone em voo;
  bloquear ações concorrentes locais e reconciliar
  resultados com o servidor antes de repetir operações
  cujo resultado seja desconhecido.

- D-051: PipelineStepper centraliza apenas seu contêiner
  com scrollTo conforme D-039, reage à identidade da
  tarefa/etapa, respeita reduced motion e não recentraliza
  em atualizações SSE sem mudança relevante.

- D-052: PipelineEditor apresenta, antes de salvar
  alterações de etapas, IDs, títulos e versões das tarefas
  abertas que manterão seus snapshots; não bloqueia
  edição simplesmente por existirem tarefas abertas,
  nem migra tarefas existentes.

- D-053: A última gravação conhecida da Dropzone é
  informação de sessão vinculada ao projeto, separada
  do estado operacional do prompt. Usa resposta HTTP e
  evento SSE existentes, não cria sidecar, não inventa
  metadados e não afirma sobrescrita sem evidência.

## Critérios de Validação

### 1. Ordem de implementação

Respeitar a revisão Gemini anterior.

Primeiro:

1. Implementar requisitos técnicos D-033 a D-047.
2. Verificar contratos reais do backend.
3. Atualizar tipos e API Client.
4. Consolidar ciclo de tarefas.
5. Corrigir PipelineStepper.
6. Implementar aviso de versionamento.
7. Implementar indicador Dropzone.
8. Executar testes de regressão.
9. Reconstruir frontend.
10. Validar execução real.

A ordem pode ser adaptada às dependências reais.

### 2. Criação de tarefas

- [ ] Ctrl+K abre QuickSwitcher.
- [ ] Nova tarefa abre formulário dentro do mesmo Dialog.
- [ ] Nenhum segundo modal é montado.
- [ ] Título recebe foco.
- [ ] Título vazio não submete.
- [ ] Título apenas com espaços não submete.
- [ ] Objetivo opcional funciona.
- [ ] Objetivo com múltiplas linhas funciona.
- [ ] Objetivo chega ao backend.
- [ ] Enter no objetivo não submete.
- [ ] Enter no título cria tarefa válida.
- [ ] Nova tarefa passa a ficar em foco.
- [ ] Tarefa anterior permanece preservada.
- [ ] Cancelar não cria tarefa.
- [ ] Erro mantém formulário.
- [ ] Clique/Enter repetido não duplica criação.
- [ ] Resposta perdida não gera retry cego.
- [ ] Workspace vazio permite criar tarefa.
- [ ] Workspace concluído permite criar inline.
- [ ] Histórico continua acessível.

### 3. Encerramento e reabertura

- [ ] Ação Encerrar disponível para tarefa open.
- [ ] Ação não compete com Copiar pacote.
- [ ] Confirmação simples identifica a tarefa correta.
- [ ] Cancelar mantém tarefa intacta.
- [ ] Encerrar preserva histórico.
- [ ] Encerrar preserva snapshot.
- [ ] Closed não aparece como Concluída.
- [ ] Done aparece como Concluída.
- [ ] QuickSwitcher lista tarefas encerradas.
- [ ] QuickSwitcher lista tarefas concluídas.
- [ ] Reabrir closed mantém etapa original.
- [ ] Reabrir done restaura última etapa do snapshot.
- [ ] Ambas passam a ficar em foco.
- [ ] Reabertura não reinicia pipeline.
- [ ] Reabertura não cria tarefa nova.
- [ ] Histórico anterior continua disponível.
- [ ] Nenhuma operação modifica tarefa diferente
      da selecionada.

### 4. Concorrência e contexto

- [ ] Ctrl+K durante ingestão não troca contexto.
- [ ] Botão do cabeçalho respeita busy.
- [ ] Encerrar durante ingestão indisponível.
- [ ] Criar/reabrir durante ingestão indisponível.
- [ ] Troca de contexto durante gravação Dropzone
      em voo indisponível.
- [ ] Ingestão durante mutação de contexto indisponível.
- [ ] Respostas atrasadas não contaminam outro projeto.
- [ ] QuickSwitcher não mostra tarefas de outro projeto.
- [ ] SSE externo atualiza estado real.
- [ ] Reload não fabrica estado de envio.
- [ ] Browser Back/Forward não mistura resultados.

### 5. Clipboard

- [ ] Ctrl+V na busca cola texto normalmente.
- [ ] Ctrl+V no título cola texto normalmente.
- [ ] Ctrl+V no objetivo cola texto normalmente.
- [ ] HANDOFF colado no objetivo não é ingerido.
- [ ] Ctrl+V em textarea mantém comportamento nativo.
- [ ] Ctrl+V em contenteditable não ingere.
- [ ] Ctrl+V em descendente de contenteditable
      não ingere.
- [ ] Overlays impedem ingestão global.
- [ ] Paste no Workspace elegível continua funcionando.
- [ ] D-025 continua funcionando.
- [ ] Clipboard não é sobrescrito por effect ou SSE.
- [ ] Copiar só o prompt exige gesto explícito.

### 6. QuickSwitcher e acessibilidade

- [ ] Grupos de tarefas corretos.
- [ ] Busca por ID funciona.
- [ ] Busca por título funciona.
- [ ] Busca sem resultados apresenta estado vazio.
- [ ] Erro de carregamento não parece lista vazia.
- [ ] Setas ignoram opções desabilitadas.
- [ ] Enter executa somente opção válida.
- [ ] Sem índice negativo.
- [ ] aria-activedescendant sempre válido.
- [ ] Sem botões aninhados em role=option.
- [ ] Tab percorre campos do formulário corretamente.
- [ ] Esc respeita estado busy.
- [ ] Foco restaurado após fechar overlay.
- [ ] Sucesso de criação/reabertura prepara CTA correto.

### 7. PipelineStepper

Testar em navegador real:

- [ ] 360px.
- [ ] 400px.
- [ ] 480px.
- [ ] 768px.
- [ ] 1440px.
- [ ] Pipeline de 1 etapa.
- [ ] Pipeline de 5 etapas.
- [ ] Pipeline de 10 ou mais etapas.
- [ ] Etapa ativa inicial.
- [ ] Etapa ativa intermediária.
- [ ] Etapa ativa final.
- [ ] Primeira renderização sem animação.
- [ ] Troca de etapa com animação suave.
- [ ] Troca de tarefa com mesmo índice ativo.
- [ ] Troca de tarefa com mesmo número de etapas.
- [ ] Reduced motion sem animação.
- [ ] Sem movimento vertical da página.
- [ ] Sem scrollIntoView no PipelineStepper.
- [ ] SSE irrelevante não recentraliza trilha.
- [ ] Rolagem manual continua funcionando.
- [ ] Redimensionamento recalcula centralização.
- [ ] Labels longos não causam overflow de página.
- [ ] Etapa atual totalmente visível.
- [ ] aria-current correto.

### 8. PipelineEditor

- [ ] Aviso prévio aparece antes de salvar.
- [ ] Lista inclui todas as tarefas abertas.
- [ ] Tarefa ativa identificada.
- [ ] Versão individual correta.
- [ ] Tarefas em versões diferentes são distinguidas.
- [ ] Tarefas closed/done não entram na contagem open.
- [ ] Estado sem tarefas abertas correto.
- [ ] Erro de consulta não vira contagem zero.
- [ ] Lista extensa permite expansão inline.
- [ ] Cancelar preserva pipeline salva.
- [ ] Salvar não migra tarefas antigas.
- [ ] Novas tarefas usam versão salva.
- [ ] Contrato desatualizado aparece corretamente.
- [ ] Resposta perdida é reconciliada.
- [ ] Preset não aplica draft implicitamente.

### 9. Dropzone

- [ ] Primeira gravação confirmada mostra tarefa/etapa.
- [ ] Segunda gravação distinta informa substituição
      quando confirmada.
- [ ] Resposta HTTP + SSE não simula duas gravações.
- [ ] Indicador permanece ao trocar tarefa.
- [ ] Indicador não mistura projetos.
- [ ] Evento SSE atualiza indicador.
- [ ] Evento externo não altera clipboard.
- [ ] Evento externo não rouba foco.
- [ ] Prompt antigo inválido não é oferecido como atual.
- [ ] Caminho exibido é real.
- [ ] Caminho longo quebra linha.
- [ ] Falha de gravação não gera sucesso.
- [ ] Falha de cópia não apaga gravação.
- [ ] Recópia não grava novamente.
- [ ] Reload não inventa tarefa/etapa anteriores.
- [ ] Nenhum sidecar criado.
- [ ] Nenhum modal adicional.
- [ ] Dropzone não pode ser gravada na etapa Claude Code.
- [ ] D-033 e D-040 preservadas.

### 10. Servidor e CLI — escopo já aprovado

Não substituir requisitos técnicos do Gemini
por esta especificação visual.

Validar:

- [ ] aihub open libera terminal.
- [ ] aihub serve mantém foreground.
- [ ] aihub open --foreground funciona.
- [ ] Processo filho sem shell.
- [ ] Lock global impede servidores duplicados.
- [ ] Lock liberado em finally.
- [ ] Log truncado em nova subida.
- [ ] Health responde antes de abrir navegador.
- [ ] Identificador de build disponível no health.
- [ ] Versão divergente gera aviso.
- [ ] Shutdown valida token com timingSafeEqual.
- [ ] Shutdown responde antes de fechar socket.
- [ ] Stop verifica identidade do processo.
- [ ] Restart funciona.
- [ ] Windows real: PowerShell.
- [ ] Windows real: terminal integrado do VS Code.
- [ ] POSIX: server.json com mode 0o600,
      quando ambiente disponível.
- [ ] pack --dropzone funciona.
- [ ] pack --dropzone --no-copy não copia.
- [ ] pack --dropzone --print imprime prompt reduzido.
- [ ] Claude Code rejeita pack --dropzone.
- [ ] README aponta para DECISIONS.md sem intervalos fixos.
- [ ] run.md reforça geração/ingestão do handoff final.

Se ambiente real não estiver disponível,
marcar verificação manual como pendente.

Não afirmar execução em Windows sem teste real.

### 11. Regressão visual

- [ ] Tema claro.
- [ ] Tema escuro.
- [ ] Tema sistema.
- [ ] Contraste AA.
- [ ] Zoom 200%.
- [ ] Controles principais com alvo de 44px.
- [ ] Sem overflow horizontal do documento.
- [ ] Formulários sem corte a 360px.
- [ ] QuickSwitcher sem corte a 400px.
- [ ] Drawer com conteúdo rolável.
- [ ] Rodapé do PipelineEditor acessível.
- [ ] CTA principal preservado.
- [ ] Alertas anteriores preservados.
- [ ] Histórico preservado.
- [ ] Decisões preservadas.
- [ ] Wizard preservado.
- [ ] Sem mudanças desnecessárias nos tokens.

Verificar overflow usando dimensões reais,
não apenas ocultando conteúdo com overflow-x:hidden.

### 12. Testes automatizados

Usar infraestrutura existente:
Vitest, Testing Library e testes de integração.

Estender prioritariamente:

- appshell.test.tsx
- workspace.flow.test.tsx
- machine.test.ts
- dropzone.test.tsx
- pipeline.test.tsx
- browser-audit.mjs

Adicionar testes específicos conforme necessidade:

- task-create.test.tsx
- quick-switcher.test.tsx
- pipeline-stepper.test.tsx
- dropzone-status.test.tsx

Nomes sugeridos, não obrigatórios.

Testes de scroll em jsdom devem simular geometria
e verificar chamada de scrollTo.

Teste unitário não comprova ausência de deslocamento
vertical em navegador real.

Validar com browser-audit existente.

Usar testes unitários para transições e estados.
Usar testes de integração para contratos e operações.
Usar navegador real para clipboard, foco e geometria.

Executar:

- Suite de testes core/CLI existente.
- Suite de testes server existente.
- Suite Vitest frontend existente.
- Typecheck.
- Build.
- Auditoria de navegador disponível.

Não atualizar dependências indiscriminadamente.

### 13. Definition of Done

T-002 estará pronta quando:

- Ciclo criar → trabalhar → encerrar → reabrir
  funcionar sem novas telas.
- Objetivo opcional for persistido corretamente.
- PipelineStepper não deslocar a página.
- Impacto de versionamento estiver visível antes de salvar.
- Dropzone exibir última gravação confiável da sessão.
- Clipboard continuar obedecendo D-025 e D-042.
- Requisitos técnicos aprovados pelo Gemini estiverem
  implementados e verificados.
- Testes anteriores e novos passarem.
- Build atualizado estiver disponível.
- Pendências de verificação manual estiverem documentadas.

### 14. Relatório de implementação

Claude Code deverá entregar:

- Resumo das alterações.
- Arquivos modificados.
- Decisões respeitadas.
- Testes executados.
- Quantidade real de testes aprovados/falhos.
- Resultado do typecheck e build.
- Evidências da auditoria responsiva.
- Verificações manuais pendentes.
- Eventuais limitações ou divergências de contrato.
- Handoff final de implementação.

Não encerrar T-002 manualmente antes de gerar
e ingerir seu handoff final, salvo decisão explícita
do usuário.

### Nota de origem e limitações

Esta especificação foi elaborada com base no STATE.md,
DECISIONS.md D-001 a D-047, revisão Gemini e arquivos
frontend/server fornecidos no pacote T-002.

Foram inspecionados componentes React, API Client,
tipos, rotas de servidor, máquina de estados,
hooks de clipboard e tokens existentes.

Não houve execução do repositório nesta etapa.

Wireframes, microcopy, agrupamentos, componente
TaskCreateForm e estratégia de apresentação são
decisões de UI/UX propostas neste handoff.

Não representam funcionalidades já implementadas
ou testes aprovados.

Em conflito técnico, preservar decisões anteriores
e contratos autoritativos, documentando a divergência.

<!-- HANDOFF:END -->
