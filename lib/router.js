// Todas as rotas da API em um só lugar (uma única função na Vercel).
import db, { isMemory, isSqlite } from './db.js';
import * as S from './services.js';
import * as mp from './mercadopago.js';
import { login, requireAdmin, changePassword, resetWithCode } from './auth.js';
import { uploadImage } from './storage.js';
import * as sec from './security.js';
import crypto from 'node:crypto';
import { brCode, normalizeKey, orderCode } from './pix.js';
import { qrSvg } from './qrcode.js';
import {
  HttpError, send, readBody, fail, normalizePhone, validPhone, slugify, randomCode,
  money, int, padNumber, nowIso, maskName,
} from './util.js';

const routes = [];
const route = (method, pattern, handler) => {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '/?$');
  routes.push({ method, re, keys, handler });
};

function baseUrl(req) {
  if (process.env.SITE_URL) return process.env.SITE_URL.replace(/\/+$/, '');
  const proto = req.headers['x-forwarded-proto'] || 'http';
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  return `${proto}://${host}`;
}

function phoneOrFail(p) {
  const phone = normalizePhone(p);
  if (!validPhone(phone)) fail(400, 'Telefone inválido. Use DDD + número.');
  return phone;
}

// Resposta já enviada pela própria rota (ex.: rotas armadilha, que não respondem JSON).
const RAW = Symbol('raw');

// ================================================================ PÚBLICO
// Token dos formulários: marca a hora em que a página abriu (veja lib/security.js).
route('GET', '/form-token', async ({ query }) => ({ token: await sec.issueFormToken(String(query.f || '')) }));

// Rotas armadilha (vercel.json manda /wp-admin, /.env etc. para cá).
for (const method of ['GET', 'POST']) {
  route(method, '/hp/:name', async ({ req, res, params }) => {
    await sec.handleTrap(req, res, params.name);
    return RAW;
  });
}

route('GET', '/settings', async () => S.getSettings());

route('GET', '/campaigns', async () => {
  const rows = await db.select('campaigns', {
    where: { status: { in: ['active', 'paused', 'finished'] } },
    order: 'featured.desc,sort.asc,created_at.desc',
    limit: 100,
  });
  return Promise.all(rows.map((c) => S.campaignPublic(c, { full: false })));
});

route('GET', '/campaigns/:slug', async ({ params }) => {
  const c = await S.getCampaign(decodeURIComponent(params.slug));
  if (c.status === 'draft') fail(404, 'Campanha não encontrada.');
  await S.expirePending(c.id);
  return S.campaignPublic(c);
});

route('POST', '/orders', async ({ body, req }) => {
  if (await sec.checkForm(req, body, 'order')) return { id: crypto.randomUUID() };
  const phone = phoneOrFail(body.phone);
  const id = await S.createOrder({
    campaignId: String(body.campaign_id || ''),
    quantity: body.quantity,
    name: body.name,
    phone,
    email: body.email,
    baseUrl: baseUrl(req),
    acceptTerms: body.accept_terms === true,
    ip: sec.clientIp(req),
  });
  return { id };
});

route('GET', '/orders/:id', async ({ params }) => S.getOrderPublic(params.id));

route('POST', '/my-tickets', async ({ body, req }) => {
  if (await sec.checkForm(req, body, 'lookup', { requireToken: false })) return [];
  await sec.guardLookup(req);
  return S.ordersByPhone(phoneOrFail(body.phone));
});

route('POST', '/spin', async ({ body }) => S.spin(String(body.order_id || ''), phoneOrFail(body.phone)));

route('GET', '/free/:code', async ({ params }) => {
  const { link, campaign, claims } = await S.getFreeLink(params.code);
  return {
    code: link.code,
    title: link.title,
    quantity: link.quantity,
    active: link.active && (!link.max_claims || claims < link.max_claims) && (!link.expires_at || new Date(link.expires_at) > new Date()),
    remaining: link.max_claims ? Math.max(link.max_claims - claims, 0) : null,
    campaign: await S.campaignPublic(campaign, { full: false }),
  };
});

