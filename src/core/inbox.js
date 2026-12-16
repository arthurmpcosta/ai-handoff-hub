import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pipelinePath } from './paths.js';
import { AihubError, withLock, writeFileAtomic } from './fsutil.js';
import { ingestCore } from './ingest.js';
import { loadProject } from './project.js';
import { readTask } from './task.js';
import { extractLastEnvelope } from './envelope.js';
import { parseHandoff } from './handoff-parser.js';

/** Limite por arquivo, checado antes da leitura (D-159; igual ao MAX_BODY do servidor). */
export const MAX_INBOX_BYTES = 6 * 1024 * 1024;
const SAFE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}\.md$/;
const LEDGER = '.ingested.json';

const inboxDir = (root) => pipelinePath(root, 'inbox');
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

export const isSafeInboxName = (name) => typeof name === 'string' && SAFE_NAME.test(name) && !name.includes('..');

/** Livro-caixa de arquivos já ingeridos cujo arquivamento falhou (D-167): impede reingestão do mesmo conteúdo. */
function readLedger(root) {
  try { return JSON.parse(fs.readFileSync(path.join(inboxDir(root), LEDGER), 'utf8')); } catch { return {}; }
}

/** Contexto atual (tarefa/etapa em foco), usado para a UI/CLI ancorarem o que validaram. */
export function inboxContext(root) {
  try {
    const project = loadProject(root);
    if (!project.active_task) return { task: null, stage: null };
    const t = readTask(root, project.active_task);
    return { task: t.data.id, stage: t.data.status === 'open' ? t.data.current_stage ?? null : null };
  } catch { return { task: null, stage: null }; }
}

/** Arquivo regular (não link) da raiz de inbox/, com nome seguro. Retorna o stat ou null. */
function statSafe(root, name) {
  if (!isSafeInboxName(name)) return null;
  try {
    const st = fs.lstatSync(path.join(inboxDir(root), name));
    return st.isFile() ? st : null;
  } catch { return null; }
}

function inspect(root, name, ledger) {
  const base = { file: name, bytes: 0, sha256: null, ok: false, stage: null, to: null, decisions: [], errors: [], warnings: [] };
  const st = statSafe(root, name);
  if (!st) return { ...base, errors: [{ code: 'inbox_not_found', message: 'Arquivo não encontrado.' }] };
  base.bytes = st.size;
  if (st.size > MAX_INBOX_BYTES) return { ...base, errors: [{ code: 'inbox_too_large', message: `Arquivo maior que ${MAX_INBOX_BYTES / 1024 / 1024} MB; não foi lido.` }] };
  let buf;
  try { buf = fs.readFileSync(path.join(inboxDir(root), name)); } catch (e) {
    return { ...base, errors: [{ code: 'inbox_unreadable', message: `Não foi possível ler o arquivo (${e.code ?? 'erro'}).` }] };
  }
  base.sha256 = sha256(buf);
  base.bytes = buf.length;
  if (ledger[base.sha256]) {
    return { ...base, errors: [{ code: 'already_ingested', message: `Conteúdo já ingerido (${ledger[base.sha256].handoff}); arquivamento pendente. Mova ou apague o arquivo.` }] };
  }
  try {
    const r = ingestCore(root, buf.toString('utf8'), { dryRun: true });
    if (r.ok) return { ...base, ok: true, stage: r.stage, to: r.to, decisions: r.decisions, warnings: r.warnings };
    return { ...base, errors: r.errors, warnings: r.warnings };
  } catch (e) {
    if (!(e instanceof AihubError)) throw e;
    return { ...base, errors: [{ code: e.code, message: e.message }] };
  }
}

/** Lista inbox/*.md (só a raiz, nomes seguros) com o resultado do dry-run de cada um. Nunca grava (D-155). */
export function listInbox(root) {
  const dir = inboxDir(root);
  let names = [];
  try { names = fs.readdirSync(dir).filter((n) => isSafeInboxName(n) && statSafe(root, n)).sort(); } catch { /* sem inbox/ */ }
  const ledger = readLedger(root);
  return { context: inboxContext(root), files: names.map((n) => inspect(root, n, ledger)) };
}

