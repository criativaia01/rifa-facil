// Regras de negócio: reserva de números, pagamentos, roleta, números grátis, sorteio.
import db from './db.js';
import * as mp from './mercadopago.js';
import { brCode, normalizeKey, orderCode } from './pix.js';
import { qrSvg } from './qrcode.js';
import { fail, randomInt, nowIso, money, maskName, padNumber, uid } from './util.js';

// ---------------------------------------------------------------- Configurações
export const DEFAULT_SETTINGS = {
  site_name: 'Minha Rifa',
  logo_url: '',
  primary_color: '#d94331',
  background_color: '#f2f5ef',
  whatsapp: '',
  whatsapp_message: 'Olá! Vim pelo site e tenho uma dúvida.',
  instagram: '',
  reserve_minutes: 15,
  footer_text: '',
  privacy_text: '',
  terms_text: '',
  refund_text: '',
  company_name: '',
  company_document: '',
  company_city: '',
  company_address: '',
  contact_email: '',
  authorization_number: '', // certificado de autorização (Lei 5.768/1971), quando houver
  dpo_name: '', // encarregado de dados (LGPD, art. 41)
  dpo_email: '',
  test_mode: false,
  payment_mode: 'mercadopago', // 'mercadopago' (automático) ou 'pix_manual' (Pix direto na conta do dono)
  pix_key: '',
  pix_key_type: '',
  pix_name: '',
  pix_city: '',
  mp_access_token: '',
};

export async function getSettings({ withSecrets = false } = {}) {
  const rows = await db.select('settings', { where: { key: 'site' } });
  const value = { ...DEFAULT_SETTINGS, ...((rows[0] && rows[0].value) || {}) };
  if (value.primary_color === '#d32f2f') value.primary_color = DEFAULT_SETTINGS.primary_color;
  if (value.background_color === '#111827') value.background_color = DEFAULT_SETTINGS.background_color;
  if (!withSecrets) {
    value.has_mp_token = !!value.mp_access_token;
    delete value.mp_access_token;
    delete value.pix_key;
    delete value.pix_key_type;
    delete value.pix_name;
    delete value.pix_city;
  }
  return value;
}

export async function saveSettings(patch) {
  const current = await getSettings({ withSecrets: true });
  const next = { ...current };
  for (const k of Object.keys(DEFAULT_SETTINGS)) {
    if (k === 'mp_access_token') continue;
    if (patch[k] !== undefined) next[k] = patch[k];
  }
  if (typeof patch.mp_access_token === 'string' && patch.mp_access_token.trim()) {
    next.mp_access_token = patch.mp_access_token.trim();
  }
  if (patch.remove_mp_token) next.mp_access_token = '';
  next.test_mode = !!next.test_mode;
  if (!['mercadopago', 'pix_manual'].includes(next.payment_mode)) next.payment_mode = 'mercadopago';
  if (next.pix_key || next.payment_mode === 'pix_manual') {
    if (!next.pix_key) fail(400, 'Informe a sua chave Pix para receber direto na sua conta.');
    next.pix_key = normalizeKey(next.pix_key, next.pix_key_type);
    if (!String(next.pix_name || '').trim()) fail(400, 'Informe o nome do recebedor do Pix.');
    if (!String(next.pix_city || '').trim()) fail(400, 'Informe a cidade do recebedor do Pix.');
  }
  next.reserve_minutes = Math.min(Math.max(parseInt(next.reserve_minutes, 10) || 15, 5), 1440);
  const exists = await db.select('settings', { where: { key: 'site' } });
  if (exists.length) await db.update('settings', { key: 'site' }, { value: next });
  else await db.insert('settings', { key: 'site', value: next });
  return getSettings();
}

async function mpToken() {
  const s = await getSettings({ withSecrets: true });
  return s.mp_access_token || process.env.MP_ACCESS_TOKEN || '';
}

