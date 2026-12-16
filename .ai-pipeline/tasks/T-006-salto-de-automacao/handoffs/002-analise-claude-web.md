<!-- HANDOFF:START -->
---
project: ai-handoff-hub
task: T-006
stage: analise
from: claude-web
pipeline_version: 1
---
# HANDOFF: Análise crítica e fluxo fim a fim — T-006 Salto de Automação

## Análise Crítica

### Respostas às dúvidas da Prévia
1. **Escopo:** a T-006 cobre Pilar 1 (MCP), Pilar 2 (links de ferramenta) e Pilar 3 (Inbox com 1 clique). O Pilar 4 (runners headless, APIs de modelo, extensão de navegador) sai da tarefa, por quatro motivos:
   - traz custo de API e credenciais (D-142);
   - automatizar a interface dos chats é frágil;
   - compete com o transporte uniforme por clipboard (D-001);
   - nenhum dos três pilares precisa dele.
   O `src/core/runner.js` "preparatório" também não entra: interface sem consumidor é código morto.
2. **Inbox:** o padrão é pré-validar e ingerir com 1 clique. O modo `auto_ingest_inbox` sai de T-006. Ingestão automática de arquivo solto numa pasta grava decisões permanentes (DECISIONS.md só cresce) sem que o usuário tenha visto o conteúdo.
3. **`tool_urls`:** ficam em `~/.ai-hub/settings.json`, por slug, não em `project.json`. URLs de Gem/Project são da conta de cada pessoa. Versionadas (D-020), elas ficariam inúteis ou vazariam para colaboradores.
4. **MCP:** implementação própria e mínima (JSON-RPC 2.0 sobre stdio, sem `@modelcontextprotocol/sdk`). A superfície é pequena: `initialize`, `notifications/initialized`, `tools/list`, `tools/call` e `ping`, com 4 ferramentas. O SDK traria dependências transitivas (zod etc.) para resolver um problema de ~200 linhas.

### Manter
- **MCP como caminho principal do Claude Code.** O ganho real é eliminar a montagem de comandos de shell: `part` passa a ser argumento tipado, o que resolve de vez a preocupação da D-140. Além disso, os erros de validação voltam estruturados para o modelo corrigir.
- **Reuso estrito de `src/core/` (D-141).** O servidor MCP é só um adaptador fino, como a CLI e as rotas.
- **Pré-validação da Inbox em dry-run,** que é somente leitura.

### Simplificar
- **Ferramentas MCP:** ficam só `aihub_brief`, `aihub_stage_start`, `aihub_checkpoint` e `aihub_ingest`.
  - `aihub_state` e `aihub_decisions(query)` saem: o brief já entrega STATE relevante e decisões filtradas (D-123/D-124), e o `grep` cobre o resto.
  - Nenhuma ferramenta muda tarefa, etapa, pipeline, perfis ou templates.
- **Resolução de projeto no MCP:** só pelo cwd na inicialização. Sai o argumento `project_path`, que permitiria a um modelo escrever em qualquer projeto registrado.
- **Link de ferramenta no Hub:** é uma âncora `<a target="_blank" rel="noopener noreferrer">`. Não precisa de endpoint no servidor nem de `open-in`.
- **Copiar e abrir:** ficam separados. Juntar os dois no mesmo clique cria corrida entre `clipboard.writeText` (exige foco no documento) e `window.open` (tira o foco e consome a ativação). Manter separado também preserva um CTA dominante (D-027).
- **Instalação do MCP:** `aihub install-mcp` só imprime (e, com `--copy`, copia) o comando `claude mcp add --scope user aihub -- aihub mcp`. Não edita arquivos de configuração do Claude Code e não cria `.mcp.json` no repositório.

