<!-- HANDOFF:START -->
---
project: ai-handoff-hub
task: T-006
stage: uiux
from: chatgpt
next: implementacao
pipeline_version: 1
---
# HANDOFF: UI/UX — Salto de Automação

## Telas

### 1. Direção geral

Evoluir incrementalmente o Workspace existente, sem redesenhar o Hub.

A T-006 introduz três capacidades:

- MCP local para execução pelo Claude Code.
- Links configuráveis para abertura das ferramentas web.
- Inbox assistida com validação e ingestão explícita.

Preservar integralmente clipboard, Dropzone, Raio-X, perfis, templates, checkpoints, histórico, decisões, troca de tarefas e funcionamento offline dos recursos locais.

Conforme D-144, não implementar runners headless, APIs de modelos, extensão de navegador ou ingestão automática da Inbox.

A automação deve reduzir etapas operacionais sem retirar do usuário o controle sobre a pipeline.

### 2. Workspace — etapas de ferramentas web

Manter ActionCard e ReadyCard como centro operacional.

Exemplo conceitual:

```text
┌────────────────────────────────────┐
│ ChatGPT        Aguardando retorno   │
│ UI/UX · Etapa atual                │
│                                    │
│ Tokens estimados                   │
│ ███████████████░░░░                │
│                                    │
│ Perfil: frontend              ▾    │
│                                    │
│       Cole o handoff aqui          │
│              Ctrl + V              │
│                                    │
│ [ Copiar pacote novamente       ]  │
│ [ Abrir ChatGPT ↗                ]  │
└────────────────────────────────────┘
┌────────────────────────────────────┐
│ Inbox                    1 arquivo │
│ retorno-uiux.md                    │
│ ✓ Validado                         │
│ UI/UX → Implementação              │
│ [ Ingerir handoff               ]  │
└────────────────────────────────────┘
```

O exemplo é ilustrativo. Não substituir os componentes existentes por uma nova composição visual completa.

#### Links de ferramentas

Adicionar uma âncora secundária junto ao CTA operacional das etapas web.

Rótulos derivados de TOOL_LABEL:

- Abrir Gemini ↗
- Abrir Claude Web ↗
- Abrir ChatGPT ↗
- Abrir Outro ↗, quando aplicável.

Usar exclusivamente a URL resolvida pelo servidor em `stage_tool_url`, conforme D-158.

Comportamento:

- Exibir apenas quando houver URL HTTPS válida.
- Usar `target="_blank"` e `rel="noopener noreferrer"`.
- Não abrir a ferramenta automaticamente após copiar.
- Não copiar automaticamente ao abrir.
- Não utilizar window.open como consequência de efeitos ou chamadas assíncronas.
- Não confundir abertura do link com envio de pacote.
- Preservar a regra de conversa nova por etapa (D-022).

O link pode apontar para um Project, Gem ou página inicial configurada pelo usuário. O Hub não garante criação de conversa nova, disponibilidade do serviço ou autenticação no destino.

Em 360–480px, colocar o link abaixo do CTA, com quebra natural de texto. Em larguras maiores, pode ficar ao lado.

Se `stage_tool_url` for null, manter o fluxo manual sem botão desabilitado ocupando espaço.

Disponibilizar orientação discreta e recolhível:

"Configure os links das ferramentas em settings.json."

Apresentar o `settings_path` fornecido pelo servidor, com ação explícita para copiar o caminho.

Não criar editor de settings.json, endpoint de configuração ou nova aba de configuração nesta tarefa.

### 3. Workspace — Inbox assistida

Criar uma região inline imediatamente abaixo do ActionCard e antes das informações auxiliares.

Não criar nova rota, página independente ou modal obrigatório de ingestão.

O fluxo normal do clipboard permanece no card principal.

Quando a Inbox estiver vazia e a consulta tiver sido bem-sucedida, apresentar apenas uma linha compacta:

"Inbox · Nenhum arquivo pendente"

Uma orientação expansível pode explicar:

"Salve o handoff em um arquivo .md na pasta .ai-pipeline/inbox/ deste projeto. O Hub valida o conteúdo antes de permitir a ingestão."

Não confundir a Inbox de entrada de handoffs com a Dropzone de saída de pacotes.

| Recurso | Função |
|---|---|
| Dropzone | Entregar contexto completo à IA |
| Inbox | Receber handoffs em arquivos Markdown |

Quando houver arquivos, mostrar:

- Nome do arquivo.
- Tamanho.
- Resultado textual da validação.
- Etapa de origem, quando informada.
- Etapa de destino, quando informada.
- Decisões propostas, quando disponíveis.
- Avisos e erros retornados pelo core.
- Ação correspondente ao estado do arquivo.

O servidor é a autoridade sobre o resultado da validação e o destino da pipeline.

Não calcular a próxima etapa no cliente.

#### Estados da Inbox

| Estado | Apresentação | Ação |
|---|---|---|
| Consultando | Verificando Inbox… | Nenhuma ingestão |
| Vazia | Nenhum arquivo pendente | Orientações |
| Válida | Validado · pronto para ingerir | Ingerir handoff |
| Válida com avisos | Validado com avisos | Exibir avisos e permitir ingestão |
| Inválida | Handoff rejeitado | Ver erros |
| Arquivo grande | Arquivo excede o limite de 6 MB | Orientar redução |
| Desatualizada | Validação desatualizada | Revalidar |
| Ingerindo | Ingerindo handoff… | Bloquear repetição |
| Conflito | O arquivo ou contexto mudou | Atualizar e revisar |
| Falha de consulta | Não foi possível verificar a Inbox | Tentar novamente |
| Resultado desconhecido | Não foi possível confirmar a ingestão | Reconciliar estado |

