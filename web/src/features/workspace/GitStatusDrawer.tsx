import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../../api/client';
import type { GitChange, GitStatusResult } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { Drawer } from '../../components/ui/Overlay';
import { Badge, Notice, TextInput } from '../../components/ui/misc';

const WORD: Record<string, string> = { M: 'modificado', A: 'adicionado', D: 'removido', R: 'renomeado', C: 'copiado', T: 'tipo alterado', U: 'em conflito', '?': 'não rastreado', '!': 'ignorado' };

/** Descrição amigável do código XY do porcelain, sem perder a distinção índice × árvore de trabalho. O código original continua visível. */
export function describeCode(code: string): string {
  if (code === '??') return 'não rastreado';
  if (code === '!!') return 'ignorado';
  if (/U/.test(code) || code === 'AA' || code === 'DD') return 'conflito de mesclagem';
  const [x, y] = [code[0] ?? ' ', code[1] ?? ' '];
  const parts = [x !== ' ' ? `${WORD[x] ?? `código ${x}`} no índice` : null, y !== ' ' ? `${WORD[y] ?? `código ${y}`} na árvore de trabalho` : null].filter(Boolean);
  return parts.join('; ') || `código ${code.trim()}`;
}

const ERRORS: Record<string, string> = {
  not_a_repository: 'Esta pasta não é um repositório Git.',
  git_missing: 'O executável do Git não foi encontrado neste computador.',
  timeout: 'O Git demorou demais para responder.',
  git_failed: 'O Git retornou um erro ao consultar o status.',
};

const num = (n: number | null | undefined, unknown = 'Não informado') => (n == null ? unknown : String(n));

function ChangeRow({ c }: { c: GitChange }) {
  const slash = c.path.lastIndexOf('/');
  const name = slash >= 0 ? c.path.slice(slash + 1) : c.path;
  const dir = slash >= 0 ? c.path.slice(0, slash + 1) : '';
  return (
    <li className="flex gap-2 border-b border-line py-2 text-sm last:border-b-0">
      <span className="w-8 shrink-0 font-mono text-xs font-semibold" title={describeCode(c.code)}>
        <span aria-hidden="true" className="whitespace-pre">{c.code}</span>
        <span className="sr-only">Código do Git {c.code.replace(/ /g, 'espaço ')}: {describeCode(c.code)}</span>
      </span>
      <span className="min-w-0 flex-1">
        {/* texto literal: React escapa tudo; nada vira HTML */}
        <span className="break-anywhere block font-mono text-xs font-semibold">{name}</span>
        {dir && <span className="break-anywhere block font-mono text-xs text-muted">{dir}</span>}
        {c.orig_path && <span className="break-anywhere block font-mono text-xs text-muted">De: {c.orig_path}</span>}
        {c.secret_like && <Badge tone="warning">⚠ Possível arquivo sensível</Badge>}
      </span>
    </li>
  );
}

/**
 * Detalhes do git (D-096/D-097/D-106), SOMENTE LEITURA. Carrega ao abrir e a pedido; mantém os dados anteriores (marcados como
 * desatualizados) enquanto atualiza ou em erro; ignora respostas atrasadas; nenhum valor desconhecido vira zero.
 */
