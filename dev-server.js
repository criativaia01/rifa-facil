// Servidor para testar no computador: npm run dev  →  http://localhost:3000
// Usa SQLite local e Pix simulado quando não há credenciais de pagamento.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

// Carrega variáveis do arquivo .env, se existir.
if (fs.existsSync('.env')) {
  for (const line of fs.readFileSync('.env', 'utf8').split('\n')) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const { default: api } = await import('./lib/router.js');
const PUBLIC = path.join(process.cwd(), 'public');
const config = JSON.parse(fs.readFileSync('vercel.json', 'utf8'));
const rewrites = config.rewrites
  .filter((r) => !r.source.startsWith('/api'))
  .map((r) => ({
    re: new RegExp('^' + r.source.replace(/\./g, '\\.').replace(/:\w+\*/g, '.+').replace(/:\w+/g, '[^/]+') + '/?$'),
    dest: r.destination,
  }));

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname.startsWith('/api/') || url.pathname === '/api') return api(req, res);
  let p = decodeURIComponent(url.pathname);
  for (const r of rewrites) if (r.re.test(p)) { p = r.dest; break; }
  // Rotas que a Vercel manda para a API (ex.: armadilhas /wp-admin, /.env).
  if (p.startsWith('/api/')) { req.url = p; return api(req, res); }
  if (p.endsWith('/')) p += 'index.html';
  const file = path.join(PUBLIC, path.normalize(p));
  if (!file.startsWith(PUBLIC) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.statusCode = 404;
    return res.end('Página não encontrada');
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
  fs.createReadStream(file).pipe(res);
});

const port = process.env.PORT || 3000;
server.listen(port, () => {
  console.log(`\n  Rifa rodando em http://localhost:${port}`);
  console.log(`  Painel do dono: http://localhost:${port}/admin  (senha: ${process.env.ADMIN_PASSWORD ? 'a do .env' : 'admin123'})\n`);
});
