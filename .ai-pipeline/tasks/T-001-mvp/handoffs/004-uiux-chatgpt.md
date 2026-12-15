<!-- HANDOFF:START -->
---
project: ai-handoff-hub
task: T-001
stage: uiux
from: chatgpt
next: implementacao
pipeline_version: 1
---
# HANDOFF: Especificação de UI/UX — AI Handoff Hub

## Telas

### 1. Direção e arquitetura de navegação

Implementar um cockpit operacional local, mobile-first, em React + Vite + Tailwind CSS. Priorizar a largura de 360–480px. O Workspace deve ser a única tela de operação recorrente; as demais visões são auxiliares. Preservar D-001 a D-025, CLI `aihub`, `.ai-pipeline/`, contrato, formatos e fluxo de persistência. Esta especificação não define novos endpoints, eventos SSE, schemas de disco ou comandos. Antes de implementar, conferir os contratos existentes e o conteúdo de DECISIONS.md; em conflito, prevalecem as decisões já travadas. Os nomes de componentes e estados abaixo são propostas de apresentação, não contratos de backend.

| Visão | Apresentação | Comportamento |
|---|---|---|
| ProjectPicker | Tela raiz | Recentes, último pré-selecionado; Enter abre; `?project=<slug>` válido pula direto ao Workspace. Slug inválido: erro e retorno ao seletor. |
| ProjectWizard | Tela dedicada (4 passos) | Voltar/avançar mantém rascunho; cancelar com alterações pede confirmação. |
| Workspace | Tela principal | Uma tarefa em foco; troca rápida de projeto/tarefa sem perder estado persistido. |
| PipelineEditor | Drawer lateral de até 640px; tela sobreposta a 100% em viewport estreito | Editar rascunho, salvar ou cancelar; não destruir contexto do Workspace. |
| TaskHistory | Drawer de até 560px; 100% em viewport estreito | Timeline da tarefa ativa, conteúdo expansível, copiar handoff original. |
| Decisões / Último handoff | Mesmo shell de drawer, em modo somente leitura | Leitura e cópia; não editar STATE.md ou DECISIONS.md diretamente. |
| Seletor rápido | Dialog acessível (Ctrl+K, ou botão visível) | Busca por projeto, ID/nome de tarefa; recentes primeiro; setas navegam, Enter seleciona, Esc fecha. |

Em desktop >=1024px, Workspace central (máx. 720px para o card principal) e coluna auxiliar de 320px para decisões/último handoff/histórico. Em larguras inferiores, empilhar. Não criar sidebar permanente, menu hambúrguer obrigatório ou rotas para cada etapa. A única rolagem horizontal permitida no Workspace é a da trilha; conteúdo e comandos longos quebram linha. Drawer/dialog contém o foco, fecha com Esc (confirma descarte se sujo) e devolve foco ao disparador.

### 2. Workspace — wireframe a 400px

```text
┌────────────────────────────────────┐
│ [ícone] AI Handoff Hub       [☀/☾] │
│ ai-handoff-hub ▾           [Ctrl K] │
│ T-001 · UI/UX do Hub               │
│ git: main · Sincronizado           │
├────────────────────────────────────┤
│ PIPELINE                    4 de 5 │
│  ✓─────✓─────✓─────●─────○         │
│ Prévia Anál. Revis. UI/UX Código   │
│ Próxima: Implementação             │
├────────────────────────────────────┤
│ [✓] Pronto para enviar             │
│ [marca] ChatGPT                    │
│ UI/UX · Etapa atual                │
│ 14.280 / 32.000 tokens    45%      │
│ ████████░░░░░░░░░░                 │
│ Perfil de contexto                 │
│ [ UI/UX · Contexto completo     ▾ ]│
│ [ Copiar pacote          Enter ↵ ]│
│ Cole na conversa do ChatGPT.       │
├────────────────────────────────────┤
│ [Decisões 25]    [Último handoff]  │
│ [Histórico]               [Pipeline]│
│ ● Conectado ao servidor local      │
└────────────────────────────────────┘
```

