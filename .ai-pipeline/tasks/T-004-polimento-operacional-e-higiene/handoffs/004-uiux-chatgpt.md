<!-- HANDOFF:START -->
---
project: ai-handoff-hub
task: T-004
stage: uiux
from: chatgpt
next: implementacao
pipeline_version: 1
---
# HANDOFF: UI/UX — Polimento Operacional e Higiene

## Telas

### 0. Diretrizes gerais

Implementar T-004 como evolução incremental.

Preservar:

- Decisões D-001 a D-104, consideradas suas revisões.
- Design System estabelecido na T-001.
- Ciclo operacional da T-002.
- Controle de contexto da T-003.
- Workspace como centro operacional.
- Picker e Wizard existentes.
- QuickSwitcher e Ctrl+K.
- Prioridade de largura 360–480px.
- Um CTA dominante por estado.
- Operação por teclado.
- Temas claro, escuro e sistema.
- Clipboard somente por gesto explícito.
- Arquitetura CLI/core/server existente.
- Comando /hub-run.

Não redesenhar o produto.

Não introduzir dashboard de Git, explorador
de arquivos completo ou terminal embutido.

Não introduzir novas dependências pesadas.

IMPORTANTE:

D-092 revisa expressamente D-053 quanto
à persistência dos metadados da Dropzone.

A proibição anterior de sidecar deixa de
se aplicar ao arquivo .meta.json aprovado.

As demais proteções de D-053 permanecem:

- Separação entre registro da gravação e
  prompt operacional.
- Identidade por projeto.
- Ausência de histórico adicional.
- Não inventar metadados.
- Não presumir sobrescrita.
- Não modificar clipboard automaticamente.

### 1. WorkspaceHeader — ações do projeto

O WorkspaceHeader atual já possui TaskMenu,
utilizado para Encerrar tarefa.

Preservar esse menu.

Adicionar ProjectMenu na linha do nome
do projeto, ao lado da indicação Ctrl+K.

Wireframe:

```text
┌────────────────────────────────────┐
│ ⇄ AI Handoff Hub              [☾] │
│                                    │
│ AI Handoff Hub ▾      Ctrl K  [⋯] │
│ T-004 · Polimento Operacional [⋯] │
│ git: main · 3 arquivos alterados ›│
└────────────────────────────────────┘
```

Dois menus visualmente semelhantes,
mas semanticamente independentes.

Nomes acessíveis:

- Ações do projeto.
- Ações da tarefa.

Menu do projeto:

```text
┌────────────────────────────┐
│ Abrir pasta                │
│ Abrir no VS Code           │
└────────────────────────────┘
```

Disponível mesmo quando:

- Não há tarefa em foco.
- A tarefa está encerrada.
- A tarefa está concluída.
- A etapa atual é Claude Code.

Não disponibilizar Remover da lista
neste menu.

A higiene do registro fica no Picker,
evitando remoção acidental durante
o trabalho em uma tarefa.

Não transformar Abrir no VS Code
em CTA dominante do Workspace.

#### 1.1. Layout responsivo

Preservar truncamento do nome do projeto.

O menu possui alvo interativo mínimo
de 44px.

Não comprimir o nome até ficar ilegível
para manter o atalho Ctrl+K visível.

Em largura insuficiente:

- Permitir ocultar somente a indicação
  visual redundante de Ctrl+K.
- Preservar o atalho funcional.
- Preservar ambos os menus.
- Preservar nomes acessíveis.

Menus não podem ultrapassar
os limites horizontais da viewport.

#### 1.2. Navegação

Reutilizar a abordagem do TaskMenu
ou extrair primitive compartilhada
de menu de ações.

Garantir:

- Enter/Space abrem o menu.
- Setas percorrem ações.
- Home/End quando aplicável.
- Enter executa a ação selecionada.
- Esc fecha e restaura foco.
- Clique externo fecha.
- Tab encerra ou sai do menu
  de forma previsível.

Não criar dois menus simultaneamente abertos.

Não propagar Enter para seleção de tarefa
quando o foco estiver em uma ação do menu.

### 2. Abrir pasta e VS Code

Usar endpoint aprovado:

POST /api/projects/:slug/open-in

Body:

```json
{
  "target": "folder"
}
```

Valores autorizados:

- folder
- dropzone
- vscode

O frontend envia somente target enumerado.

Nunca enviar:

- Caminho livre.
- Comando.
- Executável.
- Argumentos de subprocesso.
- String de shell.

Resolução exclusivamente no servidor,
conforme D-087 e D-098/D-099.

Ao acionar Abrir pasta:

- Fechar menu.
- Executar operação.
- Apresentar feedback discreto.
- Manter projeto e tarefa atuais.

Ao acionar Abrir no VS Code:

- Mesmo comportamento.
- Não mudar etapa.
- Não executar /hub-run.
- Não iniciar Claude Code automaticamente.

Uma resposta bem-sucedida confirma
a solicitação de abertura processada
pelo servidor.

Não afirmar que a janela externa está
visível, se isso não puder ser verificado.

Microcopy sugerida:

"Abertura da pasta solicitada."

"Abertura do VS Code solicitada."

#### 2.1. VS Code indisponível

422 tool_unavailable:

```text
┌────────────────────────────────────┐
│ Não foi possível abrir o VS Code   │
│                                    │
│ O editor não foi encontrado.       │
│ Confira sua instalação ou a       │
│ configuração do editor em:         │
│                                    │
│ ~/.ai-hub/settings.json            │
│                                    │
│ [Copiar caminho] [Tentar novamente]│
└────────────────────────────────────┘
```

Usar mensagem e caminho real
retornados pelo servidor, se disponíveis.

Caso só exista caminho convencional,
identificá-lo como orientação,
não caminho absoluto verificado.

Não abrir editor alternativo
sem autorização.

Não modificar settings.json pela UI
nesta tarefa.

Se a configuração editor for inválida:

- Mostrar mensagem específica.
- Informar formato esperado:
  array não vazio de strings.
- Não sugerir shell: true.

Não utilizar apenas toast temporário
para erros importantes.

Renderizar Notice acionável.

### 3. Indicador Git no cabeçalho

O indicador existente deixa de ser
um parágrafo exclusivamente estático.

Transformá-lo em botão discreto.

Acessibilidade:

aria-label="Ver status do Git"

Manter densidade visual compacta.

Exemplos de microcopy:

git: main · Sem alterações

git: main · 5 arquivos alterados

git: main · 2 commits a enviar

git: main · 5 alterados · 2 a enviar

git: main · Sem upstream

git: main · Status indisponível

Não apresentar "Sincronizado" apenas
porque ahead === 0.

A sincronização com upstream e o
estado da árvore de trabalho são
dimensões distintas.

Quando behind não estiver disponível
no resumo do Workspace:

- Não inventar seu valor.
- Não declarar sincronização plena.
- Exibir somente informação conhecida.

Branch sem upstream não equivale
a branch sincronizada.

Preservar AlertStrip:

- Aviso de commits não enviados.
- Fonte da verdade continua sendo
  o contexto local do pacote.

Tanto o botão do cabeçalho quanto
Ver status do AlertStrip abrem
o mesmo componente de detalhes.

### 4. Detalhes do Git

Substituir Dialog atual de resumo
por GitStatusDrawer.

Usar Drawer existente.

Largura máxima sugerida: 560px.

100% em viewport estreito.

Não criar rota de navegação.