// ---------------------------------------------------------------- Campanhas
export async function getCampaign(idOrSlug) {
  const isUuid = /^[0-9a-f-]{36}$/i.test(idOrSlug);
  const rows = await db.select('campaigns', { where: isUuid ? { id: idOrSlug } : { slug: idOrSlug } });
  if (!rows.length) fail(404, 'Campanha não encontrada.');
  return rows[0];
}

export async function campaignCounts(campaignId) {
  const [paid, pendingOrders] = await Promise.all([
    db.count('tickets', { campaign_id: campaignId }),
    db.selectAll('orders', { where: { campaign_id: campaignId, status: 'pending', expires_at: { gt: nowIso() } }, columns: 'quantity' }),
  ]);
  const pending = pendingOrders.reduce((sum, o) => sum + (o.quantity || 0), 0);
  // "reserved" mantido por compatibilidade: quantidade em pedidos aguardando pagamento.
  return { paid, pending, reserved: pending };
}

// Garante que não vendemos mais números do que existem: conta os números já
// vendidos + os pedidos aguardando pagamento feitos antes deste.
async function checkCapacity(campaign, orderId, qty) {
  const [sold, pending] = await Promise.all([
    db.count('tickets', { campaign_id: campaign.id }),
    db.selectAll('orders', { where: { campaign_id: campaign.id, status: 'pending', expires_at: { gt: nowIso() } }, columns: 'id,quantity,seq' }),
  ]);
  const me = pending.find((o) => o.id === orderId);
  const ahead = pending.filter((o) => o.id !== orderId && (!me || Number(o.seq) < Number(me.seq))).reduce((sum, o) => sum + o.quantity, 0);
  const left = campaign.total_numbers - sold - ahead;
  if (qty > left) fail(409, left > 0 ? `Só restam ${left} números disponíveis.` : 'Números esgotados.');
}

// ---------------------------------------------------------------- Sorteio dos números do comprador
// Os números só são sorteados quando o pagamento é confirmado (não há reserva).
// Sorteia números livres de forma aleatória. A restrição única (campanha, número)
// no banco garante que dois compradores nunca recebam o mesmo número.
export async function allocateNumbers(campaign, orderId, qty, status) {
  const total = campaign.total_numbers;
  const used = await db.count('tickets', { campaign_id: campaign.id });
  if (used + qty > total) {
    fail(409, `Só restam ${Math.max(total - used, 0)} números disponíveis.`);
  }
  const got = new Set();
  for (let round = 0; round < 60 && got.size < qty; round++) {
    const need = qty - got.size;
    const othersUsed = round === 0 ? used : (await db.count('tickets', { campaign_id: campaign.id })) - got.size;
    const remaining = total - othersUsed - got.size;
    let candidates = [];
    if (remaining <= need * 4 || remaining < total * 0.1) {
      // Poucos números livres: busca os ocupados e escolhe entre os livres.
      const taken = await db.selectAll('tickets', { where: { campaign_id: campaign.id }, columns: 'number' });
      const takenSet = new Set(taken.map((t) => t.number));
      const free = [];
      for (let n = 0; n < total; n++) if (!takenSet.has(n)) free.push(n);
      for (let i = free.length - 1; i > 0; i--) {
        const j = randomInt(i + 1);
        [free[i], free[j]] = [free[j], free[i]];
      }
      candidates = free.slice(0, need);
      if (candidates.length < need) {
        // Outro pagamento está terminando de sortear números agora: espera e tenta de novo.
        await new Promise((r) => setTimeout(r, 50 + randomInt(200)));
        continue;
      }
    } else {
      const pick = new Set();
      while (pick.size < need) {
        const n = randomInt(total);
        if (!got.has(n)) pick.add(n);
      }
      candidates = [...pick];
    }
    const rows = candidates.map((n) => ({ campaign_id: campaign.id, order_id: orderId, number: n, status }));
    const inserted = await db.insert('tickets', rows, { ignoreDuplicates: true, onConflict: 'campaign_id,number' });
    for (const r of inserted) got.add(r.number);
  }
  if (got.size < qty) {
    await db.remove('tickets', { order_id: orderId });
    const left = Math.max(total - (await db.count('tickets', { campaign_id: campaign.id })), 0);
    fail(409, left ? `Só restam ${left} números disponíveis.` : 'Números esgotados.');
  }
  return [...got].sort((a, b) => a - b);
}

