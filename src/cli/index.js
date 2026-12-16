import { AihubError } from '../core/fsutil.js';
import { notifyTerminal } from '../core/hub-client.js';

// Comandos ligados a um projeto avisam o Hub (se estiver rodando) onde o terminal está.
const NOTIFY = new Set(['pack', 'brief', 'ingest', 'task', 'stage', 'state', 'pipeline', 'contract', 'profiles', 'template']);

const COMMANDS = {
  init: () => import('./commands/init.js'),
  open: () => import('./commands/open.js'),
  serve: () => import('./commands/serve.js'),
  stop: () => import('./commands/stop.js'),
  restart: () => import('./commands/restart.js'),
  pack: () => import('./commands/pack.js'),
  brief: () => import('./commands/brief.js'),
  ingest: () => import('./commands/ingest.js'),
  task: () => import('./commands/task.js'),
  stage: () => import('./commands/stage.js'),
  state: () => import('./commands/state.js'),
  pipeline: () => import('./commands/pipeline.js'),
  contract: () => import('./commands/contract.js'),
  profiles: () => import('./commands/profiles.js'),
  projects: () => import('./commands/projects.js'),
  template: () => import('./commands/template.js'),
  settings: () => import('./commands/settings.js'),
  'install-commands': () => import('./commands/install-commands.js'),
  mcp: () => import('./commands/mcp.js'),
  'install-mcp': () => import('./commands/install-mcp.js'),
};

const HELP = `aihub — ponte local entre Gemini, ChatGPT, Claude Web e Claude Code

Uso: aihub <comando> [opções]

  init [pasta]            cria .ai-pipeline/ e registra o projeto  (--name --slug --preset --stack <web-ts|unity-csharp|node-backend|generico> --claude-md)
  open [--port n]         sobe o Hub em segundo plano e abre o navegador  (--no-browser --foreground)
  serve                   Hub em primeiro plano, sem navegador
  stop | restart          encerra / reinicia o Hub em segundo plano
  pack [--profile p]      monta o pacote da etapa atual e copia  (--no-copy --print --out arq --dropzone --open)
                          Raio-X: --xray (composição sem copiar/salvar), --exclude-file <arq> (repetível), --no-diff
  brief [parte]           briefing enxuto para o Claude Code (decisões relevantes + handoff/parte + checkpoints)  (--part <nome> --full-decisions --json)
  ingest [arq|-]          valida e grava um handoff; sem argumento, processa inbox/  (--dry-run)
  task new|list|switch|close|reopen
  projects list|remove <slug>|prune [--yes]   gerencia o registro global (nunca apaga arquivos do projeto)
  stage status|next|back|set <id>|start [--part <nome>]|checkpoint --part <nome> (--file <arq> | -)
  state show|refresh|compact|edit
  pipeline show|edit|save-preset <nome>
  profiles list|show <perfil>|edit|presets|apply-stack <preset> [--replace]
  settings show [--json]|path|edit   configurações globais (~/.ai-hub/settings.json)
  template list|vars|show <etapa>|edit <etapa>|reset <etapa>
  contract [--copy]       regenera CONTRACT.md
  install-commands        copia os slash commands para ~/.claude/commands  (--force --dir <pasta> --dry-run)
  mcp                     servidor MCP local em stdio (aihub_brief, aihub_stage_start, aihub_checkpoint, aihub_ingest)
  install-mcp [--copy]    imprime (ou copia) o comando \`claude mcp add\`; não grava configuração

Opções globais: --json  --cwd <pasta>
`;

/**
 * Entrada da CLI. `ctx` permite injetar cwd/env/streams em testes.
 * @returns {Promise<number>} código de saída
 */
export async function main(argv, ctx = {}) {
  const c = {
    cwd: ctx.cwd ?? process.cwd(),
    env: ctx.env ?? process.env,
    out: ctx.out ?? ((s) => void process.stdout.write(s + '\n')),
    err: ctx.err ?? ((s) => void process.stderr.write(s + '\n')),
    stdin: ctx.stdin ?? (() => readStdin()),
    isTTY: ctx.isTTY ?? Boolean(process.stdin.isTTY),
    confirm: ctx.confirm ?? askYesNo,
    openUrl: ctx.openUrl,
  };
  const [name, ...rest] = argv;
  if (!name || name === '-h' || name === '--help' || name === 'help') {
    c.out(HELP);
    return name ? 0 : 1;
  }
  const loader = COMMANDS[name];
  if (!loader) {
    c.err(`Comando desconhecido: ${name}\n\n${HELP}`);
    return 1;
  }
  try {
    const { run } = await loader();
    const code = await run(rest, c);
    if (NOTIFY.has(name)) await notifyTerminal(c.env, c.cwd);
    return typeof code === 'number' ? code : 0;
  } catch (e) {
    if (e instanceof AihubError) {
      c.err(`erro: ${e.message}`);
      return e.code === 'invalid_handoff' ? 2 : 1;
    }
    if (e?.code === 'ERR_PARSE_ARGS_UNKNOWN_OPTION' || e?.code === 'ERR_PARSE_ARGS_INVALID_OPTION_VALUE') {
      c.err(`erro: ${e.message}`);
      return 1;
    }
    throw e;
  }
}

async function askYesNo(question) {
  const rl = (await import('node:readline/promises')).createInterface({ input: process.stdin, output: process.stdout });
  const a = (await rl.question(question + ' [s/N] ')).trim().toLowerCase();
  rl.close();
  return a === 's' || a === 'y';
}

async function readStdin() {
  const chunks = [];
  for await (const ch of process.stdin) chunks.push(ch);
  return Buffer.concat(chunks).toString('utf8');
}
