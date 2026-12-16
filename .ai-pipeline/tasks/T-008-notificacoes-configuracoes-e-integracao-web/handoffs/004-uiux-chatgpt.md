<!-- HANDOFF:START -->
---
project: ai-handoff-hub
task: T-008
stage: uiux
from: chatgpt
next: implementacao
pipeline_version: 1
---
# HANDOFF: UI/UX — Notificações, Configurações e Integração Web

## Telas

### 1. Direção geral

Implementar as capacidades aprovadas na revisão do Gemini de forma incremental:

- Drawer global de Configurações.
- Notificações do navegador.
- Extensão Chromium MV3 opcional.
- Recebimento de handoffs pela Inbox.

Preservar integralmente o Workspace, Picker, Wizard, ConfigDrawer, clipboard, Dropzone, Raio-X, Inbox assistida, MCP e fluxo de execução por partes.

Não criar dashboard de automações, nova pipeline, central persistente de notificações ou sistema de contas.

A extensão não substitui a Dropzone nem a ingestão manual.

### 2. Acesso às Configurações globais

Adicionar botão de engrenagem ao cabeçalho do ProjectPicker e do WorkspaceHeader, ao lado do ThemeToggle existente.

Nome acessível:

"Configurações globais"

O botão abre o mesmo SettingsDrawer nas duas telas.

Não misturar configurações globais com o ConfigDrawer existente, que permanece dedicado a Pipeline, Perfis e Templates.

O AppShell deve ser proprietário da abertura do drawer global e do estado compartilhado das configurações persistidas.

Respeitar busyRef, overlayCount e os guards existentes.

Não abrir Configurações sobre outro overlay operacional.

Não alterar a tarefa ativa ao abrir ou fechar Configurações.

### 3. SettingsDrawer

Reutilizar Drawer, Button, IconButton, Field, TextInput, Select, Notice, ConfirmDialog e UnsavedDialog existentes.

Estrutura:

```text
┌─────────────────────────────────────┐
│ Configurações globais            × │
│ Preferências de todos os projetos   │
├─────────────────────────────────────┤
│ Geral | Links | Avisos | Web        │
├─────────────────────────────────────┤
│                                     │
│ Conteúdo da seção ativa             │
│                                     │
├─────────────────────────────────────┤
│ Alterações não salvas               │
│ [ Salvar configurações          ]   │
└─────────────────────────────────────┘
```

Drawer lateral em desktop, largura máxima próxima aos 640px existentes.

Em telas estreitas, ocupar toda a largura disponível.

Manter rodapé com CTA dominante e conteúdo central rolável.

Quatro abas:

- Geral.
- Links.
- Avisos.
- Web.

Usar tablist, tab e tabpanel, com navegação por teclado.

Ao contrário dos editores independentes do ConfigDrawer, o SettingsDrawer possui um único rascunho compartilhado entre suas abas.

Trocar de aba não perde alterações e não exige confirmação de descarte.

O botão Salvar configurações aplica explicitamente todas as seções alteradas do rascunho.

Não salvar automaticamente ao alternar um checkbox, digitar URL ou trocar de aba.

Indicar quais abas possuem erros de validação.

### 4. Aba Geral

#### Editor de código

Apresentar duas opções:

- Detectar VS Code automaticamente.
- Usar editor personalizado.

No modo automático:

"Usa a detecção de editor disponível neste sistema."

Salvar a mudança para modo automático enviando `set.editor: null`, conforme D-184.

No modo personalizado:

```text
Executável
[ C:\Aplicativos\Editor.exe        ]

Argumentos
[ --reuse-window                   ] [ Remover ]
[ argumento com espaços            ] [ Remover ]

[ + Adicionar argumento ]
```

O primeiro item representa o executável.

Cada argumento adicional é um elemento independente da lista.

Não dividir uma linha por espaços.

Não adicionar aspas automaticamente aos argumentos.

Não oferecer execução de shell, teste arbitrário de comandos ou campo de script.

A validação definitiva pertence ao core, inclusive restrições de executáveis .cmd/.bat no Windows.

Se existir configuração inválida, apresentar erro da seção e permitir correção explícita quando o JSON geral for parseável.

Não transformar configuração inválida em detecção automática silenciosamente.

#### Arquivo de configurações

Exibir o caminho real retornado pelo servidor:

`~/.ai-hub/settings.json`

O caminho acima é ilustrativo; respeitar AIHUB_HOME e ambientes de teste.

Oferecer:

- Copiar caminho.
- Orientação CLI: `aihub settings edit`.

Não abrir arquivos arbitrários através de novas rotas.

Explicar que as configurações são locais e ficam fora do repositório.

### 5. Aba Links

Editar a estrutura canônica de D-158:

```json
{
  "tool_urls": {
    "default": {},
    "projects": {}
  }
}
```

Separar claramente os escopos:

- Padrão global.
- Projeto específico.

Quando aberto pelo Workspace, selecionar inicialmente o projeto atual para edição de override.

Quando aberto pelo Picker, iniciar no padrão global e permitir selecionar projetos registrados.

Não usar o slug "default" como representação do escopo global.

Usar identificadores estruturados para distinguir os dois escopos.

Apresentar campos para as ferramentas web suportadas:

- Gemini.
- Claude Web.
- ChatGPT.
- Outro, quando aplicável ao conjunto suportado pelo core.

Claude Code não recebe um link de chat web nesta interface.

Exemplo:

```text
Links das ferramentas

Escopo
[ Projeto: ai-handoff-hub          ▾ ]

Gemini
[ https://...                        ]
Usando link específico do projeto.

Claude Web
[                                    ]
Herdando o padrão global.
[ Remover configuração específica ]

ChatGPT
[ https://...                        ]
Usando link específico do projeto.
```

Distinguir:

- URL definida localmente.
- URL herdada do padrão global.
- URL ausente.
- URL inválida.

Campo vazio, ao salvar, remove o override correspondente; não gravar uma URL vazia como override válido.

Não representar ausência de URL como bloqueio da herança, pois esse comportamento não existe em D-158.

A ação de remover override deve mostrar a consequência:

"Este projeto voltará a utilizar o link global, se houver."

Validar HTTPS no cliente para feedback imediato, mas manter o servidor como autoridade.

Preservar URLs de outros projetos e ferramentas que não foram editadas.

Como o PUT substitui a seção enviada integralmente, não enviar apenas o override visível na aba.

Não descartar entradas pertencentes a projetos temporariamente indisponíveis.

Se uma seção existente contém entradas inválidas ou não reconhecidas, não eliminá-las silenciosamente ao editar outra entrada. Apresentar os problemas e exigir revisão quando sua preservação impedir a validação da seção.

### 6. Integração com ToolLink existente

O código recebido possui:

`web/src/features/workspace/ToolLink.tsx`

Manter o link secundário seguro e o rótulo atual "Abrir chat da etapa".

Quando não houver URL configurada, substituir a orientação de edição exclusivamente manual por:

"Configure o link deste chat nas Configurações globais."

Adicionar ação secundária "Configurar link", que abre SettingsDrawer na aba Links, no escopo do projeto em foco.

