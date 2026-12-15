import { execFile, execFileSync } from 'node:child_process';
import { isSecretPath, redactSecrets } from './secrets-filter.js';

function git(root, args) {
  try {
    return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024, windowsHide: true });
  } catch {
    return null;
  }
}

export const isRepo = (root) => git(root, ['rev-parse', '--is-inside-work-tree'])?.trim() === 'true';

export function branch(root) {
  if (!isRepo(root)) return null;
  return git(root, ['rev-parse', '--abbrev-ref', 'HEAD'])?.trim() || git(root, ['symbolic-ref', '--short', 'HEAD'])?.trim() || null;
}

/** Commits locais não enviados ao upstream; null se não há upstream/repositório. */
export function unpushedCommits(root) {
  const out = git(root, ['rev-list', '--count', '@{u}..HEAD']);
  return out == null ? null : Number(out.trim());
}

const MAX_DIFF = 200_000;

/** Diff do working tree (sem arquivos secretos, com redação de tokens). null fora de um repositório. */
export function workingDiff(root) {
  if (!isRepo(root)) return null;
  const hasHead = git(root, ['rev-parse', '--verify', 'HEAD']) != null;
  // D-064: .ai-pipeline/ fica fora do diff (STATE, DECISIONS e o último handoff já entram nas seções próprias).
  // Pathspec no array de argumentos, sem shell (revisão Gemini, ponto 5).
  const scope = ['--', '.', ':(exclude).ai-pipeline'];
  const raw = (hasHead ? git(root, ['diff', 'HEAD', ...scope]) : `${git(root, ['diff', '--cached', ...scope]) ?? ''}${git(root, ['diff', ...scope]) ?? ''}`) ?? '';
  const chunks = raw.split(/^(?=diff --git )/m).filter(Boolean);
  const kept = chunks.filter((c) => {
    const m = /^diff --git a\/(.+?) b\//.exec(c);
    return !(m && isSecretPath(m[1]));
  });
  let text = redactSecrets(kept.join('')).text;
  if (text.length > MAX_DIFF) text = text.slice(0, MAX_DIFF) + '\n[... diff truncado ...]\n';
  return text;
}

/** Sinais de git para o Hub; campos indisponíveis ficam null (nunca inventados). */
export function gitSignals(root) {
  if (!isRepo(root)) return { available: false, branch: null, ahead: null, upstream: null, changes: [], total: null };
  const upstream = git(root, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}'])?.trim() || null;
  const all = (git(root, ['status', '--porcelain']) ?? '').split(/\r?\n/).filter(Boolean);
  // `total` é a contagem real (D-096): a lista é cortada em 100 só para quem precisa de amostra.
  return { available: true, branch: branch(root), upstream, ahead: upstream ? unpushedCommits(root) : null, changes: all.slice(0, 100), total: all.length };
}

const MAX_CHANGES = 100;

/** Cabeçalho de `status -b`: "## main...origin/main [ahead 2, behind 1]" | "## HEAD (no branch)" | "## No commits yet on main". */
export function parseBranchHeader(line) {
  const h = line.replace(/^## /, '');
  let m = /^(?:No commits yet on|Initial commit on) (.+)$/.exec(h);
  if (m) return { branch: m[1], upstream: null, ahead: null, behind: null, detached: false };
  if (/^HEAD \(no branch\)/.test(h)) return { branch: null, upstream: null, ahead: null, behind: null, detached: true };
  m = /^(.+?)\.\.\.(\S+)(?: \[(.*)\])?$/.exec(h);
  if (!m) return { branch: h.split(' ')[0] || null, upstream: null, ahead: null, behind: null, detached: false };
  const info = m[3] ?? '';
  if (/gone/.test(info)) return { branch: m[1], upstream: m[2], ahead: null, behind: null, detached: false }; // upstream configurado, mas removido
  const num = (re) => Number(re.exec(info)?.[1] ?? 0);
  return { branch: m[1], upstream: m[2], ahead: num(/ahead (\d+)/), behind: num(/behind (\d+)/), detached: false };
}

/** Registros de `status --porcelain=v1 -z`: "XY path" e, para R/C, o registro seguinte é o caminho de origem. */
export function parsePorcelainZ(out) {
  const parts = out.split('\0');
  const header = parts[0]?.startsWith('## ') ? parts.shift() : null;
  const items = [];
  for (let i = 0; i < parts.length; i++) {
    const rec = parts[i];
    if (!rec || rec.length < 4) continue;
    const code = rec.slice(0, 2);
    const item = { code, path: rec.slice(3), orig_path: null };
    if (/[RC]/.test(code)) item.orig_path = parts[++i] ?? null;
    items.push(item);
  }
  return { header, items };
}

/**
 * Status do git para a UI (D-096/D-104): ASSÍNCRONO (não trava o event loop), com timeout, sem shell e com windowsHide.
 * `-z` evita que caminhos com espaço, acento ou quebra de linha sejam entregues entre aspas/escapados.
 * Devolve até 100 alterações; `total` é a contagem real. Caminhos com aparência de segredo ficam visíveis com secret_like (D-097).
 * Erros: git ausente/timeout viram { available:false, error }.
 */
export function gitStatus(root, { timeoutMs = 8000 } = {}) {
  return new Promise((resolve) => {
    execFile('git', ['status', '--porcelain=v1', '-z', '-b'], { cwd: root, encoding: 'utf8', timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024, windowsHide: true }, (err, stdout) => {
      if (err) {
        const timedOut = err.killed === true || err.signal === 'SIGTERM';
        const notRepo = err.code === 128;
        const missing = err.code === 'ENOENT';
        return resolve({
          available: false, branch: null, upstream: null, ahead: null, behind: null, total: null, changes: [], truncated: false,
          error: timedOut ? 'timeout' : missing ? 'git_missing' : notRepo ? 'not_a_repository' : 'git_failed',
        });
      }
      const { header, items } = parsePorcelainZ(stdout);
      const b = header ? parseBranchHeader(header) : { branch: null, upstream: null, ahead: null, behind: null, detached: false };
      const changes = items.slice(0, MAX_CHANGES).map((c) => ({ ...c, secret_like: isSecretPath(c.path) }));
      resolve({ available: true, branch: b.branch, detached: b.detached, upstream: b.upstream, ahead: b.ahead, behind: b.behind, total: items.length, changes, truncated: items.length > MAX_CHANGES, error: null });
    });
  });
}