route('POST', '/free/:code', async ({ params, body, req }) => {
  if (await sec.checkForm(req, body, 'free')) return { id: crypto.randomUUID() };
  if (await sec.isBlocked(sec.clientIp(req))) fail(403, 'Não foi possível concluir o resgate. Fale com o organizador.');
  const id = await S.claimFree({ code: params.code, name: body.name, phone: phoneOrFail(body.phone), acceptTerms: body.accept_terms === true });
  return { id };
});

route('GET', '/winners', async () => {
  const finished = await db.select('campaigns', { where: { status: 'finished' }, order: 'created_at.desc', limit: 50 });
  const spins = await db.select('spins', { where: { won: true }, order: 'created_at.desc', limit: 30 });
  const camps = Object.fromEntries(finished.map((c) => [c.id, c]));
  const missing = [...new Set(spins.map((s) => s.campaign_id).filter((id) => !camps[id]))];
  if (missing.length) for (const c of await db.select('campaigns', { where: { id: { in: missing } } })) camps[c.id] = c;
  return {
    campaigns: (await Promise.all(finished.map((c) => S.campaignPublic(c, { full: false })))).filter((c) => c.winner),
    instant: spins.map((s) => ({
      prize: s.prize_label,
      name: maskName(s.name),
      campaign: camps[s.campaign_id] ? camps[s.campaign_id].title : '',
      at: s.created_at,
    })),
  };
});

// Aviso automático do Mercado Pago quando um Pix é pago.
route('POST', '/webhook/mercadopago', async ({ body, query, req }) => {
  const id = (body && body.data && body.data.id) || query['data.id'] || query.id;
  const type = (body && (body.type || body.topic)) || query.type || query.topic;
  if (!id || (type && !String(type).includes('payment'))) return { ok: true };
  // A assinatura é uma camada extra: mesmo sem ela, o pagamento só é aprovado depois de
  // consultado na API do Mercado Pago com o token do dono e conferido com o pedido.
  const webhookSecret = process.env.MP_WEBHOOK_SECRET;
  if (webhookSecret && !mp.verifyWebhookSignature(id, req.headers['x-request-id'], req.headers['x-signature'], webhookSecret)) {
    fail(401, 'Assinatura do webhook inválida ou expirada.');
  }
  if (!/^\d{1,20}$/.test(String(id))) return { ok: true };
  const settings = await S.getSettings({ withSecrets: true });
  const token = settings.mp_access_token || process.env.MP_ACCESS_TOKEN;
  const pay = await mp.getPayment(token, id);
  if (pay && pay.external_reference) {
    const order = (await db.select('orders', { where: { id: pay.external_reference } }))[0];
    if (mp.paymentMatchesOrder(pay, order)) await S.confirmPayment(order.id);
  }
  return { ok: true };
});

// Modo de teste: simula o pagamento de um Pix (só pedidos de teste e só com o modo ligado).
route('POST', '/dev/pay/:id', async ({ params }) => {
  const settings = await S.getSettings();
  if (!settings.test_mode && !((isMemory || isSqlite) && !process.env.VERCEL)) fail(403, 'O modo de teste está desligado.');
  const rows = await db.select('orders', { where: { id: params.id } });
  if (!rows[0] || !String(rows[0].payment_id || '').startsWith('mock-')) fail(400, 'Só pedidos de teste.');
  await S.confirmPayment(params.id);
  return { ok: true };
});

// ================================================================ ADMIN
route('POST', '/admin/login', async ({ body, req }) => {
  if (await sec.checkForm(req, body, 'login')) fail(401, 'Senha incorreta.');
  return { token: await login(body.password, req) };
});
route('POST', '/admin/reset-password', async ({ body, req }) => {
  if (await sec.checkForm(req, body, 'login')) fail(401, 'Código de recuperação incorreto.');
  return { token: await resetWithCode(body.code, body.new_password, req) };
});

