<!-- HANDOFF:START -->
---
project: ai-handoff-hub
task: T-008
stage: analise
from: claude-web
pipeline_version: 1
---
# HANDOFF: Análise crítica e fluxo fim a fim — T-008 Notificações, Configurações e Integração Web

## Análise Crítica

### Respostas às dúvidas da Prévia
1. **Escopo da Integração Web:** entra uma extensão Chromium (MV3) **mínima**, sem leitura contínua das páginas dos chats.
   - **Como funciona:** o usuário clica no ícone da extensão; `scripting.executeScript` com `activeTab` lê `document.body.innerText` da aba e extrai o **último** par `<!-- HANDOFF:START -->`…`<!-- HANDOFF:END -->`.
   - **O que fica de fora:**
     - content scripts permanentes;
     - `host_permissions` nos domínios dos chats;
     - seletores CSS por site;
     - botão injetado no DOM.
   - **Por quê:** é genérico entre Gemini, ChatGPT e Claude Web. Não quebra quando a interface dos chats muda, porque o parser só usa os marcadores (D-006).
   - **Bookmarklet descartado:** roda na origem do chat. A CSP desses sites (`connect-src`) e o Private Network Access do Chrome bloqueiam `fetch` para `127.0.0.1`, e liberar isso exigiria CORS para origens externas (contra a D-170).
   - Firefox fica fora.
2. **Destino:** sempre a **Inbox**, nunca `POST /ingest`.
   - A gravação definitiva continua sendo o clique "Ingerir" no Hub (D-155/D-162), com reconferência sob lock.
   - Antes de gravar na Inbox, o servidor faz um dry-run e **recusa** o que não corresponde à etapa atual.
   - Isso cobre o caso comum de a extensão pegar o handoff antigo que o próprio usuário colou no chat (o pacote contém o último handoff com os marcadores): ele falha em `wrong_stage` e nada é gravado.
3. **Notificações:** só no navegador, com Web Notifications API e contador no título da aba.
   - Nada de notificação nativa disparada pelo Node: exigiria dependência nova ou PowerShell/osascript por shell, e com o dashboard fechado não há quem reconcilie o estado.
   - Com o dashboard fechado não há notificação. É uma limitação aceita e deve estar documentada.
4. **Chaves desconhecidas em `settings.json`:** são **preservadas**.
   - O servidor só reescreve as seções que conhece e recebeu (`editor`, `tool_urls`, `notifications`, `web_integration`); o resto é mantido como está.
   - Com JSON malformado, nenhuma escrita é aceita: o usuário corrige à mão, guiado pelo caminho e pelo erro.

### Manter
- **`src/core/settings.js` como fonte única,** sob `~/.ai-hub/.settings.lock` (D-168), com `base_sha256` e evento SSE global.
- **`readEditorSetting` (hoje em `open-in.js`) migra** para `settings.js`. Isso evita dois leitores do mesmo arquivo com regras diferentes.
- **Eventos SSE existentes como origem das notificações,** sem canal novo.
- **Permissão de notificação só por gesto do usuário** em Configurações (D-169).

### Simplificar
- **Categorias de notificação:** ficam só `external_ingest` (a etapa avançou por CLI, MCP, Inbox de outra aba ou extensão) e `inbox_ready` (arquivo válido chegou à Inbox).
  - "run/checkpoint" sai: é ruído durante a execução do Claude Code.
  - `sound` sai: o som é controlado pelo sistema operacional e pelo navegador.
  - O interruptor geral `enabled` sai: o interruptor real é a permissão do navegador mais as duas categorias.
- **Sem token de pareamento para a extensão.** O modelo de ameaça local já não autentica processos locais. A defesa necessária é contra páginas web, e isso o Origin resolve.
  - A extensão tem **ID fixo** (campo `key` no manifest), então a origem `chrome-extension://<id>` é conhecida.
  - O servidor aceita essa origem **somente** em `POST /api/inbox/drop` e `GET /api/health`.
  - O service worker da extensão, com permissão de host para loopback, não precisa de CORS. O servidor **não** envia cabeçalhos `Access-Control-*`.
- **Sem seleção de projeto na extensão.** O servidor resolve o projeto pelo campo `project` do YAML do handoff, comparando com o registro.
- **Editor de configurações sem modo "JSON cru"** na UI. Edição livre do arquivo é papel de `aihub settings edit`.

