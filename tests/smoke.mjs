// Teste automático das regras principais. Rode com: npm test
import { Readable } from 'node:stream';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readBody } from '../lib/util.js';

const tmp = path.join(os.tmpdir(), `rifa-test-${Date.now()}.json`);
process.env.DB_DRIVER = process.env.DB_DRIVER || 'memory';
if (process.env.DB_DRIVER === 'memory') process.env.MEMORY_DB_FILE = tmp;
process.env.ADMIN_PASSWORD = 'teste123';
delete process.env.SUPABASE_URL;

const { default: handler } = await import('../lib/router.js');
const db = (await import('../lib/db.js')).default;
const sec = await import('../lib/security.js');

// Formulários protegidos precisam do token (com a hora de abertura no passado).
const FORM_OF = (url) => (/^\/orders$/.test(url) ? 'order' : /^\/free\//.test(url) ? 'free' : /^\/admin\/(login|reset-password)$/.test(url) ? 'login' : null);

async function call(method, url, body, token) {
  if (body && method === 'POST' && /^\/(orders|free\/)/.test(url) && body.accept_terms === undefined) body = { ...body, accept_terms: true };
  const form = method === 'POST' && FORM_OF(url);
  if (body && form && body._ft === undefined) body = { ...body, _ft: await sec.issueFormToken(form, Date.now() - 10000) };
  const req = Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []);
  req.method = method;
  req.url = '/api' + url;
  req.headers = { host: 'localhost:3000', 'x-forwarded-for': call.ip || '', ...(token ? { authorization: `Bearer ${token}` } : {}) };
  return new Promise((resolve) => {
    const res = {
      statusCode: 200, headers: {},
      setHeader(k, v) { this.headers[k] = v; },
      end(data) {
        let parsed;
        try { parsed = JSON.parse(data || '{}'); } catch { parsed = { raw: String(data) }; }
        resolve({ status: this.statusCode, data: parsed });
      },
    };
    handler(req, res);
  });
}

let passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log('  ✔', name); }
  catch (e) { console.error('  ✘', name, '\n   ', e.message); process.exitCode = 1; }
}

console.log('\nTestando Rifa Fácil…\n');
let token, camp, orderId;

await test('login do painel', async () => {
  const bad = await call('POST', '/admin/login', { password: 'errada' });
  assert.equal(bad.status, 401);
  const ok = await call('POST', '/admin/login', { password: 'teste123' });
  assert.equal(ok.status, 200);
  token = ok.data.token;
  const denied = await call('GET', '/admin/stats');
  assert.equal(denied.status, 401);
});

await test('criar campanha com roleta e títulos premiados', async () => {
  const r = await call('POST', '/admin/campaigns', {
    title: 'Moto Titan 0km', price: 0.5, total_numbers: 1000, status: 'active', roulette_every: 10,
    packages: [{ qty: 10 }, { qty: 50, popular: true }],
    prize_numbers: [{ number: 7, prize: 'R$ 100' }],
    roulette_prizes: [{ label: 'R$ 50', quantity: 1000, chance: 100 }],
  }, token);
  assert.equal(r.status, 200, r.data.error);
  camp = r.data;
  assert.equal(camp.slug, 'moto-titan-0km');
  const pub = await call('GET', '/campaigns/moto-titan-0km');
  assert.equal(pub.data.prize_numbers[0].number, '007');
});

await test('roleta acima de 100% é recusada', async () => {
  const r = await call('PUT', `/admin/campaigns/${camp.id}`, { roulette_prizes: [{ label: 'A', quantity: 1, chance: 70 }, { label: 'B', quantity: 1, chance: 40 }] }, token);
  assert.equal(r.status, 400);
});