const admin = (method, pattern, handler) =>
  route(method, '/admin' + pattern, async (ctx) => { await requireAdmin(ctx.req); return handler(ctx); });

admin('GET', '/stats', async () => {
  const campaigns = await db.select('campaigns', { order: 'created_at.desc', limit: 200 });
  const paid = await db.selectAll('orders', { where: { status: { in: ['paid', 'paid_no_numbers'] } }, columns: 'amount,paid_at,campaign_id,is_free,quantity' });
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const sum = (list) => money(list.reduce((s, o) => s + Number(o.amount || 0), 0));
  const byCamp = {};
  for (const o of paid) {
    const b = (byCamp[o.campaign_id] = byCamp[o.campaign_id] || { revenue: 0, orders: 0, numbers: 0, free: 0 });
    b.revenue += Number(o.amount || 0);
    b.orders += 1;
    if (o.is_free) b.free += o.quantity; else b.numbers += o.quantity;
  }
  const pending = await db.count('orders', { status: 'pending' });
  return {
    revenue_total: sum(paid),
    revenue_today: sum(paid.filter((o) => o.paid_at && new Date(o.paid_at) >= today)),
    orders_paid: paid.filter((o) => !o.is_free).length,
    orders_pending: pending,
    free_given: paid.filter((o) => o.is_free).reduce((s, o) => s + o.quantity, 0),
    campaigns: campaigns.map((c) => {
      const b = byCamp[c.id] || { revenue: 0, orders: 0, numbers: 0, free: 0 };
      return { id: c.id, title: c.title, status: c.status, total_numbers: c.total_numbers, revenue: money(b.revenue), orders: b.orders, numbers_sold: b.numbers, free_numbers: b.free };
    }),
  };
});

admin('GET', '/campaigns', async () => {
  const rows = await db.select('campaigns', { order: 'created_at.desc', limit: 200 });
  return Promise.all(rows.map(async (c) => ({ ...c, counts: await S.campaignCounts(c.id) })));
});

admin('GET', '/campaigns/:id', async ({ params }) => {
  const c = await S.getCampaign(params.id);
  const [prizeNumbers, roulettePrizes, counts] = await Promise.all([
    db.select('prize_numbers', { where: { campaign_id: c.id }, order: 'number.asc' }),
    db.select('roulette_prizes', { where: { campaign_id: c.id }, order: 'created_at.asc' }),
    S.campaignCounts(c.id),
  ]);
  return { ...c, prize_numbers: prizeNumbers, roulette_prizes: roulettePrizes, counts };
});

function campaignFields(body, existing) {
  const out = {};
  const str = (k, max = 200) => { if (body[k] !== undefined) out[k] = String(body[k] || '').slice(0, max); };
  str('title', 120); str('subtitle', 160); str('description', 20000); str('draw_info', 300);
  if (body.price !== undefined) out.price = money(body.price);
  if (body.total_numbers !== undefined) out.total_numbers = int(body.total_numbers);
  if (body.min_qty !== undefined) out.min_qty = Math.max(int(body.min_qty, 1), 1);
  if (body.max_qty !== undefined) out.max_qty = Math.max(int(body.max_qty, 1), 1);
  if (body.roulette_every !== undefined) out.roulette_every = Math.max(int(body.roulette_every, 0), 0);
  if (body.sort !== undefined) out.sort = int(body.sort, 0);
  if (body.show_progress !== undefined) out.show_progress = !!body.show_progress;
  if (body.featured !== undefined) out.featured = !!body.featured;
  if (body.draw_date !== undefined) out.draw_date = body.draw_date ? new Date(body.draw_date).toISOString() : null;
  if (body.status !== undefined) {
    if (!['draft', 'active', 'paused', 'finished'].includes(body.status)) fail(400, 'Status inválido.');
    out.status = body.status;
  }
  if (body.images !== undefined) out.images = (Array.isArray(body.images) ? body.images : []).filter(Boolean).slice(0, 20).map(String);
  if (body.packages !== undefined) {
    out.packages = (Array.isArray(body.packages) ? body.packages : [])
      .map((p) => ({ qty: int(p.qty), popular: !!p.popular }))
      .filter((p) => p.qty > 0)
      .slice(0, 12);
  }
  if (body.extras !== undefined) {
    const e = body.extras || {};
    const txt = (v, max) => String(v || '').trim().slice(0, max);
    const date = (v) => { if (!v) return null; const d = new Date(v); return isNaN(d) ? null : d.toISOString(); };
    out.extras = {
      badge: txt(e.badge, 60),
      highlight_title: txt(e.highlight_title, 80),
      highlight_text: txt(e.highlight_text, 160),
      highlight_from: date(e.highlight_from),
      highlight_until: date(e.highlight_until),
    };
  }
  if (out.total_numbers !== undefined) {
    if (out.total_numbers < 1 || out.total_numbers > 10000000) fail(400, 'Quantidade de números deve ser entre 1 e 10.000.000.');
    if (existing && out.total_numbers < existing.total_numbers) {
      out._shrink = true;
    }
  }
  if (out.price !== undefined && out.price < 0) fail(400, 'Preço inválido.');
  return out;
}

