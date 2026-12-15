import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { TOOL_ROOT } from './paths.js';

/**
 * Versão do build (D-038): `<package.json version>+<hash curto de web/dist/index.html>`,
 * ou `+dev` se o frontend não foi compilado. Sem dependência de git em tempo de execução.
 */
export function buildVersion() {
  let version = '0.0.0';
  try {
    version = JSON.parse(fs.readFileSync(path.join(TOOL_ROOT, 'package.json'), 'utf8')).version ?? version;
  } catch { /* mantém 0.0.0 */ }
  let id = 'dev';
  try {
    id = crypto.createHash('sha1').update(fs.readFileSync(path.join(TOOL_ROOT, 'web', 'dist', 'index.html'))).digest('hex').slice(0, 8);
  } catch { /* sem build do frontend */ }
  return `${version}+${id}`;
}