Números e nomes de perfis são ilustrativos. Usar dados reais, sem fabricar branch, sincronização, tokens ou contagem de decisões. Header compacto em até duas linhas de contexto, além da marca; truncar nomes longos com nome completo acessível. Stepper horizontal, estados concluído (check), atual (anel + texto), futuro (contorno), com legenda acessível e `aria-current="step"`. Não usar cliques no stepper para avançar ou retroceder. Auto-centralizar a etapa ativa apenas na trilha; manter nome da etapa atual e próxima em texto. Card principal é o primeiro conteúdo interativo de trabalho, com um único CTA dominante. Banners, quando presentes, entram em uma faixa compacta antes do card, sem deslocá-lo desnecessariamente: contrato desatualizado [Copiar novo contrato]; terminal em outro projeto [Ver detalhes]; commits não enviados [Ver status]. Mostrar apenas sinais fornecidos pelo backend. Não executar git push nem alterar projeto automaticamente.

### 3. Picker e Wizard

Picker: campo de busca, lista de recentes (nome + caminho + tarefa em foco se disponível), linha selecionada com foco visível, CTA `Abrir projeto`, ação `+ Novo / Abrir pasta`. Setas e Enter funcionam sobre a lista; Enter no CTA nativo abre o selecionado, sem disparo duplicado.

Wizard: cabeçalho `Novo projeto · Passo n/4`, progresso, conteúdo e rodapé Voltar/Continuar.
- Passo 1: caminho absoluto colável (principal), Procurar, nome e slug; validar existência/permissões/colisão pelos mecanismos existentes. Não inventar acesso ao filesystem por input file: Procurar utiliza integração local existente; se indisponível, explicar e oferecer caminho manual.
- Passo 2: preset salvo, duplicar outro projeto ou criar do zero; editor de etapas inline reutiliza componentes do PipelineEditor.
- Passo 3: perfis de contexto com nome, inclusões/exclusões em listas editáveis; checkbox desmarcado por padrão para autorizar trecho no CLAUDE.md. Sem marcação, não adicionar o trecho.
- Passo 4: resumo de caminho, slug, etapas, perfis e autorização; criar/abrir projeto conforme fluxo existente, exibir sucesso real e disponibilizar `Copiar CONTRACT.md` após geração; `Ir ao Workspace` como ação de conclusão. Em erro, preservar entradas. Copiar contrato não equivale a instalá-lo nos chats.

### 4. PipelineEditor — wireframe

```text
┌────────────────────────────────────┐
│ Editar pipeline              [ X ] │
│ 5 etapas · alterações não salvas   │
│ 01 ✓ Prévia · Gemini       [↑↓ ⋯] │
│ 02 ✓ Análise · Claude Web  [↑↓ ⋯] │
│ 03 ✓ Revisão · Gemini      [↑↓ ⋯] │
│ 04   UI/UX · ChatGPT       [↑↓ ⋯] │
│ ┌────────────────────────────────┐ │
│ │ Nome       [UI/UX            ] │ │
│ │ Ferramenta [chatgpt          ▾]│ │
│ │ Papel      [Designer de UX   ] │ │
│ │ Seções obrigatórias            │ │
│ │ [Telas               ]    [×]  │ │
│ │ [Fluxos              ]    [×]  │ │
│ │ [+ Adicionar seção]            │ │
│ │ Perfil     [UI/UX            ▾]│ │
│ │ Limite     [32000] tokens       │ │
│ └────────────────────────────────┘ │
│ 05 Implementação · Claude Code    │
│ [+ Adicionar etapa]                │
│ [Salvar como preset]               │
├────────────────────────────────────┤
│ [Cancelar]     [Salvar pipeline]   │
└────────────────────────────────────┘
```