async function uniqueSlug(title, ignoreId) {
  const base = slugify(title);
  for (let i = 0; i < 50; i++) {
    const slug = i ? `${base}-${i + 1}` : base;
    const rows = await db.select('campaigns', { where: { slug } });
    if (!rows.length || rows[0].id === ignoreId) return slug;
  }
  return `${base}-${randomCode(4).toLowerCase()}`;
}

async function savePrizeNumbers(campaign, list) {
  if (!Array.isArray(list)) return;
  await db.remove('prize_numbers', { campaign_id: campaign.id });
  const seen = new Set();
  const rows = [];
  for (const p of list) {
    const n = int(p.number, -1);
    if (n < 0 || n >= campaign.total_numbers || seen.has(n) || !String(p.prize || '').trim()) continue;
    seen.add(n);
    rows.push({ campaign_id: campaign.id, number: n, prize: String(p.prize).slice(0, 120) });
  }
  if (rows.length) await db.insert('prize_numbers', rows.slice(0, 500));
}

function validateRoulette(list) {
  if (!Array.isArray(list)) return;
  const sum = list.filter((p) => String(p.label || '').trim()).reduce((s, p) => s + Math.max(Number(p.chance) || 0, 0), 0);
  if (sum > 100.0001) fail(400, 'A soma das chances da roleta não pode passar de 100%.');
}

async function saveRoulette(campaign, list) {
  if (!Array.isArray(list)) return;
  const current = await db.select('roulette_prizes', { where: { campaign_id: campaign.id } });
  const byId = Object.fromEntries(current.map((p) => [p.id, p]));
  const keep = new Set();
  for (const p of list) {
    const label = String(p.label || '').trim().slice(0, 80);
    const quantity = Math.max(int(p.quantity, 0), 0);
    const chance = Math.min(Math.max(Number(p.chance) || 0, 0), 100);
    if (!label) continue;
    if (p.id && byId[p.id]) {
      const old = byId[p.id];
      const given = old.quantity - old.remaining;
      await db.update('roulette_prizes', { id: old.id }, { label, quantity, chance, remaining: Math.max(quantity - given, 0) });
      keep.add(old.id);
    } else {
      await db.insert('roulette_prizes', { campaign_id: campaign.id, label, quantity, remaining: quantity, chance });
    }
  }
  for (const p of current) if (!keep.has(p.id)) await db.remove('roulette_prizes', { id: p.id });
}