Preservar orientação CLI quando a capacidade de configuração via API estiver indisponível.

Depois de salvar:

- Reconsultar o Workspace.
- Atualizar stage_tool_url com a resolução do servidor.
- Não abrir o link automaticamente.
- Não copiar pacote automaticamente.
- Não modificar filtros operacionais apenas porque o link mudou.

O cliente não deve duplicar a regra de resolução como autoridade operacional.

A prévia de herança no editor é informativa; o Workspace continua usando stage_tool_url retornado pelo servidor.

### 7. Aba Avisos

Separar dois conceitos:

1. Permissão do navegador.
2. Categorias de notificação persistidas no Hub.

```text
Notificações do navegador

Permissão
Não solicitada

[ Permitir notificações ]

Eventos
[x] Handoff ingerido externamente
[x] Novo handoff válido na Inbox

As notificações exigem uma aba aberta
do Hub e permissão deste navegador.
```

Categorias:

- external_ingest.
- inbox_ready.

Ambas habilitadas quando ausentes, conforme D-176.

O estado da permissão deve ser lido da Web Notifications API.

Não persistir `Notification.permission` em settings.json.

A permissão é específica do navegador/origem, não de todos os projetos ou dispositivos.

Estados:

| Estado | Apresentação | Ação |
|---|---|---|
| default | Permissão não solicitada | Permitir notificações |
| granted | Notificações permitidas | Orientar gerenciamento pelo navegador |
| denied | Notificações bloqueadas pelo navegador | Orientar alteração nas permissões do site |
| unsupported | Notificações indisponíveis neste navegador | Explicar limitação |
| requesting | Aguardando decisão do navegador | Impedir solicitação duplicada |
| error | Não foi possível solicitar permissão | Tentar novamente por gesto explícito |

Chamar Notification.requestPermission diretamente no handler do botão.

Não solicitar permissão:

- Ao abrir o Hub.
- Ao abrir SettingsDrawer.
- Ao salvar configurações.
- Ao habilitar uma categoria.
- Ao receber SSE.
- Ao habilitar a extensão.

A permissão do navegador é uma ação externa ao rascunho.

Explicar que descartar alterações do drawer não revoga uma permissão já concedida.

Os checkboxes representam preferência persistida, independentemente de a permissão estar concedida no momento.

Não oferecer volume, sons, horários programados ou notificações push.

Não apresentar notificações como serviço em segundo plano independente do dashboard.

### 8. Aba Web

```text
Integração web

[ ] Permitir envio de handoffs pela extensão

A extensão lê o texto da página ativa
somente quando você a aciona.

Os handoffs são enviados para a Inbox
local e precisam ser ingeridos por você.

Instalação
1. Abra as extensões do Chrome ou Edge.
2. Ative o modo de desenvolvedor.
3. Carregue a pasta extension/.
4. Configure a porta local, se necessário.

[ Ver instruções de instalação ]
```

Padrão desligado.

Habilitar integração somente após confirmação de salvamento pelo servidor.

Não mostrar "Extensão instalada" ou "Extensão conectada" sem evidência.

Distinguir:

- Recebimento desabilitado.
- Recebimento habilitado nas configurações persistidas.
- Alteração de configuração pendente.
- Estado desconhecido devido a falha de consulta.

O toggle habilita a rota de recebimento, não instala a extensão e não concede permissão de leitura de páginas.

Não adicionar token de pareamento, credenciais ou abertura de CORS.

Explicar o transporte local e as limitações de escopo aprovadas em D-170, D-171, D-172, D-173 e D-174.

### 9. Estados do SettingsDrawer

#### Carregamento

Exibir skeleton e impedir salvamento.

Não inicializar o rascunho com defaults graváveis antes de concluir GET /api/settings.

#### Pronto

Manter:

- Snapshot base.
- Hash base.
- Rascunho.
- Seções modificadas.
- Erros por campo ou seção.

#### Salvando

- CTA com loading.
- Impedir duplo envio.
- Impedir edição concorrente.
- Impedir fechamento por Esc, backdrop ou botão × enquanto o resultado estiver pendente.

#### Sucesso

Atualizar snapshot base e hash com a resposta autoritativa.

Manter drawer aberto.

Exibir confirmação discreta:

"Configurações salvas."

O botão volta ao estado sem alterações pendentes.

#### Falha de validação

Preservar rascunho.

Exibir erro próximo ao campo ou seção correspondente.

Se o erro estiver em aba diferente, destacá-la e permitir acesso direto.

Não depender apenas de toast.

#### JSON geral inválido

Estado somente leitura conforme D-179.

Mensagem:

"O arquivo de configurações contém JSON inválido. Corrija o arquivo para voltar a editar pelo Hub."

Exibir caminho e ação de copiar.

Oferecer "Tentar novamente" após correção externa.

Não sobrescrever, resetar ou reparar o arquivo automaticamente.

#### Conflito 409 settings_changed

Preservar rascunho e hash base anterior.

Exibir:

"As configurações foram alteradas fora desta janela. Revise as diferenças antes de salvar."

Disponibilizar:

- Comparar alterações.
- Recarregar configurações do disco, descartando explicitamente o rascunho.
- Continuar editando.

A comparação pode ser por seção e campos alterados, sem exigir biblioteca externa de diff.

Permitir reaplicar alterações locais sobre a versão mais recente somente após revisão explícita.

Não substituir automaticamente base_sha256 para reenviar o rascunho antigo.

#### Fechamento com alterações pendentes

Reutilizar UnsavedDialog existente:

- Salvar e continuar.
- Descartar e continuar.
- Continuar editando.

Se houver erros, não permitir salvar um rascunho inválido.

O descarte abrange somente alterações do arquivo de configurações, não permissões do navegador já concedidas.

### 10. Notificações externas

Não criar tela adicional.

Usar:

- Notificação do navegador.
- Contador de eventos não vistos no document.title.
- Avisos operacionais existentes no Workspace.

Exemplo de título:

```text
(2) AI Handoff Hub
```

Contar eventos elegíveis únicos, não o total de arquivos existentes.

Ao retornar com a aba visível e focada, zerar o contador e restaurar o título original.

Não persistir o contador.

Não acumular contadores históricos após F5.

Não criar sino com histórico persistente.

Exemplos de notificações:

```text
AI Handoff Hub
Novo handoff disponível.
ai-handoff-hub · T-008
```

```text
AI Handoff Hub
Handoff recebido externamente.
ai-handoff-hub · T-008
Próxima etapa: Implementação
```

O destino só deve ser exibido se confirmado pelo servidor.

Não mostrar conteúdo integral do handoff, decisões, código, credenciais ou links pessoais na notificação.

Evitar atribuir a origem ao MCP, CLI ou extensão quando não houver evidência.

O clique na notificação pode focar a aba existente, respeitando as capacidades do navegador.

Nunca ingerir automaticamente ao clicar.

Não abrir nova aba do Hub automaticamente.

### 11. Popup da extensão

Criar interface compacta, em português, com largura aproximada de 320–360px.

Não depender de React, Tailwind ou frameworks adicionais na extensão.

