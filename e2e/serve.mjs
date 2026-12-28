import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
const page = readFileSync(new URL('../fixtures/chat.html', import.meta.url));
createServer((req, res) => {
  res.setHeader('content-type', 'text/html; charset=utf-8');
  res.end(page); // every path serves the fixture page
}).listen(Number(process.env.E2E_PORT ?? '4173'), '127.0.0.1');