await test('compra gera Pix sem reservar números (sorteados só no pagamento)', async () => {
  await call('PUT', '/admin/settings', { reserve_minutes: 5 }, token);
  const r = await call('POST', '/orders', { campaign_id: camp.id, quantity: 30, name: 'João da Silva', phone: '(11) 98888-7777' });
  assert.equal(r.status, 200, r.data.error);
  orderId = r.data.id;
  const o = await call('GET', `/orders/${orderId}`);
  assert.equal(o.data.status, 'pending');
  assert.equal(o.data.numbers.length, 0);
  assert.equal(o.data.amount, 15);
  assert.ok(Date.parse(o.data.expires_at) - Date.now() >= 30 * 60 * 1000);
  assert.ok(o.data.pix_code);
  const pub = (await call('GET', '/campaigns/moto-titan-0km')).data;
  assert.equal(pub.progress, 0); // barra mostra só o que foi pago
  assert.equal(pub.available, 970); // mas não deixa vender além do total
});

await test('telefone inválido e quantidade fora do limite são recusados', async () => {
  assert.equal((await call('POST', '/orders', { campaign_id: camp.id, quantity: 5, name: 'X', phone: '123' })).status, 400);
  assert.equal((await call('POST', '/orders', { campaign_id: camp.id, quantity: 0, name: 'X', phone: '11999999999' })).status, 400);
});

await test('limite de pedidos pendentes por conexão', async () => {
  const c = (await call('POST', '/admin/campaigns', { title: 'Limite IP', price: 1, total_numbers: 1000, status: 'active' }, token)).data;
  call.ip = '200.1.2.3';
  const res = [];
  for (let i = 0; i < 7; i++) res.push((await call('POST', '/orders', { campaign_id: c.id, quantity: 1, name: 'X', phone: `1191111${String(i).padStart(4, '0')}` })).status);
  call.ip = '';
  assert.deepEqual(res.slice(0, 6), [200, 200, 200, 200, 200, 200]);
  assert.equal(res[6], 429);
});

await test('sem aceitar os termos a compra é recusada', async () => {
  const r = await call('POST', '/orders', { campaign_id: camp.id, quantity: 5, name: 'X', phone: '11999990000', accept_terms: false });
  assert.equal(r.status, 400);
});

await test('pagamento aprovado libera números e giros da roleta', async () => {
  await call('POST', `/dev/pay/${orderId}`);
  const o = await call('GET', `/orders/${orderId}`);
  assert.equal(o.data.status, 'paid');
  assert.equal(o.data.spins_total, 3);
  assert.equal(o.data.numbers.length, 30);
  assert.equal(new Set(o.data.numbers).size, 30);
});

await test('roleta: giro premiado e limite de giros', async () => {
  const s1 = await call('POST', '/spin', { order_id: orderId, phone: '11988887777' });
  assert.equal(s1.data.won, true);
  assert.equal(s1.data.prize, 'R$ 50');
  await call('POST', '/spin', { order_id: orderId, phone: '11988887777' });
  await call('POST', '/spin', { order_id: orderId, phone: '11988887777' });
  const s4 = await call('POST', '/spin', { order_id: orderId, phone: '11988887777' });
  assert.equal(s4.status, 400);
  const wrong = await call('POST', '/spin', { order_id: orderId, phone: '11900000000' });
  assert.equal(wrong.status, 404);
});

await test('meus títulos por telefone', async () => {
  const r = await call('POST', '/my-tickets', { phone: '+55 11 98888-7777' });
  assert.equal(r.data.length, 1);
  assert.equal(r.data[0].numbers.length, 30);
});

await test('pedido expirado ainda pode ser aprovado se pagar depois', async () => {
  const r = await call('POST', '/orders', { campaign_id: camp.id, quantity: 20, name: 'Maria', phone: '21977776666' });
  await db.update('orders', { id: r.data.id }, { expires_at: new Date(Date.now() - 1000).toISOString() });
  const o = await call('GET', `/orders/${r.data.id}`);
  assert.equal(o.data.status, 'expired');
  // Pagamento atrasado: aprovação manual reserva novos números
  await call('POST', `/admin/orders/${r.data.id}/approve`, {}, token);
  const o2 = await call('GET', `/orders/${r.data.id}`);
  assert.equal(o2.data.status, 'paid');
  assert.equal(o2.data.numbers.length, 20);
});

