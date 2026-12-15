import picomatch from 'picomatch';

const SECRET_GLOBS = [
  '**/.env', '**/.env.*', '**/*.pem', '**/*.key', '**/*.p12', '**/*.pfx', '**/*.keystore',
  '**/id_rsa*', '**/id_ed25519*', '**/id_ecdsa*', '**/.npmrc', '**/.netrc',
  '**/credentials*.json', '**/*secret*.json', '**/*.secrets', '**/.aws/**',
];
const EXCLUDED_DIRS = ['node_modules', '.git'];

const secretMatcher = picomatch(SECRET_GLOBS, { dot: true, nocase: true });

const toPosix = (p) => p.replace(/\\/g, '/');

export function isExcludedDir(name) {
  return EXCLUDED_DIRS.includes(name);
}

/** Caminho relativo que nunca pode ir para um pacote. */
export function isSecretPath(relPath) {
  const p = toPosix(relPath);
  if (p.split('/').some((seg) => EXCLUDED_DIRS.includes(seg))) return true;
  return secretMatcher(p);
}

const CONTENT_PATTERNS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  /\bgh[pousr]_[A-Za-z0-9]{30,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{30,}\b/g,
  /\bsk-[A-Za-z0-9_-]{20,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bAIza[0-9A-Za-z_-]{35}\b/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g,
];

/** Rede de segurança: mascara tokens/chaves conhecidos dentro de conteúdo (arquivos e diff). */
export function redactSecrets(text) {
  let count = 0;
  let out = text;
  for (const re of CONTENT_PATTERNS) {
    out = out.replace(re, () => {
      count++;
      return '[REDACTED]';
    });
  }
  return { text: out, redactions: count };
}
