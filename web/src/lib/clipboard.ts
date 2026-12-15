/** Cópia legada (execCommand) — último recurso quando a Clipboard API é negada ou indisponível. */
function legacyCopy(text: string): boolean {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  const prev = document.activeElement as HTMLElement | null;
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  ta.remove();
  prev?.focus?.();
  return ok;
}

/**
 * Escreve texto puro no clipboard. DEVE ser chamada de dentro de um handler de gesto do usuário
 * (clique/Enter), sem nenhum await antes (D-028). Só retorna true após a operação resolver.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* negada: tenta o fallback */
  }
  return legacyCopy(text);
}