### O que falta na Prévia
- **Restrição de etapa no `aihub_ingest`:** só aceita quando a ferramenta da etapa atual é `claude-code`. Sem isso, um agente de código poderia fabricar handoffs de Revisão ou UI/UX e avançar etapas que pertencem a outros modelos.
- **Reconciliação na UI:** a etapa pode avançar fora do Hub (MCP, Inbox, CLI) enquanto a UI está em "aguardando paste" com pacote copiado. A UI precisa invalidar o pacote e avisar (D-050/D-076).
- **Correspondência entre validado e ingerido na Inbox:** o clique envia nome e `sha256` do conteúdo validado. Se o arquivo mudou desde a validação, a resposta é 409.
- **`openBrowser` atual (`cmd /c start "" url`):** é seguro só para URLs do próprio Hub. Com URLs externas, `&` e `^` são interpretados pelo `cmd.exe`.
- **Validação de `settings.json` por chave:** um `tool_urls` malformado não pode quebrar a resolução do `editor` (D-099), e vice-versa.

## Fluxograma

```mermaid
flowchart TD
  A["Workspace: tarefa em foco, etapa atual"] --> B{"Ferramenta da etapa"}

  B -->|"gemini / claude-web / chatgpt"| C["Copiar pacote ou Salvar na Dropzone (gesto explícito, D-028)"]
  C --> D["Link secundário: Abrir ferramenta (tool_urls locais, nova aba)"]
  D --> E["Conversa nova por etapa (D-022)"]
  E --> F{"Como o HANDOFF volta?"}
  F -->|"copiar bloco"| G["Ctrl+V no Workspace"]
  F -->|"salvar .md em inbox/"| H["Watcher detecta, com debounce"]
  H --> H2["ingestCore dry-run por arquivo (sem escrita)"]
  H2 --> I["SSE inbox: banner válido ou rejeitado, com motivo"]
  I -->|"clique Ingerir: nome + sha256"| J["Rota: ingestCore sob withLockAsync"]
  G --> J

  B -->|"claude-code"| K["/hub-run no terminal do projeto"]
  K --> L{"Ferramentas aihub_* (MCP) disponíveis?"}
  L -->|"sim"| M["aihub_stage_start e aihub_brief(parte)"]
  L -->|"não: fallback"| N["shell: aihub stage start; aihub brief parte (D-140)"]
  M --> O["Implementa a parte; aihub_checkpoint; /clear entre partes"]
  N --> O
  O --> P["aihub_ingest dry_run, depois aihub_ingest"]
  O -.->|"fallback"| Q["/hub-ingest arquivo"]
  P --> J3["Processo MCP: ingestCore sob withLockAsync"]
  Q --> J2["CLI: ingestHandoff (lock síncrono)"]

  J --> R{"Handoff válido?"}
  J2 --> R
  J3 --> R
  R -->|"não"| S["Erros estruturados e pedido de reformatação"]
  S --> E
  S --> O
  R -->|"sim"| T["Grava NNN-etapa-ferramenta.md, numera D-NEW, avança etapa, limpa run/"]
  T --> U["Watcher (CLI, MCP, Inbox) ou SSE ingested (rota) atualiza o Workspace"]
  U --> V{"UI aguardava paste com pacote antigo?"}
  V -->|"sim"| W["Invalida pacote e prompt; aviso; nada no clipboard"]
  V -->|"não"| A
  W --> A
```

**Atritos que permanecem (por desenho):**
- Copiar o pacote continua sendo um gesto do usuário (D-028).
- Abrir a ferramenta é um segundo clique.
- Nos chats, o HANDOFF ainda volta por copiar/colar ou por um arquivo salvo à mão em `inbox/`.

**Atritos que somem:**
- Procurar a aba, o Gem ou o Project certo.
- Montar comandos de shell no Claude Code.
- `/hub-ingest` com arquivo temporário.
- Checkpoint via stdin.

## Pontos de Atenção

Restrições aplicáveis: D-001, D-003, D-010, D-019, D-020, D-022, D-024, D-027, D-028, D-029, D-050, D-055, D-057, D-076, D-088, D-094, D-095, D-099, D-120, D-128, D-131, D-132, D-140, D-141, D-142, D-143.