A falha de consulta não deve ser apresentada como Inbox vazia.

Dados previamente obtidos podem continuar visíveis, identificados como não verificados e com ingestão indisponível até nova validação.

#### Arquivo válido

```text
retorno-uiux.md

✓ Validado
UI/UX → Implementação
3 decisões propostas

[ Ingerir handoff ]
```

O número de decisões é ilustrativo e deve vir do resultado do servidor.

Uma única ação explícita deve iniciar a ingestão do arquivo válido.

Não exigir confirmação modal adicional em casos normais: o botão já representa a autorização do usuário, conforme a proposta aprovada de Inbox assistida com um clique.

Avisos não bloqueantes devem estar acessíveis antes da ingestão.

Não oferecer ingestão em lote.

#### Arquivo rejeitado

```text
retorno-anterior.md

✕ Handoff rejeitado
A etapa do arquivo não corresponde à atual.

[ Ver erros ]
```

Não oferecer ação de ingestão para arquivo rejeitado.

Exibir mensagens e códigos retornados pelo backend, sem inventar correções ou destinos.

Não editar, remover, mover ou reescrever arquivos rejeitados pela UI.

#### Múltiplos arquivos

Usar lista vertical, com cada arquivo identificado individualmente.

Arquivos válidos para a etapa atual ficam antes dos rejeitados, com ordenação estável dentro de cada grupo.

Nenhum arquivo é selecionado ou ingerido automaticamente.

Apenas um arquivo pode ser ingerido por vez.

O CTA do ActionCard permanece dominante; as ações por arquivo da Inbox são secundárias visualmente.

### 4. Workspace — Claude Code

Preservar ClaudeCodeCard, incluindo:

- Projeto e pasta de execução.
- Tarefa em foco.
- Status de execução baseado no servidor.
- Plano de execução.
- Contagem de checkpoints.
- Comando /hub-run derivado da próxima parte.
- Aviso de terminal divergente.
- Aviso de slash commands desatualizados.
- Orientação de /clear entre partes.

Atualizar a instrução existente, que atualmente menciona apenas o terminal:

"Execute o comando no Claude Code, na pasta deste projeto. O retorno pode chegar pela integração MCP ou pelo terminal. O Hub acompanha as alterações automaticamente."

Acrescentar uma seção recolhível:

```text
Integração MCP local                       ▾

Permite ao Claude Code consultar o briefing,
registrar checkpoints e entregar o handoff
diretamente ao Hub.

[ Copiar comando de configuração ]

Execute no terminal deste projeto.
A configuração é opcional; /hub-run continua
funcionando pelo fluxo convencional.
```

A ação copia literalmente:

```bash
aihub install-mcp
```

O comando imprime as instruções de registro aprovadas na D-150. O usuário executa conscientemente o comando de configuração resultante.

Não montar o comando `claude mcp add` manualmente no frontend.

Não gravar configuração do Claude Code pela UI.

Não criar `.mcp.json`.

Não alterar `CLAUDE.md`.

Não adicionar botões "Conectar MCP", "Executar Claude" ou "Iniciar automaticamente", porque o escopo aprovado não fornece essas capacidades.

#### Estado da integração

O MCP roda por stdio no processo cliente, sem canal dedicado de presença.

Portanto:

- Não mostrar "MCP conectado".
- Não mostrar "MCP desconectado".
- Não inferir disponibilidade do MCP pela presença dos slash commands.
- Não identificar uma ingestão como MCP sem evidência explícita do servidor.
- Não criar polling ou endpoint adicional apenas para simular presença.

A seção de configuração descreve capacidades e instruções, não um status de conexão.

Os marcadores de execução e checkpoints continuam sendo a fonte de progresso visível.

### 5. Demais telas

Não alterar ProjectPicker, Wizard ou ConfigDrawer, salvo ajuste estritamente necessário para preservar compatibilidade.

Não criar dashboard de automações.

Não criar nova pipeline paralela.

Não incluir configuração de credenciais, provedores de API ou runners.

Preservar tema claro/escuro/sistema e componentes semânticos conforme D-031.

## Fluxos

### 1. Entrega de pacote com link da ferramenta

```text
Workspace prepara pacote
         │
         ▼
Usuário copia pacote
ou usa Dropzone
         │
         ▼
Usuário abre link da ferramenta
         │
         ▼
Inicia conversa nova
         │
         ▼
Cola pacote ou prompt + anexo
         │
         ▼
IA produz HANDOFF
         │
    ┌────┴─────┐
    ▼          ▼
Clipboard    Arquivo .md
    │          │
    ▼          ▼
Ctrl+V       Inbox
    │          │
    │       Dry-run
    │          │
    │       Clique explícito
    │          │
    └────┬─────┘
         ▼
Ingestão pelo core
         │
         ▼
Workspace atualizado
```

A abertura da ferramenta é independente da cópia.

