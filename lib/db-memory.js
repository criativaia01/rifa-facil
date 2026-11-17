// Banco local em arquivo JSON, usado só para testar no computador (npm run dev).
// Imita o comportamento do Supabase usado pelo sistema.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { HttpError } from './util.js';

const FILE = process.env.MEMORY_DB_FILE || path.join(process.cwd(), 'data', 'dev-db.json');

const UNIQUE = {
  tickets: [['campaign_id', 'number']],
  free_claims: [['link_id', 'phone']],
  campaigns: [['slug']],
  free_links: [['code']],
  settings: [['key']],
};

let state = null;
function load() {
  if (state) return state;
  try { state = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { state = {}; }
  return state;
}
let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(state));
  }, 50);
}
function tbl(name) {
  const s = load();
  if (!s[name]) s[name] = [];
  return s[name];
}

function cmp(a, b) {
  if (a === b) return 0;
  if (a === null || a === undefined) return 1;
  if (b === null || b === undefined) return -1;
  return a < b ? -1 : 1;
}

function match(row, where = {}) {
  for (const [col, cond] of Object.entries(where)) {
    if (cond === undefined) continue;
    const v = row[col] === undefined ? null : row[col];
    if (cond === null) { if (v !== null) return false; continue; }
    if (typeof cond === 'object' && !Array.isArray(cond)) {
      for (const [op, val] of Object.entries(cond)) {
        if (op === 'in' && !(val || []).some((x) => String(x) === String(v))) return false;
        if (op === 'neq' && String(v) === String(val)) return false;
        if (op === 'is' && v !== val) return false;
        if (op === 'lt' && !(v !== null && v < val)) return false;
        if (op === 'lte' && !(v !== null && v <= val)) return false;
        if (op === 'gt' && !(v !== null && v > val)) return false;
        if (op === 'gte' && !(v !== null && v >= val)) return false;
        if (op === 'ilike' && !String(v || '').toLowerCase().includes(String(val).toLowerCase())) return false;
      }
    } else if (String(v) !== String(cond)) {
      return false;
    }
  }
  return true;
}

const clone = (x) => JSON.parse(JSON.stringify(x));

export async function select(table, { where, order, limit, offset = 0 } = {}) {
  let rows = tbl(table).filter((r) => match(r, where));
  if (order) {
    const orders = order.split(',').map((o) => o.replace(':', '.').split('.'));
    rows = rows.slice().sort((a, b) => {
      for (const [col, dir] of orders) {
        const c = cmp(a[col], b[col]);
        if (c) return dir === 'desc' ? -c : c;
      }
      return 0;
    });
  }
  rows = rows.slice(offset, limit !== undefined ? offset + limit : undefined);
  return clone(rows);
}

export const selectAll = (table, opts = {}) => select(table, { ...opts, limit: undefined, offset: 0 });

export async function count(table, where = {}) {
  return tbl(table).filter((r) => match(r, where)).length;
}

function conflicts(table, row) {
  const keys = UNIQUE[table] || [];
  return tbl(table).some((r) => keys.some((k) => k.every((c) => String(r[c]) === String(row[c]))));
}

export async function insert(table, rows, { ignoreDuplicates = false } = {}) {
  const list = Array.isArray(rows) ? rows : [rows];
  const out = [];
  for (const raw of list) {
    const row = { id: crypto.randomUUID(), created_at: new Date().toISOString(), ...raw };
    if (table === 'orders') { const st = load(); st._seq = (st._seq || 0) + 1; row.seq = st._seq; }
    if (conflicts(table, row)) {
      if (ignoreDuplicates) continue;
      throw new HttpError(409, 'duplicate key value violates unique constraint');
    }
    tbl(table).push(row);
    out.push(row);
  }
  save();
  return clone(out);
}

export async function update(table, where, patch) {
  const out = [];
  for (const r of tbl(table)) {
    if (match(r, where)) { Object.assign(r, patch); out.push(r); }
  }
  save();
  return clone(out);
}

export async function remove(table, where) {
  const t = tbl(table);
  const keep = [];
  const out = [];
  for (const r of t) (match(r, where) ? out : keep).push(r);
  load()[table] = keep;
  save();
  return clone(out);
}
