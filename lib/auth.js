// Login do dono do site.
// A senha pode ser trocada pelo painel (fica guardada criptografada no banco).
// Enquanto ninguém trocar, vale a variável ADMIN_PASSWORD da hospedagem.
import crypto from 'node:crypto';
import db from './db.js';
import { fail } from './util.js';
import RESET from './reset-code.js';

const DAYS = 7;
const MAX_FAILS = 10;
const LOCK_MINUTES = 15;

async function getAuth() {
  const rows = await db.select('settings', { where: { key: 'admin_auth' } });
  return (rows[0] && rows[0].value) || {};
}

async function saveAuth(value) {
  const exists = await db.select('settings', { where: { key: 'admin_auth' } });
  if (exists.length) await db.update('settings', { key: 'admin_auth' }, { value });
  else await db.insert('settings', { key: 'admin_auth', value });
}

function envPassword() {
  return process.env.ADMIN_PASSWORD || (process.env.VERCEL ? '' : 'admin123');
}

const scrypt = (pass, salt) => crypto.scryptSync(String(pass), salt, 32).toString('hex');
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const sameText = (a, b) => {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

// A chave das sessões muda quando a senha muda: trocar a senha desconecta todo mundo.
function secretFor(auth) {
  const base = auth.hash || envPassword();
  if (!base) fail(500, 'Defina a variável ADMIN_PASSWORD na hospedagem.');
  return process.env.SESSION_SECRET
    ? sha(process.env.SESSION_SECRET + (auth.hash || ''))
    : sha('rifa:' + base);
}

function checkPassword(auth, pass) {
  if (auth.hash && auth.salt) return sameText(scrypt(pass, auth.salt), auth.hash);
  const env = envPassword();
  if (!env) fail(500, 'Defina a variável ADMIN_PASSWORD na hospedagem.');
  return sameText(pass, env);
}

function issue(auth) {
  const payload = Buffer.from(JSON.stringify({ exp: Date.now() + DAYS * 864e5 })).toString('base64url');
  const sig = crypto.createHmac('sha256', secretFor(auth)).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

async function guard(auth) {
  if (auth.locked_until && new Date(auth.locked_until) > new Date()) {
    fail(429, `Muitas tentativas erradas. Tente de novo em ${LOCK_MINUTES} minutos.`);
  }
}

async function registerFail(auth) {
  const fails = (auth.fails || 0) + 1;
  const next = { ...auth, fails };
  if (fails >= MAX_FAILS) {
    next.fails = 0;
    next.locked_until = new Date(Date.now() + LOCK_MINUTES * 60000).toISOString();
  }
  await saveAuth(next);
}

function validNew(pass) {
  const p = String(pass || '');
  if (p.length < 8) fail(400, 'A senha nova precisa ter pelo menos 8 caracteres.');
  if (p.length > 100) fail(400, 'Senha muito longa.');
  return p;
}

async function setPassword(auth, pass, extra = {}) {
  const salt = crypto.randomBytes(16).toString('hex');
  const next = { ...auth, ...extra, salt, hash: scrypt(pass, salt), fails: 0, locked_until: null, updated_at: new Date().toISOString() };
  await saveAuth(next);
  return next;
}

export async function login(pass) {
  const auth = await getAuth();
  await guard(auth);
  if (!checkPassword(auth, pass)) {
    await registerFail(auth);
    fail(401, 'Senha incorreta.');
  }
  if (auth.fails) await saveAuth({ ...auth, fails: 0 });
  return issue(auth);
}

export async function requireAdmin(req) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : '';
  const [payload, sig] = token.split('.');
  if (!payload || !sig) fail(401, 'Faça login.');
  const auth = await getAuth();
  const expected = crypto.createHmac('sha256', secretFor(auth)).update(payload).digest('base64url');
  if (!sameText(sig, expected)) fail(401, 'Sessão inválida. Faça login de novo.');
  const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
  if (!data.exp || data.exp < Date.now()) fail(401, 'Sessão expirada. Faça login de novo.');
}

// Trocar a senha estando logado (pede a senha atual).
export async function changePassword(current, next) {
  const auth = await getAuth();
  await guard(auth);
  if (!checkPassword(auth, current)) {
    await registerFail(auth);
    fail(400, 'A senha atual está errada.');
  }
  const saved = await setPassword(auth, validNew(next));
  return issue(saved);
}

// "Esqueci a senha": usa um código de recuperação de uso único,
// gerado por quem instalou o site (veja scripts/codigo-recuperacao.mjs).
export async function resetWithCode(code, next) {
  const auth = await getAuth();
  await guard(auth);
  const clean = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const reset = process.env.RESET_CODE_HASH
    ? { hash: process.env.RESET_CODE_HASH, expires: process.env.RESET_CODE_EXPIRES }
    : RESET;
  const valid = reset && reset.hash && reset.expires && new Date(reset.expires) > new Date();
  if (!valid) fail(400, 'Não há código de recuperação ativo. Peça um novo a quem instalou o site.');
  if (auth.used_reset === reset.hash) fail(400, 'Este código já foi usado. Peça um novo.');
  if (!clean || !sameText(sha('reset:' + clean), reset.hash)) {
    await registerFail(auth);
    fail(401, 'Código de recuperação incorreto.');
  }
  const saved = await setPassword(auth, validNew(next), { used_reset: reset.hash });
  return issue(saved);
}