Quando não houver URL configurada, o usuário continua podendo abrir a ferramenta manualmente.

Na Dropzone, preservar a sequência existente:

1. Salvar o pacote completo.
2. Confirmar resultado da gravação.
3. Copiar o prompt reduzido por gesto explícito.
4. Abrir a ferramenta.
5. Anexar o arquivo correspondente.
6. Colar o prompt reduzido.

Nenhum SSE, mudança de etapa ou abertura de URL pode escrever no clipboard.

### 2. Hidratação e atualização da Inbox

Ao abrir o Workspace:

- Carregar o Workspace.
- Consultar GET /api/projects/:slug/inbox.
- Manter o EventSource existente.
- Exibir os resultados autoritativos do dry-run.

Quando chegar SSE `inbox`:

- Invalidar a validação anterior.
- Atualizar a lista mediante consulta ao servidor.
- Agrupar notificações próximas, quando necessário.
- Descartar respostas pertencentes ao projeto ou contexto anterior.
- Não iniciar POST de ingestão.

Tratar o SSE como sinal de mudança, sem depender exclusivamente do evento como armazenamento do estado.

Revalidar a Inbox também:

- Na reconexão SSE.
- Ao retornar à aba.
- Após ingestão por clipboard.
- Após ingestão pela Inbox.
- Após mudança confirmada de tarefa ou etapa.
- Quando mudanças do projeto puderem afetar a validação.

Uma requisição iniciada antes de uma mudança de contexto não pode reabilitar ações antigas ao responder posteriormente.

### 3. Ingestão de arquivo da Inbox

```text
GET /inbox
    │
    ▼
Arquivo validado + SHA-256
    │
    ▼
Clique "Ingerir handoff"
    │
    ▼
Bloqueio local de operações concorrentes
    │
    ▼
POST /inbox/ingest
    │
    ▼
Lock assíncrono + verificação no core
    │
 ┌──┴─────────────────┐
 ▼                    ▼
Aceito              Recusado
 │                    │
 ▼                    ▼
Handoff persistido  Arquivo preservado
Estado atualizado   Erros exibidos
Arquivo processado  Revalidação
 │
 ▼
Atualização Workspace + Inbox
```

Enviar apenas:

```json
{
  "file": "<nome validado>",
  "sha256": "<hash retornado pelo servidor>"
}
```

Não enviar caminho absoluto ou conteúdo alternativo para substituir o arquivo.

Não calcular o hash a partir de metadados na UI.

No servidor, o hash, o contexto e as condições de validação precisam ser conferidos antes da mutação, sob o lock apropriado.

A validação anterior não é autorização para aplicar o arquivo em um contexto diferente.

Durante ingestão:

- Bloquear duplo clique.
- Bloquear outras ingestões de Inbox.
- Bloquear paste global e envio manual.
- Bloquear troca/criação/encerramento/reabertura de tarefa.
- Bloquear gravação Dropzone e mudanças dos filtros operacionais.
- Bloquear abertura de operações de configuração que poderiam modificar o contexto em uso.
- Fazer o AppShell respeitar o estado ocupado.

Aplicar os bloqueios também nos handlers, usando guards síncronos, não apenas atributos disabled.

Não criar autoridade concorrente de mutação dentro do InboxPanel.

### 4. Resultado da ingestão

#### Sucesso confirmado

Exibir feedback com os dados efetivamente confirmados:

"Handoff ingerido · próxima etapa: Implementação."

Atualizar:

- Tarefa.
- Etapa.
- PipelineStepper.
- Histórico.
- Decisões.
- Estado do Claude Code.
- Inbox.
- Estado remoto da Dropzone.

A mensagem deve refletir a etapa retornada pelo servidor, inclusive quando houver desvio de pipeline via `next`.

Não presumir que a próxima etapa é sempre a seguinte da lista.

O arquivo sai da lista de pendentes quando o servidor confirmar sua situação.

Quando a ingestão foi iniciada pelo usuário na própria UI, reutilizar a política de foco suave de SUBMIT_OK, após reconciliar o estado persistido.

Não copiar o próximo pacote automaticamente.

#### Conflito 409

Exibir:

"O arquivo ou o contexto mudou desde a validação. Confira o resultado atualizado antes de ingerir."

Invalidar a autorização anterior.

Consultar novamente Workspace e Inbox.

Não atualizar silenciosamente o hash e reenviar a ingestão.

Uma nova tentativa requer novo gesto explícito.

#### Rejeição 422

Apresentar os erros retornados.

Manter o arquivo na Inbox.

Não avançar a pipeline.

#### Lock ocupado

Distinguir `busy` e `locked` de erro de validação do arquivo.

Exibir orientação para atualizar e tentar novamente após a operação concorrente.

Não iniciar retry automático de ingestão.

#### Falha de rede ou resultado parcial

Exibir:

"Não foi possível confirmar o resultado da ingestão. Verificando o estado do projeto."

Reconciliar antes de permitir nova tentativa:

- Workspace atual.
- Último handoff e histórico relevante.
- Situação do arquivo na Inbox.
- Evidência disponível da movimentação para processed.

O desaparecimento do arquivo, isoladamente, não comprova ingestão.

A presença do arquivo, isoladamente, também não comprova que a ingestão falhou.