Reutilizar visualmente os conceitos de identidade e estados semânticos do Hub com CSS local.

```text
┌──────────────────────────────┐
│ AI Handoff Hub           ⚙  │
├──────────────────────────────┤
│ Handoff encontrado           │
│                              │
│ Projeto: ai-handoff-hub      │
│ Tarefa: T-008                │
│ Etapa: UI/UX                 │
│ Ferramenta: ChatGPT          │
│                              │
│ [ Enviar para Inbox        ] │
│                              │
│ Nenhuma etapa será avançada  │
│ automaticamente.             │
└──────────────────────────────┘
```

Ao clicar no ícone da extensão:

- Obter aba ativa.
- Executar captura pontual autorizada por activeTab.
- Extrair último par completo de marcadores conforme D-183.
- Apresentar identificação mínima do envelope.
- Oferecer ação explícita "Enviar para Inbox".

A identificação exibida serve como prévia, não como validação autoritativa.

A captura da página é iniciada pelo clique no ícone. O envio é autorizado pelo botão do popup.

Não ler continuamente a página.

Não executar captura periódica.

Não coletar o histórico integral para transmissão.

Não depender de seletores específicos de ChatGPT, Gemini ou Claude Web.

Não usar o título da página para determinar o projeto de destino.

A extensão deve enviar o envelope capturado, não todo document.body.innerText.

A extração aprovada pode encontrar um handoff anterior no pacote de entrada quando o modelo ainda não produziu o novo retorno. Por isso:

- Mostrar projeto, tarefa e etapa antes do envio.
- Informar que foi encontrado o último bloco completo.
- Não afirmar que a resposta atual terminou de ser gerada.
- Manter a validação de contexto do servidor obrigatória.
- Não inventar heurísticas de detecção do fim da geração por site.

#### Estados do popup

| Estado | Mensagem | Ação |
|---|---|---|
| scanning | Procurando handoff nesta página… | Aguardar |
| found | Handoff encontrado | Enviar para Inbox |
| not_found | Nenhum handoff completo encontrado | Orientar fluxo manual |
| restricted_tab | Esta página não permite leitura pela extensão | Voltar ao chat |
| sending | Enviando para o Hub local… | Bloquear repetição |
| accepted | Enviado e validado na Inbox | Abrir Hub |
| deduplicated | Este handoff já está na Inbox | Abrir Hub |
| rejected | O Hub rejeitou este handoff | Exibir erros |
| disabled | Integração web desabilitada | Abrir Hub / Configurações |
| offline | Não foi possível acessar o Hub | Verificar porta e servidor |
| unknown_project | Projeto não registrado | Orientar cadastro no Hub |
| project_missing | Projeto registrado, mas indisponível | Orientar correção do caminho |
| conflict | Contexto ou estado mudou | Revisar handoff |
| unknown_result | Não foi possível confirmar o envio | Verificar Inbox antes de repetir |

A mensagem de sucesso é:

"Enviado à Inbox."

Nunca:

"Handoff ingerido."
"Etapa concluída."
"Pipeline avançada."

Quando deduplicated:true:

"Este handoff já está na Inbox. Nenhum arquivo duplicado foi criado."

A extensão não deve chamar a rota de ingestão de arquivos.

### 12. Página de opções da extensão

Estrutura mínima:

```text
AI Handoff Hub — Opções

Servidor local

Host
127.0.0.1 (fixo)

Porta
[ porta padrão do Hub ]

[ Verificar servidor ]

Estado:
Não verificado

[ Salvar ]
```

A porta padrão deve ser obtida da configuração padrão real do Hub no repositório, sem inventar valor.

Validar porta inteira entre 1 e 65535.

Usar chrome.storage.local.

Não permitir hostname arbitrário, URL externa ou destino remoto.

Manter destino restrito ao endereço loopback aprovado.

O botão "Verificar servidor" consulta GET /api/health.

Distinguir:

- Hub identificado.
- Serviço diferente respondendo na porta.
- Servidor indisponível.
- Porta inválida.
- Falha de comunicação.

O resultado positivo de health não comprova que web_integration está habilitado.

Não utilizar mensagens de conexão permanente após um teste pontual.

O popup usa a porta persistida, nunca um valor de rascunho não salvo.

## Fluxos

### 1. Edição e salvamento de configurações

```text
Abrir Configurações
        |
        v
GET /api/settings
        |
        v
Snapshot + base_sha256
        |
        v
Editar rascunho em uma ou mais abas
        |
        v
Salvar explicitamente
        |
        v
PUT /api/settings
        |
        v
Lock global + validação do core
        |
   +----+-----+
   |          |
Sucesso    Conflito/erro
   |          |
   v          v
Novo base   Preservar rascunho
   |          |
   v          v
Atualizar   Revisar antes de
consumidores nova tentativa
```

Enviar contrato aprovado:

```json
{
  "base_sha256": "<hash do snapshot base>",
  "set": {
    "<secao alterada>": "<valor integral da secao>"
  }
}
```

Apenas seções efetivamente alteradas entram em set.

Cada seção enviada é completa, conforme D-179.

O servidor preserva as demais seções e chaves desconhecidas.

Não gravar settings.json diretamente no frontend.

Se o arquivo estiver ausente, usar a representação de hash vazio prevista no contrato.

Após falha de rede durante PUT, consultar novamente o servidor antes de permitir nova gravação.

Não presumir sucesso ou falha definitiva.

### 2. Sincronização global de configurações

O AppShell deve manter uma fonte compartilhada das configurações persistidas.

SettingsDrawer recebe ou consulta esse snapshot, mantendo seu rascunho independente.

O código atual possui useProjectsEvents, que abre:

`/api/events?project=*`

O evento settings deve usar o SSE global aprovado.

Pode-se estender a infraestrutura existente ou criar um hook global compartilhado, desde que:

- Não adicionar uma conexão por componente ou aba interna do drawer.
- O AppShell receba alterações também fora do Workspace.
- O Workspace seja reconsultado quando settings mudar.
- O fechamento do drawer não interrompa a atualização das configurações persistidas.
- Os listeners sejam limpos ao desmontar.
- O watcher ignore alterações de server.log.

Ao receber SSE settings com sha256:

1. Comparar com a versão conhecida.
2. Reconsultar GET /api/settings.
3. Atualizar os consumidores do snapshot persistido.
4. Reconsultar Workspace quando necessário.
5. Não invalidar o rascunho do drawer silenciosamente.

Se o drawer estiver limpo, atualizar sua base.

Se estiver sujo, preservar o rascunho e apresentar aviso de alteração externa.

A resposta PUT pode chegar antes ou depois do SSE correspondente. Deduplicar pelo hash confirmado.

Não gerar aviso de conflito para o eco do próprio salvamento.

Não reprocessar notificações antigas por simples mudança de settings.

### 3. Permissão de notificações

```text
Configurações > Avisos
          |
          v
Usuário clica Permitir notificações
          |
          v
Notification.requestPermission()
          |
    +-----+------+
    |            |
 Permitida     Bloqueada
    |            |
    v            v
 Exibir       Orientar permissões
 estado       do navegador
```