Uma etapa expandida por vez; arrastar opcional, setas subir/descer obrigatórias e acessíveis. Menu de etapa: duplicar/remover (confirmar remoção com nome); ferramentas: gemini, claude-web, chatgpt, claude-code, outro. IDs internos estáveis conforme schema existente. Validar campos, limite inteiro positivo, referências de perfil e requisitos do contrato. Salvar é explícito; erros inline e foco no primeiro inválido; bloquear cliques repetidos enquanto salva. Não aplicar reordenação a uma tarefa ativa por conta própria: respeitar as regras de versionamento/edição existentes; se não houver regra definida, bloquear mudança que altere execução em curso e reportar impedimento. Preset não aplica mudanças implicitamente. Atualizar indicação de contrato apenas após resposta real.

TaskHistory: ordem mais recente primeiro, cada item com nome de arquivo (ex. `001-previa-gemini.md`), etapa, ferramenta e horário se disponível. Abrir item inline, Markdown seguro (sem HTML executável), botão Copiar conteúdo original sem reformatar, sem modificar estado da tarefa. Decisões e último handoff usam o mesmo viewer; estado vazio explícito.

## Fluxos

### 1. Máquina de estados de apresentação

| Estado | Card / ação / transição |
|---|---|
| Carregando / preparando pacote | Skeleton estável; CTA copiar indisponível até pacote/perfil/estimativa corresponderem à tarefa atual. |
| Pronto para enviar | Destino + etapa + perfil + tokens + CTA Copiar pacote. Sucesso da Clipboard API -> Aguardando retorno. Falha -> manter pronto, erro e cópia manual. |
| Acima do limite | Variante de pronto: destacar Dropzone + copiar só o prompt; esconder ou despriorizar cópia integral conforme contrato existente. |
| Aguardando retorno | Zona tracejada `Cole o HANDOFF aqui (Ctrl+V)`; CTA de recópia, sem reset de etapa. Mostrar destino esperado. |
| Validando / persistindo | `Validando handoff…` / `Salvando…` quando distinguível; bloquear colagens duplicadas e troca de contexto enquanto operação está em voo. |
| Erro de validação | Exibir campo esperado/recebido, seções ausentes e demais erros retornados; manter etapa, oferecer `Copiar pedido de reformatação` e nova colagem. |
| Erro de operação / conexão | Não presumir sucesso ou rejeição; reconciliar estado com servidor antes de repetir escrita. Preservar conteúdo em memória para recuperação. |
| Claude Code | Exibir `/run`, CTA Copiar comando, projeto e tarefa esperados; status SSE conforme eventos existentes (aguardando, executando, concluído/erro quando informados). |
| Concluída | Mostrar confirmação persistida, histórico e seletor de tarefa; não reiniciar automaticamente. |

Distinguir estado persistido de estado transitório local (ex. cópia feita nesta sessão não comprova envio ao chat). Em reload, troca de projeto ou reconexão, reidratar do servidor; limpar estados locais incompatíveis. Não inferir etapa pela ordem de chegada de uma resposta atrasada: vincular consultas ao projeto/tarefa/perfil; ignorar respostas obsoletas. Se SSE cair, informar `Reconectando…` e reconciliar após reconexão; nunca exibir execução/conclusão fictícia.

### 2. Ciclo Copy/Paste e foco (D-025)

1. Preparar o pacote atual antes de habilitar copiar; no clique/Enter do botão, executar a escrita no clipboard dentro do gesto real, sem aguardar fetch para obter o texto. Copiar em texto puro, conteúdo integral conforme contrato. Só confirmar sucesso após resolução da operação; oferecer seleção/cópia manual do texto quando negada/indisponível.
2. Usuário troca para a aba da IA, cola e envia. Hub não automatiza troca de aba, envio nem leitura de outros chats.
3. Ao retornar, listener de `paste` no Workspace lê `clipboardData` do evento; sem polling ou leitura programática do clipboard. Aceitar colagem de handoff nos estados elegíveis de chat, inclusive Pronto, para retorno recebido após reload/cópia externa. Ignorar inputs, textareas, contenteditable, dialogs/drawers abertos e contexto Claude Code. Não interceptar texto comum fora da zona de colagem; na zona, mostrar orientação quando não houver envelope. Reconhecer marcadores do contrato; validação autoritativa no backend. Uma submissão por vez.
4. Validação rejeitada: manter etapa e contexto; mostrar erros concretos. Gerar pedido de reformatação com projeto, tarefa, etapa esperada, erros e seções faltantes, instruindo preservar conteúdo e devolver bloco HANDOFF conforme contrato. Não auto-corrigir nem auto-avançar.
5. Validação aceita: persistência, auto-numeração D-NEW e avanço são responsabilidade do fluxo existente. Somente após confirmação, atualizar Workspace/decisões/histórico; toast `Handoff salvo · próxima etapa: X`; preparar próximo pacote e focar CTA apropriado quando disponível. Se destino Claude Code, focar `Copiar /run`; se exceder limite, focar Dropzone; se terminou, focar ação de histórico. Não sobrescrever clipboard dentro do paste, de effect, SSE ou timer.
6. Enter aciona o botão efetivamente focado. Não instalar handler global de Enter que dispare cópia fora desse foco. Se usuário moveu foco deliberadamente durante carregamento, não roubá-lo. Ao voltar de aba, preservar foco naturalmente; sem focus stealing por visibilitychange.

