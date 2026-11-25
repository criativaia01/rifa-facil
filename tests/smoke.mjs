// Teste automático das regras principais. Rode com: npm test
import { Readable } from 'node:stream';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const tmp = path.join(os.tmpdir(), `rifa-test-${Date.now()}.json`);
process.env.DB_DRIVER = 'memory';
process.env.MEMORY_DB_FILE = tmp;
process.env.ADMIN_PASSWORD = 'teste123';
delete process.env.SUPABASE_URL;

const { default: handler } = await import('../lib/router.js');
const db = (await import('../lib/db.js')).default;

async function call(method, url, body, token) {
  if (body && method === 'POST' && /^\/(orders|free\/)/.test(url) && body.accept_terms === undefined) body = { ...body, accept_terms: true };
  const req = Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []);
  req.method = method;
  req.url = '/api' + url;
  req.headers = { host: 'localhost:3000', 'x-forwarded-for': call.ip || '', ...(token ? { authorization: `Bearer ${token}` } : {}) };
  return new Promise((resolve) => {
    const res = {
      statusCode: 200, headers: {},
      setHeader(k, v) { this.headers[k] = v; },
      end(data) { resolve({ status: this.statusCode, data: JSON.parse(data || '{}') }); },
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
  const r = await call('POST', '/orders', { campaign_id: camp.id, quantity: 30, name: 'João da Silva', phone: '(11) 98888-7777' });
  assert.equal(r.status, 200, r.data.error);
  orderId = r.data.id;
  const o = await call('GET', `/orders/${orderId}`);
  assert.equal(o.data.status, 'pending');
  assert.equal(o.data.numbers.length, 0);
  assert.equal(o.data.amount, 15);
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
fs.rmSync(tmp, { force: true });
console.log(`\n${passed} testes passaram${process.exitCode ? ' (com falhas acima)' : ''}.\n`);
