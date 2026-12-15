import { run as open } from './open.js';

/** aihub serve: igual a `open`, sem abrir o navegador. */
export const run = (argv, ctx) => open(argv, ctx, { serveOnly: true });