export function GitStatusDrawer({ slug, projectName, liveSignature, onClose }: {
  slug: string; projectName: string;
  /** Muda quando o resumo do Workspace muda (alterações/commits): indica que vale atualizar. */
  liveSignature: string;
  onClose: () => void;
}) {
  const [data, setData] = useState<GitStatusResult | null>(null);
  const [phase, setPhase] = useState<'loading' | 'ready' | 'refreshing' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [loadedSig, setLoadedSig] = useState(liveSignature);
  const seq = useRef(0);
  const ctrl = useRef<AbortController | null>(null);
  const busy = phase === 'loading' || phase === 'refreshing';

  const load = useCallback((first: boolean) => {
    const my = ++seq.current;
    ctrl.current?.abort();
    const c = new AbortController();
    ctrl.current = c;
    setPhase(first ? 'loading' : 'refreshing');
    setError(null);
    api.gitStatus(slug, c.signal).then((r) => {
      if (my !== seq.current) return; // resposta atrasada (outro pedido, fechamento ou troca de projeto)
      setData(r);
      setPhase('ready');
    }).catch((e) => {
      if ((e as Error).name === 'AbortError' || my !== seq.current) return;
      setPhase('error');
      setError(e instanceof ApiError ? e.message : 'Falha ao consultar o status do Git.');
    });
  }, [slug]);

  useEffect(() => {
    load(true);
    return () => { seq.current++; ctrl.current?.abort(); };
  }, [load]);
  useEffect(() => { if (phase === 'ready' || phase === 'error') setLoadedSig(liveSignature); }, [phase]); // eslint-disable-line react-hooks/exhaustive-deps

  const outdated = phase === 'ready' && liveSignature !== loadedSig;
  const needle = q.trim().toLowerCase();
  const shown = (data?.changes ?? []).filter((c) => !needle || `${c.path} ${c.orig_path ?? ''}`.toLowerCase().includes(needle));
  const secret = (data?.changes ?? []).some((c) => c.secret_like);
  const stale = phase === 'refreshing' || phase === 'error';
  const unavailable = data && !data.available;

  return (
    <Drawer title="Status do Git" maxWidth={560} onRequestClose={onClose} footer={<Button block onClick={onClose}>Fechar</Button>}>
      <div className="flex flex-col gap-4">
        <p className="break-anywhere text-sm text-muted">{projectName}</p>

        {phase === 'loading' && !data && <div className="skeleton h-40" aria-busy="true" aria-label="Carregando status do Git" />}
        {phase === 'error' && (
          <Notice tone="danger" title="Não foi possível consultar o Git" actions={<Button onClick={() => load(false)}>Tentar novamente</Button>}>
            {error}{data ? ' Os dados abaixo são da última consulta bem-sucedida e podem estar desatualizados.' : ''}
          </Notice>
        )}
        {outdated && <Notice tone="info" title="O resumo do Workspace mudou">Atualize o status para ver as alterações mais recentes.</Notice>}

        {data && unavailable && (
          <Notice tone="warning" title="Status do Git indisponível">{ERRORS[data.error ?? ''] ?? 'Não foi possível obter o status.'}</Notice>
        )}

        {data && !unavailable && (
          <>
            <dl className={`grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm ${stale ? 'opacity-70' : ''}`} aria-label="Resumo do Git">
              <dt className="text-muted">Branch</dt><dd className="break-anywhere font-mono">{data.detached ? 'HEAD destacado' : data.branch ?? 'Não informado'}</dd>
              <dt className="text-muted">Upstream</dt><dd className="break-anywhere font-mono">{data.upstream ?? 'Não configurado'}</dd>
            </dl>
            <div className={`grid grid-cols-3 gap-2 text-center ${stale ? 'opacity-70' : ''}`}>
              {([['Alterados', num(data.total)], ['A enviar', num(data.ahead)], ['A receber', num(data.behind)]] as const).map(([k, v]) => (
                <div key={k} className="rounded-md border border-line p-2"><p className="tabular text-lg font-semibold">{v}</p><p className="text-xs text-muted">{k}</p></div>
              ))}
            </div>
            <p className="text-xs text-muted">
              {data.upstream == null ? 'Sem upstream, “a enviar” e “a receber” não se aplicam.' : '“A receber” vem da última busca (fetch) feita neste computador; o Hub não acessa a rede.'}
              {stale ? ' (dados da consulta anterior)' : ''}
            </p>
            {secret && (
              <Notice tone="warning" title="Possível arquivo sensível">
                Há caminhos com aparência de segredo entre as alterações retornadas. Revise antes de versionar. O conteúdo desses arquivos não é lido nem exibido.
              </Notice>
            )}

            <section aria-label="Alterações" className="flex flex-col gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">Alterações</h3>
              {data.total === 0 ? <p className="text-sm text-muted">Sem alterações na árvore de trabalho.</p> : (
                <>
                  <TextInput aria-label="Buscar por caminho" placeholder="Buscar por caminho…" value={q} onChange={(e) => setQ(e.target.value)} />
                  {data.truncated && <p className="text-xs text-warning">Mostrando até {data.changes.length} de {data.total} alterações. A busca cobre só essa amostra; não conclua que um arquivo não mudou por não aparecer aqui.</p>}
                  {shown.length === 0 ? <p className="text-sm text-muted">Nenhuma das alterações exibidas corresponde à busca.</p> : <ul className={stale ? 'opacity-70' : ''}>{shown.map((c, i) => <ChangeRow key={`${c.path}-${i}`} c={c} />)}</ul>}
                </>
              )}
            </section>
          </>
        )}

        <div className="flex flex-col gap-1">
          <Button block loading={phase === 'refreshing'} disabled={busy} onClick={() => load(false)}>Atualizar status</Button>
          <p className="text-xs text-muted">Somente leitura: o Hub nunca executa add, commit, push, pull, reset ou restore.</p>
        </div>
      </div>
    </Drawer>
  );
}
