<!-- HANDOFF:START -->
---
project: ai-handoff-hub
task: T-005
stage: uiux
from: chatgpt
next: implementacao
pipeline_version: 1
---
# HANDOFF: UI/UX — Economia de Contexto no Claude Code

## Restrições Aplicáveis

D-003, D-011, D-014, D-015, D-020, D-021,
D-024, D-025, D-026, D-027, D-028, D-029,
D-031, D-044, D-050, D-054, D-087, D-095,
D-098, D-099, D-104 (revisada por D-120),
D-105, D-115, D-117, D-118, D-119, D-120,
D-121, D-122, D-123, D-124, D-125, D-126,
D-127, D-128, D-129, D-130, D-131, D-132,
D-133, D-134, D-135.

Preservar todas as demais decisões vigentes.
Não carregar decisões sem relação com o módulo
apenas para repetir o histórico do projeto.

## Telas

Evoluir o ClaudeCodeCard existente.
Não criar nova tela ou segunda pipeline.

Wireframe prioritário 360–480px:

```text
┌───────────────────────────────────┐
│ >_ Claude Code        Aguardando │
│ Implementação · Etapa atual      │
│                                   │
│ Plano de execução        1 de 2  │
│ ━━━━━━━━━━━━━━━━━╸─────────────── │
│                                   │
│ ✓ backend      Checkpoint salvo  │
│ ◉ web              Próxima parte │
│                                   │
│ /hub-run web                      │
│                                   │
│ Projeto: AI Handoff Hub          │
│ Tarefa: T-005 · Economia ...     │
│ Pasta: caminho real              │
│                                   │
│ [ Copiar /hub-run web  Enter ↵ ] │
│                                   │
│ Após salvar o checkpoint, rode   │
│ /clear antes do próximo /hub-run.│
└───────────────────────────────────┘
```

Preservar identificação de projeto, tarefa,
pasta e alerta de divergência do terminal.

Estados:
- Sem plano: card legado com /hub-run.
- Plano pendente: primeira parte sem checkpoint.
- Parte em execução: destaque no marcador part.
- Checkpoint salvo: check verde e texto.
- Todos os checkpoints: /hub-run para finalização.
- Dados ausentes: não inventar progresso.

A lista de partes é informativa, não navegável.
Não adicionar controles para marcar manualmente
uma parte como concluída.

Um CTA dominante, sempre de cópia.

Aviso de comandos desatualizados:
inline no topo do ClaudeCodeCard, evitando
duplicidade com AlertStrip.

Microcopy:
"Comandos do Hub desatualizados"
"Atualize os comandos instalados no terminal."

Comando secundário copiável:
aihub install-commands --force

Para instalação parcial, mencionar comandos
ausentes sem confundir com divergência de versão.

O aviso não bloqueia o CTA principal.

## Fluxos

### Execução por partes

1. Copiar /hub-run backend.
2. Executar briefing direcionado.
3. Implementar e testar o módulo.
4. Salvar checkpoint confirmado no disco.
5. Hub atualiza via SSE.
6. Usuário executa /clear manualmente.
7. Copiar /hub-run web.
8. Implementar, testar e salvar checkpoint.
9. Executar /clear.
10. Copiar /hub-run para finalização.
11. Executar validação integrada e ingerir handoff.
12. Limpar checkpoints conforme D-128.

Nunca executar /clear automaticamente.
Nunca sugerir /clear antes de confirmar
a gravação do checkpoint.

Checkpoints não avançam a pipeline.
A ingestão autoritativa determina conclusão.

Se houver checkpoint ausente, não apresentar
a parte como concluída.

O marcador running indica registro de execução,
não comprovação de processo ativo.

Se a última parte registrada possuir checkpoint,
priorizar semanticamente "Checkpoint salvo"
e indicar a próxima parte pendente.

Não emitir alerta de sessão longa com base
em duração ou started_at.

### Atualização do Workspace

Usar mecanismos existentes de SSE, changed,
reconexão e retorno à aba.