```text
┌────────────────────────────────────┐
│ Status do Git                  [×] │
│ AI Handoff Hub                     │
│                                    │
│ Branch                 main        │
│ Upstream               origin/main │
│                                    │
│ Alterados     A enviar   A receber │
│     5             2          0     │
│                                    │
│ ⚠ Possível arquivo sensível       │
│ Revise os caminhos destacados.    │
│                                    │
│ ALTERAÇÕES                         │
│ [ Buscar por caminho...          ] │
│                                    │
│ M  WorkspaceHeader.tsx             │
│    web/src/features/workspace/     │
│                                    │
│ A  git.js                          │
│    src/server/routes/              │
│                                    │
│ R  novo-nome.js                    │
│    De: antigo-nome.js              │
│                                    │
│ ?? .env.local                      │
│    Possível arquivo sensível       │
│                                    │
│ [ Atualizar status               ] │
│ Somente leitura                    │
├────────────────────────────────────┤
│ [ Fechar                         ] │
└────────────────────────────────────┘
```

Valores ilustrativos.

Usar GET /api/projects/:slug/git.

Carregar detalhes somente quando
drawer for aberto ou houver solicitação
de atualização.

Não disparar consulta detalhada
em todo refresh de Workspace.

#### 4.1. Resumo

Exibir:

- Branch.
- Upstream.
- Ahead.
- Behind.
- Total real de alterações.

Distinguir zero de null.

Quando upstream não existir:

"Não configurado"

Quando contagem não estiver disponível:

"Não informado"

Não mostrar valores ausentes como zero.

A contagem total vem de total,
não changes.length.

#### 4.2. Lista de alterações

Usar changes retornado pelo servidor.

Cada item mostra:

- code original do Git porcelain.
- path.
- orig_path, quando presente.
- Indicação textual de secret_like.

Preservar código XY completo.

Não reduzir códigos compostos a um
único caractere de forma que se perca
a distinção entre índice e working tree.

Exemplos:

- M: modificado.
- A: adicionado.
- D: removido.
- R: renomeado.
- C: copiado.
- ?? : não rastreado.
- UU: conflito.

Manter code original disponível mesmo
quando houver descrição amigável.

Não interpretar código desconhecido
como erro de arquivo.

Mostrar path como texto literal.

Caminhos com espaços, acentos,
caracteres especiais e quebras de linha
não podem virar HTML executável.

Em renames:

- Mostrar path atual.
- Mostrar "De: orig_path".
- Não inverter origem e destino.

Busca filtra somente os itens recebidos.

Não sugere busca em todo repositório.

Se lista estiver truncada, explicitar
que a busca cobre somente a amostra.

#### 4.3. Truncamento

Se truncated === true:

"Mostrando até 100 de N alterações."

Não oferecer Mostrar mais
sem suporte real no endpoint.

Não apresentar changes.length
como total do repositório.

Não apresentar ausência de resultado
na busca como ausência global do arquivo.

#### 4.4. Arquivos sensíveis

D-097 é obrigatória.

Itens secret_like permanecem visíveis.

Exibir alerta próximo ao resumo:

"Há caminhos com aparência de segredo
entre as alterações retornadas.
Revise antes de versionar."

Cada item possui indicação textual:

"Possível arquivo sensível"

Não afirmar vazamento confirmado.

Não abrir ou exibir conteúdo do arquivo.

Não oferecer envio desses conteúdos.

Não confundir redactions do packer
com status do Git.

Se lista truncada:

- A ausência de secret_like na amostra
  não comprova ausência no repositório.
- Não exibir selo "Sem segredos".

#### 4.5. Somente leitura

Nenhuma ação de:

- git add
- git commit
- git push
- git pull
- git reset
- git checkout
- git restore
- git clean
- alteração do .gitignore

O Hub apenas apresenta status.

Não usar este drawer para substituir
uma ferramenta de gerenciamento Git.

#### 4.6. Estados assíncronos

- Carregando.
- Repositório indisponível.
- Git não disponível.
- Sem upstream.
- Sem alterações.
- Alterações encontradas.
- Lista truncada.
- Falha/timeout.
- Atualizando.

Ao atualizar:

- Manter dados anteriores visíveis.
- Identificá-los como desatualizados.
- Desabilitar atualização duplicada.

Em erro:

- Mostrar erro e Tentar novamente.
- Não substituir dados conhecidos
  por estado limpo fictício.

Não alterar branch ou projeto atual.

### 5. Dropzone persistente

Evoluir DropzoneStatus.

Atualmente, useWorkspaceState guarda
DropzoneSessionInfo em Map por slug.

Esse estado é perdido após F5.

A T-004 substitui a memória como
fonte principal de metadados pela
consulta autoritativa ao servidor.

Usar:

GET /api/projects/:slug/dropzone

Conforme D-092/D-093/D-103.

Metadados aprovados:

- project_path
- task
- stage
- profile
- excluded_count
- include_diff
- saved_at
- bytes
- sha256

Persistência:

~/.ai-hub/dropzone/<slug>.md
~/.ai-hub/dropzone/<slug>.meta.json

Um par por projeto.

Sem histórico de gravações.

Sem duplicação por tarefa.

Sem armazenamento adicional
em localStorage.

#### 5.1. Estado A — origem verificada

Condição:

- exists: true
- meta válido
- modified_externally: false
- stale: false

```text
┌────────────────────────────────────┐
│ ▤ Dropzone                         │
│ Arquivo da etapa atual             │
│                                    │
│ T-004 · UI/UX                      │
│ Perfil: frontend                   │
│ Gravado em: data e hora reais      │
│ Integridade verificada             │
│                                    │
│ [Mostrar na pasta] [Ver detalhes]  │
└────────────────────────────────────┘
```

Usar saved_at real.

Não usar horário de carregamento
da página como horário da gravação.

Se houver dados de filtro:

"2 exclusões temporárias · diff incluído"

ou equivalente.

Mostrar quantidade de exclusões,
não inventar quais arquivos foram excluídos.

IMPORTANTE:

stale === false confirma apenas
correspondência de origem verificada
segundo o contrato do backend.

Não prova que conteúdo do arquivo
é idêntico ao pacote preparado agora.

O repositório, perfil, template
ou filtros podem ter mudado.

Não rotular esse estado como
"Pacote atual pronto para enviar"
somente a partir de GET /dropzone.

#### 5.2. Estado B — arquivo defasado

Condição:

- exists: true
- modified_externally: false
- stale: true

```text
┌────────────────────────────────────┐
│ ⚠ Arquivo de outro contexto       │
│                                    │
│ Gravado para T-003 · UI/UX          │
│ Perfil: frontend                   │
│                                    │
│ Não corresponde à tarefa, etapa    │
│ ou pasta atual.                    │
│                                    │
│ Gere um novo pacote antes de       │
│ utilizá-lo nesta etapa.            │
│                                    │
│ [Mostrar na pasta] [Ver detalhes]  │
└────────────────────────────────────┘
```

Se origem registrada corresponde
a outro project_path:

- Mostrar aviso específico.
- Não presumir que o slug sozinho
  prova identidade do projeto.
- Exibir caminho de origem nos detalhes.

Não apagar arquivo automaticamente.

Não impedir sua inspeção.

Não disponibilizar prompt antigo
como prompt operacional atual.

#### 5.3. Estado C — modificado externamente

Condição:

- exists: true
- modified_externally: true

