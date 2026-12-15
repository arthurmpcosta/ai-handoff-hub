# BRIEFING DE ARQUITETURA — PIPELINE MULTI-LLM (AI HANDOFF HUB)

> **Etapa Atual da Pipeline:** Gemini (Prévia) ➔ **Claude Web (Análise & Fluxograma)** ➔ Gemini (Revisão) ➔ ChatGPT (UI/UX) ➔ Claude Code (Implementação)

---

## 1. Contexto e Problema
Estou construindo uma solução leve (local) para gerenciar minha rotina de desenvolvimento usando múltiplos modelos em conjunto: **Gemini Web**, **ChatGPT Web**, **Claude Web** e **Claude Code (CLI)**.

O fluxo funciona muito bem em termos de qualidade, mas gera **atrito de troca de contexto (context switching)**: copiar arquivos, manter o estado atualizado entre abas, lembrar qual decisão foi tomada em qual chat e transferir prompts/arquivos de volta para o Claude Code. Isso causa perda de foco acumulada.

**Objetivo central:** Criar uma ponte (CLI + Mini Dashboard Local) que **reduza ao máximo o número de janelas, abas e cliques**, mantendo 100% do poder das interfaces web originais (sem substituir os chats por chamadas de API).

---

## 2. Infraestrutura e Restrições Atuais
* **GitHub já conectado:** Tanto o **Claude Web** quanto o **ChatGPT Web** já possuem integração ativa com o GitHub.
* **Sem Google Drive nesta fase:** Por enquanto, não vamos integrar Google Drive. Trabalharemos exclusivamente com **GitHub + Pastas Locais**.
* **Stack alvo da ferramenta:** Aplicação local leve (ex: Node.js + Vite/React) rodando como uma **aba fixa no mesmo navegador** dos chats, integrada a **Slash Commands** do Claude Code.
* **Meta de usabilidade:** Operar o ciclo inteiro com o mínimo de janelas possível (idealmente apenas Navegador + Terminal/IDE).

---

## 3. Prévia da Arquitetura (Proposta Inicial — Gemini)
Desenhamos um esboço inicial baseado em 4 pilares que queremos validar e aprimorar com você:

1. **Fonte Única de Verdade (`.ai-pipeline/` no repositório):**
   * `STATE.md`: resumo vivo da tarefa atual, decisões travadas e próximo passo.
   * `history.jsonl` / `history/`: registro cronológico das transições entre modelos.
   * `config.json`: perfis de arquivos/pastas e templates de prompt por modelo.
2. **Híbrido GitHub + Dropzone Local:**
   * Para **Claude Web e ChatGPT**: aproveitar a conexão nativa com o GitHub (ex: commit rápido em branch de trabalho ou sync de estado) para evitar upload manual de dezenas de arquivos.
   * Para **Gemini Web** (ou contextos rápidos fora do Git): uma pasta global fixa (`~/ai-dropzone/CONTEXTO_ATUAL.md`) acessível no Acesso Rápido do sistema, sempre sobrescrita com o pacote consolidado (`STATE.md` + `git diff` + arquivos relevantes).
3. **Comandos no Claude Code (`/pack` e `/ingest`):**
   * `/pack [modelo]`: atualiza o `STATE.md`, gera o pacote/sync e já copia o prompt de entrada formatado para o clipboard.
   * `/ingest`: lê o retorno padronizado direto do clipboard, salva no histórico, atualiza o `STATE.md` e prepara a execução.
4. **Contrato Padronizado de Retorno (`HANDOFF`):**
   * Todos os chats web encerram análises/planos com um bloco delimitado por `<!-- HANDOFF:START -->` e `<!-- HANDOFF:END -->` contendo: *Origem, Objetivo, Decisões Travadas, Arquivos Alvo, Instruções para o Claude Code e Critérios de Validação*.

---

## 4. O que precisamos de você (Claude Web) nesta etapa
Analise a proposta acima com olhar crítico de arquiteto de sistemas e responda com:

1. **Seu posicionamento sobre a arquitetura:** O que faz sentido manter, o que está complexo demais e o que está faltando?
2. **Fluxograma ideal (fim a fim):** Desenhe (em Mermaid ou texto estruturado) o fluxo mais fluido possível combinando **GitHub (Claude/ChatGPT) + Pasta Local (Gemini) + Claude Code + Mini Dashboard**.
3. **Redução de atrito oculto:** Onde você vê gargalos que ainda vão me irritar no dia a dia (ex: conflitos de branch no GitHub, sincronização do `STATE.md`, leitura de clipboard, múltiplos projetos simultâneos) e como resolvê-los de forma simples?
4. **Diretrizes técnicas para as próximas etapas:** Quais requisitos funcionais e de dados precisam estar fechados antes de levarmos este projeto para o **ChatGPT** desenhar a UI/UX do dashboard?

---

## 5. Formato de Retorno
Para já testarmos o nosso próprio padrão, encerre sua resposta com o bloco abaixo preenchido para que eu leve de volta ao Gemini:

```markdown
<!-- HANDOFF:START -->
# HANDOFF: Diretrizes de Arquitetura e Fluxograma — AI Handoff Hub
- **Origem:** Claude Web
- **Objetivo:** [Resumo da arquitetura refinada]

## Decisões Travadas
- [Decisão 1]
- [Decisão 2]

## Fluxograma e Mecânica de Sincronização (GitHub + Local)
- [Resumo objetivo do fluxo escolhido]

## Requisitos para a Etapa de UI/UX (ChatGPT)
- [O que a interface precisa resolver para minimizar telas e cliques]

## Pontos de Atenção para Revisão no Gemini
- [Dúvidas ou trade-offs para validar antes de ir pro ChatGPT]
<!-- HANDOFF:END -->
```