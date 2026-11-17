// Acesso ao banco Supabase pela API REST (PostgREST), sem bibliotecas extras.
import { HttpError } from './util.js';

const URL_BASE = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

function headers(extra = {}) {
  // Chaves novas (sb_secret_...) vão só no cabeçalho apikey; as antigas (JWT) também no Authorization.
  return {
    apikey: KEY,
    ...(KEY.startsWith('sb_') ? {} : { Authorization: `Bearer ${KEY}` }),
    'Content-Type': 'application/json',
    ...extra,
  };
}

function fmt(v) {
  if (v === null) return 'null';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  return String(v);
}

function quote(v) {
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return `"${String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

function applyWhere(params, where = {}) {
  for (const [col, cond] of Object.entries(where)) {
    if (cond === undefined) continue;
    if (cond === null) { params.append(col, 'is.null'); continue; }
    if (typeof cond === 'object' && !Array.isArray(cond)) {
      for (const [op, val] of Object.entries(cond)) {
        if (op === 'in') {
          const list = (val || []).map(quote).join(',');
          params.append(col, `in.(${list})`);
        } else if (op === 'is') {
          params.append(col, `is.${fmt(val)}`);
        } else if (op === 'ilike') {
          params.append(col, `ilike.*${String(val).replace(/[*,()]/g, '')}*`);
        } else {
          params.append(col, `${op}.${fmt(val)}`);
        }
      }
    } else {
      params.append(col, `eq.${fmt(cond)}`);
    }
  }
}

async function request(method, table, params, { body, prefer } = {}) {
  if (!URL_BASE || !KEY) {
    throw new HttpError(500, 'Banco não configurado: defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY.');
  }
  const url = `${URL_BASE}/rest/v1/${table}${params.toString() ? '?' + params : ''}`;
  const h = headers(prefer ? { Prefer: prefer } : {});
  const resp = await fetch(url, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
  const text = await resp.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!resp.ok) {
    const msg = (data && (data.message || data.error)) || `Erro no banco (${resp.status})`;
    const err = new HttpError(resp.status === 409 ? 409 : 500, msg);
    err.code = data && data.code;
    throw err;
  }
  return { data, resp };
}

export async function select(table, { where, order, limit, offset, columns = '*' } = {}) {
  const params = new URLSearchParams();
  params.set('select', columns);
  applyWhere(params, where);
  if (order) params.set('order', order.replace(':', '.'));
  if (limit !== undefined) params.set('limit', String(limit));
  if (offset) params.set('offset', String(offset));
  const { data } = await request('GET', table, params);
  return data || [];
}

export async function selectAll(table, opts = {}) {
  const pageSize = 1000;
  let all = [];
  for (let offset = 0; ; offset += pageSize) {
    const rows = await select(table, { ...opts, limit: pageSize, offset });
    all = all.concat(rows);
    if (rows.length < pageSize) break;
  }
  return all;
}

export async function count(table, where = {}) {
  const params = new URLSearchParams();
  params.set('select', 'id');
  applyWhere(params, where);
  params.set('limit', '1');
  const { resp } = await request('GET', table, params, { prefer: 'count=exact' });
  const range = resp.headers.get('content-range') || '*/0';
  return parseInt(range.split('/')[1], 10) || 0;
}

export async function insert(table, rows, { ignoreDuplicates = false, onConflict } = {}) {
  const list = Array.isArray(rows) ? rows : [rows];
  if (!list.length) return [];
  const params = new URLSearchParams();
  let prefer = 'return=representation';
  if (ignoreDuplicates) {
    prefer += ',resolution=ignore-duplicates';
    if (onConflict) params.set('on_conflict', onConflict);
  }
  const { data } = await request('POST', table, params, { body: list, prefer });
  return data || [];
}

export async function update(table, where, patch) {
  const params = new URLSearchParams();
  applyWhere(params, where);
  const { data } = await request('PATCH', table, params, { body: patch, prefer: 'return=representation' });
  return data || [];
}

export async function remove(table, where) {
  const params = new URLSearchParams();
  applyWhere(params, where);
  const { data } = await request('DELETE', table, params, { prefer: 'return=representation' });
  return data || [];
}