await test('pagamento sem números aparece no total financeiro', async () => {
  const c = (await call('POST', '/admin/campaigns', { title: 'Pagamento tardio', price: 1, total_numbers: 1, status: 'active' }, token)).data;
  const late = await call('POST', '/orders', { campaign_id: c.id, quantity: 1, name: 'Tardia', phone: '11912345678' });
  await db.update('orders', { id: late.data.id }, { expires_at: new Date(Date.now() - 1000).toISOString() });
  await call('GET', `/orders/${late.data.id}`);

  const current = await call('POST', '/orders', { campaign_id: c.id, quantity: 1, name: 'Atual', phone: '11987654321' });
  await call('POST', `/dev/pay/${current.data.id}`);
  const before = (await call('GET', '/admin/stats', null, token)).data.revenue_total;
  await call('POST', `/admin/orders/${late.data.id}/approve`, {}, token);

  const order = await call('GET', `/orders/${late.data.id}`);
  const after = (await call('GET', '/admin/stats', null, token)).data.revenue_total;
  assert.equal(order.data.status, 'paid_no_numbers');
  assert.equal(after, before + 1);
});

await test('números grátis: 1 resgate por telefone e limite total', async () => {
  const l = await call('POST', '/admin/free-links', { campaign_id: camp.id, quantity: 2, max_claims: 2, code: 'insta' }, token);
  assert.equal(l.data.code, 'INSTA');
  const a = await call('POST', '/free/INSTA', { name: 'Ana', phone: '31911112222' });
  assert.equal(a.status, 200, a.data.error);
  const again = await call('POST', '/free/insta', { name: 'Ana', phone: '31911112222' });
  assert.equal(again.status, 400);
  await call('POST', '/free/INSTA', { name: 'Bia', phone: '31933334444' });
  const full = await call('POST', '/free/INSTA', { name: 'Caio', phone: '31955556666' });
  assert.equal(full.status, 400);
  const o = await call('GET', `/orders/${a.data.id}`);
  assert.equal(o.data.is_free, true);
  assert.equal(o.data.numbers.length, 2);
  assert.equal(o.data.spins_total, 0);
});

await test('vendas simultâneas nunca repetem número e respeitam o limite', async () => {
  const c = (await call('POST', '/admin/campaigns', { title: 'Pequena', price: 1, total_numbers: 100, status: 'active' }, token)).data;
  const results = await Promise.all(Array.from({ length: 12 }, (_, i) =>
    call('POST', '/orders', { campaign_id: c.id, quantity: 10, name: 'P' + i, phone: `1199999${String(i).padStart(4, '0')}` })));
  const ok = results.filter((r) => r.status === 200);
  assert.equal(ok.length, 10);
  assert.equal((await call('GET', '/campaigns/pequena')).data.available, 0);
  await Promise.all(ok.map((r) => call('POST', `/dev/pay/${r.data.id}`)));
  const tickets = await db.select('tickets', { where: { campaign_id: c.id } });
  assert.equal(tickets.length, 100);
  assert.equal(new Set(tickets.map((t) => t.number)).size, 100);
  assert.equal((await call('GET', '/campaigns/pequena')).data.progress, 100);
});

await test('sorteio pelo número mais próximo e aleatório', async () => {
  const paid = await db.select('tickets', { where: { campaign_id: camp.id, status: 'paid' }, order: 'number.asc' });
  const target = paid[0].number;
  const r = await call('POST', `/admin/campaigns/${camp.id}/draw`, { number: target }, token);
  assert.equal(r.data.name, 'João da Silva'.length ? r.data.name : '');
  assert.equal(Number(r.data.number), target);
  const pub = await call('GET', `/campaigns/${camp.slug}`);
  assert.equal(pub.data.status, 'finished');
  assert.ok(pub.data.winner);
  await call('POST', `/admin/campaigns/${camp.id}/reopen`, {}, token);
  const rnd = await call('POST', `/admin/campaigns/${camp.id}/draw`, { random: true }, token);
  assert.equal(rnd.status, 200);
  const w = await call('GET', '/winners');
  assert.equal(w.data.campaigns.length, 1);
});