```text
┌────────────────────────────────────┐
│ ⚠ Dropzone modificada externamente│
│                                    │
│ O conteúdo do arquivo não coincide │
│ com a última gravação registrada.  │
│ A origem não pode ser confirmada.  │
│                                    │
│ [Mostrar na pasta] [Ver caminho]   │
└────────────────────────────────────┘
```

Este estado tem prioridade sobre
qualquer metadado histórico em cache.

Não mostrar tarefa, etapa ou perfil
como origem confirmada.

Não usar memória da sessão para
reconstruir campos omitidos pela API.

Não acusar ataque ou corrupção.

A edição pode ter sido legítima.

Invalidar prompt operacional associado
ao arquivo anteriormente conhecido.

#### 5.4. Estado D — arquivo legado

Condição definida em D-103:

- exists: true
- meta: null
- modified_externally: false
- stale: false

```text
┌────────────────────────────────────┐
│ ▤ Arquivo sem metadados            │
│                                    │
│ Há um arquivo na Dropzone, mas sua │
│ tarefa e etapa de origem não são   │
│ conhecidas.                        │
│                                    │
│ [Mostrar na pasta] [Ver caminho]   │
└────────────────────────────────────┘
```

Tom informativo ou neutro.

Não marcar como arquivo válido
da etapa atual.

Não marcar como modificação externa.

Não inventar tarefa/etapa.

Não gerar sidecar retroativo
usando contexto atualmente em foco.

Nova gravação explícita pelo Hub
passará a gerar os metadados aprovados.

#### 5.5. Arquivo ausente

exists: false.

Não renderizar cartão permanente vazio
na operação normal do Workspace.

Se arquivo conhecido anteriormente
desaparecer durante a sessão:

- Invalidar prompt operacional.
- Mostrar aviso acionável no card
  quando houver operação afetada.
- Não continuar indicando gravação válida.

Ausência de arquivo não é falha
do servidor.

#### 5.6. Falha de verificação

Falha de GET /dropzone não equivale
a arquivo ausente.

Se houver informação anterior:

- Manter visível como última informação.
- Identificar que não foi possível
  verificar estado atual.
- Não habilitar uso de prompt antigo
  como se integridade estivesse confirmada.

Se não houver informação:

"Não foi possível verificar a Dropzone."

Ação Tentar novamente.

#### 5.7. Detalhes expansíveis

Manter seção compacta.

Expandir inline:

- Caminho real do arquivo.
- Caminho do projeto de origem,
  se conhecido.
- Tarefa.
- Etapa.
- Perfil.
- Data/hora de gravação.
- Tamanho em bytes ou unidade legível.
- Quantidade de exclusões.
- Estado do diff.

O hash pode ficar nos detalhes técnicos,
se útil para diagnóstico.

Não colocar SHA-256 completo no resumo.

Manter Copiar caminho
por gesto explícito.

Paths longos quebram linha.

#### 5.8. Mostrar na pasta

Adicionar ação no indicador persistente
e no Notice de pacote recém-gravado
existente no ReadyCard.

POST /api/projects/:slug/open-in

```json
{
  "target": "dropzone"
}
```

Quando arquivo existir:

- Solicitar abertura da pasta
  com seleção do arquivo, quando
  suportado pelo sistema operacional.

Quando não existir, mas pasta existir:

- Abrir a pasta da Dropzone.

Quando nem arquivo nem pasta existirem:

- 404 dropzone_not_found.
- Mostrar orientação para gerar
  um pacote primeiro.

Não criar pasta silenciosamente.

Não abrir caminho via file://.

Não usar input de caminho arbitrário.

A ação é secundária e não compete
com Copiar só o prompt.

Não alterar estado de cópia.

Não interpretar abertura da pasta
como anexo efetivamente realizado.

### 6. ProjectPicker — higiene do registro

Manter identidade visual atual.

Adicionar menu de ações em cada linha:

```text
┌────────────────────────────────────┐
│ AI Handoff Hub                 [⋯]│
│ Caminho do projeto                 │
│ T-004 · Polimento Operacional      │
└────────────────────────────────────┘
```

Menu:

"Remover da lista"

Disponível para projetos disponíveis
e indisponíveis.

Não colocar botão interativo
dentro de role=option.

O ProjectPicker atual utiliza
listbox e opções.

Para acomodar ações independentes,
adaptar a estrutura para uma lista
semântica de linhas com:

- Controle principal de seleção.
- Botão de ações como elemento irmão.

Preservar navegação por setas,
seleção visual e Enter para abrir.

Não inserir botões aninhados.

Se necessário, atualizar o browser-audit
que atualmente procura role=listbox.

Não apagar testes para mascarar
regressão de acessibilidade.

#### 6.1. Diferenciar indisponibilidade

A API atual usa available: false
tanto para ausência do project.json
quanto para erro de leitura.

Isso não é suficiente para decidir prune.

O frontend não pode presumir:

available === false → elegível para limpeza.

Usar informação autoritativa do servidor
sobre os candidatos a prune.

Adaptar os tipos e a resposta existente
conforme contrato técnico implementado.

Distinguir visualmente quando conhecido:

- Pasta/projeto indisponível.
- Configuração do projeto inválida.
- Não foi possível verificar o projeto.

Projeto com project.json inválido
não é candidato a prune pela D-090.

Não inventar causa quando não informada.

#### 6.2. Remover da lista

Confirmação:

```text
┌────────────────────────────────────┐
│ Remover projeto da lista?          │
│                                    │
│ AI Handoff Hub                     │
│ Caminho real do projeto            │
│                                    │
│ O projeto será removido somente    │
│ do registro do Hub.                │
│                                    │
│ Nenhum arquivo, tarefa, decisão,   │
│ handoff ou Dropzone será apagado.  │
│                                    │
│ Você poderá cadastrá-lo novamente  │
│ abrindo sua pasta.                 │
│                                    │
│ [Cancelar] [Remover da lista]      │
└────────────────────────────────────┘
```

Usar ConfirmDialog existente.

Tratamento visual caution,
não exclusão definitiva.

Foco inicial em Cancelar.

DELETE /api/projects/:slug

Sem obrigatoriedade de projeto
presente no disco, conforme D-102.

Após sucesso confirmado:

- Recarregar registro.
- Atualizar seleção.
- Mostrar toast.
- Manter pesquisa atual, se possível.

Microcopy:

"Projeto removido da lista.
Seus arquivos foram preservados."

Não apagar:

- Pasta do projeto.
- .ai-pipeline/.
- Tarefas.
- STATE.md.
- DECISIONS.md.
- Handoffs.
- Arquivo da Dropzone.
- Sidecar da Dropzone.

Não usar ícone ou linguagem que
sugira exclusão definitiva do disco.

#### 6.3. Limpar indisponíveis

Ação secundária no final do Picker.

Visível somente quando o servidor
confirmar candidatos a prune.

Microcopy:

"Limpar indisponíveis (N)"

Não mostrar quantidade baseada
somente em available: false.

Ao acionar:

1. Solicitar prévia autoritativa.
2. Mostrar lista nominal.
3. Apresentar caminhos.
4. Informar efeito restrito ao registro.
5. Aguardar confirmação explícita.