function archive(root, name, now = new Date()) {
  const processed = path.join(inboxDir(root), 'processed');
  fs.mkdirSync(processed, { recursive: true });
  const d = now;
  const p2 = (n) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`;
  const stem = name.slice(0, -3);
  let target = `${stamp}-${stem}.md`;
  for (let i = 2; fs.existsSync(path.join(processed, target)); i++) target = `${stamp}-${stem}-${i}.md`;
  fs.renameSync(path.join(inboxDir(root), name), path.join(processed, target));
  return target;
}

/**
 * Ingere UM arquivo da Inbox (D-155/D-156/D-167). SEM lock: quem chama já o detém (D-094/D-143).
 * Tudo é reconferido aqui, sob o lock: nome, tamanho, hash e (se informado) contexto — a validação anterior não autoriza nada.
 * Persistência do handoff e arquivamento são efeitos distintos: se o arquivamento falha, o resultado é ok com
 * `inbox.archived=false` e o conteúdo fica registrado para não ser ingerido de novo.
 */
export function ingestInboxFileCore(root, name, expectedSha, { expect, date, now } = {}) {
  if (!isSafeInboxName(name)) throw new AihubError('Nome de arquivo inválido.', 'bad_name');
  if (!/^[0-9a-f]{64}$/.test(String(expectedSha ?? ''))) throw new AihubError('sha256 obrigatório (hash validado pelo Hub).', 'bad_args');
  const st = statSafe(root, name);
  if (!st) throw new AihubError(`${name} não está na Inbox.`, 'inbox_not_found');
  if (st.size > MAX_INBOX_BYTES) throw new AihubError('Arquivo grande demais para a Inbox.', 'inbox_too_large');
  const buf = fs.readFileSync(path.join(inboxDir(root), name));
  const actual = sha256(buf);
  if (actual !== expectedSha) throw new AihubError('O arquivo mudou desde a validação.', 'inbox_changed', { expected: expectedSha, actual });
  if (expect) {
    const cur = inboxContext(root);
    if (expect.task !== cur.task || expect.stage !== cur.stage) throw new AihubError('A tarefa ou a etapa mudou desde a validação.', 'stale', { current: cur, expected: expect });
  }
  const ledger = readLedger(root);
  if (ledger[actual]) throw new AihubError(`Conteúdo já ingerido (${ledger[actual].handoff}).`, 'already_ingested', ledger[actual]);

  const r = ingestCore(root, buf.toString('utf8'), { date });
  if (!r.ok) return r; // rejeitado: arquivo preservado
  const inbox = { file: name, archived: true, archived_as: null };
  try {
    inbox.archived_as = archive(root, name, now);
  } catch (e) {
    inbox.archived = false;
    inbox.archive_error = { code: e.code ?? 'archive_failed', message: `O handoff foi gravado, mas o arquivo não pôde ser movido para processed/ (${e.code ?? e.message}).` };
    try {
      writeFileAtomic(path.join(inboxDir(root), LEDGER), JSON.stringify({ ...ledger, [actual]: { handoff: r.file, at: new Date().toISOString() } }, null, 2) + '\n');
    } catch { /* sem o registro, a próxima validação cai em wrong_stage na maioria dos casos */ }
  }
  return { ...r, inbox };
}

/**
 * CLI: `aihub ingest` sem argumento. Mesmo core do servidor, arquivo a arquivo e sob o lock síncrono;
 * ordem alfabética; para no primeiro rejeitado ou com arquivamento falho.
 */
export function ingestInbox(root, opts = {}) {
  const results = [];
  for (const f of listInbox(root).files) {
    const run = () => ingestInboxFileCore(root, f.file, f.sha256 ?? '', opts);
    let r;
    try {
      if (!f.sha256) throw new AihubError(f.errors[0]?.message ?? 'Arquivo ilegível.', f.errors[0]?.code ?? 'inbox_unreadable');
      r = withLock(pipelinePath(root, '.lock'), run);
    } catch (e) {
      if (!(e instanceof AihubError)) throw e;
      results.push({ file: f.file, ok: false, errors: [{ code: e.code, message: e.message }], reformatRequest: '' });
      break;
    }
    results.push({ ...r, file: f.file, handoff: r.file });
    if (!r.ok || r.inbox?.archived === false) break;
  }
  return results;
}

/** Algum arquivo da Inbox/processed ou o livro-caixa já tem este conteúdo? (deduplicação do drop) */
function knownContent(root, hash, size) {
  if (readLedger(root)[hash]) return true;
  for (const dir of [inboxDir(root), path.join(inboxDir(root), 'processed')]) {
    let names = [];
    try { names = fs.readdirSync(dir); } catch { continue; }
    for (const n of names) {
      if (!n.endsWith('.md')) continue;
      try {
        const p = path.join(dir, n);
        const st = fs.lstatSync(p);
        if (st.isFile() && st.size === size && sha256(fs.readFileSync(p)) === hash) return true;
      } catch { /* ignora */ }
    }
  }
  return false;
}

/**
 * Drop da extensão (D-192/D-193): grava na Inbox o último envelope do texto recebido, SEM ingerir.
 * SEM lock: quem chama o detém. Só grava se o dry-run aceita (etapa/projeto/formato); nome derivado do conteúdo.
 * @returns {{ok:true, file, sha256, bytes, stage, to, deduplicated, meta}|{ok:false, errors, warnings, reformatRequest}}
 */
export function dropToInbox(root, text, { expect } = {}) {
  const envelope = extractLastEnvelope(text);
  if (!envelope) throw new AihubError('Nenhum envelope HANDOFF:START … HANDOFF:END completo no texto.', 'no_envelope');
  const buf = Buffer.from(envelope + '\n', 'utf8');
  if (buf.length > MAX_INBOX_BYTES) throw new AihubError('Envelope grande demais para a Inbox.', 'inbox_too_large');
  if (expect) {
    const cur = inboxContext(root);
    if (expect.task !== cur.task || expect.stage !== cur.stage) throw new AihubError('A tarefa ou a etapa mudou desde a captura.', 'stale', { current: cur, expected: expect });
  }
  const r = ingestCore(root, envelope, { dryRun: true });
  if (!r.ok) return r;
  const meta = parseHandoff(envelope).meta ?? {};
  const hash = sha256(buf);
  const safe = (v) => String(v ?? 'x').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'x';
  const file = `ext-${safe(r.stage)}-${safe(meta.from)}-${hash.slice(0, 8)}.md`;
  const base = { ok: true, file, sha256: hash, bytes: buf.length, stage: r.stage, to: r.to, meta: { project: meta.project ?? null, task: meta.task ?? null, stage: meta.stage ?? null, from: meta.from ?? null } };
  if (knownContent(root, hash, buf.length)) return { ...base, deduplicated: true };
  fs.mkdirSync(inboxDir(root), { recursive: true });
  writeFileAtomic(path.join(inboxDir(root), file), buf);
  return { ...base, deduplicated: false };
}
