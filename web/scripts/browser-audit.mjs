// Auditoria em navegador real (Chromium) do Workspace contra 004-uiux-chatgpt.md.
// NÃO é dependência do projeto. Uso (num projeto descartável com tarefa na etapa "previa"):
//   npm i --no-save playwright-core
//   AIHUB_PORT=4398 aihub serve --cwd <projeto-descartavel>      # slug "audit"
//   CHROMIUM_PATH=<chrome.exe|chromium> AIHUB_BASE=http://127.0.0.1:4398 node web/scripts/browser-audit.mjs
// Escreve no clipboard do navegador de teste e avança a etapa do projeto descartável: não aponte para um projeto real.
import { chromium } from 'playwright-core';
const exe = process.env.CHROMIUM_PATH;
const BASE = process.env.AIHUB_BASE ?? 'http://127.0.0.1:4398';
const out = [];
const log = (k, ok, d = '') => { out.push({ k, ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${k}${d ? '  — ' + d : ''}`); };
const browser = await chromium.launch({ executablePath: exe, headless: true });
const mk = async (w, h, extra = {}) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, permissions: ['clipboard-read', 'clipboard-write'], ...extra });
  return { ctx, page: await ctx.newPage() };
};
const overflow = (page) => page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, bw: document.body.scrollWidth }));

// 1) Overflow horizontal em várias telas e viewports
for (const w of [360, 400, 480, 768, 1024, 1440]) {
  const { ctx, page } = await mk(w, 800);
  const probs = [];
  const check = async (name) => { const o = await overflow(page); if (o.sw > o.cw || o.bw > o.cw) probs.push(`${name}: sw=${o.sw} cw=${o.cw}`); };
  await page.goto(BASE + '/'); await page.getByRole('list', { name: 'Projetos recentes' }).waitFor(); await check('picker');
  await page.goto(BASE + '/?project=audit'); await page.getByRole('region', { name: 'Ação da etapa' }).waitFor(); await page.getByRole('button', { name: /^Copiar pacote/ }).waitFor(); await check('workspace');
  const pipeBtn = page.getByRole('button', { name: 'Pipeline' }).first(); await pipeBtn.click(); await page.getByRole('dialog', { name: /Editar pipeline/ }).waitFor();
  await page.getByRole('button', { name: /^01\s*Prévia/ }).click(); await check('editor-expandido');
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  if (w < 1024) { await page.getByRole('button', { name: /^Decisões/ }).first().click(); await page.waitForTimeout(300); await check('decisoes'); await page.keyboard.press('Escape'); } else { await page.getByRole('complementary', { name: 'Painel auxiliar' }).waitFor(); await check('painel-auxiliar'); }
  await page.goto(BASE + '/'); await page.getByRole('button', { name: /Novo/ }).click(); await page.getByText(/Passo 1\/4/).waitFor(); await check('wizard');
  log(`sem overflow horizontal @${w}px (picker, workspace, editor, decisões, wizard)`, probs.length === 0, probs.join('; '));
  if (w === 400) {
    await page.goto(BASE + '/?project=audit'); await page.getByRole('button', { name: /^Copiar pacote/ }).waitFor();
    const vis = await page.evaluate(() => {
      const inView = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.width > 0; };
      const cta = [...document.querySelectorAll('button')].find((b) => /^Copiar pacote/.test(b.textContent.trim()));
      const card = document.querySelector('[aria-label="Ação da etapa"]');
      const meter = document.querySelector('[role="meter"], [role="progressbar"]');
      return { cta: inView(cta), meter: inView(meter), card: inView(card), tool: /Gemini/.test(card?.textContent ?? ''), stage: /Prévia/.test(card?.textContent ?? '') };
    });
    log('400x800: CTA, destino, etapa e tokens visíveis sem rolar', vis.cta && vis.meter && vis.tool && vis.stage, JSON.stringify(vis));
  }
  await ctx.close();
}

// 2) Zoom 200% / reflow (1280→640 CSS px; 400→200; 320 = 400% de 1280)
for (const [w, h, label] of [[640, 400, 'zoom 200% em 1280px'], [200, 400, 'zoom 200% em 400px'], [320, 256, 'reflow 400% (WCAG 1.4.10)']]) {
  const { ctx, page } = await mk(w, h);
  await page.goto(BASE + '/?project=audit'); await page.getByRole('button', { name: /^Copiar pacote/ }).waitFor();
  const o = await overflow(page);
  log(`${label}: sem overflow horizontal da página (${w}px)`, o.sw <= o.cw, `sw=${o.sw} cw=${o.cw}`);
  await ctx.close();
}

// 3) Contraste AA (texto) em claro/escuro, nas telas principais
const contrastJs = () => {
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (m) { const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p[3] ?? 1 }; } const cv = document.createElement('canvas').getContext('2d'); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return { r: d[0], g: d[1], b: d[2], a: d[3] / 255 }; };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const mix = (top, bot) => ({ r: top.r * top.a + bot.r * (1 - top.a), g: top.g * top.a + bot.g * (1 - top.a), b: top.b * top.a + bot.b * (1 - top.a), a: 1 });
  const bgOf = (el) => { const stack = []; for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c.a > 0) stack.push(c); if (c.a === 1) break; } let base = { r: 255, g: 255, b: 255, a: 1 }; if (!stack.length || stack.at(-1).a < 1) { const bc = parse(getComputedStyle(document.documentElement).backgroundColor); base = bc.a ? bc : base; } return stack.reverse().reduce((acc, c) => mix(c, acc), base); };
  const bad = []; let n = 0;
  for (const el of document.querySelectorAll('body *')) {
    const own = [...el.childNodes].some((x) => x.nodeType === 3 && x.textContent.trim());
    if (!own) continue;
    const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none') continue;
    const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
    const fg = mix(parse(cs.color), bgOf(el)); const bg = bgOf(el);
    const L1 = lum(fg), L2 = lum(bg); const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const size = parseFloat(cs.fontSize), bold = parseInt(cs.fontWeight) >= 700; const large = size >= 24 || (size >= 18.66 && bold);
    n++;
    if (ratio < (large ? 3 : 4.5)) bad.push(`${el.tagName.toLowerCase()}"${el.textContent.trim().slice(0, 28)}" ${ratio.toFixed(2)}`);
  }
  return { n, bad };
};
for (const scheme of ['light', 'dark']) for (const dis of ['system']) {
  const { ctx, page } = await mk(400, 900, { colorScheme: scheme });
  const res = {};
  for (const [name, url, wait] of [['picker', '/', () => page.getByRole('list', { name: 'Projetos recentes' }).waitFor()], ['workspace', '/?project=audit', () => page.getByRole('button', { name: /^Copiar pacote/ }).waitFor()]]) {
    await page.goto(BASE + url); await wait(); await page.waitForTimeout(200);
    res[name] = await page.evaluate(contrastJs);
  }
  await page.getByRole('button', { name: 'Pipeline' }).first().click(); await page.getByRole('dialog').waitFor(); res.editor = await page.evaluate(contrastJs);
  const total = Object.values(res).reduce((a, r) => a + r.n, 0); const bad = Object.entries(res).flatMap(([k, r]) => r.bad.map((b) => `${k}:${b}`));
  log(`contraste AA (texto) tema ${scheme}: ${total} elementos de texto`, bad.length === 0, bad.slice(0, 8).join(' | '));
  await ctx.close();
}

// 4) Tema explícito (toggle) persiste
{
  const { ctx, page } = await mk(400, 800, { colorScheme: 'light' });
  await page.goto(BASE + '/?project=audit'); await page.getByRole('button', { name: /^Copiar pacote/ }).waitFor();
  const before = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const toggle = page.getByRole('button', { name: /[Tt]ema/ }).first();
  for (let i = 0; i < 3; i++) { await toggle.click(); const t = await page.evaluate(() => document.documentElement.dataset.theme ?? 'system'); if (t === 'dark') break; }
  const dark = await page.evaluate(() => ({ t: document.documentElement.dataset.theme, bg: getComputedStyle(document.body).backgroundColor }));
  await page.reload(); await page.getByRole('button', { name: /^Copiar pacote/ }).waitFor();
  const after = await page.evaluate(() => ({ t: document.documentElement.dataset.theme, bg: getComputedStyle(document.body).backgroundColor }));
  log('tema escuro explícito aplica e persiste após reload', dark.t === 'dark' && after.t === 'dark' && after.bg !== before, JSON.stringify({ before, after }));
  await ctx.close();
}

// 5) Foco visível e navegação por teclado
{
  const { ctx, page } = await mk(400, 800);
  await page.goto(BASE + '/?project=audit'); await page.getByRole('button', { name: /^Copiar pacote/ }).waitFor();
  const seen = []; let invisible = [];
  for (let i = 0; i < 14; i++) {
    await page.keyboard.press('Tab');
    const f = await page.evaluate(() => { const e = document.activeElement; if (!e || e === document.body) return null; const cs = getComputedStyle(e); const ow = parseFloat(cs.outlineWidth); const vis = cs.outlineStyle !== 'none' && ow >= 2 || /rgb/.test(cs.boxShadow) && cs.boxShadow !== 'none'; return { name: (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 24), vis, ow, os: cs.outlineStyle }; });
    if (f) { seen.push(f.name); if (!f.vis) invisible.push(`${f.name}(${f.os} ${f.ow})`); }
  }
  log(`foco visível (outline ≥2px) em ${seen.length} elementos tabulados`, seen.length > 5 && invisible.length === 0, invisible.join(', '));
  await ctx.close();
}

// 6) Ctrl+K abre; Esc devolve o foco ao disparador
{
  const { ctx, page } = await mk(400, 800);
  await page.goto(BASE + '/?project=audit'); await page.getByRole('button', { name: /^Copiar pacote/ }).waitFor();
  const btn = page.getByRole('button', { name: /Trocar|Ctrl|Projeto|Buscar/ }).first();
  await btn.focus(); const nm = await btn.evaluate((e) => e.getAttribute('aria-label') || e.textContent);
  await page.keyboard.press('Control+k'); await page.getByRole('dialog').waitFor();
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  const back = await page.evaluate(() => (document.activeElement.getAttribute('aria-label') || document.activeElement.textContent));
  log('Ctrl+K abre o seletor; Esc fecha e restaura o foco ao elemento anterior', back === nm, `antes="${nm}" depois="${back}"`);
  await ctx.close();
}

// 7) reduced-motion
{
  const { ctx, page } = await mk(400, 800, { reducedMotion: 'reduce' });
  await page.goto(BASE + '/?project=audit'); await page.getByRole('button', { name: /^Copiar pacote/ }).waitFor();
  const d = await page.evaluate(() => { const durs = []; for (const el of document.querySelectorAll('*')) { const cs = getComputedStyle(el); durs.push(parseFloat(cs.animationDuration) || 0, parseFloat(cs.transitionDuration) || 0); } return Math.max(...durs); });
  log('prefers-reduced-motion: animações/transições ≤ 10ms', d <= 0.01, `max=${d}s`);
  await ctx.close();
}

// 8) Fluxo real: copiar (gesto real), colar retorno, avanço, D-NEW numerado, Enter copia próximo, clipboard preservado
{
  const { ctx, page } = await mk(400, 900);
  await page.goto(BASE + '/?project=audit'); const copy = await page.getByRole('button', { name: /^Copiar pacote/ }); await copy.waitFor();
  await page.evaluate(() => navigator.clipboard.writeText('SENTINELA-ANTES'));
  await page.waitForTimeout(300);
  const stillSentinel = await page.evaluate(() => navigator.clipboard.readText());
  log('abrir o Workspace não sobrescreve o clipboard', stillSentinel === 'SENTINELA-ANTES', stillSentinel);
  await copy.click();
  await page.waitForTimeout(300);
  const clip1 = await page.evaluate(() => navigator.clipboard.readText());
  log('clique real em "Copiar pacote" grava o pacote da etapa Prévia no clipboard', clip1.includes('# Etapa: Prévia') && clip1.includes('T-001'), clip1.slice(0, 40).replace(/\n/g, ' '));
  const handoff = `<!-- HANDOFF:START -->\n---\nproject: audit\ntask: T-001\nstage: previa\nfrom: gemini\npipeline_version: 1\n---\n# HANDOFF: prévia\n\n## Objetivo\nTeste real.\n\n## Proposta\nUsar X.\n\n## Dúvidas\nNenhuma.\n\n## Decisões Travadas\n- D-NEW: Auditoria usa Playwright real\n<!-- HANDOFF:END -->`;
  await page.evaluate((t) => navigator.clipboard.writeText(t), handoff); // simula "copiei a resposta no chat"
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Control+v');
  await page.waitForFunction(() => /Análise/.test(document.body.innerText) && !/Validando handoff/.test(document.body.innerText), null, { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(500);
  const st = await (await fetch(BASE + '/api/projects/audit/workspace')).json();
  const dec = await (await fetch(BASE + '/api/projects/audit/decisions')).json();
  const last = dec.decisions.at(-1);
  log('paste real (Ctrl+V) de envelope válido avança a etapa para "analise"', st.stage?.id === 'analise', `etapa=${st.stage?.id}`);
  log('D-NEW numerado pelo backend (D-NNN, não "D-NEW")', /^D-\d{3}$/.test(last?.id) && /Playwright/.test(last?.text), `${last?.id}: ${last?.text}`);
  const clip2 = await page.evaluate(() => navigator.clipboard.readText());
  log('após o paste/avanço o clipboard continua com o retorno colado (D-025/D-028)', clip2.replace(/\r\n/g, '\n') === handoff, clip2.slice(0, 30).replace(/\n/g, ' '));
  const ctaFocused = await page.evaluate(() => /^Copiar pacote/.test(document.activeElement?.textContent?.trim() ?? ''));
  log('foco vai ao CTA "Copiar pacote" da próxima etapa', ctaFocused);
  await page.keyboard.press('Enter'); await page.waitForTimeout(400);
  const clip3 = await page.evaluate(() => navigator.clipboard.readText());
  log('Enter copia o pacote da próxima etapa (Análise) sem clique adicional', /# Etapa: Análise/.test(clip3), clip3.slice(0, 40).replace(/\n/g, ' '));

  // Paste inválido e duplicado
  const bad = handoff.replace('stage: previa', 'stage: uiux');
  await page.evaluate((t) => navigator.clipboard.writeText(t), bad);
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Control+v'); await page.waitForTimeout(800);
  const err = await page.evaluate(() => document.body.innerText);
  const st2 = await (await fetch(BASE + '/api/projects/audit/workspace')).json();
  log('envelope com etapa errada é rejeitado com erro visível e sem avanço', st2.stage?.id === 'analise' && /etapa|stage|esperad/i.test(err), `etapa=${st2.stage?.id}`);
  await ctx.close();
}

await browser.close();
const f = out.filter((x) => !x.ok).length;
console.log(`\n${out.length - f}/${out.length} verificações passaram`);
process.exit(f ? 1 : 0);