```text
┌────────────────────────────────────┐
│ Limpar projetos indisponíveis?     │
│                                    │
│ 2 entradas poderão ser removidas: │
│                                    │
│ • Projeto experimental             │
│   caminho registrado               │
│                                    │
│ • Projeto antigo                   │
│   caminho registrado               │
│                                    │
│ Nenhum arquivo será apagado.       │
│                                    │
│ Se uma pasta estiver em disco      │
│ removível ou rede, reconecte-a      │
│ antes de confirmar.                │
│                                    │
│ [Cancelar] [Remover 2 da lista]    │
└────────────────────────────────────┘
```

A lista deve ser rolável dentro
da confirmação se necessário.

Não truncar silenciosamente
os nomes dos candidatos.

Usar operação de prévia e aplicação
definida pelo backend.

Não inventar parâmetros de API
sem alinhar ao contrato técnico.

#### 6.4. Mudança durante confirmação

O registro pode mudar entre
a prévia e a aplicação.

Garantir que o conjunto removido
não se amplie silenciosamente.

Se aparecerem novos candidatos
após a confirmação apresentada:

- Exigir nova prévia/confirmação
  para incluir essas entradas.

Se candidato recuperar disponibilidade:

- Não removê-lo por prune.
- Informar resultado real.

Se o contrato inicial não garantir
esse comportamento, implementar
reconciliação sob o lock global,
preservando D-090.

Não executar prune automaticamente
ao abrir Picker ou ao reconectar.

#### 6.5. Lista após remoção

Quando projeto selecionado for removido:

- Selecionar próximo disponível
  da lista filtrada.
- Se não houver disponível,
  selecionar uma linha restante
  apenas para inspeção.
- Não abrir outro projeto
  automaticamente.

Quando último projeto for removido:

"Nenhum projeto cadastrado"

Ação dominante:

"+ Novo / Abrir pasta"

Preservar possibilidade de
registrar novamente projeto existente.

Não iniciar Wizard automaticamente.

## Fluxos

### 1. Abertura de aplicações locais

```text
Menu do projeto / Dropzone
             |
             v
POST /open-in com target enumerado
             |
       Resolução no servidor
             |
      /              \
   Sucesso           Erro
      |                |
Feedback discreto   Notice acionável
      |
Manter Workspace atual
```

Usar guard síncrono para impedir
acionamentos duplicados.

Não reutilizar uma requisição
de projeto anterior.

A ação de abrir pasta/VS Code
não altera contexto ativo.

Não bloquear trabalho do usuário
por tempo além do necessário
para processar a solicitação.

Preservar D-050 para operações
que efetivamente mutam o contexto.

Sem shell.

windowsHide: true em todos os
subprocessos adicionados na T-004.

Validar caminhos reais no Windows,
incluindo espaços e caracteres acentuados.

### 2. Detalhes do Git

```text
Indicador Git / AlertStrip
             |
        Abrir Drawer
             |
GET /api/projects/:slug/git
             |
Renderizar resumo e alterações
             |
Atualizar status (opcional)
```

Controlar carregamento por slug
e identificação de requisição.

Ignorar resposta atrasada
após fechamento ou troca de projeto.

Abortar consulta quando suportado.

Não usar dados de outro slug.

O resumo do Workspace pode mudar
enquanto drawer está aberto.

Indicar necessidade de atualização,
ou atualizar com debounce controlado
quando existir evento relevante.

Não criar polling agressivo.

Não executar verificação detalhada
de Git a cada mudança de checkbox
no Raio-X.

A consulta permanece assíncrona.

### 3. Hidratação da Dropzone

Fontes de atualização:

- Montagem do Workspace.
- F5/reload.
- Resposta de POST /dropzone.
- Evento SSE dropzone.
- Reconexão SSE.
- Retorno à aba visível.
- Mudança de tarefa/etapa.
- Atualização manual.

Usar GET /dropzone como autoridade
sobre arquivo e metadados atuais.

Não executar SHA-256 dentro
de buildWorkspace, conforme D-103.

Agrupar verificações duplicadas
causadas por resposta HTTP + SSE.

Evitar nova consulta a cada
renderização do componente.

#### 3.1. Separação entre informação e operação

Manter dois estados independentes.

A. Registro persistente de arquivo:

- exists.
- meta.
- stale.
- modified_externally.
- path.
- carregamento/erro.

B. Estado operacional da montagem:

- Configuração usada para gerar.
- Resultado de POST /dropzone.
- Prompt retornado.
- Estado de cópia.
- Validade da configuração.

GET /dropzone não devolve
o prompt operacional preparado.

Não reconstruir prompt usando
apenas task/stage/profile.

excluded_count não permite
reconstruir exclude_files.

Mesmo número de arquivos excluídos
não implica mesmo conjunto de filtros.

Após F5:

- Restaurar indicador persistente.
- Não restaurar awaiting fictício.
- Não afirmar que prompt foi copiado.
- Não escrever no clipboard.
- Não habilitar recópia de prompt
  cuja configuração não seja conhecida.

Se usuário precisar gerar novamente
o prompt após F5, utilizar fluxo
explícito existente de gravação
da Dropzone.

Não acrescentar endpoint novo
somente para reconstruir prompt,
fora do escopo aprovado.

#### 3.2. Identidade e integridade

Usar sha256 confirmado quando disponível
para comparar o arquivo operacional
com o arquivo verificado.

Em mudança confirmada:

- Invalidar prompt incompatível.
- Atualizar indicador.
- Preservar contexto atual.
- Não alterar clipboard.

Dois eventos da mesma gravação
não representam duas gravações.

Não confiar somente em task/stage
e janela temporal para descartar
todos os eventos equivalentes.

Outra aba pode gravar o mesmo
projeto e etapa com filtros diferentes.

Usar metadados autoritativos,
hash e reconciliação.

Se correspondência for ambígua:

- Não afirmar sobrescrita confirmada.
- Não disponibilizar prompt antigo
  como válido.

Se conteúdo for idêntico e contexto
também corresponder, não invalidar
por mera duplicação de evento.

Preservar distinção entre identidade
do conteúdo e momento de gravação.

#### 3.3. Verificação após alteração externa

Se o estado conhecido passar para:

- stale;
- modified_externally;
- exists: false;
- metadados incompatíveis;

Invalidar imediatamente
a recópia do prompt anterior.

Isso se aplica inclusive
ao modo awaiting do ReadyCard.

Não interpretar invalidade do prompt
como necessidade de apagar
handoff já enviado a uma IA.

Um retorno válido do chat pode
continuar elegível para ingestão,
conforme contrato e estado atuais.

Não exigir que usuário reenvie
um pacote que já foi efetivamente
anexado apenas porque o arquivo
local mudou depois.

#### 3.4. Falha na gravação de metadados

O .md é gravado antes do .meta.json.

Se a gravação do sidecar falhar
depois da gravação do Markdown:

- Reconciliar estado via GET.
- Não ocultar a possível existência
  do arquivo gravado.
- Não apresentar origem persistente
  como confirmada sem metadados válidos.
- Não repetir operação automaticamente.

Usar estado legado, modificado
ou erro, conforme retorno autoritativo.

Não adicionar metadados fictícios
na UI para encobrir falha de escrita.

### 4. Remoção individual do registro

```text
Picker
  |
Menu da linha
  |
Remover da lista
  |
ConfirmDialog
  |
DELETE /api/projects/:slug
  |
Servidor confirma
  |
Recarregar lista
```

Não usar atualização otimista
que retire a linha definitivamente
antes da confirmação do servidor.

Durante requisição:

- Bloquear repetição.
- Impedir fechamento da confirmação
  enquanto resultado estiver pendente.