// ---------------------------------------------------------------- Expiração de reservas
export async function expirePending(campaignId) {
  const where = { status: 'pending', expires_at: { lt: nowIso() } };
  if (campaignId) where.campaign_id = campaignId;
  const stale = await db.select('orders', { where, limit: 200 });
  for (const o of stale) {
    const changed = await db.update('orders', { id: o.id, status: 'pending' }, { status: 'expired' });
    if (changed.length) await db.remove('tickets', { order_id: o.id });
  }
  return stale.length;
}

// ---------------------------------------------------------------- Pedidos
function spinsFor(campaign, qty, isFree) {
  const every = parseInt(campaign.roulette_every, 10) || 0;
  if (isFree || every <= 0) return 0;
  return Math.floor(qty / every);
}

export async function createOrder({ campaignId, quantity, name, phone, email, baseUrl, acceptTerms, ip }) {
  if (!acceptTerms) fail(400, 'Para participar, aceite os Termos de uso e confirme que tem 18 anos ou mais.');
  const campaign = await getCampaign(campaignId);
  if (campaign.status !== 'active') fail(400, 'Esta campanha não está aceitando participações.');
  const qty = parseInt(quantity, 10) || 0;
  const min = campaign.min_qty || 1;
  const max = campaign.max_qty || 100000;
  if (qty < min) fail(400, `A quantidade mínima é ${min}.`);
  if (qty > max) fail(400, `A quantidade máxima por pedido é ${max}.`);
  if (!String(name || '').trim()) fail(400, 'Informe seu nome.');

  await expirePending(campaign.id);
  const pendingSame = await db.count('orders', { campaign_id: campaign.id, phone, status: 'pending' });
  if (pendingSame >= 3) fail(429, 'Você já tem pedidos aguardando pagamento. Pague ou aguarde expirar.');
  // Proteção contra quem tenta reservar todos os números com telefones falsos.
  if (ip) {
    const pendingIp = await db.count('orders', { ip, status: 'pending' });
    if (pendingIp >= 6) fail(429, 'Muitos pedidos aguardando pagamento a partir desta conexão. Pague ou aguarde alguns minutos.');
  }

  const settings = await getSettings({ withSecrets: true });
  const minutes = settings.reserve_minutes || 15;
  const usesMercadoPago = !settings.test_mode && settings.payment_mode !== 'pix_manual';
  const paymentMinutes = Math.max(minutes + 1, 31);
  const expiresAt = new Date(Date.now() + (usesMercadoPago ? paymentMinutes : minutes) * 60000).toISOString();
  const amount = money(qty * Number(campaign.price));
  const id = uid();
  await db.insert('orders', {
    id,
    campaign_id: campaign.id,
    name: String(name).trim().slice(0, 80),
    phone,
    email: email ? String(email).trim().slice(0, 120) : null,
    quantity: qty,
    amount,
    status: 'pending',
    is_free: false,
    ip: ip || null,
    expires_at: expiresAt,
    spins_total: 0,
    spins_used: 0,
  });

  try {
    await checkCapacity(campaign, id, qty);
    let pix;
    if (!settings.test_mode && settings.payment_mode === 'pix_manual') {
      // Pix direto na conta do dono (qualquer banco). O dono confirma no painel.
      if (!settings.pix_key) fail(500, 'Pagamento indisponível: o dono do site ainda não cadastrou a chave Pix.');
      const code = orderCode(id);
      pix = {
        id: 'manual-' + id,
        qr_code: brCode({ key: settings.pix_key, name: settings.pix_name, city: settings.pix_city, amount, description: 'Pedido ' + code }),
        qr_code_base64: null,
      };
    } else {
      const token = settings.mp_access_token || process.env.MP_ACCESS_TOKEN || '';
      const host = baseUrl ? new URL(baseUrl).hostname : 'cliente.com.br';
      pix = await mp.createPix({
        token,
        mock: !!settings.test_mode,
        amount,
        description: `${campaign.title} - ${qty} título(s)`,
        orderId: id,
        payerEmail: email || `cliente${phone}@${host.replace(/^www\./, '')}`,
        payerName: name,
        notificationUrl: baseUrl ? `${baseUrl}/api/webhook/mercadopago` : '',
        // Mantenha os números reservados até o Pix deixar de ser válido.
        expiresAt: expiresAt.replace('Z', '-00:00'),
      });
    }
    await db.update('orders', { id }, {
      payment_id: pix.id,
      pix_code: pix.qr_code,
      pix_qr_base64: pix.qr_code_base64,
    });
  } catch (err) {
    await db.remove('tickets', { order_id: id });
    await db.remove('orders', { id });
    throw err;
  }
  return id;
}