A solicitação deve acontecer diretamente no gesto do usuário.

Não colocar await de requisição HTTP antes da chamada de permissão.

Salvar categorias e solicitar permissão são operações independentes.

Ao retornar para a aba, reavaliar a permissão, pois o usuário pode alterá-la externamente.

### 4. Geração de notificações

As notificações são consequência de deltas reconciliados, nunca diretamente do recebimento de SSE.

Utilizar uma linha de base inicial para:

- Projeto.
- Tarefa em foco.
- Identidade do último handoff persistido.
- Arquivos válidos da Inbox e respectivos hashes.
- Estado de sincronização.

Notificar somente depois de existir uma linha de base confiável.

Casos que estabelecem ou substituem a linha de base, sem notificar:

- Primeira carga.
- F5.
- Troca de projeto.
- Troca de tarefa em foco.
- Reconexão SSE.
- Recuperação de leitura falha quando não houver base confiável.
- Configuração de permissão ou ativação de categoria.

Uma nova etapa dentro da mesma tarefa causada por handoff confirmado não deve ser confundida com troca de tarefa.

#### external_ingest

Identidade sugerida:

```text
project | task.id | last_handoff.file
```

Usar campos autoritativos existentes, com sequência quando necessário.

Não usar apenas mtime ou stage.id como identidade do evento.

Notificar quando existir novo handoff persistido na mesma tarefa monitorada, incluindo:

- Avanço para etapa diferente.
- Retorno a uma etapa anterior.
- Nova passagem na mesma etapa.
- Conclusão da tarefa.

Não notificar quando ocorrer apenas:

- Alteração de perfil.
- Mudança de terminal.
- Checkpoint.
- Início de execução.
- Mudança de Git.
- Atualização de settings.
- Evento SSE duplicado.
- Troca de tarefa.

#### inbox_ready

Considerar apenas arquivos atualmente válidos, com hash utilizável, provenientes de consulta autoritativa bem-sucedida e compatível com o contexto atual.

Identidade sugerida:

```text
project | task.id | file | sha256
```

Um arquivo inválido que passa a válido pode gerar evento elegível após reconciliação.

Uma resposta obsoleta da Inbox não pode gerar notificação.

Não notificar novamente apenas porque o mesmo arquivo foi consultado ou porque ocorreu novo SSE.

Não duplicar avisos de conteúdo idêntico recebido pela extensão e deduplicado pelo backend.

#### Supressão de operações locais

O código recebido possui:

- inFlight.
- inboxFlight.
- ownHandoff.
- prevHandoff.
- Identidade de last_handoff.

A detecção atual em useWorkspaceState inclui:

```ts
if (prev.key !== key) return;
```

Esse guard é útil para determinados resets da UI, mas não deve ser utilizado isoladamente para detecção de notificações. Um handoff legítimo pode alterar a etapa e, portanto, mudar key.

Separar identidade de tarefa, identidade de handoff e chave operacional de pacote.

Outro ponto:

```ts
if (inFlight.current || inboxFlight.current) {
  ownHandoff.current = handoffId;
  return;
}
```

Não considerar todo handoff observado durante uma operação local como comprovadamente pertencente à própria aba.

Uma ingestão de outra fonte pode ocorrer no mesmo intervalo.

Registrar operações locais pendentes e reconciliar a identidade efetivamente retornada pela mutação.

Quando SSE anteceder a resposta HTTP local:

- Adiar a classificação do evento.
- Comparar com o resultado confirmado.
- Suprimir somente o eco identificado.
- Não perder handoffs externos distintos.
- Em resultado desconhecido, priorizar reconciliação antes de emitir afirmação incorreta.

Não alterar o fluxo local de ingestão apenas para facilitar notificações.

### 5. Elegibilidade e contador

Uma notificação exige cumulativamente:

- Delta autoritativo.
- Categoria habilitada nas configurações persistidas.
- Notification.permission === 'granted'.
- API suportada.
- Aba oculta ou sem foco.
- Evento não originado na própria aba.
- Evento ainda não notificado naquela sessão.
- Linha de base válida.

Conforme D-176, tratar a permissão como interruptor geral das notificações, incluindo o contador associado.

Não acumular alertas retroativos quando a permissão for concedida.

Usar tags estáveis:

```text
aihub:<project>:external_ingest:<identity>
aihub:<project>:inbox_ready:<identity>
```

A tag auxilia a substituição/deduplicação de notificações entre abas conforme D-177.

Não prometer entrega exatamente uma vez no sistema operacional apenas pelo uso de tag. O comportamento depende do navegador.

Não introduzir sistema de eleição distribuída entre abas nesta tarefa.

Manter contador local de eventos únicos não vistos.

Limpar quando a aba estiver visível e focada.

Restaurar document.title ao desmontar o controlador responsável.

Não permitir que dois componentes disputem a escrita do título.

### 6. Reconexão SSE

O código recebido usa o evento hello para distinguir primeira conexão e reconexão.

Ao entrar em estado reconnecting:

- Suspender emissão de notificações.
- Invalidar a linha de base para emissão futura.

Na reconexão:

- Reconsultar Workspace.
- Reconsultar Inbox.
- Reconsultar settings quando necessário.
- Estabelecer nova linha de base somente após leituras válidas.
- Não notificar mudanças acumuladas durante desconexão.

Um simples effect dependente de conn === connected não é suficiente: as respostas das consultas podem chegar posteriormente.

Controlar explicitamente a geração de sincronização e ignorar respostas anteriores.

### 7. Envio pela extensão

```text
Chat produz HANDOFF
         |
         v
Usuário aciona extensão
         |
         v
Captura pontual do texto da página
         |
         v
Extrai último bloco completo
         |
         v
Mostra identificação do envelope
         |
         v
Usuário clica Enviar para Inbox
         |
         v
POST /api/inbox/drop
         |
         v
Verifica opt-in, origem e projeto
         |
         v
Dry-run sob lock do projeto
         |
    +----+-------+
    |            |
 Válido       Rejeitado
    |            |
    v            v
 Grava Inbox  Não grava
    |            |
    v            v
 Sucesso      Erros visíveis
    |
    v
Watcher / SSE
    |
    v
Inbox do Hub
    |
    v
Usuário ingere explicitamente
```

Payload:

```json
{
  "content": "<HANDOFF capturado>"
}
```

O cliente não envia:

- Caminho do projeto.
- Nome de arquivo de destino.
- Comando.
- Diretório.
- Credenciais.
- Conteúdo integral da página.

O backend resolve projeto pelo YAML e registro existente, conforme D-172.

O cliente não determina se o handoff é válido para a pipeline.

### 8. Extração da extensão

Preservar algoritmo aprovado em D-183:

```js
const END = '<!-- HANDOFF:END -->';
const START = '<!-- HANDOFF:START -->';

const end = text.lastIndexOf(END);
const start = end >= 0
  ? text.lastIndexOf(START, end)
  : -1;
```

Se não houver par completo, apresentar not_found.

Extrair do START ao final do END.

Não concatenar handoffs.

Não incluir textos externos ao envelope.