Mudança de checkpoint atualiza lista,
progresso e comando disponível.

Não escrever no clipboard automaticamente.
Não roubar foco por atualização passiva.
Não acrescentar polling.

Preservar foco de runRef após ingestão
que avance para a etapa Claude Code.

### Finalização

Quando todas as partes tiverem checkpoint:
"Todas as partes possuem checkpoint.
Falta a validação e o handoff final."

O CTA copia /hub-run.

O comando sem parte deve reconhecer este estado
e partir para validação integrada e entrega,
sem repetir automaticamente toda implementação.

Sem plano, manter execução convencional.

### Correção do Explorer

Preservar targets enumerados de open-in.
Sem caminhos livres ou shell.

Processos GUI devem usar windowsHide:false.
Processos de console mantêm windowsHide:true.

Feedback confirma solicitação ao sistema,
não visibilidade da janela.

## Componentes

Evoluir, sem duplicar:

- ClaudeCodeCard.tsx
- Workspace.tsx
- ActionCard.tsx, se necessário
- web/src/api/types.ts
- useWorkspaceState.ts, se necessário
- web/src/test/fake.ts

Componente opcional:
ExecutionPlanList.tsx

Derivar o comando de uma fonte única para:
- Texto exibido.
- CTA.
- Clipboard.
- Toast de confirmação.

Contrato sugerido para alinhamento com o core:

```ts
interface ExecutionPart {
  id: string;
  label: string;
}

interface ClaudeCodeStatus {
  command: string;
  status: 'waiting' | 'running' | 'completed';
  started_at?: string | null;
  part?: string | null;
  plan?: ExecutionPart[];
  checkpoints?: string[];
}
```

O core é a autoridade sobre parsing e IDs.
Adaptar ao formato efetivo retornado pelo servidor.
Não implementar parser de Markdown no React.

Status de commands:
installed, outdated, missing,
conforme revisão Gemini.

Compatibilidade com servidor anterior:
campos novos ausentes não quebram o card.
Exibir fluxo convencional quando não houver
informação de plano.

Design System:
tokens semânticos existentes, ToolBadge,
Button, Notice e Badge.

- Verde: checkpoint salvo.
- Amarelo: execução registrada ou aviso.
- Primary: próxima parte.
- Muted: pendente.
- Barra de progresso opcional, com contagem
  textual e nome acessível.
- Fonte monoespaçada para comandos.
- Alvos interativos de 44px.
- CTA de 48px.
- Caminhos e comandos extensos quebram linha.

Não criar novas dependências.

## Plano de Execução

### Parte: backend

**Arquivos Alvo:**

- src/core/open-in.js
- src/core/ingest.js
- src/core/run.js
- src/core/state-writer.js
- src/core/brief.js (novo)
- src/core/commands-status.js (novo)
- src/cli/commands/brief.js (novo)
- src/cli/commands/stage.js
- src/cli/commands/open.js
- src/cli/index.js
- src/server/watcher.js
- src/server/workspace.js
- claude-commands/hub-run.md
- templates/gitignore.txt
- .ai-pipeline/.gitignore
- templates/stages/{analise,revisao,uiux}.md
- .ai-pipeline/templates/{analise,revisao,uiux}.md
- README.md

**Implementação:**

1. Corrigir launchDetached para GUI visível.
   Manter windowsHide:true em where/git e
   subprocessos de console.

2. Adicionar prefixo T-NNN ao campo de origem
   de novas decisões. Preservar entradas antigas
   e formato de DECISIONS.md.

3. Implementar aihub brief:
   - Somente stdout, sem gravar briefing.
   - Tarefa, etapa, objetivo e estimativa.
   - Decisões por origem da tarefa e IDs citados
     individualmente nos handoffs.
   - Remover intervalos antes da extração de IDs.
   - Não utilizar fallback de últimas N decisões.
   - Último handoff ou parte solicitada.
   - Checkpoints da etapa atual em ordem.
   - Rodapé indicando total de decisões e
     busca direcionada com grep.
   - Parte posicional ou --part.
   - --full-decisions e --json.
   - Parte inexistente: fallback integral com aviso.