export async function confirmPayment(orderId) {
  const rows = await db.select('orders', { where: { id: orderId } });
  const order = rows[0];
  if (!order) return null;
  if (order.status === 'paid') return order;
  const campaign = await getCampaign(order.campaign_id);
  const spins = spinsFor(campaign, order.quantity, order.is_free);
  const patch = { status: 'paid', paid_at: nowIso(), spins_total: spins };

  // Pago (no prazo ou depois dele): marca como pago e só então sorteia os números.
  if (['pending', 'expired', 'cancelled'].includes(order.status)) {
    const changed = await db.update('orders', { id: order.id, status: order.status }, patch);
    if (!changed.length) return confirmPayment(orderId);
    const existing = await db.count('tickets', { order_id: order.id });
    if (existing) {
      // Pedido antigo, de quando havia reserva: os números já existem.
      await db.update('tickets', { order_id: order.id }, { status: 'paid' });
      return changed[0];
    }
    try {
      await allocateNumbers(campaign, order.id, order.quantity, 'paid');
    } catch (e) {
      await db.update('orders', { id: order.id }, { status: 'paid_no_numbers' });
      console.error('Pagamento sem números disponíveis', order.id, e.message);
    }
    return changed[0];
  }
  return order;
}

// Página pública do pedido: nome mascarado (quem descobre o link não vê o nome completo).
export async function getOrderPublic(orderId) {
  const rows = await db.select('orders', { where: { id: orderId } });
  let order = rows[0];
  if (!order) fail(404, 'Pedido não encontrado.');

  if (order.status === 'pending') {
    if (order.payment_id && !/^(mock|manual)-/.test(String(order.payment_id))) {
      const token = await mpToken();
      const pay = await mp.getPayment(token, order.payment_id).catch(() => null);
      if (mp.paymentMatchesOrder(pay, order)) order = (await confirmPayment(order.id)) || order;
    }
    if (order.status === 'pending' && new Date(order.expires_at) < new Date()) {
      await expirePending(order.campaign_id);
      order = (await db.select('orders', { where: { id: orderId } }))[0];
    }
  }
  const campaign = await getCampaign(order.campaign_id);
  const tickets = await db.selectAll('tickets', { where: { order_id: order.id }, order: 'number.asc', columns: 'number' });
  return {
    id: order.id,
    status: order.status,
    name: maskName(order.name),
    quantity: order.quantity,
    amount: Number(order.amount),
    is_free: order.is_free,
    expires_at: order.expires_at,
    paid_at: order.paid_at,
    created_at: order.created_at,
    pix_code: order.status === 'pending' ? order.pix_code : null,
    pix_qr_base64: order.status === 'pending' ? order.pix_qr_base64 : null,
    pix_qr_svg: order.status === 'pending' && order.pix_code && !order.pix_qr_base64 ? qrSvg(order.pix_code) : null,
    mock: String(order.payment_id || '').startsWith('mock-'),
    manual: String(order.payment_id || '').startsWith('manual-'),
    code: orderCode(order.id),
    spins_total: order.spins_total || 0,
    spins_used: order.spins_used || 0,
    numbers: tickets.map((t) => padNumber(t.number, campaign.total_numbers)),
    campaign: { id: campaign.id, slug: campaign.slug, title: campaign.title, image: (campaign.images || [])[0] || '' },
  };
}