- Manter projeto identificado.

Se resposta for perdida:

- Consultar lista real.
- Se slug não constar mais,
  confirmar remoção reconciliada.
- Se continuar cadastrado,
  oferecer nova tentativa explícita.
- Se consulta falhar,
  informar resultado desconhecido.

Não repetir DELETE automaticamente.

Não tentar apagar arquivos locais.

### 5. Limpeza de indisponíveis

```text
Candidatos confirmados pelo servidor
               |
Solicitar prévia
               |
Listar nomes e caminhos
               |
Confirmação explícita
               |
Aplicar sob lock global
               |
Mostrar resultado real
               |
Atualizar Picker
```

Preservar D-089 e D-090.

Toda escrita do registro global
coordenada pelo lock aprovado.

Não usar heurística do frontend
para confirmar órfãos.

Não remover configuração inválida
automaticamente.

Reconciliar conjunto de candidatos
no momento da aplicação.

Não criar limpeza programada.

### 6. Projeto removido em outra aba ou CLI

O código atual contém:

- AppShell.onMissing.
- useWorkspaceState.loadError.
- EventSource por projeto.
- Reconexão automática.
- Workspace.onMissing condicionado
  à ausência inicial de ws.

A T-004 precisa cobrir também
projeto anteriormente carregado
com ws ainda presente em memória.

Ao receber evento SSE global projects:

- Consultar registro/Workspace.
- Verificar se projeto atual
  continua registrado.
- Não presumir que todo evento
  projects significa remoção.

Se projeto atual foi removido:

1. Invalidar pacotes preparados.
2. Bloquear novas ações de contexto.
3. Fechar EventSource.
4. Cancelar timers de atualização.
5. Descartar respostas atrasadas.
6. Limpar cache de estado da aba.
7. Informar usuário.
8. Retornar ao Picker.

Microcopy:

"Este projeto foi removido da lista
em outra aba ou pelo terminal.
Seus arquivos foram preservados."

Usar onMissing ou fluxo equivalente.

Substituir entrada atual da URL
ao retornar por remoção confirmada,
quando apropriado.

Evitar Browser Back reabrindo
repetidamente a URL removida.

Não criar loop de 404/SSE.

Ao receber 404 unknown_project:

- Tratar como contexto inválido.
- Confirmar/reconciliar quando necessário.
- Não manter Workspace operacional
  usando snapshot antigo.

Ao receber 409 project_missing:

- Distinguir pasta indisponível
  de registro efetivamente removido.
- Informar possibilidade de reconectar
  a pasta.
- Não desregistrar automaticamente.

Falha de rede comum não deve
disparar retorno ao Picker.

Se houver rascunho aberto no drawer
e remoção externa for confirmada:

- Bloquear salvamento no projeto
  desregistrado.
- Oferecer recuperação por cópia
  do rascunho mediante gesto explícito,
  quando viável.
- Encerrar contexto sem loop.

Não persistir rascunhos silenciosamente
em outro projeto.

Picker e QuickSwitcher devem atualizar
suas listas após evento global projects,
quando montados.

Se a CLI não produzir evento SSE direto,
reconciliar em retorno à aba e
nos mecanismos existentes de refresh.

Não inventar evento de remoção
não emitido pelo backend.

### 7. Locks e feedback de concorrência

A implementação técnica deve cumprir:

D-088/D-089/D-094/D-095.

Servidor:

- withLockAsync.
- Fila em memória por caminho normalizado
  do lockFile.
- Case-insensitive no Windows.
- Espera assíncrona.
- Timeout aproximado de 5 segundos.
- 409 locked.
- Expiração de órfão em 30 segundos.
- Liberação em finally.
- Nenhum Atomics.wait em rota.

CLI:

- Lock síncrono conforme decisões.
- Coordenação com mesmo arquivo de lock.

Ingestão:

- ingestCore sem lock próprio.
- ingestHandoff com lock síncrono.
- Rota com lock assíncrono.
- 409 busy imediato preservado.
- Não adquirir novamente o mesmo lock.

UI:

Durante espera de operação:

- Manter feedback de processamento.
- Não congelar navegação visual.
- Bloquear ações conflitantes.
- Não apresentar sucesso prematuro.

409 busy:

"Já existe uma ingestão em andamento."

409 locked:

"Outra operação está utilizando
este projeto. Tente novamente
quando ela terminar."

Quando o lock for do registro:

"Outra operação está atualizando
a lista de projetos."

Preservar mensagem autoritativa
do servidor quando mais específica.

Não tratar lock como falha fatal
de conexão.

Não criar retry automático ilimitado.

Não abrir mecanismo de força
para remover arquivos .lock.

Se requisição de mutação falhar
de forma ambígua, reconciliar antes
de oferecer repetição.

O execFileSync do Git ainda presente
em buildWorkspace e o walk síncrono
permanecem fora do escopo,
conforme revisão Gemini.

Não afirmar que todo o servidor
passou a ser completamente assíncrono
apenas por corrigir os locks.

### 8. Clipboard e foco

Preservar D-025/D-028/D-042/D-050.

Nenhum dos novos fluxos pode:

- Copiar automaticamente.
- Ingerir handoff ao abrir menu.
- Avançar etapa ao abrir VS Code.
- Mudar tarefa ao abrir pasta.
- Copiar prompt em resposta a SSE.
- Roubar foco após consulta passiva.
- Confundir abertura externa
  com transferência confirmada.

Menus e drawers devem respeitar
a proteção existente de overlays.

Enquanto confirmação de remoção,
drawer Git ou outro overlay estiver aberto,
o paste global não ingere HANDOFF.

Se menu não modal estiver aberto:

- Garantir que acionamento por teclado
  não propague para ações globais
  incompatíveis.
- Fechar menu antes de iniciar
  operação que mude contexto.

Preservar comportamento de Ctrl+K.

## Componentes

### 1. Mapa de alterações

Estrutura sugerida a partir
dos arquivos fornecidos:

```text
web/src/
├── api/
│   ├── client.ts                     ALTERAR
│   └── types.ts                      ALTERAR
├── app/
│   └── AppShell.tsx                   ALTERAR
├── features/
│   ├── projects/
│   │   ├── ProjectPicker.tsx          ALTERAR
│   │   ├── ProjectRow.tsx             NOVO OU INLINE
│   │   ├── ProjectRegistryActions.tsx NOVO
│   │   ├── PruneDialog.tsx            NOVO OU INLINE
│   │   └── QuickSwitcher.tsx          AJUSTAR
│   └── workspace/
│       ├── WorkspaceHeader.tsx        ALTERAR
│       ├── ProjectMenu.tsx            NOVO OU INLINE
│       ├── Workspace.tsx              ALTERAR
│       ├── GitStatusDrawer.tsx        NOVO
│       ├── GitChangeList.tsx          NOVO OU INLINE
│       ├── AlertStrip.tsx             AJUSTAR
│       ├── DropzoneStatus.tsx         EVOLUIR
│       ├── ReadyCard.tsx              AJUSTAR
│       └── machine.ts                 AJUSTAR
├── components/ui/
│   ├── Overlay.tsx                    REUTILIZAR
│   ├── Button.tsx                     REUTILIZAR
│   └── ActionMenu.tsx                 OPCIONAL
└── hooks/
    ├── useWorkspaceState.ts           ALTERAR
    ├── useDropzoneStatus.ts            OPCIONAL
    ├── useOpenIn.ts                    OPCIONAL
    └── useHandoffPaste.ts              PRESERVAR
```