Não reformatar YAML ou decisões.

Não usar eval, HTML dinâmico ou conteúdo capturado como código.

Se a plataforma não disponibilizar os marcadores no innerText, explicar que o envio não está disponível naquele conteúdo e orientar uso do botão Copiar do chat seguido de Ctrl+V no Hub.

A extensão não deve tentar contornar restrições de páginas protegidas.

### 9. Comunicação da extensão com o servidor

A extensão deve realizar o fetch no contexto próprio da extensão, não no contexto JavaScript da página do chat.

Usar permissões mínimas necessárias:

- activeTab.
- scripting.
- storage para opções locais.
- Permissão de host restrita ao endereço loopback necessário para comunicação.

Não adicionar host_permissions para ChatGPT, Gemini, Claude Web ou sites arbitrários.

Não usar <all_urls>.

A permissão de host deve respeitar as limitações de granularidade do Chromium; a porta efetiva é restringida também pela construção e validação do destino no código.

Não ampliar CORS como solução para falha de comunicação.

Preservar exceção de Origin estrita aprovada em D-174:

- POST /api/inbox/drop.
- GET /api/health.

A origem da extensão não deve receber acesso às demais rotas de escrita.

A revisão do Gemini lista apenas POST no alvo de implementação, mas D-174 também inclui GET /api/health. Preservar ambos conforme a decisão registrada.

Manter as verificações existentes de Host, origem e Content-Type.

A validação do Origin não constitui autenticação criptográfica de clientes locais capazes de construir requisições próprias. Não apresentar a integração como mecanismo de autenticação forte.

Em caso de incompatibilidade real do Chromium com o contrato de origem aprovado, documentar o problema e não ampliar permissões ou CORS silenciosamente.

### 10. Erros de envio e idempotência

Mapear:

- 403 web_integration_disabled.
- 404 unknown_project.
- 409 project_missing.
- 409 de conflito/lock aplicável.
- 422 de validação.
- Erro de tamanho.
- Falha de rede.
- Resposta inválida.

Não mostrar sucesso somente porque fetch resolveu.

Verificar status HTTP e payload esperado.

Para deduplicated:true, apresentar sucesso específico, conforme D-185.

Não reenviar automaticamente ao ocorrer timeout ou falha de rede.

O usuário pode consultar o Hub antes de repetir.

A idempotência aprovada protege arquivos idênticos ainda presentes na raiz da Inbox. Não prometer deduplicação permanente após o arquivo ser processado.

A validação de etapa continua obrigatória.

### 11. Inbox existente

Não criar segunda Inbox para arquivos recebidos pela extensão.

Reutilizar InboxPanel, InboxItem, GET /inbox, watcher e fluxo de ingestão existentes.

O arquivo recebido aparece como qualquer outro handoff pendente validado.

Não atribuir origem "Extensão" sem metadado autoritativo que sustente essa informação.

O envio pela extensão não:

- Altera diretamente STATE.md.
- Adiciona decisões permanentes.
- Avança tarefa.
- Cria checkpoint.
- Copia próximo pacote.
- Altera Dropzone.
- Muda o projeto em foco.

## Componentes

### 1. Arquivos reais do frontend

A revisão do Gemini cita web/src/api.ts, web/src/App.tsx e componentes na raiz de web/src/components/.

Esses caminhos não correspondem à organização apresentada no pacote frontend recebido.

Usar a estrutura real verificada:

| Arquivo | Alteração |
|---|---|
| web/src/api/types.ts | Tipos de configurações e validação |
| web/src/api/client.ts | GET e PUT /api/settings |
| web/src/app/AppShell.tsx | Estado global e abertura do drawer |
| web/src/features/projects/ProjectPicker.tsx | Botão de configurações |
| web/src/features/workspace/WorkspaceHeader.tsx | Botão de configurações |
| web/src/features/workspace/Workspace.tsx | Integração com estado global |
| web/src/features/workspace/ActionCard.tsx | Propagação da ação Configurar link |
| web/src/features/workspace/ReadyCard.tsx | Integração do ToolLink |
| web/src/features/workspace/ToolLink.tsx | Atalho para Configurações |
| web/src/hooks/useWorkspaceState.ts | Reconciliação e eventos elegíveis |
| web/src/hooks/useProjectsEvents.ts | Integração com SSE global, se reutilizado |
| web/src/test/fake.ts | Fixtures de settings e eventos |

### 2. Novos componentes sugeridos

Nomes ajustáveis às convenções do projeto.

```text
web/src/features/settings/
  SettingsDrawer.tsx
  GeneralSettings.tsx
  ToolUrlsSettings.tsx
  NotificationSettings.tsx
  WebIntegrationSettings.tsx
  SettingsConflict.tsx
  settingsDraft.ts

web/src/hooks/
  useSettings.ts
  useNotifications.ts
```

#### SettingsDrawer

Composição do formulário, navegação, rascunho único, tratamento de conflitos e rodapé.

#### GeneralSettings

Editor estruturado de argv e informações de armazenamento local.

#### ToolUrlsSettings

Escopo global/projeto, herança, campos HTTPS, remoção de overrides.

#### NotificationSettings

Categorias persistidas e permissão real do navegador, tratadas separadamente.

#### WebIntegrationSettings

Opt-in, explicação e instalação manual da extensão.

#### SettingsConflict

Comparação de versões e ações explícitas de recuperação.

#### useSettings

Fonte compartilhada do snapshot persistido.

Responsável por:

- Hidratação.
- GET/PUT.
- Hash.
- SSE global.
- Reconciliação de respostas.
- Estados de erro.

Não armazenar rascunho de formulário como configuração ativa.

#### useNotifications

Responsável pela emissão de eventos elegíveis, contador, tags e limpeza.

Recebe fatos reconciliados do controlador existente.

Não criar segundo EventSource de projeto apenas para notificações.

Preferir função pura de comparação de snapshots para facilitar testes direcionados.

### 3. Tipagem

Proposta conceitual, a adaptar ao contrato real do backend:

```ts
interface ToolUrls {
  default?: Partial<Record<Tool, string>>;
  projects?: Record<
    string,
    Partial<Record<Tool, string>>
  >;
}

interface NotificationSettings {
  external_ingest: boolean;
  inbox_ready: boolean;
}

interface WebIntegrationSettings {
  enabled: boolean;
}

interface SettingsSections {
  editor?: string[];
  tool_urls?: ToolUrls;
  notifications?: NotificationSettings;
  web_integration?: WebIntegrationSettings;
}
```

Criar tipos adicionais para:

- Snapshot base.
- SHA-256.
- Caminho.
- Parse error.
- Problemas de validação por seção.
- Seções modificadas.
- Payload parcial de atualização.

O formato integral de GET /api/settings não foi congelado na revisão fornecida.

O Claude Code deve definir um envelope coerente com D-178 e D-179, capaz de preservar valores existentes, informar parse_error e apresentar problemas isolados sem mascarar dados inválidos.

Não transformar a interface conceitual acima em schema independente concorrente com o core.

### 4. Extensão

Estrutura aprovada:

```text
extension/
  manifest.json
  background.js
  popup.html
  popup.js
  options.html
  options.js
```

Pode incluir CSS local compartilhado e módulo puro de extração para testes.

Não adicionar dependências de runtime externas.

Não carregar fontes, scripts ou CSS de CDN.

Manifest V3 com key fixa conforme D-174.

A key pública do manifest não é token secreto de pareamento.

Utilizar textContent para exibir dados extraídos.

Não usar innerHTML com conteúdo recebido de chats ou mensagens de erro.

### 5. Acessibilidade e responsividade

Preservar D-027 e D-031.

- Áreas de toque de pelo menos 44px.
- CTA dominante de pelo menos 48px.
- Labels associados aos campos.
- Foco visível.
- Navegação por teclado.
- Tablist acessível.
- Contraste AA.
- Estados não dependentes somente de cor.
- Nomes longos e URLs quebrando dentro do contêiner.
- Tema claro/escuro/sistema no Hub.
- Preferência por esquema de cores do sistema na extensão.
- Sem overflow horizontal em 360–480px.
- Popups da extensão utilizáveis por teclado.
- Erros importantes persistentes, não apenas toasts.

Reutilizar Overlay e overlayStore.

O SettingsDrawer deve impedir que Ctrl+V em um campo seja interpretado como ingestão de handoff.

O retorno do foco deve respeitar o disparador original e as regras existentes.

## Critérios de Validação

### A. Configurações — core

- [ ] settings.js é leitor/escritor único.
- [ ] readEditorSetting foi migrado sem regressão.
- [ ] GET não grava defaults no disco.
- [ ] PUT exige base_sha256.
- [ ] Escrita preserva chaves desconhecidas.
- [ ] Apenas seções enviadas são substituídas.
- [ ] editor:null remove configuração personalizada.
- [ ] JSON inválido impede escrita.
- [ ] Seções inválidas são isoladas na leitura.
- [ ] Lock global .settings.lock compartilhado entre CLI e servidor.
- [ ] Servidor usa aquisição assíncrona.
- [ ] CLI detecta conflito durante edição.
- [ ] Watcher funciona em ambiente global inicialmente ausente.
- [ ] Watcher encerra em hub.close().
- [ ] Alterações em server.log não emitem settings.

### B. Configurações — UI

- [ ] Drawer acessível no Picker e Workspace.
- [ ] Drawer global separado da configuração do projeto.
- [ ] Um único rascunho entre abas.
- [ ] Troca de aba preserva alterações.
- [ ] Nenhuma gravação automática.
- [ ] Apenas seções modificadas são enviadas.
- [ ] Argumentos do editor preservam espaços.
- [ ] Exclusão de override restaura herança.
- [ ] Slug default não colide com escopo global.
- [ ] URLs não HTTPS são rejeitadas.
- [ ] Configuração de outros projetos é preservada.
- [ ] Conflito 409 mantém rascunho.
- [ ] Não há retry cego com novo hash.
- [ ] JSON inválido produz estado somente leitura.
- [ ] Fechamento com rascunho exige decisão.
- [ ] Eco SSE próprio não gera conflito falso.
- [ ] Alteração externa atualiza consumidores persistidos.
- [ ] Rascunho não é descartado por SSE.
- [ ] ToolLink atualiza após configuração confirmada.
- [ ] Configurar link abre a aba correta.
- [ ] Alterar somente URLs não limpa pacote nem filtros desnecessariamente.
- [ ] Clipboard permanece sob gesto explícito.

### C. Permissão de notificações

- [ ] Nenhuma solicitação na carga.
- [ ] Nenhuma solicitação ao abrir drawer.
- [ ] Nenhuma solicitação ao salvar.
- [ ] Pedido ocorre diretamente no clique específico.
- [ ] default, granted, denied e unsupported diferenciados.
- [ ] Permissão não é persistida em settings.json.
- [ ] Categorias ausentes assumem true.
- [ ] Preferências só entram em vigor após salvamento.
- [ ] Permissão bloqueada não impede editar preferências.
- [ ] Descartar rascunho não promete revogar permissão.

### D. Notificações — eventos

- [ ] Primeira carga não notifica.
- [ ] F5 não notifica.
- [ ] Reconexão SSE não notifica mudanças acumuladas.
- [ ] Troca de projeto não notifica.
- [ ] Troca de tarefa não notifica.
- [ ] Handoff externo com avanço de etapa notifica.
- [ ] Handoff externo na mesma etapa notifica.
- [ ] Handoff externo com conclusão de tarefa notifica.
- [ ] Checkpoint não notifica.
- [ ] Alteração de Git não notifica.
- [ ] Alteração de settings não notifica.
- [ ] Ingestão local por clipboard não notifica.
- [ ] Ingestão local por Inbox não notifica.
- [ ] Eco SSE anterior à resposta HTTP não duplica aviso.
- [ ] Evento externo concorrente não é indevidamente atribuído à aba.
- [ ] Novo arquivo válido da Inbox notifica.
- [ ] Arquivo inválido não notifica.
- [ ] Arquivo que passa de inválido para válido é detectado.
- [ ] Consulta repetida não duplica notificação.
- [ ] Respostas obsoletas não notificam.
- [ ] Categoria desabilitada impede emissão.
- [ ] Permissão negada impede emissão.
- [ ] Aba visível e focada não recebe alerta externo do navegador.
- [ ] Tags são estáveis por projeto, categoria e identidade.
- [ ] Contador do título conta eventos únicos.
- [ ] Contador é limpo ao retornar foco e visibilidade.
- [ ] Título é restaurado ao desmontar.
- [ ] Notificação não contém conteúdo do handoff.
- [ ] Clique na notificação não ingere nem modifica pipeline.

### E. Extensão — captura

- [ ] Manifest V3.
- [ ] ID fixo coerente com allowlist do servidor.
- [ ] Captura ocorre somente após ação explícita.
- [ ] Sem content scripts permanentes.
- [ ] Sem host_permissions nos chats.
- [ ] Sem <all_urls>.
- [ ] Sem polling de páginas.
- [ ] Último par completo extraído corretamente.
- [ ] Handoffs antigos não são concatenados.
- [ ] Marcador START sem END não produz envelope novo.
- [ ] Página sem marcadores recebe orientação manual.
- [ ] Página restrita não causa crash.
- [ ] Projeto, tarefa e etapa são apresentados antes do envio.
- [ ] Conteúdo é tratado como dado.
- [ ] Apenas o envelope capturado é enviado.
- [ ] A prévia não é apresentada como validação do core.

### F. Extensão — servidor

- [ ] Integração desligada retorna 403.
- [ ] Origem da extensão limitada às rotas aprovadas.
- [ ] Origem arbitrária da web é recusada.
- [ ] Nenhum CORS amplo.
- [ ] Content-Type JSON exigido.
- [ ] MAX_BODY respeitado.
- [ ] Projeto resolvido exclusivamente pelo YAML/registro.
- [ ] Projeto desconhecido retorna 404.
- [ ] Projeto indisponível retorna 409.
- [ ] Etapa incorreta é rejeitada sem gravação.
- [ ] Dry-run executado sob withLockAsync.
- [ ] Nome gerado exclusivamente pelo servidor.
- [ ] Mesmo hash pendente retorna deduplicated:true.
- [ ] Nenhum arquivo duplicado criado.
- [ ] Nenhuma ingestão direta.
- [ ] Nenhuma alteração de decisões permanentes durante drop.
- [ ] Nenhum avanço de etapa durante drop.
- [ ] Nenhum segredo novo ou token de pareamento.
- [ ] Falhas de integração não ampliam permissões silenciosamente.

