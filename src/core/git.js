import { execFileSync } from 'node:child_process';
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
  if (!isRepo(root)) return { available: false, branch: null, ahead: null, upstream: null, changes: [] };
  const upstream = git(root, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}'])?.trim() || null;
  const changes = (git(root, ['status', '--porcelain']) ?? '').split(/\r?\n/).filter(Boolean).slice(0, 100);
  return { available: true, branch: branch(root), upstream, ahead: upstream ? unpushedCommits(root) : null, changes };
}