admin('POST', '/campaigns', async ({ body }) => {
  if (!String(body.title || '').trim()) fail(400, 'Informe o título.');
  validateRoulette(body.roulette_prizes);
  const f = campaignFields({
    price: 1, total_numbers: 10000, min_qty: 1, max_qty: 10000, roulette_every: 0,
    show_progress: true, featured: false, status: 'draft', images: [], packages: [], sort: 0, ...body,
  });
  delete f._shrink;
  const row = (await db.insert('campaigns', { ...f, slug: await uniqueSlug(body.slug || body.title), winner_number: null }))[0];
  await savePrizeNumbers(row, body.prize_numbers);
  await saveRoulette(row, body.roulette_prizes);
  return row;
});

admin('PUT', '/campaigns/:id', async ({ params, body }) => {
  const c = await S.getCampaign(params.id);
  validateRoulette(body.roulette_prizes);
  const f = campaignFields(body, c);
  if (f._shrink) {
    const above = await db.count('tickets', { campaign_id: c.id, number: { gte: f.total_numbers } });
    if (above) fail(400, 'Não é possível diminuir: já existem números vendidos acima desse limite.');
    delete f._shrink;
  }
  if (body.slug && body.slug !== c.slug) f.slug = await uniqueSlug(body.slug, c.id);
  const row = (await db.update('campaigns', { id: c.id }, f))[0];
  await savePrizeNumbers(row, body.prize_numbers);
  await saveRoulette(row, body.roulette_prizes);
  return row;
});

admin('DELETE', '/campaigns/:id', async ({ params }) => {
  const c = await S.getCampaign(params.id);
  const paid = await db.count('orders', { campaign_id: c.id, status: 'paid', is_free: false });
  if (paid) fail(400, 'Esta campanha tem vendas pagas. Finalize-a em vez de excluir.');
  for (const t of ['tickets', 'spins', 'roulette_prizes', 'prize_numbers']) await db.remove(t, { campaign_id: c.id });
  const links = await db.select('free_links', { where: { campaign_id: c.id } });
  for (const l of links) await db.remove('free_claims', { link_id: l.id });
  await db.remove('free_links', { campaign_id: c.id });
  await db.remove('orders', { campaign_id: c.id });
  await db.remove('campaigns', { id: c.id });
  return { ok: true };
});

admin('POST', '/campaigns/:id/draw', async ({ params, body }) =>
  S.drawWinner(params.id, { number: body.number, random: !!body.random, nearest: body.nearest !== false }));

admin('POST', '/campaigns/:id/reopen', async ({ params }) => {
  const c = await S.getCampaign(params.id);
  await db.update('campaigns', { id: c.id }, { status: 'active', winner_number: null, winner_name: null, winner_phone: null, winner_order_id: null });
  return { ok: true };
});

// Aba Sorteio: tudo o que foi ganho na campanha, com contato para entregar os prêmios.
admin('GET', '/campaigns/:id/results', async ({ params }) => {
  const c = await S.getCampaign(params.id);
  const [counts, spins, prizeNumbers, roulette] = await Promise.all([
    S.campaignCounts(c.id),
    db.select('spins', { where: { campaign_id: c.id, won: true }, order: 'created_at.desc', limit: 500 }),
    db.select('prize_numbers', { where: { campaign_id: c.id }, order: 'number.asc' }),
    db.select('roulette_prizes', { where: { campaign_id: c.id }, order: 'created_at.asc' }),
  ]);
  const totalSpins = await db.count('spins', { campaign_id: c.id });
  let buyers = {};
  if (prizeNumbers.length) {
    const tickets = await db.select('tickets', { where: { campaign_id: c.id, status: 'paid', number: { in: prizeNumbers.map((p) => p.number) } } });
    const ids = [...new Set(tickets.map((t) => t.order_id))];
    const orders = ids.length ? await db.select('orders', { where: { id: { in: ids } } }) : [];
    const byId = Object.fromEntries(orders.map((o) => [o.id, o]));
    for (const t of tickets) if (byId[t.order_id]) buyers[t.number] = byId[t.order_id];
  }
  const winnerOrder = c.winner_order_id ? (await db.select('orders', { where: { id: c.winner_order_id } }))[0] : null;
  return {
    campaign: {
      id: c.id, title: c.title, slug: c.slug, status: c.status, total_numbers: c.total_numbers,
      draw_date: c.draw_date, draw_info: c.draw_info, roulette_every: c.roulette_every || 0,
      image: (c.images || [])[0] || '',
    },
    counts,
    winner: c.winner_number !== null && c.winner_number !== undefined ? {
      number: padNumber(c.winner_number, c.total_numbers), name: c.winner_name, phone: c.winner_phone,
      order_code: winnerOrder ? orderCode(winnerOrder.id) : null,
    } : null,
    prize_numbers: prizeNumbers.map((p) => {
      const o = buyers[p.number];
      return { number: padNumber(p.number, c.total_numbers), prize: p.prize, sold: !!o, name: o ? o.name : null, phone: o ? o.phone : null };
    }),
    roulette: {
      total_spins: totalSpins,
      stock: roulette.map((p) => ({ label: p.label, quantity: p.quantity, remaining: p.remaining, chance: Number(p.chance) })),
      winners: spins.map((s) => ({ prize: s.prize_label, name: s.name, phone: s.phone, at: s.created_at })),
    },
  };
});

