import { spawnSync } from 'node:child_process';
import { AihubError } from '../core/fsutil.js';

/** Abre `file` em $VISUAL/$EDITOR (notepad no Windows, vi nos demais) e espera fechar. */
export function openEditor(file, env = process.env) {
  const cmd = env.VISUAL || env.EDITOR || (process.platform === 'win32' ? 'notepad' : 'vi');
  const r = spawnSync(`${cmd} "${file}"`, { stdio: 'inherit', shell: true, env });
  if (r.error || r.status !== 0) throw new AihubError(`O editor "${cmd}" terminou com erro.`, 'editor_failed');
}
