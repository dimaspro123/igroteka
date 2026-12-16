import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { dirname } from 'node:path';
import { mkdirSync, readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { timingSafeEqual } from "node:crypto";

// В Node.js сравнение с постоянным временем доступно через node:crypto.
crypto.subtle.timingSafeEqual = timingSafeEqual;
import worker from './dist/server/index.js';

const databasePath = process.env.DATABASE_PATH || 'data/igroteka.sqlite';
if (databasePath !== ':memory:') mkdirSync(dirname(databasePath), { recursive: true });
const sqlite = new DatabaseSync(databasePath);
sqlite.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000');
sqlite.exec('BEGIN IMMEDIATE');
try {
  const { user_version } = sqlite.prepare('PRAGMA user_version').get();
  if (user_version === 0) {
    sqlite.exec(readFileSync(new URL('./drizzle/0000_initial.sql', import.meta.url), 'utf8'));
    sqlite.exec('PRAGMA user_version=1');
  }
  if (user_version < 2) {
    sqlite.exec(readFileSync(new URL('./drizzle/0001_review.sql', import.meta.url), 'utf8'));
    sqlite.exec('PRAGMA user_version=2');
  }
  sqlite.exec('COMMIT');
} catch (error) {
  sqlite.exec('ROLLBACK');
  throw error;
}

// D1-compatible interface for the same SQL on a local SQLite file.
const db = {
  prepare(sql) {
    const statement = sqlite.prepare(sql);
    const bind = (...params) => ({
      first: () => statement.get(...params) || null,
      all: () => ({ results: statement.all(...params) }),
      run: () => statement.run(...params),
    });
    return { ...bind(), bind };
  },
  batch(statements) {
    sqlite.exec('BEGIN IMMEDIATE');
    try {
      const results = statements.map(statement => statement.run());
      sqlite.exec('COMMIT');
      return results;
    } catch (error) {
      sqlite.exec('ROLLBACK');
      throw error;
    }
  },
};

const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '0.0.0.0';
http.createServer(async (incoming, outgoing) => {
  try {
    const origin = process.env.PUBLIC_ORIGIN || 'http://' + incoming.headers.host;
    const options = { method: incoming.method, headers: incoming.headers };
    if (!['GET', 'HEAD'].includes(incoming.method)) {
      options.body = Readable.toWeb(incoming);
      options.duplex = 'half';
    }
    const response = await worker.fetch(new Request(new URL(incoming.url, origin), options), { DB: db });
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    outgoing.end(Buffer.from(await response.arrayBuffer()));
  } catch {
    outgoing.writeHead(500).end('Internal server error');
  }
}).listen(port, host, () => console.log('Игротека: http://localhost:' + port));