### O que falta na Prévia
- **Integração web desligada por padrão:** `web_integration.enabled: false` em `settings.json`. Com `false`, a rota de drop responde `403 web_integration_disabled`, o que cumpre a D-170.
- **Baseline das notificações:** a primeira carga, o F5 e cada reconexão de SSE só estabelecem a linha de base; nunca notificam o que já estava lá. Notificação é sempre um delta depois da reconciliação (D-163/D-165).
- **Ações iniciadas pela própria aba não notificam.** A UI marca as operações que ela mesma disparou e compara a identidade do último handoff (D-165).
- **Edições de `settings.json` fora do servidor** (CLI, editor de texto) precisam chegar ao Hub. Hoje o watcher só observa `.ai-pipeline/`.
- **O campo `editor` é uma lista de argumentos.** A UI não pode partir um texto por espaços, porque caminhos com espaço quebrariam.

## Fluxograma

```mermaid
flowchart TD
  subgraph CFG["Configurações"]
    C1["Drawer Configurações, aihub settings edit ou edição manual"] --> C2["GET /api/settings: seções, sha256 dos bytes, path, avisos"]
    C2 --> C3{"JSON do arquivo é válido?"}
    C3 -->|"não"| C4["Somente leitura: erro + caminho; corrigir à mão"]
    C3 -->|"sim"| C5["PUT /api/settings { base_sha256, set: {seção: valor} }"]
    C5 --> C6["withLockAsync(.settings.lock): relê, compara sha256, valida só as seções enviadas"]
    C6 -->|"sha divergente"| C7["409 settings_changed + estado atual; rascunho mantido"]
    C6 -->|"ok"| C8["Grava atômico preservando chaves desconhecidas"]
    C8 --> C9["Watcher de settings.json (só esse nome, debounce)"]
    C9 --> C10["SSE global settings {sha256}: abas refazem GET /settings e /workspace"]
  end

  subgraph WEB["Integração Web (opcional, desligada por padrão)"]
    W1["Usuário clica no ícone da extensão na aba do chat"] --> W2["executeScript (activeTab): innerText, último par START/END"]
    W2 -->|"sem marcadores"| W3["Aviso: copie o bloco e cole no Hub (fluxo manual)"]
    W2 --> W4["Service worker: POST 127.0.0.1:porta/api/inbox/drop {content}"]
    W4 --> W5{"web_integration.enabled e Origin = ID fixo?"}
    W5 -->|"não"| W6["403: nada gravado"]
    W5 -->|"sim"| W7["Resolve projeto pelo YAML project no registro"]
    W7 --> W8["withLockAsync(.ai-pipeline/.lock): dry-run ingestCore"]
    W8 -->|"rejeitado: etapa errada etc."| W9["422 com motivo; nada gravado"]
    W8 -->|"válido"| W10["Grava inbox/web-ferramenta-etapa-data.md (idempotente por sha256)"]
  end

  subgraph NOT["Notificações (aba do projeto aberta)"]
    N0["Watcher .ai-pipeline/ e rotas"] --> N1["SSE changed: inbox, handoffs, state ou ingested"]
    W10 --> N0
    N1 --> N2["Reconciliação: GET /workspace e/ou GET /inbox"]
    N2 --> N3{"Delta real após baseline e não iniciado por esta aba?"}
    N3 -->|"não"| N4["Só atualiza a UI"]
    N3 -->|"sim"| N5{"Categoria ligada em settings.notifications?"}
    N5 -->|"não"| N4
    N5 -->|"sim"| N6{"Aba sem foco: hidden ou sem hasFocus?"}
    N6 -->|"não"| N4
    N6 -->|"sim"| N7["Contador no título da aba; zera ao focar"]
    N7 --> N8{"Notification.permission = granted?"}
    N8 -->|"sim"| N9["new Notification com tag por projeto, tipo e identidade; clique foca a aba"]
    N8 -->|"não"| N4
  end

  N9 --> H1["Workspace: banner da Inbox, Ingerir por gesto (D-155/D-162)"]
```

## Pontos de Atenção