A gravação do handoff e a movimentação do arquivo são efeitos distintos. Se a ingestão persistiu, mas o arquivamento falhou, informar a situação parcial e não ingerir o mesmo conteúdo novamente.

Não exigir rollback artificial da pipeline apenas porque a movimentação falhou.

O contrato de retorno desse caso parcial não foi detalhado na revisão: o Claude Code deve definir e testar o tratamento coerente com o core existente, documentando a decisão se necessário.

### 5. Execução por MCP

```text
Usuário configura MCP no Claude Code
              │
              ▼
Executa /hub-run <parte>
              │
              ▼
Claude Code verifica ferramentas aihub_*
              │
       ┌──────┴──────┐
       ▼             ▼
MCP disponível    Fallback CLI
       │             │
       ▼             ▼
aihub_brief       aihub brief
       │             │
       ▼             ▼
Execução + testes direcionados
              │
              ▼
Checkpoint ou HANDOFF final
              │
              ▼
Dry-run antes da ingestão MCP
              │
              ▼
Core persiste resultado
              │
              ▼
Watcher/SSE atualiza Workspace
```

Preservar todos os limites aprovados para o MCP.

Não usar fallback CLI para repetir automaticamente uma mutação MCP cujo resultado seja desconhecido.

Primeiro reconciliar o estado persistido.

Erros de negócio devem permanecer visíveis e acionáveis, sem serem ocultados por tentativas sucessivas através de mecanismos alternativos.

Nenhum checkpoint implica conclusão automática de parte na UI além da evidência persistida.

Quando todas as partes possuem checkpoint, oferecer /hub-run para validação integrada e handoff final, conforme D-137.

### 6. Avanço externo durante espera por retorno

Cenário:

```text
Hub aguarda retorno da etapa A
              │
              ▼
CLI / MCP / outra aba ingere handoff
              │
              ▼
Watcher ou SSE informa alteração
              │
              ▼
Workspace consulta estado persistido
              │
              ▼
Detecta mudança de contexto operacional
              │
              ▼
Invalida pacote e prompt anteriores
              │
              ▼
Mostra contexto atualizado + aviso
```

Mensagem sugerida:

"A etapa foi atualizada fora deste fluxo. Os pacotes anteriores foram invalidados."

A origem só deve ser nomeada quando confirmada.

Quando a etapa não mudar, mas um novo handoff tiver sido persistido, invalidar igualmente os artefatos operacionais anteriores.

Isso é importante para pipelines que permitem `next` apontando para uma etapa já visitada ou para a própria etapa.

Não depender exclusivamente de:

```text
projeto|tarefa|etapa|perfil
```

A chave atual não distingue duas passagens pela mesma etapa.

Considerar a identidade do último handoff persistido, junto da tarefa/etapa/status e de uma revisão operacional monotônica.

A mudança de checkpoint, isoladamente, não equivale a uma ingestão ou avanço.

Ao reconciliar um avanço externo:

- Cancelar ou descartar requisições obsoletas de pacote.
- Invalidar estado local `copied`.
- Invalidar estado local `awaiting`.
- Invalidar prompt operacional da Dropzone.
- Eliminar solicitações de foco antigas.
- Resetar filtros efêmeros quando ocorrer nova passagem operacional.
- Revalidar a Inbox.
- Consultar estado real da Dropzone.
- Preservar arquivo físico e metadados persistentes da Dropzone.
- Preservar conteúdo atual do clipboard.
- Não roubar foco.
- Não fechar overlays nem descartar rascunhos silenciosamente.

O novo CTA pode ficar disponível após preparação do contexto atual, mas sem foco automático em atualização externa.

Distinguir eco SSE de uma ingestão local de uma ingestão realmente externa, evitando avisos duplicados ou invalidação do pacote recém-preparado.

## Componentes

### 1. Componentes existentes a modificar

Os caminhos abaixo foram verificados no pacote frontend enviado.

| Arquivo | Alteração |
|---|---|
| web/src/api/types.ts | Tipos da Inbox e campos de links |
| web/src/api/client.ts | Consultar e ingerir arquivos da Inbox |
| web/src/hooks/useWorkspaceState.ts | Hidratação, SSE, guards, reconciliação e invalidação |
| web/src/features/workspace/machine.ts | Revisão operacional e reset de estados transitórios |
| web/src/features/workspace/Workspace.tsx | Integrar Inbox e bloqueios de operações |
| web/src/features/workspace/ReadyCard.tsx | Âncora da ferramenta web |
| web/src/features/workspace/ActionCard.tsx | Integrar estados e política de foco |
| web/src/features/workspace/ClaudeCodeCard.tsx | Orientação MCP e fallback |
| web/src/test/fake.ts | Fixtures das novas capacidades |

Manter o desenho da aplicação atual.

### 2. Novos componentes sugeridos

Nomes sugeridos; o Claude Code pode adaptá-los às convenções existentes.

#### ToolLink.tsx

Responsabilidade exclusiva:

- Renderizar URL HTTPS resolvida.
- Usar rótulo da ferramenta.
- Abrir em nova aba de forma segura.
- Permitir orientação quando não configurada.

Receber a URL do Workspace. Não buscar configurações por conta própria.

Não acessar clipboard para copiar pacote.

Não executar POST.

#### InboxPanel.tsx

Responsável por:

- Região semântica da Inbox.
- Estado de consulta.
- Lista de arquivos.
- Feedback de conflito ou falha.
- Atualização explícita.
- Delegação de ingestão ao controlador.

Não possuir lógica independente de avanço da pipeline.

#### InboxItem.tsx

Responsável pela apresentação de cada arquivo:

- Nome.
- Tamanho.
- Resultado.
- Origem e destino.
- Decisões propostas.
- Avisos.
- Erros.
- Ação de ingestão, quando elegível.

Renderizar nomes e mensagens como texto seguro.

Não carregar HTML, scripts ou recursos externos provenientes de arquivos da Inbox.

Não incluir conteúdo integral do handoff no banner.

#### McpSetupHelp.tsx

Componente informativo recolhível dentro do ClaudeCodeCard.

Pode ser implementado inline se a extração não trouxer benefício.

Não consultar processos locais nem simular estado de conexão.

### 3. Contratos de API do frontend

Estender Workspace com campos compatíveis com servidores anteriores:

```ts
stage_tool_url?: string | null;
settings_path?: string;
```

Ausência dos campos não deve quebrar ReadyCard ou ClaudeCodeCard.

Criar tipos da Inbox conforme D-159:

```ts
interface InboxFile {
  file: string;
  bytes: number;
  sha256: string | null;
  ok: boolean;
  stage: string | null;
  to: string | null;
  decisions: unknown[];
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
}
```

A interface acima é uma proposta de tipagem, não um contrato novo para o backend.

O Claude Code deve ajustar `decisions`, `sha256` e a nulabilidade à resposta real do core.

Arquivos rejeitados antes da leitura, como arquivos grandes, podem não ter hash calculado. A UI não deve exigir leitura adicional apenas para preencher esse campo.

Ingestão disponível somente quando:

- Consulta autoritativa atual.
- Arquivo válido.
- Hash retornado e utilizável.
- Contexto operacional confirmado.
- Nenhuma operação concorrente.
- Nenhuma reconciliação pendente.

Métodos sugeridos:

```ts
api.inbox(slug, signal?)
api.ingestInbox(slug, file, sha256)
```

Usar o envelope real da API implementada.

Reutilizar IngestOk, IngestRejected, ApiError e RejectedError onde o formato for compatível.

Não criar segundo padrão de tratamento de erros desnecessariamente.

O estado remoto da Inbox deve ser separado do estado de apresentação do ActionCard, mas compartilhar sua autoridade de mutação.

### 4. Pontos de atenção no código recebido

#### useWorkspaceState.ts

O controlador já possui:

- inFlight
- mutRef
- dzFlight
- loadSeq
- packRev
- state.focusRequest
- contexto ocupado
- SSE
- estado remoto da Dropzone

Reutilizar essa arquitetura.

A ingestão da Inbox precisa participar dos mesmos guards.

Não basta adicionar um estado visual de loading ao InboxPanel.

#### machine.ts

A implementação atual preserva solicitações de foco em KEY_CHANGED.

Revisar essa preservação para avanço externo, evitando carregar um pedido de foco antigo para o novo contexto.

O reset de estado por avanço externo deve ser distinto do fluxo local SUBMIT_OK quando houver diferença de política de foco.

#### ReadyCard.tsx

O modo awaiting atualmente depende de `state.copied`.

Quando o contexto muda externamente, limpar essa condição.

Ao detectar mudança autoritativa de conteúdo que torne o pacote obsoleto, impedir que um estado visual antigo continue permitindo cópia operacional.

A revisão deve incluir os guards efetivos de copyPack e copyPrompt, além dos botões.

#### useHandoffPaste.ts

Preservar integralmente D-042.

O listener não deve ingerir durante operação da Inbox.

Não usar `navigator.clipboard.readText()` para obter handoffs automaticamente.

#### ClaudeCodeCard.tsx

O texto atual descreve apenas retorno por `aihub ingest`.

Atualizar para MCP ou CLI, sem adicionar identificação de origem não comprovada.

Manter o comando exibido, copiado e anunciado derivado da mesma fonte.

### 5. Acessibilidade

Preservar:

- Áreas de toque de pelo menos 44px.
- CTA dominante de pelo menos 48px.
- Foco visível.
- Navegação por teclado.
- Leitura por tecnologias assistivas.
- Contraste AA.
- Temas existentes.
- Reflow sem overflow horizontal.
- Preferência por movimento reduzido.

A Inbox deve possuir nome acessível de região.

Estados devem ter rótulos textuais; cores e ícones não podem ser a única distinção.

Avisos de atualização externa devem ser anunciados sem repetição excessiva.

SSE não deve roubar foco.

Textos longos de arquivos, erros e caminhos devem quebrar dentro do contêiner.

## Critérios de Validação

### A. Preservação do fluxo manual

- [ ] Copiar pacote continua exigindo gesto explícito.
- [ ] Clipboard e Ctrl+V continuam funcionando sem MCP.
- [ ] Dropzone continua funcionando sem MCP.
- [ ] Raio-X mantém filtros efêmeros.
- [ ] Nenhuma atualização automática escreve no clipboard.
- [ ] Nenhuma alteração em STATE ou DECISIONS feita diretamente pelo frontend.
- [ ] Regras de paste em campos editáveis e overlays preservadas.

