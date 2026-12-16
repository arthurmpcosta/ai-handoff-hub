import { extractLastEnvelope, describeEnvelope } from './extract.js';

const $ = (id) => document.getElementById(id);
const ask = (msg) => new Promise((r) => chrome.runtime.sendMessage(msg, r));
let envelope = null;

function row(dl, k, v) {
  const dt = document.createElement('dt'); dt.textContent = k;
  const dd = document.createElement('dd'); dd.textContent = v ?? '—';
  dl.append(dt, dd);
}

async function pageText() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return null;
  const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => document.body?.innerText ?? '' });
  return res?.result ?? null;
}

async function init() {
  let text;
  try { text = await pageText(); } catch { $('status').textContent = 'Não foi possível ler esta aba (página restrita?).'; return; }
  envelope = extractLastEnvelope(text ?? '');
  if (!envelope) {
    $('status').textContent = 'Nenhum envelope HANDOFF completo nesta página. Use o fluxo manual (copiar e ingerir).';
    return;
  }
  const d = describeEnvelope(envelope);
  $('status').textContent = 'Último envelope encontrado:';
  const dl = $('info'); dl.hidden = false; $('hint').hidden = false;
  row(dl, 'Projeto', d.project); row(dl, 'Tarefa', d.task); row(dl, 'Etapa', d.stage); row(dl, 'De', d.from); row(dl, 'Próxima', d.next); row(dl, 'Título', d.title); row(dl, 'Tamanho', `${d.chars} caracteres`);
  const list = await ask({ type: 'projects' });
  if (!list?.ok) { $('result').className = 'err'; $('result').textContent = list?.message ?? 'Hub indisponível.'; return; }
  const projects = list.json?.projects ?? [];
  const sel = $('project');
  for (const p of projects.filter((x) => x.available !== false)) sel.add(new Option(`${p.name} (${p.slug})`, p.slug));
  const match = projects.find((p) => p.slug === d.project);
  if (match) sel.value = match.slug; else $('projWrap').hidden = false;
  $('send').disabled = sel.options.length === 0;
  if (!match) { $('result').textContent = 'O projeto do envelope não está no Hub; escolha o destino.'; }
}

$('send').addEventListener('click', async () => {
  $('send').disabled = true;
  const r = await ask({ type: 'drop', slug: $('project').value, content: envelope });
  const out = $('result');
  if (r?.ok) {
    out.className = 'ok';
    out.textContent = r.json?.deduplicated ? `Já estava na Inbox (${r.json.file}). Nada foi ingerido.` : `Enviado para a Inbox como ${r.json?.file}. Nada foi ingerido; confirme a ingestão no Hub.`;
  } else {
    out.className = 'err';
    out.textContent = r?.message ?? 'Falha ao enviar.';
    $('send').disabled = false;
  }
});

init();
