import { stopHub } from '../../core/hub-client.js';
import { run as open } from './open.js';

/** aihub restart = stop + open (D-038). Repassa as opções de `open`. */
export async function run(argv, ctx) {
  const r = await stopHub(ctx.env);
  if (r.status === 'stopped') ctx.out(`Hub anterior encerrado (PID ${r.pid}).`);
  return open(argv, ctx);
}
