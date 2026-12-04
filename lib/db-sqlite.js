import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { HttpError } from './util.js';

const FILE = process.env.SQLITE_DB_FILE || path.join(process.cwd(), 'data', 'rifa.sqlite');
if (FILE !== ':memory:') fs.mkdirSync(path.dirname(FILE), { recursive: true });

const database = new Database(FILE);
database.pragma('journal_mode = WAL');
database.pragma('busy_timeout = 5000');
database.exec(`
  CREATE TABLE IF NOT EXISTS records (
    table_name TEXT NOT NULL,
    id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    seq INTEGER,
    campaign_id TEXT,
    number INTEGER,
    link_id TEXT,
    phone TEXT,
    slug TEXT,
    code TEXT,
    setting_key TEXT,
    data TEXT NOT NULL,
    PRIMARY KEY (table_name, id)
  );
  CREATE UNIQUE INDEX IF NOT EXISTS tickets_campaign_number_uq
    ON records(campaign_id, number) WHERE table_name = 'tickets';
  CREATE UNIQUE INDEX IF NOT EXISTS free_claims_link_phone_uq
    ON records(link_id, phone) WHERE table_name = 'free_claims';
  CREATE UNIQUE INDEX IF NOT EXISTS campaigns_slug_uq
    ON records(slug) WHERE table_name = 'campaigns';
  CREATE UNIQUE INDEX IF NOT EXISTS free_links_code_uq
    ON records(code) WHERE table_name = 'free_links';
  CREATE UNIQUE INDEX IF NOT EXISTS settings_key_uq
    ON records(setting_key) WHERE table_name = 'settings';
  CREATE INDEX IF NOT EXISTS records_table_created_idx ON records(table_name, created_at);
  CREATE INDEX IF NOT EXISTS records_table_campaign_idx ON records(table_name, campaign_id);
  CREATE INDEX IF NOT EXISTS records_table_phone_idx ON records(table_name, phone);
  CREATE INDEX IF NOT EXISTS records_table_code_idx ON records(table_name, code);
  CREATE INDEX IF NOT EXISTS records_table_link_idx ON records(table_name, link_id);
`);

const insertRecord = database.prepare(`
  INSERT INTO records (table_name, id, created_at, seq, campaign_id, number, link_id, phone, slug, code, setting_key, data)
  VALUES (@table_name, @id, @created_at, @seq, @campaign_id, @number, @link_id, @phone, @slug, @code, @setting_key, @data)
`);
const updateRecord = database.prepare(`
  UPDATE records
  SET created_at = @created_at, seq = @seq, campaign_id = @campaign_id, number = @number,
      link_id = @link_id, phone = @phone, slug = @slug, code = @code, setting_key = @setting_key, data = @data
  WHERE table_name = @table_name AND id = @id
`);
const deleteRecord = database.prepare('DELETE FROM records WHERE table_name = ? AND id = ?');

function indexes(table, row) {
  return {
    table_name: table,
    id: String(row.id),
    created_at: String(row.created_at),
    seq: row.seq ?? null,
    campaign_id: row.campaign_id ?? null,
    number: row.number ?? null,
    link_id: row.link_id ?? null,
    phone: row.phone ?? null,
    slug: row.slug ?? null,
    code: row.code ?? null,
    setting_key: row.key ?? null,
    data: JSON.stringify(row),
  };
}

// Colunas que existem de verdade na tabela (com índice). Filtros nelas vão para o SQL;
// o resto do filtro continua no JS (match), então o resultado é sempre o mesmo.
const INDEXED = { id: 'id', campaign_id: 'campaign_id', number: 'number', link_id: 'link_id', phone: 'phone', slug: 'slug', code: 'code', key: 'setting_key', seq: 'seq' };
const bindable = (v) => typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v));
const stmtCache = new Map();

