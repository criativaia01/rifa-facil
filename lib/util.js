// Funções utilitárias compartilhadas pela API.
import crypto from 'node:crypto';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const fail = (status, message) => {
  throw new HttpError(status, message);
};

export function send(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.end(JSON.stringify(data));
}

export async function readBody(req, maxBytes = 6 * 1024 * 1024) {
  if (req.body !== undefined && req.body !== null) {
    const raw = typeof req.body === 'string' ? req.body : Buffer.isBuffer(req.body) ? req.body.toString('utf8') : null;
    if (raw !== null) {
      if (Buffer.byteLength(raw) > maxBytes) fail(413, 'Corpo da requisição muito grande.');
      if (!raw) return {};
      try { return JSON.parse(raw); } catch { fail(400, 'JSON inválido.'); }
    }
    if (Buffer.byteLength(JSON.stringify(req.body)) > maxBytes) fail(413, 'Corpo da requisição muito grande.');
    return req.body;
  }
  const declaredLength = Number(req.headers['content-length'] || 0);
  if (declaredLength > maxBytes) fail(413, 'Corpo da requisição muito grande.');
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > maxBytes) fail(413, 'Corpo da requisição muito grande.');
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw) return {};
  try { return JSON.parse(raw); } catch { fail(400, 'JSON inválido.'); }
}

// Mantém só os dígitos do telefone. Aceita com ou sem +55.
export function normalizePhone(phone) {
  let digits = String(phone || '').replace(/\D/g, '');
  if (digits.length === 13 && digits.startsWith('55')) digits = digits.slice(2);
  if (digits.length === 12 && digits.startsWith('55')) digits = digits.slice(2);
  return digits;
}

export function validPhone(phone) {
  return /^\d{10,11}$/.test(phone);
}

export function maskName(name) {
  // Público: primeiro nome + inicial do último sobrenome ("Maria Souza Lima" → "Maria L.").
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'Anônimo';
  const first = parts[0].length > 14 ? parts[0].slice(0, 14) + '…' : parts[0];
  return parts.length > 1 ? `${first} ${parts[parts.length - 1][0].toUpperCase()}.` : first;
}

export function maskPhone(phone) {
  const p = String(phone || '');
  if (p.length < 6) return '****';
  return `(${p.slice(0, 2)}) *****-${p.slice(-4)}`;
}

export function randomInt(max) {
  return crypto.randomInt(0, max);
}

export function uid() {
  return crypto.randomUUID();
}

export function slugify(text) {
  return String(text || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'campanha';
}

export function randomCode(len = 8) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < len; i++) s += chars[crypto.randomInt(0, chars.length)];
  return s;
}

export function money(n) {
  return Math.round(Number(n || 0) * 100) / 100;
}

export function padNumber(n, total) {
  const width = String(Math.max(total - 1, 0)).length;
  return String(n).padStart(width, '0');
}

export function nowIso() {
  return new Date().toISOString();
}

export function int(v, def = 0) {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : def;
}