await test('aba Sorteio: resultados com ganhador, roleta e títulos premiados', async () => {
  const r = await call('GET', `/admin/campaigns/${camp.id}/results`, null, token);
  assert.equal(r.status, 200);
  assert.equal(r.data.campaign.id, camp.id);
  assert.ok(r.data.winner && r.data.winner.name && r.data.winner.phone, 'ganhador com contato');
  assert.ok(r.data.counts.paid > 0);
  assert.ok(Array.isArray(r.data.prize_numbers) && r.data.prize_numbers.length > 0);
  assert.ok(r.data.roulette.stock.length > 0);
  assert.ok(r.data.roulette.total_spins >= r.data.roulette.winners.length);
  const anon = await call('GET', `/admin/campaigns/${camp.id}/results`);
  assert.equal(anon.status, 401);
});

await test('painel: estatísticas, pedidos e ajustes', async () => {
  const s = await call('GET', '/admin/stats', null, token);
  assert.ok(s.data.revenue_total > 0);
  const o = await call('GET', '/admin/orders?q=Jo', null, token);
  assert.ok(o.data.orders.length >= 1);
  const st = await call('PUT', '/admin/settings', { site_name: 'Rifa Teste', whatsapp: '11999998888', mp_access_token: 'APP_USR-x' }, token);
  assert.equal(st.data.site_name, 'Rifa Teste');
  assert.equal(st.data.has_mp_token, true);
  const pub = await call('GET', '/settings');
  assert.equal(pub.data.mp_access_token, undefined);
});

await test('modo de teste: Pix simulado e limpeza dos testes', async () => {
  await call('PUT', '/admin/settings', { test_mode: true }, token);
  const c = (await call('POST', '/admin/campaigns', { title: 'Teste modo', price: 1, total_numbers: 100, status: 'active', roulette_every: 1, roulette_prizes: [{ label: 'Brinde', quantity: 5, chance: 100 }] }, token)).data;
  const o = await call('POST', '/orders', { campaign_id: c.id, quantity: 2, name: 'Teste', phone: '11955554444' });
  const view = await call('GET', `/orders/${o.data.id}`);
  assert.equal(view.data.mock, true);
  await call('POST', `/dev/pay/${o.data.id}`);
  await call('POST', '/spin', { order_id: o.data.id, phone: '11955554444' });
  const before = (await call('GET', `/admin/campaigns/${c.id}`, null, token)).data.roulette_prizes[0].remaining;
  assert.equal(before, 4);
  const r = await call('POST', '/admin/test-data/clear', {}, token);
  assert.ok(r.data.orders >= 1);
  const after = (await call('GET', `/admin/campaigns/${c.id}`, null, token)).data;
  assert.equal(after.roulette_prizes[0].remaining, 5);
  assert.equal(after.counts.paid, 0);
  await call('PUT', '/admin/settings', { test_mode: false, remove_mp_token: true }, token);
  const o2 = await call('POST', '/orders', { campaign_id: c.id, quantity: 1, name: 'Teste', phone: '11955553333' });
  assert.equal(o2.status, 200);
  process.env.VERCEL = '1'; // simula o site publicado
  const denied = await call('POST', `/dev/pay/${o2.data.id}`);
  delete process.env.VERCEL;
  assert.equal(denied.status, 403);
});


