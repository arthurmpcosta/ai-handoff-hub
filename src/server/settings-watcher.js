import fs from 'node:fs';
import path from 'node:path';
import { globalDir } from '../core/paths.js';
import { readSettingsRaw } from '../core/settings.js';

/**
 * Observa a pasta global filtrando só `settings.json` (D-180): ignora server.log e demais arquivos. Emite `{ sha256 }` apenas
 * quando o conteúdo realmente muda (a própria gravação do servidor também emite: as abas reconciliam pelo hash).
 */
export class SettingsWatcher {
  constructor(env, onChange, { debounceMs = 120 } = {}) {
    this.env = env;
    this.onChange = onChange;
    this.debounceMs = debounceMs;
    this.w = null;
    this.timer = null;
    this.last = null;
  }

  start() {
    if (this.w) return;
    const dir = globalDir(this.env);
    try { fs.mkdirSync(dir, { recursive: true }); } catch { return; }
    this.last = readSettingsRaw(this.env).sha256;
    try {
      this.w = fs.watch(dir, (_evt, name) => {
        if (name && path.basename(String(name)) !== 'settings.json') return;
        this.timer ??= setTimeout(() => this.#flush(), this.debounceMs);
      });
    } catch { this.w = null; return; }
    this.w.on('error', () => this.close());
  }

  #flush() {
    this.timer = null;
    const sha = readSettingsRaw(this.env).sha256;
    if (sha === this.last) return;
    this.last = sha;
    this.onChange({ sha256: sha });
  }

  close() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.w?.close();
    this.w = null;
  }
}