export async function ordersByPhone(phone) {
  const orders = await db.select('orders', {
    where: { phone, status: { in: ['pending', 'paid', 'paid_no_numbers'] } },
    order: 'created_at.desc',
    limit: 100,
  });
  const out = [];
  const cache = {};
  for (const o of orders) {
    if (o.status === 'pending' && new Date(o.expires_at) < new Date()) continue;
    cache[o.campaign_id] = cache[o.campaign_id] || (await getCampaign(o.campaign_id).catch(() => null));
    const c = cache[o.campaign_id];
    if (!c) continue;
    const tickets = await db.selectAll('tickets', { where: { order_id: o.id }, order: 'number.asc', columns: 'number' });
    out.push({
      id: o.id,
      status: o.status,
      quantity: o.quantity,
      amount: Number(o.amount),
      is_free: o.is_free,
      created_at: o.created_at,
      spins_total: o.spins_total || 0,
      spins_used: o.spins_used || 0,
      numbers: tickets.map((t) => padNumber(t.number, c.total_numbers)),
      campaign: { id: c.id, slug: c.slug, title: c.title, image: (c.images || [])[0] || '', status: c.status },
    });
  }
  return out;
}

// ---------------------------------------------------------------- Roleta instantânea
export async function spin(orderId, phone) {
  const rows = await db.select('orders', { where: { id: orderId } });
  const order = rows[0];
  if (!order || order.phone !== phone) fail(404, 'Pedido não encontrado.');
  if (order.status !== 'paid') fail(400, 'O pedido precisa estar pago para girar a roleta.');
  const used = order.spins_used || 0;
  if (used >= (order.spins_total || 0)) fail(400, 'Você não tem giros disponíveis neste pedido.');
  const claimed = await db.update('orders', { id: order.id, spins_used: used }, { spins_used: used + 1 });
  if (!claimed.length) fail(409, 'Tente novamente.');

  const prizes = await db.select('roulette_prizes', {
    where: { campaign_id: order.campaign_id, remaining: { gt: 0 } },
    order: 'created_at.asc',
  });
  const roll = randomInt(1000000) / 10000; // 0 a 99,9999
  let acc = 0;
  let won = null;
  for (const p of prizes) {
    acc += Number(p.chance) || 0;
    if (roll < acc) { won = p; break; }
  }
  if (won) {
    const dec = await db.update('roulette_prizes', { id: won.id, remaining: won.remaining }, { remaining: won.remaining - 1 });
    if (!dec.length) won = null;
  }
  await db.insert('spins', {
    order_id: order.id,
    campaign_id: order.campaign_id,
    prize_id: won ? won.id : null,
    prize_label: won ? won.label : null,
    won: !!won,
    name: order.name,
    phone: order.phone,
  });
  return {
    won: !!won,
    prize: won ? won.label : null,
    spins_left: (order.spins_total || 0) - used - 1,
    labels: prizes.map((p) => p.label),
  };
}

// ---------------------------------------------------------------- Números grátis
export async function getFreeLink(code) {
  const rows = await db.select('free_links', { where: { code: String(code || '').toUpperCase() } });
  const link = rows[0];
  if (!link) fail(404, 'Link de números grátis não encontrado.');
  const campaign = await getCampaign(link.campaign_id);
  const claims = await db.count('free_claims', { link_id: link.id });
  return { link, campaign, claims };
}