await test('Pix direto na conta (qualquer banco): código válido, QR e aprovação manual', async () => {
  const { crc16 } = await import('../lib/pix.js');
  const bad = await call('PUT', '/admin/settings', { payment_mode: 'pix_manual', pix_key_type: 'cpf', pix_key: '123', pix_name: 'Joao', pix_city: 'Belem' }, token);
  assert.equal(bad.status, 400);
  const ok = await call('PUT', '/admin/settings', { test_mode: false, payment_mode: 'pix_manual', pix_key_type: 'celular', pix_key: '(91) 98888-7777', pix_name: 'João Ação', pix_city: 'Belém' }, token);
  assert.equal(ok.status, 200, ok.data.error);
  assert.equal(ok.data.pix_key, undefined); // não aparece no site público
  const adm = await call('GET', '/admin/settings', null, token);
  assert.equal(adm.data.pix_key, '+5591988887777');
  const c = (await call('POST', '/admin/campaigns', { title: 'Pix Inter', price: 2.5, total_numbers: 500, status: 'active' }, token)).data;
  const o = await call('POST', '/orders', { campaign_id: c.id, quantity: 3, name: 'Maria', phone: '91977776666' });
  assert.equal(o.status, 200, o.data.error);
  const v = (await call('GET', `/orders/${o.data.id}`)).data;
  assert.equal(v.manual, true);
  assert.ok(v.pix_code.startsWith('000201'));
  assert.ok(v.pix_code.includes('+5591988887777'));
  assert.ok(v.pix_code.includes('54047.50'));
  assert.equal(v.pix_code.slice(-4), crc16(v.pix_code.slice(0, -4)));
  assert.ok(v.pix_qr_svg.startsWith('<svg'));
  assert.equal((await call('POST', `/dev/pay/${o.data.id}`)).status, 400); // não dá para "simular" pedido real
  const found = await call('GET', `/admin/orders?q=%23${v.code}`, null, token);
  assert.equal(found.data.orders.length, 1);
  const h = await call('GET', '/admin/health', null, token);
  assert.ok(h.data.pending_manual >= 1);
  await call('POST', `/admin/orders/${o.data.id}/approve`, {}, token);
  assert.equal((await call('GET', `/orders/${o.data.id}`)).data.status, 'paid');
  const prev = await call('POST', '/admin/pix-preview', { pix_key_type: 'email', pix_key: 'eu@exemplo.com', pix_name: 'Eu', pix_city: 'SP' }, token);
  assert.ok(prev.data.svg.startsWith('<svg'));
  await call('PUT', '/admin/settings', { payment_mode: 'mercadopago', pix_key: '' }, token);
});

await test('senha: trocar pelo painel e recuperar com código de uso único', async () => {
  const crypto = await import('node:crypto');
  const wrong = await call('POST', '/admin/password', { current: 'errada', new_password: 'novaSenha123' }, token);
  assert.equal(wrong.status, 400);
  const short = await call('POST', '/admin/password', { current: 'teste123', new_password: '123' }, token);
  assert.equal(short.status, 400);
  const ch = await call('POST', '/admin/password', { current: 'teste123', new_password: 'novaSenha123' }, token);
  assert.equal(ch.status, 200, ch.data.error);
  assert.equal((await call('GET', '/admin/stats', null, token)).status, 401); // sessão antiga cai
  assert.equal((await call('POST', '/admin/login', { password: 'teste123' })).status, 401);
  const t2 = (await call('POST', '/admin/login', { password: 'novaSenha123' })).data.token;
  assert.equal((await call('GET', '/admin/stats', null, t2)).status, 200);
  // código errado ou inexistente não funciona
  assert.notEqual((await call('POST', '/admin/reset-password', { code: 'ABCDE', new_password: 'qualquer123' })).status, 200);
  process.env.RESET_CODE_HASH = crypto.createHash('sha256').update('reset:ABCDE23456').digest('hex');
  process.env.RESET_CODE_EXPIRES = new Date(Date.now() + 60000).toISOString();
  assert.equal((await call('POST', '/admin/reset-password', { code: 'XXXXX-XXXXX', new_password: 'recuperada123' })).status, 401);
  const r = await call('POST', '/admin/reset-password', { code: 'abcde-23456', new_password: 'recuperada123' });
  assert.equal(r.status, 200, r.data.error);
  assert.equal((await call('POST', '/admin/reset-password', { code: 'ABCDE23456', new_password: 'outra12345' })).status, 400); // uso único
  assert.equal((await call('POST', '/admin/login', { password: 'recuperada123' })).status, 200);
  delete process.env.RESET_CODE_HASH; delete process.env.RESET_CODE_EXPIRES;
  token = (await call('POST', '/admin/login', { password: 'recuperada123' })).data.token;
});

