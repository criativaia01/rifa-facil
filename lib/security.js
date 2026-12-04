// Proteções contra robôs e ataques: campo isca, tempo mínimo de preenchimento,
// rotas armadilha, registro de eventos e bloqueio temporário por IP.
//
// Por que não bloquear compras pelo IP: no Brasil as operadoras de celular colocam
// muita gente atrás do mesmo IP (CGNAT). O bloqueio vale só para o login do painel e
// para o resgate de números grátis; a compra fica protegida pelo campo isca e pelo token.
import crypto from 'node:crypto';
import db from './db.js';
import { fail } from './util.js';

export const BLOCK_HOURS = 24;
export const FORM_MIN_MS = 2500;             // menos que isso entre abrir e enviar = robô
const FORM_MAX_AGE_MS = 24 * 3600 * 1000;    // token vale 24 h
const LOGIN_MAX_FAILS = 10;                  // por IP, a cada 15 minutos
const LOGIN_WINDOW_MIN = 15;
const BLOCKED_LOGIN_MAX_FAILS = 3;           // IP bloqueado: 3 tentativas por dia
const LOOKUP_MAX = 20;                       // consultas de "Meus títulos" por IP
const LOOKUP_WINDOW_MIN = 10;
const KEEP_DAYS = 180;                       // Marco Civil (art. 15): 6 meses de registros de acesso
const KEEP_LOOKUP_DAYS = 1;                  // consultas só servem para o limite

export const FORMS = ['order', 'free', 'lookup', 'login'];
export const HONEYPOT_FIELD = '_hp';
export const TOKEN_FIELD = '_ft';

// Rotas que nenhum visitante de verdade acessa. Quem cai aqui é robô procurando falhas.
export const TRAPS = {
  'wp-admin': 'WordPress (wp-admin)',
  'wp-login': 'WordPress (wp-login.php)',
  xmlrpc: 'WordPress (xmlrpc.php)',
  env: 'Arquivo .env',
  git: 'Pasta .git',
  phpmyadmin: 'phpMyAdmin',
  'admin-php': 'admin.php / administrator',
  config: 'config.php / backup',
  aws: 'Credenciais AWS',
  'server-status': 'server-status',
  'painel-antigo': 'Caminho proibido do robots.txt',
};

export const EVENT_LABELS = {
  trap: 'Rota armadilha',
  honeypot: 'Campo isca preenchido',
  too_fast: 'Formulário enviado rápido demais',
  bad_token: 'Envio sem token válido',
  canary: 'Usou senha isca do .env falso',
  login_fail: 'Senha errada no painel',
  login_blocked: 'Login recusado (limite)',
  lookup_limit: 'Limite de consultas em Meus títulos',
  unblock: 'Desbloqueado pelo dono',
};

// ------------------------------------------------------------------ IP
export function clientIp(req) {
  const h = (req && req.headers) || {};
  const raw = h['x-real-ip'] || String(h['x-forwarded-for'] || '').split(',')[0] || (req && req.socket && req.socket.remoteAddress) || '';
  return String(raw).trim().replace(/^::ffff:/, '').slice(0, 64) || 'desconhecido';
}

const userAgent = (req) => String((req && req.headers && req.headers['user-agent']) || '').slice(0, 200);

// ------------------------------------------------------------------ Segredo
// Gerado uma vez e guardado no banco, para valer igual em todas as instâncias da Vercel.
let secretCache = null;
async function secret() {
  if (secretCache) return secretCache;
  const read = async () => {
    const rows = await db.select('settings', { where: { key: 'security' } });
    return rows[0] && rows[0].value && rows[0].value.secret;
  };
  let value = await read();
  if (!value) {
    value = crypto.randomBytes(32).toString('hex');
    try {
      await db.insert('settings', { key: 'security', value: { secret: value } });
    } catch {
      value = await read(); // outra instância criou ao mesmo tempo
    }
  }
  if (!value) fail(500, 'Não consegui preparar a proteção do site.');
  secretCache = value;
  return value;
}

