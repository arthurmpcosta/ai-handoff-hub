import fs from 'node:fs';
import path from 'node:path';
import { PIPELINE_DIR } from '../core/paths.js';

/** Classifica um caminho relativo a .ai-pipeline/ no tipo de mudança que a UI entende. null = ignorar. */
export function classify(rel) {
  const p = rel.replace(/\\/g, '/');
  if (!p || p.endsWith('.tmp') || p === '.lock' || /(^|\/)packs(\/|$)/.test(p) || p.startsWith('inbox/processed')) return null;
  if (p === 'tasks' || /^tasks\/[^/]+$/.test(p) || /^tasks\/[^/]+\/(handoffs|run)$/.test(p)) return null; // só a pasta mudou (efeito colateral do SO)
  if (p === 'STATE.md') return 'state';
  if (p === 'DECISIONS.md') return 'decisions';
  if (p === 'pipeline.json') return 'pipeline';
  if (p === 'CONTRACT.md') return 'contract';
  if (p === 'project.json') return 'project';
  if (p === 'run.json') return 'run';
  if (p.startsWith('inbox/')) return 'inbox';
  if (p.startsWith('templates/')) return 'templates';
  if (/^tasks\/[^/]+\/handoffs\//.test(p)) return 'handoffs';
  if (/^tasks\/[^/]+\/run\/checkpoint-[^/]+\.md$/.test(p)) return 'run'; // D-134
  if (/^tasks\/[^/]+\/run\//.test(p)) return null;
  if (p.startsWith('tasks/')) return 'task';
  return null;
}

/**
 * Observa .ai-pipeline/ dos projetos com cliente SSE conectado e emite eventos `changed`
 * agrupados (debounce) com os tipos afetados. Só reporta mudanças reais em disco.
 */
export class WatcherManager {
  constructor(onChange, { debounceMs = 120 } = {}) {
    this.onChange = onChange;
    this.debounceMs = debounceMs;
    this.watchers = new Map(); // slug -> { w, root }
  }

  watch(slug, root) {
    const cur = this.watchers.get(slug);
    if (cur?.root === root) return;
    this.unwatch(slug);
    const dir = path.join(root, PIPELINE_DIR);
    if (!fs.existsSync(dir)) return;
    const kinds = new Set();
    let timer = null;
    const flush = () => {
      timer = null;
      const list = [...kinds];
      kinds.clear();
      if (list.length) this.onChange(slug, { kinds: list, at: new Date().toISOString() });
    };
    let w;
    try {
      w = fs.watch(dir, { recursive: true }, (_evt, name) => {
        const kind = name ? classify(String(name)) : 'unknown';
        if (!kind) return;
        kinds.add(kind);
        timer ??= setTimeout(flush, this.debounceMs);
      });
    } catch {
      return;
    }
    w.on('error', () => this.unwatch(slug));
    this.watchers.set(slug, { w, root, clear: () => timer && clearTimeout(timer) });
  }

  unwatch(slug) {
    const cur = this.watchers.get(slug);
    if (!cur) return;
    cur.clear();
    cur.w.close();
    this.watchers.delete(slug);
  }

  close() {
    for (const slug of [...this.watchers.keys()]) this.unwatch(slug);
  }
}