function rowsFor(table, where = {}) {
  const clauses = ['table_name = ?'];
  const params = [table];
  for (const [col, cond] of Object.entries(where || {})) {
    const column = INDEXED[col];
    if (!column || cond === undefined) continue;
    if (bindable(cond)) {
      clauses.push(`${column} = ?`);
      params.push(column === 'id' ? String(cond) : cond);
    } else if (cond && typeof cond === 'object' && Array.isArray(cond.in) && cond.in.length && cond.in.length <= 500 && cond.in.every(bindable)) {
      clauses.push(`${column} IN (${cond.in.map(() => '?').join(',')})`);
      params.push(...cond.in.map((v) => (column === 'id' ? String(v) : v)));
    }
  }
  const sql = `SELECT data FROM records WHERE ${clauses.join(' AND ')}`;
  let stmt = stmtCache.get(sql);
  if (!stmt) {
    stmt = database.prepare(sql);
    if (stmtCache.size < 200) stmtCache.set(sql, stmt);
  }
  return stmt.all(...params).map((row) => JSON.parse(row.data));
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
    const value = row[col] === undefined ? null : row[col];
    if (cond === null) { if (value !== null) return false; continue; }
    if (typeof cond === 'object' && !Array.isArray(cond)) {
      for (const [op, target] of Object.entries(cond)) {
        if (op === 'in' && !(target || []).some((item) => String(item) === String(value))) return false;
        if (op === 'neq' && String(value) === String(target)) return false;
        if (op === 'is' && value !== target) return false;
        if (op === 'lt' && !(value !== null && value < target)) return false;
        if (op === 'lte' && !(value !== null && value <= target)) return false;
        if (op === 'gt' && !(value !== null && value > target)) return false;
        if (op === 'gte' && !(value !== null && value >= target)) return false;
        if (op === 'ilike' && !String(value || '').toLowerCase().includes(String(target).toLowerCase())) return false;
      }
    } else if (String(value) !== String(cond)) {
      return false;
    }
  }
  return true;
}

function constraintError(error) {
  return error && (error.code === 'SQLITE_CONSTRAINT_UNIQUE' || error.code === 'SQLITE_CONSTRAINT_PRIMARYKEY');
}

export async function select(table, { where, order, limit, offset = 0 } = {}) {
  let rows = rowsFor(table, where).filter((row) => match(row, where));
  if (order) {
    const orders = order.split(',').map((item) => item.replace(':', '.').split('.'));
    rows.sort((a, b) => {
      for (const [col, direction] of orders) {
        const result = cmp(a[col], b[col]);
        if (result) return direction === 'desc' ? -result : result;
      }
      return 0;
    });
  }
  return rows.slice(offset, limit !== undefined ? offset + limit : undefined);
}

export const selectAll = (table, opts = {}) => select(table, { ...opts, limit: undefined, offset: 0 });

export async function count(table, where = {}) {
  return rowsFor(table, where).filter((row) => match(row, where)).length;
}

export async function insert(table, rows, { ignoreDuplicates = false } = {}) {
  const list = Array.isArray(rows) ? rows : [rows];
  if (!list.length) return [];
  const out = [];
  try {
    database.transaction(() => {
      for (const raw of list) {
        const row = { id: crypto.randomUUID(), created_at: new Date().toISOString(), ...raw };
        if (table === 'orders' && row.seq === undefined) {
          row.seq = database.prepare("SELECT COALESCE(MAX(seq), 0) + 1 AS next FROM records WHERE table_name = 'orders'").get().next;
        }
        try {
          insertRecord.run(indexes(table, row));
          out.push(row);
        } catch (error) {
          if (ignoreDuplicates && constraintError(error)) continue;
          throw error;
        }
      }
    })();
  } catch (error) {
    if (constraintError(error)) throw new HttpError(409, 'duplicate key value violates unique constraint');
    throw error;
  }
  return out;
}

export async function update(table, where, patch) {
  const out = [];
  try {
    database.transaction(() => {
      for (const current of rowsFor(table, where)) {
        if (!match(current, where)) continue;
        const row = { ...current, ...patch };
        updateRecord.run(indexes(table, row));
        out.push(row);
      }
    })();
  } catch (error) {
    if (constraintError(error)) throw new HttpError(409, 'duplicate key value violates unique constraint');
    throw error;
  }
  return out;
}

export async function remove(table, where) {
  const out = [];
  database.transaction(() => {
    for (const row of rowsFor(table, where)) {
      if (!match(row, where)) continue;
      deleteRecord.run(table, row.id);
      out.push(row);
    }
  })();
  return out;
}