const hmac = (key, text) => crypto.createHmac('sha256', key).update(text).digest('base64url');
const same = (a, b) => {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

// Senha isca que aparece no .env falso. Se alguém tentar entrar com ela, é ataque comprovado.
export async function canaryPassword() {
  return 'Rf' + hmac(await secret(), 'canary-password').replace(/[-_]/g, '').slice(0, 14);
}

// ------------------------------------------------------------------ Token do formulário
export async function issueFormToken(form, now = Date.now()) {
  if (!FORMS.includes(form)) fail(400, 'Formulário desconhecido.');
  const payload = `${form}.${now}`;
  return `${payload}.${hmac(await secret(), payload)}`;
}

function parseToken(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3 || !/^\d{10,16}$/.test(parts[1])) return null;
  return { form: parts[0], ts: Number(parts[1]), sig: parts[2] };
}

// ------------------------------------------------------------------ Eventos
async function cleanup() {
  const now = Date.now();
  await db.remove('security_events', { created_at: { lt: new Date(now - KEEP_DAYS * 864e5).toISOString() } }).catch(() => {});
  await db.remove('security_events', { kind: 'lookup', created_at: { lt: new Date(now - KEEP_LOOKUP_DAYS * 864e5).toISOString() } }).catch(() => {});
}

export async function logEvent(req, kind, { detail = '', block = false, ip } = {}) {
  const row = {
    kind,
    ip: ip || clientIp(req),
    path: String((req && req.url) || '').split('?')[0].slice(0, 200),
    detail: String(detail || '').slice(0, 300),
    user_agent: userAgent(req),
    blocked_until: block ? new Date(Date.now() + BLOCK_HOURS * 3600e3).toISOString() : null,
  };
  try {
    await db.insert('security_events', row);
    if (Math.random() < 0.02) await cleanup();
  } catch (error) {
    // Registrar nunca pode derrubar o site (ex.: tabela ainda não criada no Supabase).
    console.error('security_events:', error.message);
  }
  return row;
}

async function countEvents(where) {
  try { return await db.count('security_events', where); } catch { return 0; }
}

const since = (minutes) => new Date(Date.now() - minutes * 60000).toISOString();

export async function isBlocked(ip) {
  return (await countEvents({ ip, blocked_until: { gt: new Date().toISOString() } })) > 0;
}

// ------------------------------------------------------------------ Verificação dos formulários
// Retorna true quando é robô pego no campo isca: a rota deve fingir que deu certo.
export async function checkForm(req, body, form, { requireToken = true } = {}) {
  const hp = body && body[HONEYPOT_FIELD];
  if (hp !== undefined && hp !== null && String(hp).trim() !== '') {
    await logEvent(req, 'honeypot', { detail: `Formulário: ${form}`, block: true });
    return true;
  }
  if (!requireToken) return false;
  const t = parseToken(body && body[TOKEN_FIELD]);
  const key = await secret();
  if (!t || t.form !== form || !same(t.sig, hmac(key, `${t.form}.${t.ts}`))) {
    await logEvent(req, 'bad_token', { detail: `Formulário: ${form}` });
    fail(400, 'Atualize a página e tente de novo.');
  }
  const age = Date.now() - t.ts;
  if (age > FORM_MAX_AGE_MS || age < -60000) fail(400, 'A página ficou aberta por muito tempo. Atualize e tente de novo.');
  if (age < FORM_MIN_MS) {
    await logEvent(req, 'too_fast', { detail: `Formulário: ${form} (${age} ms)` });
    fail(429, 'Foi rápido demais! Confira seus dados e toque de novo.');
  }
  return false;
}

// ------------------------------------------------------------------ Login do painel (limite por IP)
export async function guardLogin(req) {
  const ip = clientIp(req);
  const blocked = await isBlocked(ip);
  const fails = blocked
    ? await countEvents({ ip, kind: 'login_fail', created_at: { gt: since(BLOCK_HOURS * 60) } })
    : await countEvents({ ip, kind: 'login_fail', created_at: { gt: since(LOGIN_WINDOW_MIN) } });
  if (fails >= (blocked ? BLOCKED_LOGIN_MAX_FAILS : LOGIN_MAX_FAILS)) {
    await logEvent(req, 'login_blocked', { ip });
    fail(429, `Muitas tentativas erradas. Tente de novo em ${blocked ? `${BLOCK_HOURS} horas` : `${LOGIN_WINDOW_MIN} minutos`}.`);
  }
}