### B. Links de ferramentas

- [ ] Link corresponde à ferramenta da etapa atual.
- [ ] Usa URL resolvida pelo servidor.
- [ ] URL específica do projeto tem precedência sobre padrão global.
- [ ] Slug "default" não colide com configurações globais.
- [ ] Somente HTTPS externo permitido.
- [ ] URLs inválidas não são renderizadas como links acionáveis.
- [ ] Link usa target="_blank" e rel="noopener noreferrer".
- [ ] Clique não copia pacote.
- [ ] Copiar pacote não abre ferramenta.
- [ ] Ausência de URL mantém fluxo manual disponível.
- [ ] Mudança de tarefa/etapa não conserva link incorreto.
- [ ] Campo ausente em servidor anterior não quebra o frontend.
- [ ] --open da CLI funciona sem shell e sem ocultar janela.

### C. Inbox — consulta e apresentação

- [ ] GET inicial encontra arquivos existentes após F5.
- [ ] SSE atualiza a lista.
- [ ] Reconexão SSE revalida a Inbox.
- [ ] Mudança de tarefa/etapa invalida validações antigas.
- [ ] Respostas atrasadas não restauram arquivos obsoletos.
- [ ] Estado vazio é distinto de erro de consulta.
- [ ] Arquivos inválidos apresentam erros acionáveis.
- [ ] Arquivos acima do limite são rejeitados antes da leitura.
- [ ] Nomes longos não provocam overflow.
- [ ] Arquivos não Markdown e subpastas não são processados.
- [ ] Arquivos nunca são ingeridos por GET, SSE ou F5.

### D. Inbox — ingestão e concorrência

- [ ] Um clique explícito ingere arquivo válido.
- [ ] POST envia file e sha256 correspondentes à validação.
- [ ] Hash divergente retorna conflito sem avanço.
- [ ] Contexto divergente impede ingestão indevida.
- [ ] Duplo clique não duplica ingestão.
- [ ] Paste e Inbox não disparam ingestões concorrentes locais.
- [ ] Dropzone e troca de contexto respeitam bloqueios.
- [ ] Arquivo aceito é movido para processed.
- [ ] Arquivos rejeitados permanecem na raiz da Inbox.
- [ ] Nomes processados não sobrescrevem arquivos anteriores.
- [ ] CLI e API compartilham a função de core.
- [ ] Falha de rede não dispara reenvio automático.
- [ ] Resultado parcial de ingestão/arquivamento não duplica handoff.
- [ ] Histórico e decisões são atualizados após confirmação.
- [ ] A ingestão continua sob withLockAsync.
- [ ] Nenhuma aquisição aninhada do mesmo lock.

### E. MCP

- [ ] Processo real MCP inicializa por stdio.
- [ ] stdout contém exclusivamente o protocolo.
- [ ] Logs permanecem em stderr.
- [ ] Notificações sem id não recebem resposta.
- [ ] Apenas quatro ferramentas aprovadas disponíveis.
- [ ] Projeto resolvido exclusivamente pelo cwd.
- [ ] Ausência de projeto retorna no_project.
- [ ] Erros de negócio retornam isError:true.
- [ ] Ingestão MCP recusada fora da etapa Claude Code.
- [ ] Dry-run não grava arquivos ou decisões.
- [ ] Mutações usam lock assíncrono.
- [ ] Checkpoints são percebidos pelo watcher existente.
- [ ] install-mcp não modifica configuração do Claude Code.
- [ ] UI não inventa status de conexão MCP.
- [ ] /hub-run continua funcionando sem MCP.
- [ ] Fallback não repete mutação com resultado desconhecido.
- [ ] CLAUDE.md permanece intacto.

### F. Reconciliação externa

- [ ] Avanço externo invalida pacote preparado.
- [ ] Avanço externo invalida prompt da Dropzone.
- [ ] Avanço externo encerra awaiting anterior.
- [ ] Novo handoff na mesma etapa também invalida artefatos antigos.
- [ ] Resposta antiga de POST /pack não reabilita pacote obsoleto.
- [ ] Resposta antiga de gravação Dropzone não reabilita prompt obsoleto.
- [ ] Evento SSE de ingestão local não gera aviso externo duplicado.
- [ ] Checkpoint isolado não gera aviso de avanço.
- [ ] Clipboard permanece intacto.
- [ ] Foco permanece onde o usuário estava.
- [ ] Rascunhos de configuração não são descartados.
- [ ] Remoção externa de projeto invalida também operações da Inbox.

### G. Interface e regressão

- [ ] Sem overflow horizontal em 360, 400 e 480px.
- [ ] Layout funcional em desktop.
- [ ] Links, Inbox e ajuda MCP funcionam por teclado.
- [ ] Temas claro e escuro preservados.
- [ ] Mensagens de erro não dependem exclusivamente de toast.
- [ ] Um CTA operacional dominante no ActionCard.
- [ ] Nenhuma nova tela principal necessária.
- [ ] TypeScript compila sem erros.
- [ ] Build frontend bem-sucedido.
- [ ] Testes direcionados por parte executados.
- [ ] Suíte completa executada uma vez na validação final.

## Restrições Aplicáveis

