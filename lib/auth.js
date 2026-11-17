// Login do dono do site (senha definida na variável ADMIN_PASSWORD).
import crypto from 'node:crypto';
import { fail } from './util.js';

const DAYS = 7;

function password() {
  const p = process.env.ADMIN_PASSWORD || (process.env.VERCEL ? '' : 'admin123');
  if (!p) fail(500, 'Defina a variável ADMIN_PASSWORD na hospedagem.');
  return p;
}

function secret() {
  return process.env.SESSION_SECRET || crypto.createHash('sha256').update('rifa:' + password()).digest('hex');
}

function sign(payload) {
  return crypto.createHmac('sha256', secret()).update(payload).digest('base64url');
}

export function login(pass) {
  const a = Buffer.from(String(pass || ''));
  const b = Buffer.from(password());
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) fail(401, 'Senha incorreta.');
  const payload = Buffer.from(JSON.stringify({ exp: Date.now() + DAYS * 864e5 })).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

export function requireAdmin(req) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : '';
  const [payload, sig] = token.split('.');
  if (!payload || !sig) fail(401, 'Faça login.');
  const expected = sign(payload);
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
    fail(401, 'Sessão inválida. Faça login de novo.');
  }
  const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
  if (!data.exp || data.exp < Date.now()) fail(401, 'Sessão expirada. Faça login de novo.');
}
