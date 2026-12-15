/**
 * Eventos para o dashboard (Server-Sent Events). Cada cliente assina um projeto;
 * eventos globais (slug "*") chegam a todos.
 */
export class SseHub {
  constructor() {
    this.clients = new Set();
    this.seq = 0;
    this.timer = setInterval(() => this.#ping(), 15000);
    this.timer.unref();
  }

  connect(req, res, slug) {
    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-store, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    });
    res.write('retry: 2000\n\n');
    const client = { res, slug };
    this.clients.add(client);
    const drop = () => {
      this.clients.delete(client);
      this.onDisconnect?.(slug);
    };
    req.on('close', drop);
    res.on('error', drop);
    this.send(client, 'hello', { project: slug, server_time: new Date().toISOString() });
    this.onConnect?.(slug);
    return client;
  }

  send(client, event, data) {
    client.res.write(`id: ${++this.seq}\nevent: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  }

  /** Envia a quem assina `slug` (e a quem assina "*"). */
  broadcast(slug, event, data) {
    for (const c of this.clients) if (slug === '*' || c.slug === slug || c.slug === '*') this.send(c, event, { project: slug, ...data });
  }

  /** Encerra as conexões de um projeto (D-110: projeto desregistrado). O EventSource do navegador não reconecta a um 404. */
  drop(slug) {
    for (const c of [...this.clients]) {
      if (c.slug !== slug) continue;
      this.clients.delete(c);
      c.res.end();
    }
    this.onDisconnect?.(slug);
  }

  count(slug) {
    return [...this.clients].filter((c) => c.slug === slug).length;
  }

  #ping() {
    for (const c of this.clients) c.res.write(': ping\n\n');
  }

  close() {
    clearInterval(this.timer);
    for (const c of this.clients) c.res.end();
    this.clients.clear();
  }
}