Restrições aplicáveis: D-001, D-002, D-003, D-006, D-010, D-011, D-012, D-019, D-020, D-022, D-023, D-024, D-025, D-026, D-027, D-028, D-029, D-030, D-031, D-032, D-042, D-050, D-051, D-054, D-055, D-056, D-057, D-075, D-076, D-077, D-081, D-082, D-088, D-092, D-093, D-094, D-095, D-107, D-108, D-110, D-113, D-117, D-118, D-119, D-120, D-121, D-123, D-124, D-125, D-126, D-127, D-128, D-129, D-130, D-131, D-132, D-133, D-134, D-135, D-136, D-137, D-138, D-139, D-140, D-141, D-142, D-143, D-144, D-145, D-146, D-147, D-148, D-149, D-150, D-151, D-152, D-153, D-154, D-155, D-156, D-157, D-158, D-159, D-160.

## Plano de Execução

Manter as partes propostas pelo Gemini, separando a interface da Inbox em uma parte própria para facilitar o gerenciamento de contexto.

Executar testes direcionados por parte, salvar checkpoint e utilizar /clear entre partes conforme D-128, D-130, D-131, D-137 e D-140.

As alterações devem ser incrementais. Não reimplementar mecanismos existentes.

### Parte: mcp

**Objetivo:** implementar servidor MCP local e comando de configuração.

**Arquivos Alvo:**

- src/mcp/server.js
- src/mcp/tools.js
- src/cli/commands/mcp.js
- src/cli/commands/install-mcp.js
- src/cli/index.js
- test/mcp.test.js

**Casos de Teste:**

- Processo real via spawn com initialize, tools/list, tools/call e ping.
- Notificação sem resposta.
- Ausência de projeto no cwd.
- Apenas quatro ferramentas.
- Ingestão recusada em etapa incompatível.
- Dry-run seguido de ingestão real.
- Segunda ingestão sem duplicação.
- Locks em todas as mutações.
- stdout livre de logs.
- install-mcp sem gravação de configurações.
- Argumentos malformados e erros de negócio diferenciados.

Preservar integralmente D-145, D-146, D-147, D-148, D-149, D-150 e D-160.

### Parte: hub-run

**Objetivo:** integrar o MCP ao fluxo de execução existente e atualizar orientação visual.

**Arquivos Alvo:**

- claude-commands/hub-run.md
- README.md
- test/commands-status.test.js, se aplicável
- web/src/features/workspace/ClaudeCodeCard.tsx
- Componente de ajuda MCP, se extraído.
- Testes frontend correspondentes.

**Casos de Teste:**

- Preferência pelas ferramentas MCP quando disponíveis.
- Fallback obrigatório pelo CLI.
- Dry-run antes da ingestão MCP.
- Ausência de repetição cega de mutações.
- Sem uso de $ARGUMENTS livre em shell.
- Detecção de slash command anterior.
- Comando de configuração copiado corretamente.
- Nenhuma indicação falsa de conexão.
- Checkpoints e CTA existente preservados.
- CLAUDE.md não alterado.

### Parte: tool-urls

**Objetivo:** implementar configuração local, resolução de URL e apresentação da âncora.

**Arquivos Alvo:**

- src/core/settings.js, ou expansão modular equivalente.
- src/core/open-in.js
- src/cli/commands/pack.js
- src/server/workspace.js
- test/tool-urls.test.js
- web/src/api/types.ts
- web/src/features/workspace/ReadyCard.tsx
- ToolLink.tsx, se extraído.
- Testes frontend correspondentes.

**Casos de Teste:**

- Precedência projeto/global.
- Slug default sem colisão.
- Validação isolada de chaves.
- Compatibilidade com editor.
- Rejeição de protocolos não permitidos.
- --open sem shell.
- Ausência de URL com aviso na CLI.
- Link seguro na UI.
- Separação entre copiar e abrir.
- Mudança de ferramenta atualiza a URL.

### Parte: inbox-core

**Objetivo:** implementar inspeção e ingestão de arquivos com paridade CLI/API.

**Arquivos Alvo:**

- src/core/inbox.js, ou organização equivalente no core.
- src/core/ingest.js
- Comando CLI de ingestão existente.
- src/server/routes/ingest.js
- src/server/index.js
- Watcher existente, se necessário.
- test/inbox.test.js

**Casos de Teste:**

- Somente .md da raiz e nomes seguros.
- Limite de 6 MB antes da leitura.
- GET com resultado de dry-run.
- SSE de alteração.
- POST exige file e sha256.
- Divergência de hash ou contexto sem mutação.
- Lock assíncrono.
- Arquivo aceito movido para processed.
- Arquivo inválido preservado.
- Colisão de nome resolvida por sufixo incremental.
- Falha de arquivamento após persistência tratada sem duplicação.
- CLI usa o mesmo core.
- Nenhuma ingestão automática.

Verificar o comportamento diante de alterações concorrentes no disco.

Não depender de validação realizada antes do lock como autorização suficiente para persistir.

### Parte: inbox-ui

**Objetivo:** integrar Inbox assistida e reconciliação externa ao Workspace.

**Arquivos Alvo:**