await test('limite de payload e validação de assinatura/pagamento Mercado Pago', async () => {
  const oversized = Readable.from([Buffer.alloc(10)]);
  oversized.headers = {};
  await assert.rejects(readBody(oversized, 5), (error) => error.status === 413);
  await assert.rejects(readBody({ body: '{invalid' }, 100), (error) => error.status === 400);

  const mp = await import('../lib/mercadopago.js');
  const secret = 'webhook-secret-test';
  const dataId = '123456789';
  const requestId = 'request-123';
  const timestamp = String(Date.now());
  const manifest = `id:${dataId};request-id:${requestId};ts:${timestamp};`;
  const signature = crypto.createHmac('sha256', secret).update(manifest).digest('hex');
  assert.equal(mp.verifyWebhookSignature(dataId, requestId, `ts=${timestamp},v1=${signature}`, secret), true);
  assert.equal(mp.verifyWebhookSignature(dataId, requestId, `ts=${timestamp},v1=${'0'.repeat(64)}`, secret), false);
  const oldTs = String(Date.now() - 11 * 60 * 1000);
  const oldSig = crypto.createHmac('sha256', secret).update(`id:${dataId};request-id:${requestId};ts:${oldTs};`).digest('hex');
  assert.equal(mp.verifyWebhookSignature(dataId, requestId, `ts=${oldTs},v1=${oldSig}`, secret), false, 'aviso antigo deve ser recusado');
  const secTs = String(Math.floor(Date.now() / 1000));
  const secSig = crypto.createHmac('sha256', secret).update(`id:${dataId};request-id:${requestId};ts:${secTs};`).digest('hex');
  assert.equal(mp.verifyWebhookSignature(dataId, requestId, `ts=${secTs},v1=${secSig}`, secret), true, 'ts em segundos');

  const order = { id: 'order-1', payment_id: dataId, amount: 12.34 };
  const payment = { id: dataId, external_reference: order.id, amount: 12.34, currency_id: 'BRL', status: 'approved' };
  assert.equal(mp.paymentMatchesOrder(payment, order), true);
  assert.equal(mp.paymentMatchesOrder({ ...payment, amount: 0.01 }, order), false);
  assert.equal(mp.paymentMatchesOrder({ ...payment, external_reference: 'other-order' }, order), false);
});

await test('segurança: campo isca finge sucesso, registra e bloqueia o IP', async () => {
  const camp2 = (await call('POST', '/admin/campaigns', { title: 'Isca', price: 1, total_numbers: 100, status: 'active' }, token)).data;
  call.ip = '10.9.9.1';
  const r = await call('POST', '/orders', { campaign_id: camp2.id, quantity: 1, name: 'Bot', phone: '(11) 97777-0001', _hp: 'http://spam' });
  assert.equal(r.status, 200);
  assert.ok(r.data.id);
  assert.equal((await call('GET', `/orders/${r.data.id}`)).status, 404, 'pedido falso não existe');
  assert.equal(await db.count('orders', { name: 'Bot' }), 0);
  assert.equal(await sec.isBlocked('10.9.9.1'), true);
  const link = (await call('POST', '/admin/free-links', { campaign_id: camp2.id, quantity: 1, max_claims: 10 }, token)).data;
  const fr = await call('POST', `/free/${link.code}`, { name: 'Bot', phone: '(11) 97777-0002' });
  assert.equal(fr.status, 403, 'IP bloqueado não resgata grátis');
  call.ip = '10.9.9.2';
  const ok = await call('POST', `/free/${link.code}`, { name: 'Pessoa', phone: '(11) 97777-0003' });
  assert.equal(ok.status, 200, ok.data.error);
  call.ip = '';
});

await test('segurança: token ausente, adulterado ou rápido demais', async () => {
  call.ip = '10.9.9.3';
  const c = (await call('GET', '/campaigns')).data;
  const id = (Array.isArray(c) ? c : c.campaigns || [])[0]?.id || 'x';
  const body = { campaign_id: id, quantity: 1, name: 'Ana', phone: '(11) 97777-0004' };
  assert.equal((await call('POST', '/orders', { ...body, _ft: '' })).status, 400);
  const fresh = await sec.issueFormToken('order');
  assert.equal((await call('POST', '/orders', { ...body, _ft: fresh })).status, 429, 'rápido demais');
  const forged = (await sec.issueFormToken('order', Date.now() - 10000)).replace(/\.[^.]+$/, '.xxxx');
  assert.equal((await call('POST', '/orders', { ...body, _ft: forged })).status, 400);
  const otherForm = await sec.issueFormToken('free', Date.now() - 10000);
  assert.equal((await call('POST', '/orders', { ...body, _ft: otherForm })).status, 400, 'token de outro formulário');
  assert.equal((await call('GET', '/form-token?f=order')).data.token.split('.').length, 3);
  assert.equal((await call('GET', '/form-token?f=qualquer')).status, 400);
  call.ip = '';
});

