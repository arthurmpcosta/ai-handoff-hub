/**
 * Detecção PURA de deltas para notificações (D-190/D-191). Sem React, sem Notification, sem relógio: recebe fatos já
 * reconciliados (leitura autoritativa da época atual) e devolve eventos. Nunca decide elegibilidade (permissão, categoria, foco).
 */

export type NotifyCategory = 'external_ingest' | 'inbox_ready';

/** Fatos reconciliados de um instante. `inbox` é null quando a consulta não é confiável (erro, obsoleta, outro contexto). */
export interface Facts {
  slug: string;
  taskId: string | null;
  /** Identidade do último handoff persistido (`file|mtime`); null = nenhum. */
  handoffId: string | null;
  inbox: { ctx: string; valid: { file: string; sha256: string }[] } | null;
}

export interface Baseline {
  slug: string;
  taskId: string | null;
  handoffId: string | null;
  inboxCtx: string | null;
  inboxKeys: Set<string>;
}

export interface Reconciled {
  base: Baseline;
  /** Novo handoff persistido na mesma tarefa (identidade). */
  handoff: string | null;
  /** Arquivos válidos da Inbox novos (identidade `file|sha256`). */
  inbox: string[];
}

const inboxKey = (file: string, sha: string) => `${file}|${sha}`;

/** Compara a linha de base com os fatos atuais. Sem base, ou com projeto/tarefa diferentes, só estabelece a base (sem eventos). */
export function reconcile(base: Baseline | null, f: Facts): Reconciled {
  const keys = new Set((f.inbox?.valid ?? []).map((x) => inboxKey(x.file, x.sha256)));
  const fresh: Baseline = { slug: f.slug, taskId: f.taskId, handoffId: f.handoffId, inboxCtx: f.inbox?.ctx ?? null, inboxKeys: keys };
  if (!base || base.slug !== f.slug || base.taskId !== f.taskId) return { base: fresh, handoff: null, inbox: [] };

  const handoff = f.handoffId !== null && f.handoffId !== base.handoffId ? f.handoffId : null;

  if (!f.inbox) return { base: { ...fresh, inboxCtx: base.inboxCtx, inboxKeys: base.inboxKeys }, handoff, inbox: [] };
  // Mudou o contexto de validação (etapa/handoff): arquivos que passaram a valer por causa disso não são "novos".
  if (f.inbox.ctx !== base.inboxCtx) return { base: fresh, handoff, inbox: [] };
  const inbox = [...keys].filter((k) => !base.inboxKeys.has(k));
  return { base: fresh, handoff, inbox };
}

/** Tag estável (D-177): ajuda o navegador a substituir/deduplicar; não garante entrega única. */
export const notifyTag = (slug: string, category: NotifyCategory, identity: string) => `aihub:${slug}:${category}:${identity}`;

/**
 * Operações locais (ingestão por clipboard/Inbox) em voo. Um handoff observado durante uma operação NÃO é presumido local:
 * fica adiado até a resposta confirmar a identidade gravada (suprime só o eco) ou a operação terminar.
 * Resultado desconhecido (rede) descarta os adiados em vez de afirmar algo incorreto.
 */
export class LocalOps {
  private pending = 0;
  private confirmed = new Set<string>();
  private deferred: string[] = [];
  private onRelease: ((ids: string[]) => void) | null = null;

  setRelease(fn: ((ids: string[]) => void) | null) { this.onRelease = fn; }
  get busy() { return this.pending > 0; }
  begin() { this.pending++; }
  confirm(id: string | null) {
    if (!id) return;
    this.confirmed.add(id);
    this.deferred = this.deferred.filter((d) => d !== id);
  }
  isOwn(id: string) { return this.confirmed.has(id); }
  /** Handoff externo observado durante operação local: adia a classificação. */
  defer(id: string) { if (!this.deferred.includes(id)) this.deferred.push(id); }
  end(outcome: 'ok' | 'none' | 'unknown') {
    this.pending = Math.max(0, this.pending - 1);
    if (this.pending > 0) return;
    const rest = this.deferred.filter((d) => !this.confirmed.has(d));
    this.deferred = [];
    if (outcome !== 'unknown' && rest.length) this.onRelease?.(rest);
  }
  reset() { this.pending = 0; this.deferred = []; }
}