- web/src/api/types.ts
- web/src/api/client.ts
- web/src/hooks/useWorkspaceState.ts
- web/src/features/workspace/machine.ts
- web/src/features/workspace/Workspace.tsx
- web/src/features/workspace/ActionCard.tsx
- web/src/features/workspace/ReadyCard.tsx
- web/src/features/workspace/InboxPanel.tsx
- web/src/features/workspace/InboxItem.tsx, se extraído.
- web/src/test/fake.ts
- Testes frontend relevantes.

**Casos de Teste:**

- GET inicial, F5, SSE e reconexão.
- Estado vazio distinto de falha.
- Arquivo válido/inválido/grande.
- Avisos não bloqueantes.
- Clique explícito único.
- Bloqueios de operações concorrentes.
- Conflito 409 sem retry automático.
- Falha de rede e reconciliação.
- Respostas fora de ordem.
- Avanço externo durante awaiting.
- Novo handoff na mesma etapa.
- Invalidação de pacote e Dropzone.
- Preservação de clipboard, foco e rascunhos.
- Remoção externa de projeto.
- Acessibilidade dos novos componentes.

Utilizar FakeServer, FakeEventSource e mocks de clipboard existentes.

Não introduzir dependência de navegador real na suíte padrão.

### Validação integrada final

Após os checkpoints das cinco partes, executar /hub-run sem parte para:

- Consolidar os checkpoints.
- Executar suíte completa uma vez.
- Executar typecheck e build.
- Verificar regressões relevantes.
- Registrar resultados reais.
- Produzir e ingerir o HANDOFF final de implementação.

Não criar uma sexta parte apenas para representar a validação integrada: reutilizar a semântica existente de D-137.

## Observações para Implementação

### Limitações desta análise

O pacote fornecido contém o código frontend, rotas selecionadas, decisões e último handoff.

A etapa UI/UX realizou análise estática, não execução do repositório.

Os caminhos de novos módulos backend foram mantidos como alvos propostos na revisão do Gemini e devem ser confirmados no disco.

Não afirmar que testes passaram antes de executá-los.

### Retorno obrigatório sobre o salto de automação

No HANDOFF final, apresentar retorno objetivo sobre:

1. Integração MCP:
   - O servidor foi efetivamente testado por stdio?
   - Foi testado no Claude Code real ou apenas por processo de teste?
   - O fallback CLI permaneceu funcional?

2. Links:
   - Configuração por projeto e global.
   - Comportamento no Windows, distinguindo teste real de mock.
   - Ausência de efeitos automáticos no clipboard.

3. Inbox:
   - Ingestão real por arquivo.
   - Rejeição de hash divergente.
   - Concorrência.
   - Recuperação após falha.
   - Comportamento quando arquivamento falha.

4. Experiência operacional:
   - Quantidade de ações manuais eliminadas em cada fluxo.
   - Ações que continuam necessárias.
   - Limitações ainda existentes.

5. Economia de contexto:
   - Uso real de aihub brief.
   - Execução por partes e checkpoints.
   - Estimativas de tokens, quando efetivamente obtidas.
   - Não confundir estimativas de pacote com consumo real do modelo.

6. Dropzone:
   - Preservar o registro histórico da D-081 sobre o primeiro uso real em T-003.
   - Informar se os novos fluxos mantiveram a Dropzone funcional.
   - Distinguir validação automatizada de uso real pelo usuário.
   - Não apresentar a Inbox como substituta da Dropzone.

7. Limitações e decisões:
   - Bloqueios encontrados.
   - Desvios do plano aprovado.
   - Arquivos modificados.
   - Testes executados e resultados.
   - Capacidades que não foram implementadas.

Usar relatório final compacto, conforme D-131.

## Decisões Travadas

- D-161: Links das ferramentas web são ações secundárias no ActionCard, baseadas exclusivamente na URL HTTPS resolvida pelo servidor. A ausência de URL mantém o fluxo manual e permite orientação discreta para settings.json, sem criar editor de configurações nesta tarefa.

- D-162: A Inbox ocupa uma região inline abaixo do ActionCard, com validação textual por arquivo, avisos acessíveis e ingestão individual por gesto explícito, sem confirmação modal adicional no caso normal, ingestão em lote ou nova tela operacional.

- D-163: A Inbox compartilha a autoridade de mutações do useWorkspaceState e seus guards síncronos, bloqueando operações concorrentes e exigindo revalidação após conflito ou resultado desconhecido. Falha de consulta nunca equivale a Inbox vazia.

- D-164: A configuração MCP é apresentada como ajuda recolhível no ClaudeCodeCard, com ação explícita de copiar aihub install-mcp. Sem evidência real de presença, a UI não exibe estado conectado/desconectado nem atribui origem MCP a eventos.

- D-165: A reconciliação de ingestões considera a identidade do último handoff persistido e a revisão operacional, além da chave projeto/tarefa/etapa/perfil, para invalidar artefatos mesmo quando uma nova passagem permanece na mesma etapa.

- D-166: Ingestões externas invalidam pacote, prompt, awaiting e solicitações antigas de foco sem alterar clipboard, arquivos físicos da Dropzone ou rascunhos de configuração; ingestões iniciadas na UI reutilizam o foco suave após confirmação autoritativa.

- D-167: Na Inbox, persistência do handoff e movimentação do arquivo para processed são resultados distintos; falha parcial ou resposta perdida exige reconciliação antes de qualquer nova tentativa, evitando duplicação de decisões e avanço.

<!-- HANDOFF:END -->