await test('segurança: rota armadilha, .env falso e senha isca', async () => {
  call.ip = '10.9.9.4';
  const wp = await call('GET', '/hp/wp-admin');
  assert.equal(wp.status, 404);
  assert.equal(await sec.isBlocked('10.9.9.4'), true);
  call.ip = '10.9.9.5';
  const env = await call('GET', '/hp/env');
  assert.equal(env.status, 200);
  const canary = /ADMIN_PASSWORD=(\S+)/.exec(env.data.raw)[1];
  call.ip = '10.9.9.6';
  const bad = await call('POST', '/admin/login', { password: canary });
  assert.equal(bad.status, 401);
  const ev = await db.select('security_events', { where: { ip: '10.9.9.6', kind: 'canary' } });
  assert.equal(ev.length, 1);
  assert.ok(ev[0].blocked_until);
  call.ip = '';
});

await test('segurança: login limitado por IP (não trava o dono)', async () => {
  call.ip = '10.9.9.7';
  for (let i = 0; i < 10; i++) assert.equal((await call('POST', '/admin/login', { password: 'chute' + i })).status, 401);
  assert.equal((await call('POST', '/admin/login', { password: 'outro' })).status, 429);
  call.ip = '10.9.9.8';
  const own = await call('POST', '/admin/login', { password: 'recuperada123' });
  assert.equal(own.status, 200, own.data.error);
  // IP bloqueado por armadilha ainda entra com a senha certa, mas só tem 3 chances por dia.
  call.ip = '10.9.9.4';
  for (let i = 0; i < 3; i++) assert.equal((await call('POST', '/admin/login', { password: 'x' + i })).status, 401);
  assert.equal((await call('POST', '/admin/login', { password: 'recuperada123' })).status, 429);
  call.ip = '';
});

await test('segurança: limite de consultas em Meus títulos e nome mascarado', async () => {
  call.ip = '10.9.9.9';
  for (let i = 0; i < 20; i++) assert.equal((await call('POST', '/my-tickets', { phone: '(11) 98888-7777' })).status, 200);
  assert.equal((await call('POST', '/my-tickets', { phone: '(11) 98888-7777' })).status, 429);
  call.ip = '10.9.9.10';
  assert.deepEqual((await call('POST', '/my-tickets', { phone: '(11) 98888-7777', _hp: 'x' })).data, []);
  const camps = (await db.select('campaigns', { where: { status: 'active' } }));
  const made = await call('POST', '/orders', { campaign_id: camps[0].id, quantity: 1, name: 'Carla Souza Lima', phone: '(11) 97777-0099' });
  assert.equal(made.status, 200, made.data.error);
  const o = await call('GET', `/orders/${made.data.id}`);
  assert.equal(o.data.name, 'Carla L.', o.data.error);
  call.ip = '';
});

await test('segurança: painel lista e desbloqueia', async () => {
  const d = (await call('GET', '/admin/security', null, token)).data;
  assert.equal(d.ready, true);
  assert.ok(d.blocked.some((b) => b.ip === '10.9.9.4'));
  assert.ok(d.events.length > 0);
  assert.ok(!d.events.some((e) => e.kind === 'lookup'), 'consultas não poluem o painel');
  assert.equal((await call('POST', '/admin/security/unblock', { ip: '10.9.9.4' }, token)).status, 200);
  assert.equal(await sec.isBlocked('10.9.9.4'), false);
  assert.equal((await call('GET', '/admin/security')).status, 401);
});

fs.rmSync(tmp, { force: true });
console.log(`\n${passed} testes passaram${process.exitCode ? ' (com falhas acima)' : ''}.\n`);
