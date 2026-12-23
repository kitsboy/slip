#!/usr/bin/env node
/**
 * Optional local bridge for a network ESC/POS printer on port 9100.
 *
 *   node scripts/print-bridge.mjs --printer 192.168.1.50 --token a-long-secret
 *
 * POST http://127.0.0.1:8181/print with header `Authorization: Bearer <token>` and raw bytes body.
 * GET /health answers without the token. Binds to 127.0.0.1 by default; use --bind to change it.
 * No dependencies: Node net/http only. The bridge prints bytes; it never stores or interprets them.
 */
import http from 'node:http';
import net from 'node:net';

function arg(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log(
    [
      'Usage: node scripts/print-bridge.mjs --printer <host> --token <secret> [--port 8181] [--bind 127.0.0.1]',
      'POST /print with Authorization: Bearer <secret> and a raw ESC/POS body sends it to <host>:9100.',
      'GET /health returns {"ok":true,"printer":"<host>:9100"} without the token.',
    ].join('\n'),
  );
  process.exit(0);
}

const printer = arg('--printer') || '127.0.0.1';
const token = arg('--token') || '';
const port = Number(arg('--port') || '8181');
const bind = arg('--bind') || '127.0.0.1';
if (!token || token.length < 12) {
  console.error('Refusing to start: --token is required and must be at least 12 characters.');
  process.exit(2);
}

function sendToPrinter(bytes) {
  return new Promise((resolve, reject) => {
    const socket = net.connect(9100, printer);
    socket.setTimeout(5000, () => socket.destroy(new Error('printer timed out')));
    socket.on('error', reject);
    socket.on('connect', () => socket.write(bytes, () => socket.end()));
    socket.on('close', () => resolve());
  });
}

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, printer: `${printer}:9100` }));
    return;
  }
  if (req.method !== 'POST' || req.url !== '/print') {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('not found');
    return;
  }
  if (req.headers.authorization !== `Bearer ${token}`) {
    res.writeHead(401, { 'content-type': 'text/plain' });
    res.end('unauthorized');
    return;
  }
  const chunks = [];
  let size = 0;
  req.on('data', (chunk) => {
    size += chunk.length;
    if (size > 1_000_000) {
      req.destroy();
      return;
    }
    chunks.push(chunk);
  });
  req.on('end', async () => {
    try {
      await sendToPrinter(Buffer.concat(chunks));
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end('sent');
    } catch (e) {
      res.writeHead(502, { 'content-type': 'text/plain' });
      res.end(`printer error: ${e instanceof Error ? e.message : 'unknown'}`);
    }
  });
});

server.listen(port, bind, () => {
  console.log(`slip print bridge listening on http://${bind}:${port} → printer ${printer}:9100`);
});