Restrições aplicáveis: D-001, D-003, D-006, D-018, D-028, D-029, D-031, D-050, D-088, D-089, D-099, D-113, D-120, D-141, D-142, D-143, D-152, D-155, D-156, D-158, D-159, D-161, D-162, D-163, D-165, D-166, D-167, D-168, D-169, D-170.

1. **`settings.json` malformado.** Hoje `readToolUrls` tolera um JSON inválido e `readEditorSetting` lança erro.
   - Unificar no `settings.js`: leitura tolerante por seção (como a D-152), com `parse_error` exposto.
   - Escrita recusada (`422 settings_unparseable`) enquanto o arquivo não for JSON válido. Nunca sobrescrever um arquivo que o Hub não conseguiu ler.
2. **`base_sha256` calculado sobre os bytes do arquivo,** não sobre um JSON canônico. Assim, editar só a formatação à mão também conta como mudança e evita sobrescrita silenciosa. Arquivo ausente usa o hash da string vazia (padrão da D-069).
3. **Validar na escrita, tolerar na leitura.**
   - O PUT rejeita uma URL não-https ou um `editor` inválido com `422` e o problema por campo.
   - A leitura continua ignorando chaves inválidas com aviso (D-152), para não derrubar o resto.
   - `.cmd`/`.bat` em `editor` continua recusado no Windows (D-099).
4. **Watcher de `settings.json`.**
   - Observar o diretório global filtrando o nome do arquivo. `server.log` é escrito o tempo todo no mesmo diretório e não pode gerar evento.
   - Se o sistema não informar o nome do arquivo, recalcular o sha256 e emitir só se ele mudou.
   - O evento traz só o `sha256`, nunca o conteúdo.
5. **Origem das notificações.**
   - `localhost` e `127.0.0.1`, ou outra porta (fallback +1…+19), são origens diferentes. Permissão e preferências do navegador não se transferem entre elas.
   - Documentar que `aihub open` usa sempre `127.0.0.1`.
   - As preferências ficam em `settings.json` justamente para sobreviver a isso; a permissão, não.
6. **Abas duplicadas do mesmo projeto.** `tag` estável por projeto, tipo e identidade (nome do handoff ou sha256 da Inbox) faz o sistema operacional substituir a notificação em vez de duplicar. Não é preciso eleger uma aba líder.
7. **Extração da extensão.**
   - O bloco precisa estar **dentro do bloco de código** (contrato): fora dele, os renderizadores tratam `<!-- -->` como comentário HTML e os marcadores somem do `innerText`.
   - Verificar nos três chats:
     - shadow DOM (`innerText` não atravessa);
     - virtualização de mensagens longas;
     - fidelidade de crases e indentação no `innerText`.
   - Em falha, a mensagem orienta o fluxo manual (D-001/D-141).
   - Limite de tamanho igual a `MAX_BODY`, antes do envio e no servidor.
8. **Rota de drop.**
   - Nome do arquivo gerado no servidor e compatível com `SAFE_NAME` da Inbox, com `from` e `stage` passados por slug.
   - Projeto inexistente ou indisponível → `404`/`409` sem gravar.
   - Conteúdo idêntico já presente na Inbox → devolve o arquivo existente.
   - O dry-run é só filtro; a validação autoritativa continua no clique "Ingerir" (D-155/D-167).
9. **Exceção de Origin estreita e testada.**
   - Testes:
     - a origem da extensão é recusada em todas as outras rotas de escrita;
     - origem de página web (ex.: `https://chatgpt.com`) é recusada na rota de drop;
     - nenhuma resposta traz `Access-Control-Allow-*`.
   - Confirmar que o service worker com permissão de host para loopback não depende de preflight de Private Network Access.
10. **Porta na extensão:** opção própria em `chrome.storage` (padrão 4317). Sem Hub ativo, a mensagem é "Hub não encontrado em 127.0.0.1:porta", sem afirmar sucesso.
11. **`aihub settings edit`** reutiliza `openEditor`, que usa `shell: true`. Isso é aceitável porque é o padrão já existente da CLI e o caminho vem de `os.tmpdir()`. Ao salvar: lock síncrono, checagem do sha256 lido na abertura, validação completa.
12. **UI de Configurações:** é um drawer próprio, acessível pelo Picker e pelo Workspace, separado do drawer de Pipeline/Perfis/Templates (que é por projeto).
    - URLs por projeto aparecem só no contexto do projeto aberto.
    - Rascunho com salvamento explícito (D-032/D-077).
    - Estado da permissão de notificação visível: concedida, negada (com instrução para reverter no navegador) ou não solicitada.