### G. Extensão — experiência operacional

- [ ] Porta persistida em chrome.storage.local.
- [ ] Porta inválida é rejeitada.
- [ ] Host externo não pode ser configurado.
- [ ] Health identifica o serviço correto.
- [ ] Health não implica opt-in habilitado.
- [ ] Envio exige ação explícita.
- [ ] Duplo clique durante envio é bloqueado.
- [ ] Sucesso indica envio para Inbox, não ingestão.
- [ ] Duplicata possui mensagem própria.
- [ ] Erros do servidor são apresentados de forma acionável.
- [ ] Falha de rede não dispara retry automático.
- [ ] Abrir Hub não avança etapa.
- [ ] Arquivo aparece na Inbox existente.
- [ ] Ingestão final continua sendo ação do usuário.

### H. Regressão e qualidade

- [ ] Clipboard funcional sem extensão.
- [ ] Dropzone funcional sem extensão.
- [ ] MCP preservado.
- [ ] Inbox manual preservada.
- [ ] Checkpoints preservados.
- [ ] ConfigDrawer existente preservado.
- [ ] CLAUDE.md não alterado automaticamente.
- [ ] Sem overflow horizontal em 360, 400 e 480px.
- [ ] Navegação por teclado preservada.
- [ ] Temas preservados.
- [ ] Typecheck aprovado.
- [ ] Build frontend aprovado.
- [ ] Testes direcionados por parte executados.
- [ ] Suíte completa executada uma vez ao final.
- [ ] Nenhum teste real é declarado aprovado apenas com base em mocks.

## Restrições Aplicáveis

Restrições aplicáveis: D-001, D-003, D-006, D-010, D-018, D-022, D-024, D-026, D-027, D-028, D-029, D-031, D-032, D-042, D-050, D-055, D-076, D-077, D-080, D-081, D-088, D-089, D-094, D-095, D-099, D-107, D-108, D-110, D-113, D-120, D-121, D-125, D-126, D-127, D-128, D-131, D-137, D-140, D-141, D-142, D-143, D-152, D-153, D-155, D-156, D-158, D-159, D-161, D-162, D-163, D-165, D-166, D-167, D-168, D-169, D-170, D-171, D-172, D-173, D-174, D-175, D-176, D-177, D-178, D-179, D-180, D-181, D-182, D-183, D-184, D-185.

## Plano de Execução

Preservar as quatro partes aprovadas pelo Gemini.

Executar testes direcionados por parte, registrar checkpoints e usar /clear entre partes conforme o fluxo existente.

Não introduzir nova parte exclusivamente para validação final.

### Parte: settings-core

**Objetivo:** consolidar leitura, escrita, validação e sincronização das configurações globais.

**Arquivos Alvo:**

- src/core/settings.js
- src/core/open-in.js
- src/server/http.js
- src/server/routes/settings.js
- src/server/index.js
- src/cli/commands/settings.js
- src/cli/index.js
- Módulos existentes de lock e persistência, quando necessário.
- test/settings.test.js
- test/server-settings.test.js
- test/cli-settings.test.js

**Casos de Teste:**

- Leitura tolerante por seção.
- JSON geral inválido.
- Hash de arquivo ausente.
- Preservação de chaves desconhecidas.
- Atualização de seções isoladas.
- editor:null.
- Argumentos com espaços.
- Validação de editor no Windows.
- Validação HTTPS.
- Conflito de escrita.
- Locks concorrentes CLI/API.
- Watcher em ambiente limpo.
- Evento SSE settings.
- Ausência de evento por server.log.
- Fechamento do watcher.
- Comandos settings show, show --json, path e edit.

Definir o envelope de leitura necessário à UI, sem contrariar D-178 e D-179.

### Parte: settings-ui

**Objetivo:** implementar o drawer global, rascunho, conflitos, links e controles de preferências.

**Arquivos Alvo:**

- web/src/api/types.ts
- web/src/api/client.ts
- web/src/app/AppShell.tsx
- web/src/features/projects/ProjectPicker.tsx
- web/src/features/workspace/WorkspaceHeader.tsx
- web/src/features/workspace/Workspace.tsx
- web/src/features/workspace/ActionCard.tsx
- web/src/features/workspace/ReadyCard.tsx
- web/src/features/workspace/ToolLink.tsx
- web/src/features/settings/SettingsDrawer.tsx
- Componentes auxiliares de settings.
- web/src/hooks/useSettings.ts
- web/src/hooks/useProjectsEvents.ts, se reutilizado.
- web/src/test/fake.ts
- Testes frontend correspondentes.

**Casos de Teste:**

- Abertura pelo Picker e Workspace.
- Rascunho compartilhado entre abas.
- Fechamento com alterações.
- Validação de argumentos e URLs.
- Preservação de escopos.
- Remoção de override.
- Herança global.
- Conflito 409.
- JSON inválido.
- Falha de rede durante PUT.
- SSE externo com rascunho limpo ou sujo.
- Eco SSE próprio.
- ToolLink atualizado.
- Pedido explícito de permissão.
- Preferências independentes da permissão.
- Opt-in da extensão somente após salvar.

Usar os caminhos reais do repositório, corrigindo as referências genéricas da revisão do Gemini.

### Parte: notificacoes

**Objetivo:** implementar notificações baseadas em deltas reconciliados.

**Arquivos Alvo:**

- web/src/hooks/useNotifications.ts
- web/src/hooks/useWorkspaceState.ts
- web/src/features/workspace/Workspace.tsx
- web/src/app/AppShell.tsx, se necessário para o título.
- web/src/test/fake.ts
- Testes direcionados de notificações e reconciliação.

**Casos de Teste:**

- Baseline inicial.
- F5.
- Reconexão e respostas atrasadas.
- Troca de projeto/tarefa.
- Ingestão externa com mudança de etapa.
- Ingestão externa sem mudança de etapa.
- Conclusão da tarefa.
- Supressão de operações locais.
- SSE antes da resposta HTTP.
- Evento externo concorrente.
- Novo arquivo válido da Inbox.
- Mudança de inválido para válido.
- Tags estáveis.
- Preferências e permissão.
- Aba focada/oculta.
- Contador e restauração do título.
- Ausência de efeitos sobre clipboard e pipeline.

Separar detecção de eventos persistidos das chaves de estado operacional existentes.

Não usar qualquer ingestão observada durante inFlight como prova suficiente de autoria local.

### Parte: extensao

**Objetivo:** implementar a extensão Chromium opcional e a rota de drop segura.

**Arquivos Alvo:**