admin('GET', '/campaigns/:id/number/:n', async ({ params }) => {
  const c = await S.getCampaign(params.id);
  const t = (await db.select('tickets', { where: { campaign_id: c.id, number: int(params.n, -1) } }))[0];
  if (!t) return { sold: false };
  const o = (await db.select('orders', { where: { id: t.order_id } }))[0];
  return { sold: true, status: t.status, name: o && o.name, phone: o && o.phone, order_id: t.order_id };
});

admin('GET', '/orders', async ({ query }) => {
  const where = {};
  if (query.campaign_id) where.campaign_id = query.campaign_id;
  if (query.status) where.status = query.status;
  const codeQ = String(query.q || '').trim().replace(/^#/, '');
  if (/^[0-9A-Fa-f]{8}$/.test(codeQ) && (/[A-Fa-f]/.test(codeQ) || String(query.q).trim().startsWith('#'))) {
    // Busca pelo código do pedido (8 primeiros caracteres do id).
    const c = codeQ.toLowerCase();
    where.id = { gte: `${c}-0000-0000-0000-000000000000`, lte: `${c}-ffff-ffff-ffff-ffffffffffff` };
  } else if (query.q) {
    const digits = query.q.replace(/\D/g, '');
    if (digits.length >= 4) where.phone = { ilike: digits };
    else where.name = { ilike: query.q };
  }
  const page = Math.max(int(query.page, 1), 1);
  const limit = 50;
  await S.expirePending();
  const [rows, total] = await Promise.all([
    db.select('orders', { where, order: 'created_at.desc', limit, offset: (page - 1) * limit }),
    db.count('orders', where),
  ]);
  const campIds = [...new Set(rows.map((r) => r.campaign_id))];
  const camps = campIds.length ? await db.select('campaigns', { where: { id: { in: campIds } } }) : [];
  const titles = Object.fromEntries(camps.map((c) => [c.id, c.title]));
  return {
    total,
    page,
    pages: Math.max(Math.ceil(total / limit), 1),
    orders: rows.map((o) => ({
      id: o.id, code: orderCode(o.id), manual: String(o.payment_id || '').startsWith('manual-'),
      name: o.name, phone: o.phone, email: o.email, quantity: o.quantity, amount: Number(o.amount),
      status: o.status, is_free: o.is_free, created_at: o.created_at, paid_at: o.paid_at,
      campaign_id: o.campaign_id, campaign: titles[o.campaign_id] || '',
      spins_total: o.spins_total, spins_used: o.spins_used,
    })),
  };
});

admin('GET', '/orders/:id', async ({ params }) => {
  const o = (await db.select('orders', { where: { id: params.id } }))[0];
  if (!o) fail(404, 'Pedido não encontrado.');
  const c = await S.getCampaign(o.campaign_id);
  const tickets = await db.selectAll('tickets', { where: { order_id: o.id }, order: 'number.asc', columns: 'number' });
  const spins = await db.select('spins', { where: { order_id: o.id }, order: 'created_at.asc' });
  return { ...o, pix_qr_base64: undefined, campaign: c.title, numbers: tickets.map((t) => padNumber(t.number, c.total_numbers)), spins };
});

admin('POST', '/orders/:id/approve', async ({ params }) => {
  const o = await S.confirmPayment(params.id);
  if (!o) fail(404, 'Pedido não encontrado.');
  return { ok: true };
});

admin('POST', '/orders/:id/cancel', async ({ params }) => {
  const o = (await db.select('orders', { where: { id: params.id } }))[0];
  if (!o) fail(404, 'Pedido não encontrado.');
  if (o.status !== 'pending') fail(400, 'Só é possível cancelar pedidos aguardando pagamento.');
  const changed = await db.update('orders', { id: o.id, status: 'pending' }, { status: 'cancelled' });
  if (changed.length) await db.remove('tickets', { order_id: o.id });
  return { ok: true };
});

admin('POST', '/orders/:id/spins', async ({ params, body }) => {
  const o = (await db.select('orders', { where: { id: params.id } }))[0];
  if (!o) fail(404, 'Pedido não encontrado.');
  const add = int(body.add, 0);
  const total = Math.max((o.spins_total || 0) + add, o.spins_used || 0);
  await db.update('orders', { id: o.id }, { spins_total: total });
  return { spins_total: total };
});

// Números grátis
admin('GET', '/free-links', async () => {
  const links = await db.select('free_links', { order: 'created_at.desc', limit: 200 });
  const campIds = [...new Set(links.map((l) => l.campaign_id))];
  const camps = campIds.length ? await db.select('campaigns', { where: { id: { in: campIds } } }) : [];
  const titles = Object.fromEntries(camps.map((c) => [c.id, c.title]));
  return Promise.all(links.map(async (l) => ({ ...l, campaign: titles[l.campaign_id] || '', claims: await db.count('free_claims', { link_id: l.id }) })));
});

admin('POST', '/free-links', async ({ body }) => {
  const c = await S.getCampaign(String(body.campaign_id || ''));
  const quantity = int(body.quantity, 0);
  if (quantity < 1 || quantity > 1000) fail(400, 'Quantidade por pessoa deve ser entre 1 e 1000.');
  let code = String(body.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20);
  if (!code) code = randomCode(8);
  if ((await db.select('free_links', { where: { code } })).length) fail(400, 'Já existe um link com esse código.');
  return (await db.insert('free_links', {
    code,
    campaign_id: c.id,
    title: String(body.title || '').slice(0, 120) || `Números grátis - ${c.title}`,
    quantity,
    max_claims: Math.max(int(body.max_claims, 0), 0),
    expires_at: body.expires_at ? new Date(body.expires_at).toISOString() : null,
    active: true,
  }))[0];
});

admin('PUT', '/free-links/:id', async ({ params, body }) => {
  const patch = {};
  if (body.active !== undefined) patch.active = !!body.active;
  if (body.title !== undefined) patch.title = String(body.title).slice(0, 120);
  if (body.max_claims !== undefined) patch.max_claims = Math.max(int(body.max_claims, 0), 0);
  if (body.quantity !== undefined) patch.quantity = Math.min(Math.max(int(body.quantity, 1), 1), 1000);
  if (body.expires_at !== undefined) patch.expires_at = body.expires_at ? new Date(body.expires_at).toISOString() : null;
  const row = (await db.update('free_links', { id: params.id }, patch))[0];
  if (!row) fail(404, 'Link não encontrado.');
  return row;
});

admin('DELETE', '/free-links/:id', async ({ params }) => {
  const claims = await db.count('free_claims', { link_id: params.id });
  if (claims) {
    await db.update('free_links', { id: params.id }, { active: false });
    return { ok: true, deactivated: true };
  }
  await db.remove('free_links', { id: params.id });
  return { ok: true };
});

admin('POST', '/password', async ({ body, req }) => ({ token: await changePassword(body.current, body.new_password, req) }));
admin('GET', '/security', async () => sec.overview());
admin('POST', '/security/unblock', async ({ body, req }) => sec.unblock(req, body.ip));
admin('GET', '/settings', async () => {
  const v = await S.getSettings({ withSecrets: true });
  v.has_mp_token = !!v.mp_access_token;
  delete v.mp_access_token;
  return v;
});
admin('POST', '/test-data/clear', async () => S.clearTestData());
admin('PUT', '/settings', async ({ body }) => S.saveSettings(body || {}));
admin('POST', '/upload', async ({ body }) => ({ url: await uploadImage(body.image) }));
admin('POST', '/pix-preview', async ({ body }) => {
  const key = normalizeKey(body.pix_key, body.pix_key_type);
  const code = brCode({ key, name: body.pix_name, city: body.pix_city, amount: 1, description: 'Teste do site' });
  return { code, svg: qrSvg(code) };
});
admin('GET', '/health', async () => {
  const s = await S.getSettings({ withSecrets: true });
  // Dados que os termos, o CDC (Decreto 7.962/2013) e a LGPD pedem para exibir.
  const legal = [
    [!s.company_name, 'nome ou razão social'],
    [!s.company_document, 'CPF ou CNPJ'],
    [!s.contact_email && !s.whatsapp, 'canal de atendimento (e-mail ou WhatsApp)'],
    [!s.company_city && !s.company_address, 'endereço ou cidade'],
    [!s.authorization_number, 'número da autorização da campanha'],
  ].filter(([missing]) => missing).map(([, label]) => label);
  return {
    test_mode: !!s.test_mode,
    payment_mode: s.payment_mode,
    pix_key_ok: !!s.pix_key,
    pending_manual: await db.count('orders', { status: { in: ['pending', 'expired'] }, payment_id: { ilike: 'manual-' }, created_at: { gt: new Date(Date.now() - 3 * 864e5).toISOString() } }),
    reserve_minutes: s.reserve_minutes,
    overdue_draws: (await db.select('campaigns', { where: { status: { in: ['active', 'paused'] }, draw_date: { lt: nowIso() } } })).map((c) => c.title),
    database: isMemory ? 'memória (teste)' : isSqlite ? 'SQLite (local)' : 'Supabase',
    mercado_pago: !!s.mp_access_token || !!process.env.MP_ACCESS_TOKEN,
    legal_missing: legal,
    now: nowIso(),
  };
});

// ================================================================ Handler principal
export default async function handler(req, res) {
  try {
    const url = new URL(req.url, 'http://localhost');
    let path = url.pathname.replace(/^\/api/, '') || '/';
    const query = Object.fromEntries(url.searchParams.entries());
    if (query.route !== undefined && (path === '/' || path === '/index' || path === '')) {
      path = '/' + String(query.route).replace(/^\/+/, '');
      delete query.route;
    }
    path = path.replace(/\/+$/, '') || '/';
    const method = req.method === 'HEAD' ? 'GET' : req.method;
    if (method === 'OPTIONS') return send(res, 204, {});
    for (const r of routes) {
      if (r.method !== method) continue;
      const m = r.re.exec(path);
      if (!m) continue;
      const params = Object.fromEntries(r.keys.map((k, i) => [k, m[i + 1]]));
      const body = method === 'GET' ? {} : await readBody(req);
      const data = await r.handler({ req, res, params, query, body });
      if (data === RAW) return;
      return send(res, 200, data);
    }
    send(res, 404, { error: 'Rota não encontrada.' });
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 500;
    if (status >= 500) console.error(err);
    const message = status >= 500 && process.env.VERCEL ? 'Erro interno.' : err.message || 'Erro interno.';
    send(res, status, { error: message });
  }
}
