import { assets, seedGames } from './bundle.js';

const gameColumns = 'id,title,genre,players_min,players_max,time_min,time_max,age,price,description';
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const encoder = new TextEncoder();
const days = 7 * 86400;

const hex = bytes => Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
const digest = async value => hex(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
const randomToken = length => hex(crypto.getRandomValues(new Uint8Array(length)));

async function hashPassword(password, salt = randomToken(16)) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: encoder.encode(salt), iterations: 100000 }, key, 256
  );
  return salt + ':' + hex(bits);
}

function sameHash(left, right) {
  const a = encoder.encode(left);
  const b = encoder.encode(right);
  return a.length === b.length && crypto.subtle.timingSafeEqual(a, b);
}

function json(data, status = 200, headers = {}) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}
const failure = (error, status = 400, fields) => json({ error, fields }, status);
const now = () => Math.floor(Date.now() / 1000);

function sessionToken(request) {
  return (request.headers.get('Cookie') || '').match(/(?:^|;\s*)igroteka_session=([a-f0-9]{64})(?:;|$)/)?.[1];
}

function cookie(request, token, maxAge) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return { 'Set-Cookie': 'igroteka_session=' + token + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + maxAge + secure };
}

async function account(request, db) {
  const token = sessionToken(request);
  if (!token) return null;
  return db.prepare('SELECT users.id, users.email FROM users JOIN sessions ON users.id=sessions.user_id WHERE sessions.token_hash=? AND sessions.expires_at>?')
    .bind(await digest(token), now()).first();
}

async function seedCatalog(db) {
  if (await db.prepare('SELECT id FROM games LIMIT 1').first()) return;
  await db.batch(seedGames.map((game, index) => db.prepare(
    'INSERT OR IGNORE INTO games (id,title,genre,players_min,players_max,time_min,time_max,age,price,description) VALUES (?,?,?,?,?,?,?,?,?,?)'
  ).bind(index + 1, ...game)));
}