13. **Sugestão de Plano de Execução para a Revisão/UI-UX (D-126):**
    - `settings-core` (`settings.js`, schema, lock, rotas, watcher, CLI, migração de `readEditorSetting`);
    - `settings-ui` (drawer, editor de argv, `tool_urls`, preferências);
    - `notificacoes` (baseline, deltas, título da aba, Notification API, testes com relógio e visibilidade simulados);
    - `extensao` (`extension/` MV3, rota de drop, exceção de Origin, README "Load unpacked").

## Decisões Travadas
- D-171: Integração Web em T-008 = extensão Chromium MV3 opcional em `extension/`, acionada só por clique no ícone (`activeTab` + `scripting`), que lê `document.body.innerText` e envia o último par HANDOFF:START/END; sem content scripts permanentes, sem host_permissions nos domínios dos chats e sem seletores por site. Bookmarklet e Firefox ficam fora.
- D-172: Handoffs vindos da extensão vão sempre para a Inbox via `POST /api/inbox/drop`, nunca para ingestão direta; o servidor resolve o projeto pelo campo `project` do YAML no registro, executa dry-run sob `withLockAsync` e só grava em `inbox/` (nome gerado no servidor, idempotente por sha256) se o handoff for válido para a etapa atual; caso contrário responde 422 sem gravar.
- D-173: A rota de drop só funciona com `web_integration.enabled: true` em `settings.json` (padrão desligado; senão 403 `web_integration_disabled`).
- D-174: A origem `chrome-extension://<id>` da extensão, com ID fixo via `key` no manifest, é aceita somente em `POST /api/inbox/drop` e `GET /api/health`; o servidor não envia cabeçalhos CORS e não usa token de pareamento.
- D-175: Notificações apenas no navegador (Web Notifications API + contador no título da aba), sem notificações nativas disparadas pelo processo Node; com o dashboard fechado não há notificação.
- D-176: Categorias de notificação limitadas a `external_ingest` e `inbox_ready`, guardadas em `settings.json` como `notifications: { external_ingest: boolean, inbox_ready: boolean }` (ambas true quando ausentes); a permissão do navegador é o interruptor geral e não há opção de som.
- D-177: Notificações nascem de deltas reconciliados após uma linha de base (primeira carga, F5 e reconexão de SSE nunca notificam), excluem operações iniciadas pela própria aba, exigem aba oculta ou sem foco e usam `tag` estável por projeto, tipo e identidade para evitar duplicatas entre abas.
- D-178: `src/core/settings.js` é o único leitor e escritor de `~/.ai-hub/settings.json`; `readEditorSetting` migra para ele; a leitura é tolerante por seção e a escrita valida as seções enviadas (`editor`, `tool_urls`, `notifications`, `web_integration`) e preserva chaves desconhecidas.
- D-179: `PUT /api/settings` recebe `{ base_sha256, set: { <seção>: valor } }`, substitui só as seções enviadas, usa o sha256 dos bytes do arquivo (string vazia quando ausente), responde 409 `settings_changed` com o estado atual em conflito e recusa escrever (422 `settings_unparseable`) quando o arquivo existente não é JSON válido.
- D-180: O servidor observa `settings.json` no diretório global (filtrando o nome do arquivo e ignorando `server.log`) e emite o evento SSE global `settings` só com o sha256 quando o conteúdo muda; as abas refazem `GET /api/settings` e `GET /workspace`.
- D-181: CLI `aihub settings show [--json] | path | edit`; `edit` valida o arquivo inteiro e grava sob `.settings.lock` síncrono, com checagem do sha256 lido na abertura.
- D-182: Configurações ficam num drawer global próprio, acessível pelo Picker e pelo Workspace e separado do painel de Pipeline/Perfis/Templates, com rascunho e salvamento explícito; `editor` é editado como lista de argumentos (sem dividir texto por espaços), e o pedido de permissão de notificação fica nesse drawer (D-169).
<!-- HANDOFF:END -->