export async function loginFailed(req, detail = '') {
  await logEvent(req, 'login_fail', { detail });
}

// Senha isca: registra, bloqueia e responde igual a uma senha errada.
export async function checkCanary(req, password) {
  if (password && same(String(password), await canaryPassword())) {
    await logEvent(req, 'canary', { block: true });
    return true;
  }
  return false;
}

// ------------------------------------------------------------------ Meus títulos (limite por IP)
export async function guardLookup(req) {
  const ip = clientIp(req);
  const n = await countEvents({ ip, kind: 'lookup', created_at: { gt: since(LOOKUP_WINDOW_MIN) } });
  if (n >= LOOKUP_MAX) {
    if (n === LOOKUP_MAX) await logEvent(req, 'lookup_limit', { ip });
    await logEvent(req, 'lookup', { ip });
    fail(429, `Muitas consultas seguidas. Aguarde ${LOOKUP_WINDOW_MIN} minutos e tente de novo.`);
  }
  await logEvent(req, 'lookup', { ip });
}

// ------------------------------------------------------------------ Rotas armadilha
function fakeEnv(password) {
  return [
    '# production',
    'NODE_ENV=production',
    'DATABASE_URL=postgres://rifa_admin:' + password + '@db.internal:5432/rifa',
    'ADMIN_PASSWORD=' + password,
    'MP_ACCESS_TOKEN=APP_USR-' + password.slice(2, 10).toLowerCase() + '-000000-honeypot',
    'SESSION_SECRET=' + password.split('').reverse().join(''),
    '',
  ].join('\n');
}

export async function handleTrap(req, res, name) {
  const label = TRAPS[name] || name;
  await logEvent(req, 'trap', { detail: label, block: true });
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  if (name === 'env') {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.end(fakeEnv(await canaryPassword()));
  }
  res.statusCode = 404;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  return res.end('<!doctype html><title>404 Not Found</title><h1>Not Found</h1><p>The requested URL was not found on this server.</p>');
}

// ------------------------------------------------------------------ Painel
export async function overview() {
  const now = new Date().toISOString();
  let rows = [];
  try {
    rows = await db.select('security_events', { where: { kind: { neq: 'lookup' } }, order: 'created_at.desc', limit: 150 });
  } catch (error) {
    return { ready: false, error: error.message, blocked: [], events: [], counts: {} };
  }
  const blockedRows = await db.select('security_events', { where: { blocked_until: { gt: now } }, order: 'blocked_until.desc', limit: 500 }).catch(() => []);
  const blocked = {};
  for (const r of blockedRows) {
    if (!blocked[r.ip]) blocked[r.ip] = { ip: r.ip, until: r.blocked_until, reason: EVENT_LABELS[r.kind] || r.kind, detail: r.detail };
  }
  const day = since(24 * 60);
  const counts = {};
  for (const r of rows) if (r.created_at > day) counts[r.kind] = (counts[r.kind] || 0) + 1;
  return {
    ready: true,
    blocked: Object.values(blocked),
    events: rows.map((r) => ({ ...r, label: EVENT_LABELS[r.kind] || r.kind })),
    counts,
    block_hours: BLOCK_HOURS,
  };
}

export async function unblock(req, ip) {
  const value = String(ip || '').slice(0, 64);
  if (!value) fail(400, 'Informe o IP.');
  const rows = await db.update('security_events', { ip: value, blocked_until: { gt: new Date().toISOString() } }, { blocked_until: null });
  await logEvent(req, 'unblock', { detail: `IP ${value}` });
  return { ok: true, released: rows.length };
}

// Só para os testes automáticos.
export const _test = { resetSecretCache: () => { secretCache = null; } };
