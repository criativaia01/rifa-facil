import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rifa-sqlite-'));
const databaseFile = path.join(dir, 'test.sqlite');
const result = spawnSync(process.execPath, ['tests/smoke.mjs'], {
  cwd: process.cwd(),
  encoding: 'utf8',
  env: { ...process.env, DB_DRIVER: 'sqlite', SQLITE_DB_FILE: databaseFile },
});

try {
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.error) throw result.error;
  if (result.status !== 0) process.exitCode = result.status || 1;
  else console.log('Smoke test com SQLite passou.');
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}