Nomes sugeridos.

Adaptar à arquitetura real.

Não criar componentes paralelos
para funcionalidades existentes.

### 2. API Client

Adicionar métodos correspondentes
aos endpoints aprovados:

```ts
api.openIn(slug, target)
api.gitStatus(slug, signal?)
api.dropzoneStatus(slug, signal?)
api.removeProject(slug)
api.pruneProjects(...)
```

Manter api.dropzone existente
para POST e filtros da T-003.

Não alterar semântica de:

- api.pack
- api.dropzone
- api.ingest
- api.profiles
- api.templates
- api.saveProfiles
- api.saveTemplate

Preservar include_diff e exclude_files.

A assinatura de prune depende
do contrato técnico implementado.

Não definir um payload divergente
apenas na UI.

### 3. Tipos de apresentação

Tipos sugeridos, a alinhar
com os retornos autoritativos:

```ts
type OpenInTarget =
  | 'folder'
  | 'dropzone'
  | 'vscode';

interface GitChange {
  code: string;
  path: string;
  orig_path?: string | null;
  secret_like: boolean;
}

interface GitStatusResult {
  branch: string | null;
  upstream: string | null;
  ahead: number | null;
  behind: number | null;
  total: number;
  changes: GitChange[];
  truncated: boolean;
}

interface DropzoneMeta {
  project_path: string;
  task: string;
  stage: string;
  profile: string;
  excluded_count: number;
  include_diff: boolean;
  saved_at: string;
  bytes: number;
  sha256: string;
}
```

Não tratar sugestões de tipos
como mudanças obrigatórias de schema
além das decisões aprovadas.

A resposta de GET /dropzone deve
representar meta ausente explicitamente.

Usar meta: null para caso legado
conforme D-103.

A ausência de campos obrigatórios
por servidor/build desatualizado
deve ser tratada conservadoramente.

Não preencher valores fictícios.

### 4. Estado da Dropzone

Remover dependência exclusiva de
dzSessions como fonte de verdade.

Cache de sessão pode existir
como otimização de apresentação.

Mas:

- GET confirma estado.
- Hash confirma integridade.
- Contexto operacional confirma
  elegibilidade de prompt.
- Slug sozinho não confirma
  identidade do diretório.

Centralizar invalidadores
do prompt na máquina existente.

Evitar criar segunda máquina
de estados concorrente.

### 5. Design System

Preservar tokens existentes.

| Estado | Tratamento |
|---|---|
| Ações locais | primary discreto |
| Git modificado | neutro/informativo |
| Commits a enviar | info/warning |
| Possível segredo | warning |
| Dropzone verificada | success |
| Dropzone defasada | warning |
| Dropzone modificada externamente | warning/danger conforme contexto |
| Dropzone legada | info/neutro |
| Remover da lista | caution |
| Erro de operação | danger |

Não usar vermelho para qualquer
arquivo modificado no Git.

Não usar danger como tratamento
padrão de desregistro reversível.

Geometria:

- Grid de 4px.
- Padding 12–16px.
- Alvo mínimo de 44px.
- Metadados 12px.
- Texto de corpo 14px.
- Títulos 16–20px.
- Bordas e raios existentes.

Manter WCAG AA.

Não depender somente de cor.

Menus e drawers suportam:

- Reduced motion.
- Foco visível.
- Navegação por teclado.
- Leitura de estados assíncronos.
- Caminhos extensos.

### 6. Continuidade da T-003

Registro histórico D-081 preservado.

Primeiro uso real da Dropzone:

- Data: 15/12/2026.
- Tarefa: T-003.
- Etapa: UI/UX.
- Perfil: frontend.
- Arquivos: 75.
- Tokens estimados: 132.779.
- Limite: 120.000.

A T-004 foi recebida pelo ChatGPT
como texto colado, contendo:

- 104 decisões.
- 365.265 caracteres.
- 6.927 linhas na leitura do arquivo.
- Estimativa len/4: aproximadamente
  91.317 tokens.

Comparação indicativa:

- Redução aproximada: 31,2%.
- Consumo estimado de referência:
  76,1% de 120.000 tokens.

A D-085 confirma exclusões do perfil
frontend do próprio Hub:

- **/package-lock.json
- web/dist/**
- **/*.test.*

Esses arquivos volumosos não aparecem
no pacote recebido nesta etapa.

As funcionalidades de Raio-X, Perfis
e Templates aparecem implementadas
nos componentes fornecidos.

IMPORTANTE:

Os pacotes correspondem a tarefas
e estados de repositório diferentes.

Não tratar esta comparação como
benchmark controlado.

Não afirmar que toda redução
foi causada por uma única mudança.

O relatório final completo da T-003
não faz parte do pacote atual.

Não foi possível verificar diretamente
seu benchmark antes/depois.

A presença da D-081 e das decisões
de implementação D-082 a D-085
comprova a incorporação do registro
ao histórico de decisões do Hub.

A T-004 acrescenta ao caso real
a possibilidade de verificar origem
e integridade da Dropzone após F5.

Caso o arquivo histórico da T-003
ainda exista sem sidecar, tratá-lo
como legado.

Não modificar a Dropzone real
do usuário durante testes.

Usar fixtures e AIHUB_HOME isolado.

## Decisões Travadas

- D-105: O cabeçalho do Workspace mantém menus
  independentes para projeto e tarefa, com nomes
  acessíveis distintos. Abrir pasta e Abrir no
  VS Code são ações secundárias que não alteram
  tarefa, etapa ou estado operacional da pipeline.

- D-106: O indicador Git abre um drawer somente
  leitura, compartilhado com o AlertStrip, e
  diferencia estado da árvore de trabalho de
  sincronização com upstream. Valores desconhecidos
  não viram zero e ahead igual a zero, isoladamente,
  não autoriza declarar sincronização completa.

- D-107: A Dropzone é hidratada por GET /dropzone,
  além de POST e SSE, distinguindo origem verificada,
  arquivo defasado, modificação externa, arquivo
  legado, ausência e falha de consulta. Metadados
  persistentes não restauram prompt, filtros,
  clipboard ou estado awaiting após F5.

- D-108: Um arquivo da Dropzone com origem compatível
  não é necessariamente idêntico ao pacote preparado
  atualmente; a elegibilidade do prompt depende
  também da configuração operacional e da
  reconciliação de integridade. Não reconstruir
  filtros a partir de excluded_count.

- D-109: No Picker, Remover da lista é ação reversível
  de registro, com confirmação explícita e
  preservação de arquivos. A lista de candidatos
  a prune vem do servidor, não de available:false,
  e a aplicação não pode ampliar silenciosamente
  o conjunto apresentado na confirmação.

- D-110: Quando remoção externa do projeto em foco
  for confirmada, o Workspace invalida pacotes,
  interrompe SSE e atualizações pendentes e retorna
  ao Picker com aviso, sem confundir remoção de
  registro com pasta temporariamente indisponível
  ou falha de rede.

## Critérios de Validação

### 1. Ordem de implementação

Respeitar revisão Gemini:

Bloco 1:
- ingestCore.
- withLockAsync.
- Lock global do registro.
- Migração das escritas de servidor.

Bloco 2:
- Git detalhado assíncrono.
- Contagem total real.
- Indicador e drawer.