export async function claimFree({ code, name, phone, acceptTerms }) {
  if (!acceptTerms) fail(400, 'Para participar, aceite os Termos de uso e confirme que tem 18 anos ou mais.');
  const { link, campaign, claims } = await getFreeLink(code);
  if (!link.active) fail(400, 'Esta promoção foi encerrada.');
  if (link.expires_at && new Date(link.expires_at) < new Date()) fail(400, 'Esta promoção expirou.');
  if (campaign.status !== 'active') fail(400, 'A campanha desta promoção não está ativa.');
  if (link.max_claims > 0 && claims >= link.max_claims) fail(400, 'Os números grátis desta promoção acabaram.');
  if (!String(name || '').trim()) fail(400, 'Informe seu nome.');

  const claim = await db.insert('free_claims', { link_id: link.id, phone }, { ignoreDuplicates: true, onConflict: 'link_id,phone' });
  if (!claim.length) fail(400, 'Este telefone já resgatou os números desta promoção.');

  const id = uid();
  try {
    await db.insert('orders', {
      id,
      campaign_id: campaign.id,
      name: String(name).trim().slice(0, 80),
      phone,
      quantity: link.quantity,
      amount: 0,
      status: 'paid',
      is_free: true,
      free_link_id: link.id,
      paid_at: nowIso(),
      expires_at: nowIso(),
      spins_total: 0,
      spins_used: 0,
    });
    await checkCapacity(campaign, id, link.quantity);
    await allocateNumbers(campaign, id, link.quantity, 'paid');
    await db.update('free_claims', { id: claim[0].id }, { order_id: id });
  } catch (err) {
    await db.remove('tickets', { order_id: id });
    await db.remove('orders', { id });
    await db.remove('free_claims', { id: claim[0].id });
    throw err;
  }
  return id;
}

// ---------------------------------------------------------------- Visão pública da campanha
export async function campaignPublic(c, { full = true } = {}) {
  const counts = await campaignCounts(c.id);
  const base = {
    id: c.id,
    slug: c.slug,
    title: c.title,
    subtitle: c.subtitle,
    images: c.images || [],
    price: Number(c.price),
    total_numbers: c.total_numbers,
    status: c.status,
    show_progress: c.show_progress,
    progress: c.total_numbers ? Math.min(100, Math.floor((counts.paid / c.total_numbers) * 1000) / 10) : 0,
    available: Math.max(c.total_numbers - counts.paid - counts.pending, 0),
    draw_date: c.draw_date,
    featured: c.featured,
    extras: c.extras || {},
    winner: c.winner_number !== null && c.winner_number !== undefined
      ? { number: padNumber(c.winner_number, c.total_numbers), name: maskName(c.winner_name) }
      : null,
  };
  if (!full) return base;

  const [prizeNumbers, roulettePrizes, recentSpins] = await Promise.all([
    db.select('prize_numbers', { where: { campaign_id: c.id }, order: 'number.asc' }),
    db.select('roulette_prizes', { where: { campaign_id: c.id }, order: 'created_at.asc' }),
    db.select('spins', { where: { campaign_id: c.id, won: true }, order: 'created_at.desc', limit: 20 }),
  ]);
  let winnersByNumber = {};
  if (prizeNumbers.length) {
    const tickets = await db.select('tickets', {
      where: { campaign_id: c.id, status: 'paid', number: { in: prizeNumbers.map((p) => p.number) } },
    });
    const orderIds = [...new Set(tickets.map((t) => t.order_id))];
    const orders = orderIds.length ? await db.select('orders', { where: { id: { in: orderIds } } }) : [];
    const byId = Object.fromEntries(orders.map((o) => [o.id, o]));
    for (const t of tickets) if (byId[t.order_id]) winnersByNumber[t.number] = maskName(byId[t.order_id].name);
  }
  return {
    ...base,
    description: c.description,
    draw_info: c.draw_info,
    min_qty: c.min_qty,
    max_qty: c.max_qty,
    packages: c.packages || [],
    roulette_every: c.roulette_every || 0,
    prize_numbers: prizeNumbers.map((p) => ({
      number: padNumber(p.number, c.total_numbers),
      prize: p.prize,
      winner: winnersByNumber[p.number] || null,
    })),
    roulette: {
      prizes: roulettePrizes.map((p) => ({ label: p.label, quantity: p.quantity, remaining: p.remaining })),
      winners: recentSpins.map((s) => ({ prize: s.prize_label, name: maskName(s.name), at: s.created_at })),
    },
  };
}

