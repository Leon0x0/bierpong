import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, extname } from 'node:path';

const root = dirname(fileURLToPath(import.meta.url));
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml' };
const port = Number(process.env.PORT) || 4173;

createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  const files = { '/': 'index.html', '/index.html': 'index.html', '/styles.css': 'styles.css', '/app.js': 'app.js', '/cloud.js': 'cloud.js', '/config.js': 'config.js', '/vendor/qrcode.min.js': 'vendor/qrcode.min.js' };
  const file = files[path];
  if (!file) { res.writeHead(404); res.end('Nicht gefunden'); return; }
  try {
    const body = await readFile(join(root, file));
    res.writeHead(200, { 'Content-Type': `${types[extname(file)]}; charset=utf-8`, 'Cache-Control': 'no-store' });
    res.end(body);
  } catch {
    res.writeHead(500); res.end('Datei konnte nicht geladen werden');
  }
}).listen(port, '127.0.0.1', () => {
  console.log(`Bierpong-Turnier: http://localhost:${port}`);
});
