/**
 * Local preview without Cloudflare: loads the seed files into an in-memory SQLite database and serves
 * the Worker with Node's HTTP server. Run: npm run seed:build && npm run serve:node
 */
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { createD1 } from './d1shim';
import { handle } from '../src/index';

const { d1, raw } = createD1();
for (const f of ['seed/themes.sql', 'seed/sample.sql', 'seed/rollup.sql']) raw.exec(readFileSync(f, 'utf8'));
const env = { DB: d1 };
const port = Number(process.env.PORT ?? 8788);
createServer(async (req, res) => {
  const r = await handle(new Request(`http://localhost:${port}${req.url}`, { method: req.method }), env);
  res.writeHead(r.status, Object.fromEntries(r.headers));
  res.end(Buffer.from(await r.arrayBuffer()));
}).listen(port, () => console.log(`http://localhost:${port}`));