4. Parser compartilhado do Plano de Execução:
   - ## Plano de Execução
   - ### Parte: nome
   - Normalização tolerante conforme Gemini.
   - Usar mesmos IDs no brief, checkpoint e API.
   - Não duplicar parser no frontend.
   - Não misturar partes com IDs normalizados
     coincidentes; tratar ambiguidade explicitamente.

5. Checkpoints:
   - aihub stage start --part <nome>
   - aihub stage checkpoint --part <nome>
     (--file <arq> | -)
   - Limite de 4 KB.
   - Sanitização via slugify.
   - Isolamento por tarefa e etapa corrente.
   - Escritas respeitam locks existentes.
   - Limpeza via clearTaskRun em ingestCore
     bem-sucedido e setTaskStage.
   - Dry-run não remove checkpoints.
   - tasks/*/run/ ignorado pelo Git.
   - watcher classifica checkpoints como run.

   Conteúdo recomendado de checkpoint:
   objetivo, arquivos alterados, contratos novos,
   testes executados, resultados e pendências.

   Não incluir logs extensos, código integral,
   segredos ou transcrições da sessão.

6. Expor plan, part e checkpoints no Workspace.
   Backend deve fornecer dados suficientes
   para determinar próxima parte sem ambiguidades.

7. Checar slash commands instalados:
   respeitar commandsTarget e
   AIHUB_CLAUDE_COMMANDS_DIR.
   Distinguir instalação ausente de parcial.
   Não emitir aviso de atualização quando
   nenhum comando estiver instalado.

8. Atualizar hub-run.md:
   - aihub brief $ARGUMENTS.
   - Não reler STATE/DECISIONS/handoff já
     representados no brief sem necessidade.
   - Leitura de código direcionada ao módulo.
   - Busca de decisões adicionais por grep.
   - Testes direcionados primeiro.
   - node --test --test-reporter=dot.
   - vitest --reporter=dot.
   - Suíte integral uma vez na finalização,
     salvo necessidade técnica justificada.
   - Auditoria de navegador apenas sob demanda.
   - Checkpoint antes de orientar /clear.
   - Relatório final compacto.

   Caso todas as partes tenham checkpoint,
   /hub-run sem argumento conduz à finalização.
   Não reimplementar módulos por padrão.

9. Atualizar templates embutidos e deste repo:
   linha/seção Restrições Aplicáveis e plano
   opcional em revisão/UIUX.

   Não alterar required_sections, pipeline,
   CONTRACT.md ou CLAUDE.md automaticamente.

**Casos de Teste:**

- GUI Windows com windowsHide:false.
- Console mantém windowsHide:true.
- Origem de decisões novas e leitura das antigas.
- Brief filtra decisões por tarefa e referências.
- Intervalos não puxam suas pontas.
- D-NEW legado não gera referência fictícia.
- Parte posicional e --part equivalentes.
- Recorte preserva seções externas ao plano.
- Fallback por parte inexistente com aviso.
- --full-decisions funciona.
- --json válido.
- Checkpoint até 4 KB.
- Checkpoint acima do limite rejeitado.
- Nome vazio ou inseguro rejeitado.
- Normalização consistente entre CLI e API.
- Limpeza isolada por tarefa.
- Dry-run preserva arquivos.
- Watcher emite atualização de run.
- Checkpoints ignorados pelo Git.
- Comandos atuais não geram alerta.
- Comandos divergentes geram alerta.
- Instalação parcial gera alerta.
- Instalação ausente não gera falso positivo.
- Variável de diretório respeitada nos testes.

Executar testes direcionados do core/CLI/server.
Registrar checkpoint backend após validação.

### Parte: web

**Arquivos Alvo:**

- web/src/api/types.ts
- web/src/features/workspace/ClaudeCodeCard.tsx
- web/src/features/workspace/Workspace.tsx
- web/src/features/workspace/ActionCard.tsx,
  se necessário
- web/src/hooks/useWorkspaceState.ts,
  se necessário
- web/src/test/fake.ts
- Testes Vitest correspondentes.

**Implementação:**

1. Consumir contrato do backend implementado.
   Não reconstruir parsing do plano na UI.

2. Lista compacta de partes:
   - Ordem fornecida pelo core.
   - ✓ somente quando houver checkpoint.
   - Destaque na parte em execução sem checkpoint.
   - Destaque na próxima parte pendente.
   - Contagem de checkpoints associados ao plano.
   - Sem botões de avanço ou conclusão manual.

3. Derivar CTA:
   - Sem plano: /hub-run.
   - Plano: /hub-run <primeiro id sem checkpoint>.
   - Todos com checkpoint: /hub-run.

   Durante execução registrada, indicar situação
   e evitar instrução que incentive uma segunda
   execução concorrente.

   Manter possibilidade de copiar o comando
   conforme D-130.

4. Preservar forwardRef do CTA e foco runRef.
   Clipboard somente dentro do gesto do usuário.
   Em falha de clipboard, comando continua
   selecionável para cópia manual.

5. Dica fixa de /clear entre partes.
   Sem temporizador ou alerta de duração.
   Explicitar que checkpoint vem antes de /clear.

6. Aviso de slash commands desatualizados:
   - Notice compacto no card Claude Code.
   - Detectar divergência ou instalação parcial
     a partir do backend.
   - Não inferir versão instalada.
   - Copiar comando de atualização como ação
     secundária e explícita.
   - Não executar instalação pela UI.

7. Ajustar feedback em Workspace.tsx:

   folder:
   "Solicitado ao sistema abrir a pasta."

   dropzone:
   "Solicitado ao sistema abrir a Dropzone."

   vscode:
   "Solicitado ao sistema abrir o VS Code."

   Preservar erros acionáveis da T-004.

8. Aproveitar atualizações SSE existentes.
   Evento run deve atualizar Workspace sem
   reconstruir pacote web desnecessariamente.

   Após checkpoint, o CTA muda sem cópia,
   avanço de pipeline ou mudança de foco.

9. Manter temas claro/escuro/sistema,
   reflow, teclado e layout de 360–480px.

**Casos de Teste:**

- Sem plano: copia /hub-run.
- Plano backend/web: copia /hub-run backend.
- Checkpoint backend: copia /hub-run web.
- Todos com checkpoint: copia /hub-run.
- Texto, botão, clipboard e toast coerentes.
- Parte running com indicação correta.
- Checkpoint prevalece sobre marcador antigo.
- Todos com checkpoint não conclui tarefa.
- Checkpoint de outra tarefa não conta.
- Resposta sem campos novos não quebra card.
- Atualização SSE não escreve no clipboard.
- F5 recupera progresso real.
- Nenhum avanço por checkpoint.
- Dica de /clear visível.
- Nenhum aviso baseado em duração.
- Aviso de commands aparece quando necessário.
- Instalação ausente não gera falso positivo.
- Copiar comando de atualização não o executa.
- Feedback open-in utiliza "Solicitado".
- Alvos de 44px e foco visível.
- Sem overflow em 360, 400 e 480px.
- Caminho de projeto longo.
- Contraste claro e escuro.

Executar testes direcionados frontend.
Registrar checkpoint web.

## Decisões Travadas

- D-136: O plano de execução é apresentado
  dentro do ClaudeCodeCard existente como lista
  informativa, com contagem de checkpoints,
  estados textuais e um único CTA dominante.
  Não constitui uma segunda pipeline nem oferece
  conclusão manual de partes.

- D-137: Checkpoints representam progresso
  persistido, não conclusão da tarefa. Quando
  todas as partes possuem checkpoint, o card
  oferece /hub-run para validação integrada
  e handoff final, sem reimplementar as partes
  automaticamente.

- D-138: A apresentação, o CTA e a cópia do
  comando usam a mesma derivação. Atualizações
  de checkpoint via SSE não escrevem no clipboard,
  não avançam a etapa e não roubam foco.

- D-139: O aviso de slash commands desatualizados
  fica inline no ClaudeCodeCard, sem duplicação
  no AlertStrip, com ação secundária de copiar
  aihub install-commands --force. A instalação
  permanece uma ação explícita no terminal.

## Critérios de Validação

### Finalização integrada

Após os checkpoints:

- Executar suíte completa core/CLI/server.
- Executar suíte completa frontend.
- Executar typecheck e build.
- Usar reporters compactos.
- Investigar falhas específicas, sem repetir
  logs extensos de testes aprovados.
- Preservar funcionalidades T-001 a T-004.
- Não alterar pipeline/CONTRACT/CLAUDE.md.
- Não criar commits apenas para sincronizar.
- Documentar testes não executados.

Validação de navegador:
solicitada de forma direcionada para o card
Claude Code em 360–480px, incluindo estados,
contraste, foco e ausência de overflow.

Não repetir toda auditoria histórica do Hub
sem regressão que justifique.

### Windows real — obrigatório

- Abrir pasta sem janela do Explorer previamente
  aberta.
- Hub rodando em segundo plano.
- Confirmar visualmente que o Explorer abre.
- Mostrar arquivo na Dropzone.
- Caminhos com espaços e acentos.
- Abrir no VS Code.
- Nenhuma janela de console piscando nos
  subprocessos que deveriam ficar ocultos.

Mocks não substituem validação visual real.

Se o Claude Code não puder observar a janela,
solicitar confirmação manual do usuário e
registrar a pendência. Não declarar sucesso
visual baseado apenas no spawn do processo.

### Bootstrap da própria T-005

A tarefa pode começar com o hub-run antigo.

Após implementar backend:
- Verificar commands-status.
- Informar necessidade de instalar comandos novos.
- Usar aihub install-commands --force somente
  mediante ação/autorização explícita.
- Confirmar checkpoint backend antes de /clear.
- Validar que a próxima sessão consegue
  usar aihub brief e recuperar o checkpoint.

Não presumir que a versão nova já está
disponível na sessão corrente.

### Benchmark obrigatório de contexto

No mesmo estado da T-005, comparar:

A. Fluxo legado:
STATE.md + DECISIONS.md completo + último handoff.

B. aihub brief sem parte.

C. aihub brief backend.

D. aihub brief web.

Usar o mesmo estimador para todas as medições.
Registrar se há checkpoints presentes.

Calcular:
economia (%) = (A - resultado) / A * 100.

Informar também:
- Quantidade total de decisões.
- Quantidade de decisões relevantes.
- Tokens estimados de cada briefing.
- Tamanho dos checkpoints.
- Diferença absoluta e percentual.
- Estimativas versus consumo real, se disponível.

Não confundir redução do briefing inicial
com redução comprovada de toda a sessão.

Não prometer economia percentual antes de medir.

Registrar também o tamanho do próprio handoff
UI/UX, permitindo avaliar a redução de
redundância em relação às etapas anteriores.

### Relatório final

Produzir handoff compacto contendo:

- Implementação realizada.
- Arquivos principais.
- Testes e contagens reais.
- Build/typecheck.
- Validação do Explorer.
- Funcionamento dos checkpoints.
- Atualização dos slash commands.
- Benchmark de contexto.
- Limitações e pendências.
- Novas decisões, se necessárias.

A T-005 termina pela ingestão autoritativa
do handoff final, não pelos checkpoints.

### Limitações da etapa UI/UX

Especificação baseada no pacote fornecido,
revisão Gemini e frontend atual.

Não houve execução do repositório, benchmark
real ou validação do Explorer nesta etapa.

Corrigido o caminho indicado pela revisão:
web/src/api/types.ts é o arquivo de tipos atual.

A forma visual do progresso e a microcopy
são propostas desta etapa.

<!-- HANDOFF:END -->
