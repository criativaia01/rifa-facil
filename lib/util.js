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
  res.end(JSON.stringify(data));
}

export async function readBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') {
      try { return JSON.parse(req.body); } catch { return {}; }
    }
    if (Buffer.isBuffer(req.body)) {
      try { return JSON.parse(req.body.toString('utf8')); } catch { return {}; }
    }
    return req.body;
  }
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw) return {};
  try { return JSON.parse(raw); } catch { return {}; }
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
  const n = String(name || '').trim();
  if (!n) return 'Anônimo';
  return n.length > 12 ? n.slice(0, 12) + '…' : n;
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