### 3. Tokens e Dropzone

Mostrar estimativa N / limite L, percentual (N/L), barra limitada visualmente a 100% e rótulo textual. Verde N/L < 80%; amarelo 80–100% inclusive; vermelho >100%. Estimativa ausente ou limite inválido: mostrar indisponível, nunca zero fictício; desabilitar cópia enquanto não houver pacote válido/avaliação exigida pelo contrato. Trocar perfil invalida snapshot anterior e recalcula. Valores tabulares, tooltip explicando estimativa; não afirmar contagem exata do provedor.

Acima do limite: CTA `Salvar na Dropzone + Copiar só o prompt`. Se prompt final já estiver disponível e operação de salvamento puder ser confirmada sem comprometer o gesto de cópia, usar mecanismo existente. Caso dependa de I/O assíncrono, fluxo seguro em dois gestos: `Salvar na Dropzone` -> confirmação de gravação -> focar `Copiar só o prompt (Enter)`. Não copiar antes da gravação confirmada, nem prometer sucesso de clipboard depois de await arbitrário. Mostrar localização retornada pelo servidor e instrução de anexar/usar o arquivo conforme contrato existente; não inventar formato do prompt. Falha de gravação mantém CTA de tentativa; falha de cópia após gravação oferece recópia sem salvar novamente.

### 4. Teclado, feedback e acessibilidade

| Comando | Escopo |
|---|---|
| Ctrl+K / Cmd+K | Abre seletor rápido quando evento chega à aplicação; botão visível cobre conflito com navegador. |
| Ctrl+V / Cmd+V | Paste nativo no Workspace elegível; nunca captura fora da aba ou em campo editável. |
| Enter | Ativa controle focado, abre seleção ou copia; comportamento nativo de formulários preservado. |
| Esc | Fecha camada superior ou cancela seleção; confirma descarte quando necessário. |
| Tab / Shift+Tab | Ordem DOM lógica, foco visível, sem armadilha fora de modal. |
| Setas | Seletor rápido/listas; reordenação via botões acessíveis no editor. |

Toasts de sucesso/info não modais, duração ~3 s, `aria-live="polite"`; falhas importantes persistem inline e são anunciadas; não depender de toast para recuperar erro. Controles principais >=44px de altura, ícones isolados com alvo >=44px e nome acessível; contraste WCAG AA, foco 2px com offset, informação nunca só por cor; respeitar reduced-motion. Animações discretas 120–180ms, sem loaders artificiais. Sem atalhos globais de navegador prometidos como garantidos.

## Componentes

### 1. Organização proposta (adaptar à estrutura existente)