Bloco 3:
- Metadados persistentes da Dropzone.
- Verificação de hash.
- Hidratação e invalidação operacional.

Bloco 4:
- Remoção do registro.
- Prévia/aplicação de prune.
- Middleware DELETE.
- Watchers e SSE.
- Higiene do Picker.

Bloco 5:
- open-in.
- Resolução do editor.
- Menus e Mostrar na pasta.
- Validação em Windows real.

Adaptar dependências sem
inverter prioridades de segurança.

### 2. Cabeçalho e abertura local

- [ ] Menu do projeto independente.
- [ ] Menu da tarefa preservado.
- [ ] Nomes acessíveis distintos.
- [ ] Abrir pasta funcional.
- [ ] Abrir no VS Code funcional.
- [ ] Sem tarefa também funciona.
- [ ] Etapa Claude Code também funciona.
- [ ] Envia somente target enumerado.
- [ ] Não aceita caminho livre.
- [ ] Não altera etapa.
- [ ] Não executa /hub-run.
- [ ] Erro tool_unavailable acionável.
- [ ] Configuração inválida explicada.
- [ ] Sem duplicidade de acionamento.
- [ ] Esc restaura foco.
- [ ] Menus não ultrapassam viewport.
- [ ] Sem interferência no CTA principal.

### 3. Git

- [ ] Indicador acessível pelo teclado.
- [ ] AlertStrip abre mesmo drawer.
- [ ] Consulta detalhada sob demanda.
- [ ] Branch correta.
- [ ] Upstream correto.
- [ ] Ahead correto.
- [ ] Behind correto.
- [ ] Null não vira zero.
- [ ] Branch sem upstream não parece sincronizada.
- [ ] Árvore limpa distinguida de sincronização.
- [ ] Total real independente de changes.length.
- [ ] Lista com até 100 alterações.
- [ ] Truncamento informado.
- [ ] Código XY preservado.
- [ ] Rename mostra origem e destino.
- [ ] Caminhos com espaços/acentos corretos.
- [ ] Busca não modifica repositório.
- [ ] secret_like visível.
- [ ] Conteúdo de segredo não exibido.
- [ ] Ausência de secret_like em lista truncada
      não implica ausência de segredos.
- [ ] Timeout com erro recuperável.
- [ ] Respostas atrasadas descartadas.
- [ ] Nenhuma ação de escrita Git.

### 4. Dropzone persistente

- [ ] Grava .md.
- [ ] Grava .meta.json depois do .md.
- [ ] Metadados completos conforme D-092.
- [ ] Hidrata estado após F5.
- [ ] Hidrata após reiniciar navegador.
- [ ] Hidrata após reiniciar servidor.
- [ ] saved_at real.
- [ ] Tarefa/etapa/perfil corretos.
- [ ] Quantidade de exclusões correta.
- [ ] Estado real do diff.
- [ ] Arquivo da etapa atual identificado.
- [ ] Arquivo de outra etapa marcado stale.
- [ ] Arquivo de outra tarefa marcado stale.
- [ ] Mesmo slug com outro project_path
      marcado stale.
- [ ] SHA-256 divergente identificado.
- [ ] Modificação externa não exibe
      origem não confirmada.
- [ ] Legado sem meta funciona conforme D-103.
- [ ] Arquivo ausente não parece erro de conexão.
- [ ] Falha GET não parece arquivo ausente.
- [ ] Falha ao gravar sidecar reconciliada.
- [ ] Nenhum hash calculado em buildWorkspace.
- [ ] Sem histórico adicional.
- [ ] Sem persistência em localStorage.
- [ ] Não sobrescreve Dropzone real em testes.

### 5. Dropzone operacional

- [ ] GET não restaura prompt fictício.
- [ ] F5 não restaura awaiting fictício.
- [ ] F5 não copia clipboard.
- [ ] Mesmo excluded_count não implica
      filtros idênticos.
- [ ] Mudança de filtro invalida prompt.
- [ ] Mudança de perfil invalida prompt.
- [ ] Arquivo removido invalida prompt.
- [ ] Arquivo modificado invalida prompt.
- [ ] Arquivo stale invalida recópia incompatível.
- [ ] HTTP + SSE não simula duas gravações.
- [ ] Gravação de outra aba na mesma etapa,
      com filtros diferentes, é detectada.
- [ ] Prompt atual não é confundido
      com indicador histórico.
- [ ] Retorno válido do chat não é rejeitado
      apenas por alteração posterior da Dropzone.
- [ ] Mostrar na pasta no ReadyCard.
- [ ] Mostrar na pasta no indicador persistente.
- [ ] Arquivo existente selecionado quando suportado.
- [ ] Sem arquivo abre pasta existente.
- [ ] Sem arquivo e sem pasta retorna
      404 dropzone_not_found.
- [ ] Copiar caminho exige gesto explícito.

### 6. Higiene do registro

- [ ] Remover projeto disponível.
- [ ] Remover projeto indisponível.
- [ ] DELETE não exige project.json no disco.
- [ ] Confirmação identifica projeto correto.
- [ ] Cancelar preserva entrada.
- [ ] Remoção altera apenas registro global.
- [ ] Pasta do projeto preservada.
- [ ] .ai-pipeline preservada.
- [ ] Handoffs preservados.
- [ ] Arquivo Dropzone preservado.
- [ ] Sidecar preservado.
- [ ] Projeto pode ser registrado novamente.
- [ ] Seleção reconciliada após remoção.
- [ ] Último projeto removido gera estado vazio.
- [ ] Sem abertura automática de outro projeto.
- [ ] Nenhum botão dentro de role=option.
- [ ] Enter não aciona remoção acidentalmente.

### 7. Prune

- [ ] Prévia autoritativa.
- [ ] Lista nominal e caminhos.
- [ ] Limpar indisponíveis somente quando
      candidatos reais existirem.
- [ ] available:false não usado isoladamente.
- [ ] project.json inválido não é removido.
- [ ] Confirmação explícita.
- [ ] Nenhuma remoção automática.
- [ ] Candidato recuperado não removido.
- [ ] Novos candidatos não são acrescentados
      silenciosamente ao conjunto confirmado.
- [ ] Resultado real apresentado.
- [ ] Registro coordenado pelo lock global.
- [ ] CLI projects prune só lista por padrão.
- [ ] CLI projects prune --yes aplica.
- [ ] Nenhum arquivo do projeto é excluído.

### 8. SSE e remoção externa

- [ ] Watcher encerrado no desregistro.
- [ ] Evento global projects emitido.
- [ ] Picker atualiza lista.
- [ ] QuickSwitcher atualiza lista.
- [ ] Workspace detecta remoção da tarefa
      contextualizada pelo projeto removido.
- [ ] Workspace com ws carregado também
      detecta remoção do projeto.
- [ ] Pacotes antigos invalidados.
- [ ] EventSource encerrado.
- [ ] Timer de refresh cancelado.
- [ ] Respostas atrasadas descartadas.
- [ ] Retorno ao Picker com aviso.
- [ ] Sem loop de 404.
- [ ] Sem loop de reconexão SSE.
- [ ] Falha de rede não parece remoção.
- [ ] Pasta indisponível não é desregistrada
      automaticamente.
- [ ] Browser Back não recria loop.

### 9. Locks

- [ ] Todas as escritas de servidor em
      .ai-pipeline usam lock assíncrono.