- src/server/index.js
- src/server/routes/inbox.js
- src/server/http.js
- src/core/inbox.js ou módulo compartilhado equivalente.
- extension/manifest.json
- extension/background.js
- extension/popup.html
- extension/popup.js
- extension/options.html
- extension/options.js
- CSS local e helper puro de extração, se necessário.
- test/inbox-drop.test.js
- Testes de extração.
- README.md

**Casos de Teste:**

- Origem fixa e rotas permitidas.
- Opt-in desabilitado.
- Origem web arbitrária recusada.
- Ausência de CORS amplo.
- Limite de payload.
- Projeto desconhecido/indisponível.
- Etapa incompatível.
- Dry-run e lock.
- Nome seguro.
- Deduplicação.
- Último par START/END.
- Pacote de entrada com handoff antigo.
- Resposta incompleta.
- Página sem marcadores.
- Host local e porta válida.
- Mensagens de erro.
- Ausência de ingestão direta.
- Preservação de fluxo manual.

A extensão pode ser implementada sem dependências adicionais de runtime.

Não realizar auditoria extensa com navegador real automaticamente, conforme D-131.

Se houver teste real disponível dentro do escopo autorizado, registrar quais navegadores e páginas foram efetivamente usados. Caso contrário, identificar os testes como unitários, integração HTTP ou mocks.

### Validação integrada final

Após concluir as quatro partes:

- Registrar checkpoints.
- Consolidar pelo /hub-run sem parte.
- Executar suíte completa uma vez.
- Executar typecheck.
- Executar build frontend.
- Registrar resultados confirmados.
- Produzir e ingerir o HANDOFF final.

## Observações para Implementação

### Limitações da análise

A etapa UI/UX analisou o pacote frontend recebido, incluindo as rotas disponibilizadas.

Não executou o repositório, não instalou a extensão e não verificou notificações reais no navegador.

Os detalhes backend não presentes no perfil frontend devem ser confirmados no disco antes da implementação.

A existência de um fluxo MCP ou extensão no código não comprova que ele foi configurado no ambiente real do usuário.

### Pontos técnicos de atenção

1. A comparação de workspaceKey não pode impedir a detecção de handoffs externos que mudam a etapa.

2. A presença de inFlight não comprova que todo handoff observado pertence à própria aba.

3. A reconexão SSE precisa de uma nova linha de base após concluir as consultas, não apenas após receber hello.

4. O PUT de configurações substitui seções inteiras; preservar valores pertencentes a escopos não editados.

5. Não substituir JSON inválido por defaults ao abrir o editor.

6. Permissão do navegador e configurações persistidas têm ciclos de vida distintos.

7. A extração via innerText depende da plataforma disponibilizar os marcadores como texto renderizado. Manter fallback manual quando não houver par disponível.

8. A última resposta completa encontrada pode pertencer ao pacote de entrada, não à resposta que acabou de ser solicitada. Mostrar identificação antes do envio e manter validação autoritativa.

9. Tags de Notification ajudam a deduplicar, mas não comprovam garantia de entrega única entre abas e sistemas operacionais.

10. O fetch da extensão deve ocorrer em contexto próprio autorizado, sem recorrer a CORS amplo.

### Retorno obrigatório ao usuário

O HANDOFF final de implementação deve apresentar um relatório compacto com:

**Configurações**

- Se o editor global foi implementado.
- Quais configurações podem ser editadas sem manipular JSON.
- Resultado dos testes de conflito, lock e sincronização.
- Comportamento diante de JSON inválido.

**Notificações**

- Eventos efetivamente suportados.
- Como foi testada a supressão de duplicatas.
- Resultado dos testes de reconexão.
- Distinção entre mocks e notificações reais do navegador.
- Limitação de funcionamento com dashboard fechado.

**Extensão**

- Caminho real da pasta instalável.
- Procedimento de instalação no Chrome/Edge.
- Porta padrão real.
- Passos para habilitar a integração no Hub.
- Se houve teste em navegador real.
- Se houve teste nos chats reais de Gemini, Claude Web e ChatGPT, identificando cada um separadamente.
- Limitações de innerText encontradas.
- Confirmação de que os arquivos chegam à Inbox sem ingestão automática.

**Experiência operacional**

- Comparação do fluxo manual anterior com o novo fluxo.
- Ações manuais eliminadas.
- Ações explícitas ainda necessárias.
- Preservação do clipboard, Dropzone e MCP.
- Não confundir redução de cliques com redução comprovada de consumo de tokens.

**Continuidade histórica**

Preservar o registro D-081 do primeiro uso real da Dropzone.

A extensão automatiza o transporte do retorno; a Dropzone continua sendo o mecanismo de saída de contexto completo quando necessário.

Não declarar primeiro uso real da extensão até que exista evidência de uso pelo usuário.

**Qualidade**

- Arquivos alterados.
- Testes executados e resultados reais.
- Bloqueios encontrados.
- Desvios do plano.
- Decisões novas.
- Capacidades não verificadas.

## Decisões Travadas

- D-186: O SettingsDrawer global é controlado pelo AppShell, separado do ConfigDrawer do projeto, acessível pelo Picker e WorkspaceHeader, com quatro abas e um único rascunho compartilhado. Trocar abas preserva alterações; salvar aplica explicitamente apenas as seções modificadas.

- D-187: A edição de tool_urls distingue escopo global e projeto, apresenta herança, remove overrides vazios explicitamente e preserva entradas não editadas. O ToolLink existente oferece atalho para a aba Links quando não configurado, mantendo stage_tool_url do servidor como autoridade operacional.

- D-188: Configurações persistidas e rascunho possuem ciclos de vida independentes. Alterações externas atualizam consumidores confirmados, mas preservam rascunhos; conflitos de hash e respostas de gravação desconhecidas exigem revisão ou reconciliação antes de nova tentativa.

- D-189: A permissão da Web Notifications API é apresentada separadamente das categorias persistidas. Sua solicitação é uma ação explícita e independente do salvamento do drawer; descartar o rascunho não revoga permissões já concedidas.

- D-190: Notificações derivam de identidade autoritativa de tarefa, handoff e arquivo validado, separadas da chave operacional do pacote. A supressão de ingestões locais depende de reconciliação de autoria, não apenas de uma mutação em voo; avanço de etapa e conclusão de tarefa não podem ocultar eventos externos legítimos.

- D-191: O contador do título representa eventos elegíveis únicos não vistos na sessão, respeita permissão e categorias persistidas, é limpo ao retornar visibilidade e foco e não constitui histórico persistente.

- D-192: O popup da extensão apresenta identificação do último envelope completo capturado antes da ação Enviar para Inbox. A prévia não comprova que a resposta atual terminou; a validação autoritativa permanece no servidor e o sucesso informa envio à Inbox, nunca ingestão ou avanço da pipeline.

- D-193: As opções da extensão permitem configurar apenas a porta do servidor loopback e testar GET /api/health por ação explícita. O fetch ocorre em contexto próprio da extensão com permissões mínimas locais, sem ampliar acesso aos domínios dos chats; um health bem-sucedido não comprova opt-in habilitado.

<!-- HANDOFF:END -->