1. **stdout do MCP é exclusivo do protocolo.**
   - Qualquer `console.log` (do core, de dependência ou de aviso) corrompe a sessão.
   - Logs vão para stderr.
   - Teste: processo real com `spawn`, enviando e recebendo mensagens JSON delimitadas por linha, sem bytes extras.
2. **cwd do processo MCP.**
   - Verificar na implementação que o Claude Code inicia servidores stdio com o cwd da sessão.
   - Se não iniciar, o fallback documentado é registrar o servidor por projeto (`--scope project`, sem gravar arquivo pelo Hub), nunca aceitar caminho vindo do modelo.
   - Sem projeto resolvido, as ferramentas respondem erro `no_project` com orientação.
3. **Locks no MCP.** O processo MCP é de longa duração. Usa `withLockAsync` sobre o mesmo `.ai-pipeline/.lock` da CLI e do servidor (D-095), nunca `withLock` com `Atomics.wait`. A ingestão segue D-094: `ingestCore` sem lock dentro do lock de quem chama.
4. **Idempotência fora do servidor.**
   - O `inflight` e o mapa `replay` da rota `/ingest` não enxergam CLI nem MCP.
   - A proteção nesses caminhos é a checagem de etapa: um segundo ingest do mesmo texto falha em `wrong_stage`.
   - O `aihub_ingest` deve traduzir esse caso numa mensagem clara ("já ingerido; etapa atual é X"), não num erro genérico.
5. **Decisões são permanentes.**
   - Um `D-NEW` errado do agente vira entrada definitiva.
   - O `hub-run.md` orienta `dry_run: true` antes da ingestão real e revisão das decisões listadas no resultado do dry-run.
6. **Inbox: arquivo parcial e concorrência.**
   - O watcher pode disparar com o arquivo ainda sendo escrito (download do navegador, editor salvando). O dry-run tolera falha e revalida no próximo evento; o sha256 no clique garante que o validado é o ingerido.
   - Limites:
     - tamanho por arquivo (alinhar ao `MAX_BODY`);
     - só `*.md` na raiz de `inbox/`;
     - nome validado como basename, sem `..` nem separadores (mesmo espírito da D-057).
   - O `ingestInbox` da CLI e a nova rota devem compartilhar uma função de core por arquivo. Hoje a CLI move para `processed/` sem prefixo e pode sobrescrever um homônimo.
7. **`openBrowser` no Windows.**
   - `aihub pack --open` com URL externa não pode passar por `cmd /c start`. Usar `rundll32 url.dll,FileProtocolHandler <url>` sem shell, com `windowsHide: false` (D-120), ou equivalente.
   - Aceitar só `https:` (validado com `new URL`).
   - Reavaliar se o `openBrowser` do `aihub open` deve migrar para o mesmo mecanismo.
8. **`tool_urls` ausentes.** Sem URL configurada, a UI omite o link ou oferece "Configurar link", com instrução de edição de `settings.json`. Nada de URL inventada por ferramenta (D-029). Um padrão global por ferramenta é opcional e também é configurado pelo usuário.
9. **Atualizar `hub-run.md` dispara o aviso da D-132.** É esperado, e o README deve dizer isso.
   - Com MCP, o comando prefere as ferramentas `aihub_*`.
   - Sem MCP, mantém exatamente o caminho atual (`aihub brief <parte>`, D-140): o fallback é obrigatório (D-141).
10. **Eventos na UI.**
    - Ingestão pela rota emite `ingested`.
    - CLI, MCP e escrita na Inbox chegam como `changed` com kinds `handoffs`, `state`, `run` ou `inbox`.
    - O Workspace deve tratar `handoffs` ou `state` com mudança de `task.current_stage` como avanço externo (reconciliação, D-050), sem recentralizar o stepper à toa (D-051).
11. **Fora de escopo (registrar para não vazar na implementação):**
    - runners e APIs;
    - extensão de navegador;
    - ingestão automática;
    - ferramentas MCP de mutação de tarefa, etapa ou configuração;
    - escrita em config do Claude Code;
    - versionar `tool_urls`.