// ---------------------------------------------------------------- Sorteio
export async function drawWinner(campaignId, { number, random, nearest = true }) {
  const c = await getCampaign(campaignId);
  let ticket = null;
  let note = '';
  if (random) {
    const total = await db.count('tickets', { campaign_id: c.id, status: 'paid' });
    if (!total) fail(400, 'Nenhum número pago nesta campanha.');
    const k = randomInt(total);
    ticket = (await db.select('tickets', { where: { campaign_id: c.id, status: 'paid' }, order: 'number.asc', offset: k, limit: 1 }))[0];
    note = 'Sorteado aleatoriamente pelo sistema.';
  } else {
    const n = parseInt(number, 10);
    if (!Number.isFinite(n) || n < 0 || n >= c.total_numbers) fail(400, 'Número inválido para esta campanha.');
    ticket = (await db.select('tickets', { where: { campaign_id: c.id, status: 'paid', number: n } }))[0];
    if (!ticket && nearest) {
      const [up, down] = await Promise.all([
        db.select('tickets', { where: { campaign_id: c.id, status: 'paid', number: { gt: n } }, order: 'number.asc', limit: 1 }),
        db.select('tickets', { where: { campaign_id: c.id, status: 'paid', number: { lt: n } }, order: 'number.desc', limit: 1 }),
      ]);
      const cands = [...up, ...down].sort((a, b) => Math.abs(a.number - n) - Math.abs(b.number - n) || b.number - a.number);
      ticket = cands[0] || null;
      if (ticket) note = `O número ${padNumber(n, c.total_numbers)} não foi vendido; vale o vendido mais próximo.`;
    }
    if (!ticket) fail(404, 'Esse número não foi vendido.');
  }
  const order = (await db.select('orders', { where: { id: ticket.order_id } }))[0];
  await db.update('campaigns', { id: c.id }, {
    winner_number: ticket.number,
    winner_name: order.name,
    winner_phone: order.phone,
    winner_order_id: order.id,
    status: 'finished',
  });
  return {
    number: padNumber(ticket.number, c.total_numbers),
    name: order.name,
    phone: order.phone,
    note,
  };
}

// ---------------------------------------------------------------- Dados de teste
// Apaga pedidos feitos no modo de teste (Pix simulado), libera os números
// e devolve à roleta os prêmios ganhos nesses testes.
export async function clearTestData() {
  const orders = await db.selectAll('orders', { where: { payment_id: { ilike: 'mock-' } } });
  let prizesBack = 0;
  for (const o of orders) {
    const spins = await db.select('spins', { where: { order_id: o.id, won: true } });
    for (const s of spins) {
      if (!s.prize_id) continue;
      const p = (await db.select('roulette_prizes', { where: { id: s.prize_id } }))[0];
      if (p) { await db.update('roulette_prizes', { id: p.id }, { remaining: Math.min(p.remaining + 1, p.quantity) }); prizesBack++; }
    }
    await db.remove('spins', { order_id: o.id });
    await db.remove('tickets', { order_id: o.id });
    await db.remove('orders', { id: o.id });
  }
  return { orders: orders.length, prizes_back: prizesBack };
}
