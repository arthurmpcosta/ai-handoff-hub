// Helpers puros da extensão (porta, URL, mensagens). Sem chrome.*.
export const DEFAULT_PORT = 4317;

export function parsePort(v) {
  const s = String(v ?? '').trim();
  if (!/^\d{1,5}$/.test(s)) return null;
  const n = Number(s);
  return n >= 1024 && n <= 65535 ? n : null;
}

/** Só loopback IPv4 numérico, porta validada (D-193). */
export const baseUrl = (port) => `http://127.0.0.1:${port}`;

const MESSAGES = {
  web_integration_disabled: 'A integração web está desligada no Hub. Habilite em Configurações › Web e tente de novo.',
  unknown_project: 'O Hub não conhece este projeto. Abra-o no Hub primeiro.',
  project_missing: 'A pasta do projeto não está disponível.',
  no_envelope: 'Nenhum envelope HANDOFF completo encontrado na página.',
  wrong_stage: 'A etapa do handoff não é a atual do projeto.',
  stale: 'A tarefa ou a etapa mudou. Atualize o Hub e tente de novo.',
  bad_origin: 'O Hub recusou a origem da requisição.',
  too_large: 'O envelope é grande demais para o Hub.',
  inbox_too_large: 'O envelope é grande demais para o Hub.',
  locked: 'O Hub está ocupado (lock). Tente novamente em instantes.',
};

/** Mensagem legível a partir de {status, json} ou de um erro de rede. */
export function describeFailure({ status, json, networkError } = {}) {
  if (networkError) return 'Não foi possível falar com o Hub em 127.0.0.1. Ele está rodando (aihub open) e a porta nas opções está certa?';
  const code = json?.error?.code ?? json?.errors?.[0]?.code;
  if (code && MESSAGES[code]) return MESSAGES[code];
  const msg = json?.error?.message ?? json?.errors?.[0]?.message;
  return msg ? `${msg}` : `O Hub respondeu HTTP ${status}.`;
}
