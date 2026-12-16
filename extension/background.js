// Service worker: único contexto que fala com o Hub (D-193). Nenhuma ingestão: só POST .../inbox/drop.
import { DEFAULT_PORT, parsePort, baseUrl, describeFailure } from './lib.js';

async function getPort() {
  const { port } = await chrome.storage.local.get('port');
  return parsePort(port) ?? DEFAULT_PORT;
}

async function call(method, path, body) {
  const port = await getPort();
  let res;
  try {
    res = await fetch(baseUrl(port) + path, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  } catch {
    return { ok: false, port, message: describeFailure({ networkError: true }) };
  }
  let json = null;
  try { json = await res.json(); } catch { /* não-JSON */ }
  return { ok: res.ok, status: res.status, port, json, message: res.ok ? null : describeFailure({ status: res.status, json }) };
}

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  (async () => {
    if (msg?.type === 'health') return call('GET', '/api/health');
    if (msg?.type === 'projects') return call('GET', '/api/projects');
    if (msg?.type === 'drop') {
      if (!msg.slug || typeof msg.content !== 'string') return { ok: false, message: 'Dados incompletos.' };
      return call('POST', `/api/projects/${encodeURIComponent(msg.slug)}/inbox/drop`, { content: msg.content });
    }
    return { ok: false, message: 'Mensagem desconhecida.' };
  })().then(reply, () => reply({ ok: false, message: 'Erro inesperado na extensão.' }));
  return true;
});