- [ ] Escritas do registro global usam lock.
- [ ] Register protegido.
- [ ] Touch protegido.
- [ ] Unregister protegido.
- [ ] Prune protegido.
- [ ] CLI e servidor coordenados.
- [ ] Sem Atomics.wait em rotas.
- [ ] Sem aquisição recursiva do mesmo lock.
- [ ] Fila indexada pelo caminho normalizado.
- [ ] Case-insensitive no Windows.
- [ ] Timeout retorna 409 locked.
- [ ] Ingestão concorrente retorna busy imediato.
- [ ] Lock liberado em finally.
- [ ] Lock órfão expira conforme decisão.
- [ ] Health/SSE continuam responsivos durante
      espera por lock.
- [ ] Erro de lock não vira falha de conexão.

### 10. Windows real

Validação obrigatória conforme Gemini.

- [ ] Explorer abre pasta do projeto.
- [ ] Explorer seleciona arquivo da Dropzone.
- [ ] Caminho com espaços.
- [ ] Caminho com acentos.
- [ ] Caminho com espaços e acentos juntos.
- [ ] VS Code localizado em caminho fixo.
- [ ] Fallback where code correto.
- [ ] settings.json com editor válido.
- [ ] settings.json com editor inválido.
- [ ] Nenhum shell utilizado.
- [ ] windowsHide:true nos subprocessos.
- [ ] Nenhuma janela de console piscando
      com Hub em segundo plano.
- [ ] PowerShell.
- [ ] Terminal integrado do VS Code.

Não declarar validação Windows real
com base exclusivamente em mocks
ou execução em Linux.

Se ambiente indisponível,
marcar explicitamente como pendência.

### 11. CLI e documentação

- [ ] Help lista task reopen.
- [ ] Help lista projects list.
- [ ] Help lista projects remove.
- [ ] Help lista projects prune [--yes].
- [ ] README explica desregistro.
- [ ] README explica prune.
- [ ] README explica sidecar da Dropzone.
- [ ] README explica integridade e stale.
- [ ] README explica configuração do editor.
- [ ] README não fixa intervalos de decisões.
- [ ] Preserva documentação de perfis/templates.
- [ ] Preserva /hub-run.

### 12. Regressões

- [ ] Criar tarefa.
- [ ] Encerrar tarefa.
- [ ] Reabrir tarefa.
- [ ] QuickSwitcher.
- [ ] Ctrl+K.
- [ ] Paste global.
- [ ] Paste em campos editáveis.
- [ ] Foco após ingestão.
- [ ] Clipboard somente por gesto.
- [ ] PipelineStepper.
- [ ] Pipeline snapshots.
- [ ] Raio-X.
- [ ] Exclusões temporárias.
- [ ] Toggle diff.
- [ ] Tornar permanente.
- [ ] Perfis.
- [ ] Templates.
- [ ] Conflitos base_sha256.
- [ ] Wizard.
- [ ] Histórico.
- [ ] Decisões.
- [ ] Servidor background.
- [ ] Reconexão SSE.
- [ ] Tema claro.
- [ ] Tema escuro.
- [ ] Tema sistema.

### 13. Auditoria responsiva

Testar em navegador real:

- [ ] 360px.
- [ ] 400px.
- [ ] 480px.
- [ ] 768px.
- [ ] 1440px.
- [ ] Zoom 200%.
- [ ] Reduced motion.
- [ ] Foco visível.
- [ ] Contraste WCAG AA.
- [ ] Alvos de 44px.
- [ ] Sem overflow horizontal real.
- [ ] Cabeçalho com nome de projeto longo.
- [ ] Dois menus sem sobreposição.
- [ ] Drawer Git com 100 alterações.
- [ ] Caminhos longos.
- [ ] Dropzone nos quatro estados principais.
- [ ] Confirmação de prune extensa.
- [ ] Picker após remoção do último projeto.

Não esconder problemas de layout
somente com overflow-x:hidden.

### 14. Testes e relatório de implementação

Executar infraestrutura existente:

- Testes core/CLI.
- Testes server.
- Vitest frontend.
- Typecheck.
- Build.
- Browser audit.

Estender testes existentes
e adicionar casos específicos.

Nomes sugeridos:

- registry-actions.test.tsx
- git-status.test.tsx
- dropzone-persistence.test.tsx
- project-unregistered.test.tsx
- open-in.test.tsx

Não introduzir dependências de teste
desnecessárias.

Relatório final deve incluir:

- Resumo das mudanças.
- Arquivos modificados.
- Decisões respeitadas.
- Testes executados e contagens reais.
- Typecheck.
- Build.
- Auditoria responsiva.
- Verificação de concorrência.
- Validação Windows real ou pendências.
- Limitações.
- Divergências de contrato.
- Handoff final.

### 15. Retorno sobre evolução da Dropzone

Preservar continuidade do pedido
histórico D-081.

Ao concluir T-004, incluir seção:

"Evolução da Dropzone após a T-003"

Registrar:

1. Resultado da persistência após F5.
2. Resultado da verificação de integridade.
3. Tratamento de arquivos legados.
4. Detecção de arquivo defasado.
5. Invalidação de prompt incompatível.
6. Abertura da pasta em ambiente real.
7. Preservação de arquivo após desregistro.
8. Testes realmente executados.
9. Limitações pendentes.

Se possível, recuperar do histórico
da T-003 o benchmark controlado
solicitado na D-081.

Não repetir um benchmark desnecessário
se o resultado já estiver registrado
e for recuperável.

Não inventar os resultados da T-003.

A comparação indicativa apresentada
pelo ChatGPT nesta etapa:

132.779 → aproximadamente 91.317 tokens.

Ela demonstra redução aparente no
contexto recebido, mas não constitui
benchmark isolado do packer.

### 16. Definition of Done

T-004 estará pronta quando:

- Abrir pasta e VS Code funcionar
  pelo menu do projeto.
- Git oferecer detalhes somente leitura
  e contagem real.
- Dropzone recuperar origem persistente
  e verificar integridade após F5.
- Arquivos defasados e legados não
  forem confundidos com pacote atual.
- Picker permitir higiene segura
  do registro.
- Desregistro não apagar arquivos.
- Remoção externa não provocar loop.
- Locks do servidor não bloquearem
  event loop por Atomics.wait.
- Requisitos técnicos do Gemini
  estiverem implementados.
- Testes e build forem verificados.
- Verificações manuais pendentes
  estiverem documentadas.

Não encerrar T-004 antes de gerar
e ingerir o handoff final,
salvo decisão explícita do usuário.

### Nota de origem e limitações

Especificação produzida a partir
do pacote T-004 fornecido pelo usuário,
contendo STATE.md, DECISIONS.md D-001
a D-104, revisão Gemini e arquivos
atuais de frontend/server.

Foram inspecionados, entre outros:

- WorkspaceHeader.
- Workspace.
- AlertStrip.
- ProjectPicker.
- QuickSwitcher.
- DropzoneStatus.
- ReadyCard.
- AppShell.
- API Client e tipos.
- useWorkspaceState.
- Componentes de overlay.
- Browser audit.
- Rotas de projetos e pack.

Não houve execução do repositório.

Wireframes, microcopy, organização
de componentes, escolha de drawer
para Git e estratégia de navegação
são propostas de UI/UX.

Os contratos finais devem respeitar
a implementação técnica aprovada.

Divergências devem ser documentadas,
não ocultadas.

<!-- HANDOFF:END -->
