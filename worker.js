import { assets, seedGames } from './bundle.js';

import { createRateLimiter } from './rate-limit.js';
import { canAddComparison, comparisonLimit } from './comparison-list.js';

const loginLimit = createRateLimiter(10, 900);
const registrationLimit = createRateLimiter(5, 3600);
const averageRating = '(SELECT ROUND(AVG(rating), 1) FROM preferences WHERE game_id=games.id) AS average_rating';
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

function tooManyRequests(retryAfter) {
  return json({ error: 'Слишком много попыток. Попробуйте позже.', retry_after: retryAfter },
    429, { 'Retry-After': String(retryAfter) });
}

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

  const limit = isRegister ? registrationLimit : loginLimit;
  const decision = limit.allow(email);
  if (!decision.allowed) return tooManyRequests(decision.retry_after);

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
  const name = value('name'), email = value('email').toLowerCase(), message = value('message');
  const fields = {};
  if (name.length < 2 || name.length > 80) fields.name = 'Введите имя от 2 до 80 символов.';
  if (!emailPattern.test(email) || email.length > 254) fields.email = 'Введите корректный email.';
  if (message.length < 10 || message.length > 2000) fields.message = 'Введите от 10 до 2000 символов.';
  if (Object.keys(fields).length) return failure('Проверьте поля формы.', 400, fields);
  const sentAt = now();
  const saved = await db.prepare(
    'INSERT INTO feedback(name,email,message,created_at) SELECT ?,?,?,? WHERE (SELECT COUNT(*) FROM feedback WHERE lower(email)=? AND created_at>?) < 3 RETURNING id'
  ).bind(name, email, message, sentAt, email, sentAt - 3600).first();
  if (!saved) {
    const row = await db.prepare('SELECT MIN(created_at) AS oldest FROM feedback WHERE lower(email)=? AND created_at>?')
      .bind(email, sentAt - 3600).first();
    return tooManyRequests(Math.max(1, (row?.oldest ?? sentAt) + 3600 - sentAt));
  }
  return json({ message: 'Сообщение сохранено.' }, 201);
}

async function api(request, env, url) {
  const db = env.DB;
  const { pathname } = url;
  const { method } = request;
  const origin = request.headers.get('Origin');
  const sameOrigin = origin === null ? request.headers.get('Sec-Fetch-Site') === 'same-origin' : origin === url.origin;
  if (method !== 'GET' && !sameOrigin) return failure('Запрос отклонён.', 403);
  if (method === 'GET' && pathname === '/api/games') {
    await seedCatalog(db);
    const { results } = await db.prepare('SELECT ' + gameColumns + ', ' + averageRating + ' FROM games ORDER BY id').all();
    return json(results);
  }
  const game = pathname.match(/^\/api\/games\/(\d{1,9})$/);
  if (method === 'GET' && game) {
    await seedCatalog(db);
    const result = await db.prepare('SELECT ' + gameColumns + ', ' + averageRating + ' FROM games WHERE id=?').bind(Number(game[1])).first();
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
  const preference = pathname.match(/^\/api\/preferences(?:\/(\d{1,9}))?$/);
  if (preference) {
    const user = await account(request, db);
    if (!user) return failure('Войдите, чтобы сохранить оценку или избранное.', 401);
    if (method === 'GET' && !preference[1]) {
      const { results } = await db.prepare('SELECT game_id,rating,favorite FROM preferences WHERE user_id=?')
        .bind(user.id).all();
      return json(results);
    }
    const id = Number(preference[1]);
    if (id && method === 'PUT') {
      const data = await bodyOf(request);
      if (!data || typeof data.favorite !== 'boolean' || (data.rating !== null &&
        (!Number.isInteger(data.rating) || data.rating < 1 || data.rating > 5))) {
        return failure('Оценка должна быть от 1 до 5.');
      }
      if (!await db.prepare('SELECT id FROM games WHERE id=?').bind(id).first()) return failure('Игра не найдена.', 404);
      await db.prepare('INSERT INTO preferences(user_id,game_id,rating,favorite) VALUES (?,?,?,?) ON CONFLICT(user_id,game_id) DO UPDATE SET rating=excluded.rating,favorite=excluded.favorite')
        .bind(user.id, id, data.rating, Number(data.favorite)).run();
      return json({ message: 'Сохранено.' });
    }
  }
  const comparison = pathname.match(/^\/api\/comparison(?:\/(\d{1,9}))?$/);
  if (comparison) {
    const user = await account(request, db);
    if (!user) return failure('Войдите, чтобы сохранить сравнение.', 401);
    if (method === 'GET' && !comparison[1]) {
      const { results } = await db.prepare(
        'SELECT games.* FROM comparisons JOIN games ON games.id=comparisons.game_id WHERE comparisons.user_id=? ORDER BY comparisons.position'
      ).bind(user.id).all();
      return json(results);
    }
    const id = Number(comparison[1]);
    if (id && method === 'PUT') {
      const exists = await db.prepare('SELECT id FROM games WHERE id=?').bind(id).first();
      if (!exists) return failure('Игра не найдена.', 404);
      const { results } = await db.prepare('SELECT game_id FROM comparisons WHERE user_id=?').bind(user.id).all();
      const ids = results.map(row => row.game_id);
      const full = () => json({ error: 'Можно сравнить не больше пяти игр.', code: 'COMPARISON_LIMIT' }, 409);
      if (!canAddComparison(ids, id)) return full();
      if (ids.includes(id)) return json({ message: 'Игра уже в списке.' });
      // Условие в INSERT сохраняет лимит при одновременных запросах.
      const saved = await db.prepare(
        'INSERT OR IGNORE INTO comparisons(user_id,game_id) SELECT ?,? WHERE (SELECT COUNT(*) FROM comparisons WHERE user_id=?) < ? RETURNING game_id'
      ).bind(user.id, id, user.id, comparisonLimit).first();
      if (!saved && !await db.prepare('SELECT game_id FROM comparisons WHERE user_id=? AND game_id=?')
        .bind(user.id, id).first()) return full();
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
