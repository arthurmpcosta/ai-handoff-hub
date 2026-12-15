import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { AihubError } from './fsutil.js';

/**
 * Escreve texto no clipboard do sistema. AIHUB_CLIPBOARD_FILE redireciona para um arquivo
 * (usado em testes e em ambientes sem clipboard).
 */
export function copyToClipboard(text, env = process.env) {
  if (env.AIHUB_CLIPBOARD_FILE) {
    fs.writeFileSync(env.AIHUB_CLIPBOARD_FILE, text, 'utf8');
    return 'file';
  }
  const attempts =
    process.platform === 'win32'
      ? [['powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '[Console]::InputEncoding=[Text.UTF8Encoding]::new($false); Set-Clipboard -Value ([Console]::In.ReadToEnd())']]]
      : process.platform === 'darwin'
        ? [['pbcopy', []]]
        : [['wl-copy', []], ['xclip', ['-selection', 'clipboard']], ['xsel', ['--clipboard', '--input']]];
  for (const [cmd, args] of attempts) {
    const r = spawnSync(cmd, args, { input: text, encoding: 'utf8', windowsHide: true });
    if (!r.error && r.status === 0) return cmd;
  }
  throw new AihubError('Não foi possível escrever no clipboard (use --print ou --out).', 'clipboard_failed');
}