async function bodyOf(request) {
  const raw = await request.text();
  if (raw.length > 6000) return null;
  try {
    const data = JSON.parse(raw);
    return data && typeof data === 'object' && !Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
}

async function authenticate(request, db, isRegister) {
  const data = await bodyOf(request);
  if (!data) return failure('Проверьте данные формы.');
  const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
  const password = typeof data.password === 'string' ? data.password : '';
  const fields = {};
  if (!emailPattern.test(email) || email.length > 254) fields.email = 'Введите корректный email.';
  if (password.length < 8 || password.length > 128) fields.password = 'Введите от 8 до 128 символов.';
  if (Object.keys(fields).length) return failure('Проверьте поля формы.', 400, fields);

  let user;
  if (isRegister) {
    user = await db.prepare('INSERT INTO users(email,password_hash) VALUES (?,?) ON CONFLICT(email) DO NOTHING RETURNING id,email')
      .bind(email, await hashPassword(password)).first();
    if (!user) return failure('Этот email уже зарегистрирован.', 409, { email: 'Этот email уже зарегистрирован.' });
  } else {
    const record = await db.prepare('SELECT id,email,password_hash FROM users WHERE email=?').bind(email).first();
    const computed = await hashPassword(password, record?.password_hash.split(':')[0] || '00000000000000000000000000000000');
    if (!record || !sameHash(computed, record.password_hash)) return failure('Неверный email или пароль.', 401);
    user = { id: record.id, email: record.email };
  }
  const token = randomToken(32);
  const old = sessionToken(request);
  const statements = [db.prepare('DELETE FROM sessions WHERE expires_at<=?').bind(now())];
  if (old) statements.push(db.prepare('DELETE FROM sessions WHERE token_hash=?').bind(await digest(old)));
  statements.push(db.prepare('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES (?,?,?)')
    .bind(await digest(token), user.id, now() + days));
  await db.batch(statements);
  return json(user, isRegister ? 201 : 200, cookie(request, token, days));
}

async function feedback(request, db) {
  const data = await bodyOf(request);
  if (!data) return failure('Проверьте данные формы.');
  const value = key => typeof data[key] === 'string' ? data[key].trim() : '';
  const name = value('name'), email = value('email'), message = value('message');
  const fields = {};
  if (name.length < 2 || name.length > 80) fields.name = 'Введите имя от 2 до 80 символов.';
  if (!emailPattern.test(email) || email.length > 254) fields.email = 'Введите корректный email.';
  if (message.length < 10 || message.length > 2000) fields.message = 'Введите от 10 до 2000 символов.';
  if (Object.keys(fields).length) return failure('Проверьте поля формы.', 400, fields);
  await db.prepare('INSERT INTO feedback(name,email,message,created_at) VALUES (?,?,?,?)').bind(name, email, message, now()).run();
  return json({ message: 'Сообщение сохранено.' }, 201);
}

async function api(request, env, url) {
  const db = env.DB;
  const { pathname } = url;
  const { method } = request;
  if (method !== 'GET' && request.headers.get('Origin') !== url.origin) return failure('Запрос отклонён.', 403);
  if (method === 'GET' && pathname === '/api/games') {
    await seedCatalog(db);
    const { results } = await db.prepare('SELECT ' + gameColumns + ' FROM games ORDER BY id').all();
    return json(results);
  }
  const game = pathname.match(/^\/api\/games\/(\d{1,9})$/);
  if (method === 'GET' && game) {
    await seedCatalog(db);
    const result = await db.prepare('SELECT ' + gameColumns + ' FROM games WHERE id=?').bind(Number(game[1])).first();
    return result ? json(result) : failure('Игра не найдена.', 404);
  }
  if (method === 'POST' && pathname === '/api/register') return authenticate(request, db, true);
  if (method === 'POST' && pathname === '/api/login') return authenticate(request, db, false);
  if (method === 'POST' && pathname === '/api/feedback') return feedback(request, db);
  if (method === 'POST' && pathname === '/api/logout') {
    const token = sessionToken(request);
    if (token) await db.prepare('DELETE FROM sessions WHERE token_hash=?').bind(await digest(token)).run();
    return json({}, 200, cookie(request, '', 0));
  }
  if (method === 'GET' && pathname === '/api/profile') {
    const user = await account(request, db);
    return user ? json(user) : failure('Войдите в аккаунт.', 401);
  }
  const comparison = pathname.match(/^\/api\/comparison(?:\/(\d{1,9}))?$/);
  if (comparison) {
    const user = await account(request, db);
    if (!user) return failure('Войдите, чтобы сохранить сравнение.', 401);
    if (method === 'GET' && !comparison[1]) {
      const { results } = await db.prepare(
        'SELECT games.* FROM comparisons JOIN games ON games.id=comparisons.game_id WHERE comparisons.user_id=? ORDER BY games.id'
      ).bind(user.id).all();
      return json(results);
    }
    const id = Number(comparison[1]);
    if (id && method === 'PUT') {
      const exists = await db.prepare('SELECT id FROM games WHERE id=?').bind(id).first();
      if (!exists) return failure('Игра не найдена.', 404);
      await db.prepare('INSERT OR IGNORE INTO comparisons(user_id,game_id) VALUES (?,?)').bind(user.id, id).run();
      return json({ message: 'Игра добавлена.' });
    }
    if (id && method === 'DELETE') {
      await db.prepare('DELETE FROM comparisons WHERE user_id=? AND game_id=?').bind(user.id, id).run();
      return json({ message: 'Игра удалена.' });
    }
  }
  return failure('Такого адреса нет.', 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      try {
        return await api(request, env, url);
      } catch (error) {
        console.error(error);
        return failure('Сервис временно недоступен. Попробуйте ещё раз.', 503);
      }
    }
    if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405 });
    const path = url.pathname === '/' ? '/index.html' : url.pathname;
    const exists = Object.hasOwn(assets, path);
    const [type, content, binary] = assets[exists ? path : '/404.html'];
    return new Response(request.method === 'HEAD' ? null : binary ? Uint8Array.from(atob(content), char => char.charCodeAt(0)) : content, {
      status: exists ? 200 : 404,
      headers: {
        'Content-Type': type,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': binary ? 'public, max-age=86400' : 'no-cache',
      }
    });
  }
};
