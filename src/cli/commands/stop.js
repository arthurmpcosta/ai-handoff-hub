import { parse, printJson } from '../args.js';
import { stopHub } from '../../core/hub-client.js';

/** aihub stop: encerra o Hub registrado em ~/.ai-hub/server.json, com identidade confirmada (D-034/D-037). */
export async function run(argv, ctx) {
  const { values } = parse(argv);
  const r = await stopHub(ctx.env);
  if (values.json) return printJson(ctx, r);
  if (r.status === 'not_running') ctx.out('O Hub não está rodando.');
  else if (r.status === 'orphan_cleaned') ctx.out(`Nenhum Hub ativo (${r.reason}); registro órfão removido.`);
  else ctx.out(`Hub encerrado (PID ${r.pid}${r.via === 'kill' ? ', após timeout do encerramento limpo' : ''}).`);
  return 0;
}