```text
web/src/
  app/           AppShell.tsx, OverlayHost.tsx
  features/
    projects/    ProjectPicker.tsx, ProjectWizard.tsx, QuickSwitcher.tsx
    workspace/   Workspace.tsx, WorkspaceHeader.tsx, PipelineStepper.tsx,
                 ActionCard.tsx, ReadyCard.tsx, PasteZone.tsx,
                 ValidationErrorCard.tsx, ClaudeCodeCard.tsx,
                 TokenMeter.tsx, ContextProfileSelect.tsx, AlertStrip.tsx,
                 ResourceShortcuts.tsx, ConnectionStatus.tsx
    pipeline/    PipelineEditor.tsx, StageList.tsx, StageForm.tsx
    history/     TaskHistory.tsx, HandoffViewer.tsx, DecisionsViewer.tsx
  components/ui/ Button, IconButton, Badge, Kbd, Dialog, Drawer,
                 Toast, Select, Field, EmptyState, MarkdownViewer
  hooks/         useWorkspaceState.ts, useHandoffPaste.ts,
                 useClipboardAction.ts, useQuickSwitcher.ts, useTheme.ts
  styles/        tokens.css
```

Reutilizar camada de serviços/tipos/SSE existente; não duplicar source of truth. Máquina de estados de UI por reducer ou equivalente, separada dos contratos persistidos; hooks cuidam de efeitos, cleanup de listeners e foco. Sem biblioteca pesada ou substituição integral do stack. Markdown sanitizado ou texto seguro; conteúdo de handoff é dado, nunca HTML executável.

### 2. Tokens visuais (CSS custom properties mapeadas no Tailwind existente)

Identidade neutra com CTA azul. Cores de ferramenta só em ícone/label/borda, não em toda a superfície. Usar pares fundo/foreground semânticos, não cores arbitrárias por componente. Implementar `:root` e seletor de tema existente, sem exigir mudança da versão do Tailwind.

| Token | Claro | Escuro |
|---|---|---|
| canvas | #F6F8FB | #11151B |
| surface | #FFFFFF | #191F28 |
| surface-raised | #EDF1F6 | #222A36 |
| text | #172033 | #F1F5F9 |
| text-muted | #526176 | #94A3B8 |
| border (decorativa) | #D6DEE9 | #303846 |
| control-border | #76859A | #64748B |
| primary | #2459B3 | #A8C7FA |
| on-primary | #FFFFFF | #10233D |
| focus | #2459B3 | #93C5FD |
| success / success-bg | #166534 / #DCFCE7 | #86EFAC / #153B2B |
| warning / warning-bg | #854D0E / #FEF3C7 | #FDE68A / #422D12 |
| danger / danger-bg | #991B1B / #FEE2E2 | #FCA5A5 / #462124 |
| info / info-bg | #1E40AF / #DBEAFE | #BFDBFE / #233C5D |

| Ferramenta | Claro (texto / fundo) | Escuro (texto / fundo) |
|---|---|---|
| Gemini | #1D4ED8 / #DBEAFE | #93C5FD / #233C5D |
| ChatGPT | #065F46 / #D1FAE5 | #6EE7B7 / #123B32 |
| Claude Web | #9A3412 / #FFEDD5 | #FDBA74 / #432A1C |
| Claude Code | #6D28D9 / #EDE9FE | #C4B5FD / #30254D |
| Outro | #475569 / #E2E8F0 | #CBD5E1 / #303846 |

Cores são escolhas de identificação, não paletas oficiais. Tipografia: system-ui local; 12px metadados, 14px corpo/controles, 16px subtítulos, 20px títulos, 28px contador; line-height 1.4–1.5, pesos 400/500/600/700. Tokens, IDs, paths e comandos com `tabular-nums` quando numéricos, fonte monospace em código. Espaçamento base 4px, escala 4/8/12/16/24/32; padding da página 12px em 360–480, 24px desktop; card 12–16px; raios 6/10/12px; bordas 1px; sombras somente overlays. CTA altura 44–48px, largura total em estreito. Tema inicial segue sistema; seletor claro/escuro/sistema com preferência local. Verificar contraste real de estados hover/focus/disabled e bordas funcionais; não usar border decorativa como único indicador de campo.

## Decisões Travadas

