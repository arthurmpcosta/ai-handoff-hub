import { parse, baseDir } from '../args.js';
import { serveStdio } from '../../mcp/server.js';
import { buildVersion } from '../../core/version.js';

/** aihub mcp: servidor MCP em stdio (D-145). stdout só carrega o protocolo. */
export async function run(argv, ctx) {
  const { values } = parse(argv, {});
  await serveStdio({ cwd: baseDir(ctx, values), version: buildVersion() });
  return 0;
}
