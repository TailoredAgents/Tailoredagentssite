import { fork } from 'node:child_process';
import { timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:https';
import { join } from 'node:path';
import { once } from 'node:events';

function same(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export default {
  id: 'ta-vision',
  name: 'Vision private employee runtime',
  register(api) {
    let server;
    const actors = new Map();
    function drop(id) {
      const actor = actors.get(id);
      if (!actor) return;
      actors.delete(id);
      clearTimeout(actor.timer);
      actor.child.kill();
    }
    function startActor(id) {
      const root = process.env.VISION_WORKER_ROOT;
      const child = fork(join(root, 'vision.mjs'), [], {
        cwd: root,
        windowsHide: true,
        execPath: process.execPath,
        execArgv: ['--permission', '--allow-fs-read=' + root, '--max-old-space-size=96'],
        env: { NODE_ENV: 'production' },
        stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      });
      const actor = { child, sequence: 0, busy: false, timer: setTimeout(() => drop(id), 180000) };
      actors.set(id, actor);
      const ended = () => {
        if (actors.get(id) === actor) drop(id);
      };
      child.once('error', ended).once('exit', ended);
      return actor;
    }

    api.registerService({
      id: 'ta-vision',
      async start() {
        const { binding, token, cert, key } = JSON.parse(
          Buffer.from(process.env.VISION_BOOTSTRAP, 'base64').toString(),
        );
        const serve = async (req, res) => {
          res.setHeader('Cache-Control', 'no-store');
          if (
            req.method !== 'POST' ||
            req.url !== '/v1/agent' ||
            !same(req.headers.authorization, 'Bearer ' + token) ||
            !same(req.headers['x-vision-binding'], binding)
          )
            return res.writeHead(403).end();
          let size = 0;
          const chunks = [];
          for await (const b of req) {
            size += b.length;
            if (size > 2000000) return res.writeHead(413).end();
            chunks.push(b);
          }
          const { op, id, sequence, payload } = JSON.parse(Buffer.concat(chunks).toString());
          if (!/^[a-f0-9-]{36}$/.test(id)) return res.writeHead(400).end();
          if (op === 'close') {
            drop(id);
            return res.end('{}');
          }
          let actor = actors.get(id);
          if (op === 'start') {
            if (actor || sequence !== 0 || actors.size >= 4) return res.writeHead(409).end();
            actor = startActor(id);
          } else if (op !== 'step' || !actor || actor.busy || actor.sequence !== sequence)
            return res.writeHead(409).end();
          actor.busy = true;
          const child = actor.child;
          const signal = AbortSignal.timeout(12000);
          const next = once(child, 'message', { signal });
          const fail = () => drop(id);
          res.once('close', fail);
          try {
            child.send(payload);
            const [event] = await next;
            if (actors.get(id) !== actor) throw Error('retired_session');
            actor.sequence++;
            actor.busy = false;
            res.off('close', fail);
            if (['answer', 'repeat', 'failed'].includes(event.kind)) drop(id);
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ id, sequence, event }));
          } catch {
            drop(id);
            res.writeHead(503).end();
          }
        };
        server = createServer(
          { cert, key, minVersion: 'TLSv1.3', requestTimeout: 18000, headersTimeout: 8000 },
          (req, res) => {
            serve(req, res).catch(() => res.writeHead(400).end());
          },
        );
        server.listen(Number(process.env.VISION_PORT), process.env.VISION_INTERFACE);
        await once(server, 'listening');
        console.log('VISION_GATEWAY_ACCEPTING');
      },
      async stop() {
        if (!server) return;
        const closed = once(server, 'close');
        server.close();
        for (const id of actors.keys()) drop(id);
        server.closeAllConnections();
        await closed;
      },
    });
  },
};