- D-NEW: Workspace único como centro operacional; Picker/Wizard dedicados, demais ferramentas em overlays ou painel auxiliar responsivo; uma tarefa em foco (D-023).
- D-NEW: Prioridade 360–480px e operação por teclado; stepper informativo sem avanço manual e um CTA dominante por estado.
- D-NEW: Clipboard escrito somente por gesto explícito; após paste aceito, preparar snapshot e focar próximo CTA conforme D-025; nunca copiar automaticamente.
- D-NEW: Estado persistido e avanço vêm do backend existente; UI não numera decisões, não altera schemas, não presume sucesso nem reaplica handoff sem reconciliação.
- D-NEW: Faixas de tokens <80%, 80–100%, >100%; Dropzone em destaque acima do limite e segundo gesto de cópia se I/O exigir.
- D-NEW: Tema claro/escuro/sistema com tokens semânticos e identidade de ferramenta independente; acessibilidade e mensagens de erro acionáveis obrigatórias.
- D-NEW: Editor usa rascunho e salvamento explícito; histórico/decisões são somente leitura; sem modificação implícita de tarefa ativa ou CLAUDE.md.

## Critérios de Validação

Executar na ordem: (1) mapear contratos e componentes existentes; (2) shell/tokens/picker; (3) Workspace e Copy/Paste/Dropzone/SSE; (4) Wizard, editor e histórico; (5) testes e auditoria. Não ampliar escopo para terminal embutido, userscript, Drive, login ou edição livre de STATE.md.

- [ ] 360, 400, 480, 768, 1024 e 1440px: sem overflow horizontal de página; trilha pode rolar; CTA, destino, etapa e tokens visíveis no fluxo prioritário a 400x800 sem alertas excepcionais.
- [ ] Root mostra Picker; último pré-selecionado; Enter abre; query válida abre Workspace; inválida permite recuperar. Ctrl+K alterna projeto/tarefa; Esc restaura foco; estado persistido não se mistura.
- [ ] Fluxo real em localhost: copiar pacote, colar retorno válido, confirmar avanço e D-NEW numerado pelo backend, Enter copia próximo pacote sem clique adicional quando preparado; clipboard permanece com retorno colado até gesto explícito.
- [ ] Testar paste vindo de pronto/aguardando, paste repetido enquanto pendente, envelope inválido, etapa/projeto/tarefa errados, seção faltante, erro de disco e resposta perdida; sem avanço fictício ou escrita duplicada.
- [ ] Testar permissão de clipboard negada, conteúdo longo, mudança rápida de perfil/tarefa, respostas fora de ordem, reload e reconexão SSE; recuperação e estados vazios/erro claros.
- [ ] Limites: 79%, 80%, 100%, >100%, indisponível; fallback salva e copia prompt correto, falha de gravação não copia; falha de cópia não grava novamente.
- [ ] Claude Code: /run correto, terminal divergente alerta, execução e conclusão somente por eventos reais; SSE desconectado sinalizado. Banners de contrato e Git só com dados confirmados.
- [ ] Wizard completo, voltar/cancelar, erro de caminho/slug, autorização CLAUDE.md desmarcada e marcada, cópia de contrato gerado. Editor adiciona, duplica, reordena por teclado, remove com confirmação, valida/salva e salva preset; tarefa em curso protegida.
- [ ] Histórico copia conteúdo original sem avançar; decisões e último handoff abrem sem sair do Workspace; Markdown malicioso não executa código.
- [ ] Claro/escuro/sistema, contraste AA, navegação sem mouse, foco visível e restaurado, leitores de tela, zoom 200%, reduced-motion. Testar clipboard com gesto real no navegador, além dos testes automatizados existentes (não confundir mock com validação real).
- [ ] Entregar relatório curto com arquivos alterados, testes executados/resultados reais e pendências de integração. Não declarar testes que não foram executados.

Nota de implementação: este handoff foi elaborado a partir do briefing da etapa UI/UX, não da inspeção do repositório, das decisões D-001 a D-025 completas ou dos contratos de API/SSE. Layout, tokens, limiares e componentes são decisões novas de design; validar compatibilidade com a arquitetura antes de alterar código. Wireframes são conceituais e não constituem teste de interface implementada.
<!-- HANDOFF:END -->
