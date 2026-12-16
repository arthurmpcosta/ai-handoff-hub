import { DEFAULT_PORT, parsePort } from './lib.js';

const $ = (id) => document.getElementById(id);
const say = (t, err) => { $('msg').textContent = t; $('msg').className = err ? 'err' : 'ok'; };

chrome.storage.local.get('port').then(({ port }) => { $('port').value = parsePort(port) ?? DEFAULT_PORT; });

$('save').addEventListener('click', async () => {
  const p = parsePort($('port').value);
  if (!p) return say('Porta inválida (use um número de 1024 a 65535).', true);
  await chrome.storage.local.set({ port: p });
  say(`Porta ${p} salva.`);
});

$('test').addEventListener('click', async () => {
  const p = parsePort($('port').value);
  if (!p) return say('Porta inválida (use um número de 1024 a 65535).', true);
  await chrome.storage.local.set({ port: p });
  const r = await new Promise((res) => chrome.runtime.sendMessage({ type: 'health' }, res));
  if (r?.ok && r.json?.service === 'ai-handoff-hub') say(`Hub respondeu na porta ${p} (v${r.json.version?.version ?? r.json.version ?? '?'}). Isso não confirma que a integração web está habilitada.`);
  else say(r?.message ?? 'Sem resposta do Hub.', true);
});
