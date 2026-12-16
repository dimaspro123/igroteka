import { DatabaseSync } from 'node:sqlite';

const path = process.argv[2] || process.env.DATABASE_PATH || 'data/igroteka.sqlite';
const db = new DatabaseSync(path, { readOnly: true });
try {
  const messages = db.prepare(
    "SELECT id, name, email, message, datetime(created_at, 'unixepoch') AS utc FROM feedback ORDER BY id DESC"
  ).all();
  console.log(JSON.stringify(messages, null, 2));
} finally {
  db.close();
}