12. **Sugestão de Plano de Execução para a Revisão/UI-UX (D-126):**
    - `mcp` (protocolo, 4 ferramentas, `install-mcp`, testes de processo);
    - `hub-run` (comando com preferência MCP e fallback, README);
    - `tool-urls` (settings por chave, link no Workspace, `pack --open`);
    - `inbox` (rota de dry-run e ingestão, SSE, função de core compartilhada com a CLI, banner).

## Decisões Travadas
- D-144: Escopo de T-006 = servidor MCP local, links de ferramenta e Inbox assistida; runners headless, APIs de modelos, extensão de navegador e ingestão automática da Inbox ficam fora desta tarefa.
- D-145: O servidor MCP (`aihub mcp`) é implementação própria mínima de JSON-RPC 2.0 sobre stdio em `src/mcp/` (initialize, tools/list, tools/call, ping), sem `@modelcontextprotocol/sdk`; stdout é exclusivo do protocolo e todo log vai para stderr.
- D-146: O MCP expõe apenas `aihub_brief(part?, full_decisions?)`, `aihub_stage_start(part?)`, `aihub_checkpoint(part, content)` e `aihub_ingest(content, dry_run?)`; nenhuma ferramenta altera tarefa, etapa, pipeline, perfis ou templates.
- D-147: O MCP resolve o projeto só pelo cwd do processo na inicialização (`findProjectRoot`), sem argumento de caminho; sem projeto, as ferramentas retornam erro `no_project`.
- D-148: `aihub_ingest` via MCP só é aceito quando a ferramenta da etapa atual é `claude-code`; nas demais etapas é recusado com erro explícito.
- D-149: Mutações do processo MCP usam `withLockAsync` sobre `.ai-pipeline/.lock` e `ingestCore` sem lock interno (conforme D-094/D-095); o Hub as percebe pelo watcher, sem canal novo.
- D-150: `aihub install-mcp` apenas imprime (ou copia com `--copy`) o comando `claude mcp add` para o usuário executar; o Hub nunca grava configuração do Claude Code nem cria `.mcp.json` no repositório.
- D-151: `hub-run.md` prefere as ferramentas `aihub_*` quando disponíveis, recomenda `dry_run` antes da ingestão real e mantém o caminho por shell (`aihub brief <parte>`, D-140) como fallback obrigatório.
- D-152: `tool_urls` ficam em `~/.ai-hub/settings.json` (por slug e ferramenta, com padrão global opcional por ferramenta), aceitam apenas `https:` e são validadas por chave, sem afetar a leitura de `editor`.
- D-153: No Hub, o link da ferramenta é uma âncora secundária (`target="_blank"`, `rel="noopener noreferrer"`) ao lado do CTA, sem endpoint no servidor e sem combinar cópia e abertura no mesmo clique.
- D-154: `aihub pack --open` abre a URL da ferramenta sem `cmd.exe` no Windows (sem shell, `windowsHide: false`); sem URL configurada, avisa e não abre nada.
- D-155: A Inbox faz dry-run por arquivo ao detectar mudança e publica o resultado via SSE; a ingestão ocorre só por `POST /api/projects/:slug/inbox/ingest` com nome e `sha256` do conteúdo validado (409 se divergir), sob `withLockAsync`.
- D-156: CLI e servidor compartilham uma função de core de ingestão por arquivo da Inbox: aceitos vão para `inbox/processed/` com prefixo de data e hora (sem sobrescrever), rejeitados permanecem no lugar, e só `*.md` da raiz de `inbox/` com nome seguro é considerado.
- D-157: Quando a etapa avança por fonte externa (CLI, MCP ou Inbox) com a UI aguardando paste, o Workspace invalida pacote e prompt operacionais e avisa, sem escrever no clipboard (conforme D-050/D-076).
<!-- HANDOFF:END -->
