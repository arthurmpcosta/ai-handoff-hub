import fs from 'node:fs';
import path from 'node:path';
import { createHub } from '../src/server/index.js';
import { registerProject } from '../src/core/registry.js';
import { makeProject, tmpDir, rm } from './helpers.js';

/** Hub real em porta efêmera, com AIHUB_HOME isolado. */
export async function startHub({ staticDir = null, launch } = {}) {
  const home = tmpDir('aihub-home-');
  const env = { ...process.env, AIHUB_HOME: home, AIHUB_ALLOWED_ORIGINS: '' };
  const hub = createHub({ env, port: 0, staticDir, debounceMs: 30, launch });
  await hub.listen();
  const base = hub.url;
  const api = async (method, url, body, headers = {}) => {
    const res = await fetch(base + url, {
      method,
      headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* não-JSON */ }
    return { status: res.status, json, text };
  };
  return {
    hub, env, home, base, api,
    /** Projeto temporário já registrado no registro do Hub. */
    project(opts) {
      const root = makeProject(opts);
      registerProject({ slug: 'demo', name: 'Demo', path: root }, env);
      return root;
    },
    async stop() {
      await hub.close();
      rm(home);
    },
  };
}

/** Lê eventos SSE de /api/events; `waitFor` resolve com o primeiro evento que satisfaz o predicado. */
export async function openEvents(base, project) {
  const ctrl = new AbortController();
  const res = await fetch(`${base}/api/events?project=${project}`, { signal: ctrl.signal });
  const events = [];
  const waiters = [];
  const decoder = new TextDecoder();
  let buf = '';
  const pump = (async () => {
    try {
      for await (const chunk of res.body) {
        buf += decoder.decode(chunk, { stream: true });
        let idx;
        while ((idx = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, idx);
          buf = buf.slice(idx + 2);
          const ev = /^event: (.+)$/m.exec(block)?.[1];
          const data = /^data: (.+)$/m.exec(block)?.[1];
          if (!ev) continue;
          const e = { event: ev, data: JSON.parse(data) };
          events.push(e);
          for (const w of [...waiters]) if (w.pred(e)) { waiters.splice(waiters.indexOf(w), 1); w.resolve(e); }
        }
      }
    } catch { /* abortado */ }
  })();
  return {
    status: res.status,
    events,
    waitFor(pred, ms = 4000) {
      const found = events.find(pred);
      if (found) return Promise.resolve(found);
      return new Promise((resolve, reject) => {
        const w = { pred, resolve };
        waiters.push(w);
        setTimeout(() => reject(new Error(`timeout esperando evento; recebidos: ${JSON.stringify(events)}`)), ms).unref();
      });
    },
    close() { ctrl.abort(); return pump; },
  };
}

export { fs, path };
