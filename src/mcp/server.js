import { findProjectRoot } from '../core/project.js';
import { TOOLS, callTool, InvalidParams } from './tools.js';

const PROTOCOL = '2025-06-18';
const rpcError = (id, code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });

/**
 * Servidor MCP mínimo (D-145): JSON-RPC 2.0, uma mensagem por linha em stdio.
 * stdout é exclusivo do protocolo; logs vão para stderr. Projeto resolvido só pelo cwd na inicialização (D-147).
 * Retorna a resposta (objeto) ou null quando não há o que responder (notificações).
 */
export function createServer({ cwd = process.cwd(), version = '0.0.0', log = () => {} } = {}) {
  const root = findProjectRoot(cwd);

  async function handle(msg) {
    if (!msg || typeof msg !== 'object' || Array.isArray(msg) || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
      return rpcError(msg && typeof msg === 'object' ? msg.id : null, -32600, 'Requisição inválida.');
    }
    const isNotification = !('id' in msg);
    const ok = (result) => (isNotification ? null : { jsonrpc: '2.0', id: msg.id, result });
    const fail = (code, m) => (isNotification ? null : rpcError(msg.id, code, m));
    try {
      switch (msg.method) {
        case 'initialize':
          return ok({
            protocolVersion: typeof msg.params?.protocolVersion === 'string' ? msg.params.protocolVersion : PROTOCOL,
            capabilities: { tools: {} },
            serverInfo: { name: 'aihub', version },
          });
        case 'ping':
          return ok({});
        case 'tools/list':
          return ok({ tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
        case 'tools/call': {
          const p = msg.params;
          if (!p || typeof p !== 'object' || typeof p.name !== 'string') throw new InvalidParams('params.name é obrigatório.');
          return ok(await callTool(root, p.name, p.arguments));
        }
        default:
          if (isNotification) return null; // notifications/initialized etc.
          return fail(-32601, `Método não suportado: ${msg.method}`);
      }
    } catch (e) {
      if (e instanceof InvalidParams) return fail(-32602, e.message);
      log(`erro interno: ${e?.stack ?? e}`);
      return fail(-32603, 'Erro interno.');
    }
  }

  async function handleLine(line) {
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      return rpcError(null, -32700, 'JSON inválido.');
    }
    if (Array.isArray(msg)) return rpcError(null, -32600, 'Lotes não são suportados.');
    return handle(msg);
  }

  return { root, handle, handleLine };
}

/** Liga o servidor a stdin/stdout; resolve quando stdin fecha e as respostas pendentes foram escritas. */
export async function serveStdio({ cwd, version, input = process.stdin, output = process.stdout, errOut = process.stderr } = {}) {
  const server = createServer({ cwd, version, log: (s) => errOut.write(`[aihub-mcp] ${s}\n`) });
  let chain = Promise.resolve();
  let buf = '';
  const enqueue = (line) => {
    if (!line.trim()) return;
    chain = chain.then(async () => {
      const res = await server.handleLine(line);
      if (res) output.write(JSON.stringify(res) + '\n');
    });
  };
  input.setEncoding('utf8');
  await new Promise((resolve) => {
    input.on('data', (chunk) => {
      buf += chunk;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) { enqueue(buf.slice(0, i)); buf = buf.slice(i + 1); }
    });
    input.on('end', () => { enqueue(buf); buf = ''; resolve(); });
  });
  await chain;
}
