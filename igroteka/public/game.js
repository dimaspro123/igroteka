import { $, api, formatMoney, node, status } from './shared.js';
import { specs, picture, returnLogin } from './game-view.js';
import { createComparisonList } from './comparison-list.js';

async function loadExchange(game, output, button) {
  button.disabled = true;
  output.textContent = 'Загружаем курс EUR…';
  try {
    const response = await fetch('https://www.cbr-xml-daily.ru/daily_json.js', {
      signal: AbortSignal.timeout(6000), credentials: 'omit',
    });
    if (!response.ok) throw new Error('Курс недоступен');
    const { Valute, Date: date } = await response.json();
    const rate = Valute?.EUR?.Value / Valute?.EUR?.Nominal;
    if (!(rate > 0)) throw new Error('Некорректный курс');
    output.textContent = 'Около ' + formatMoney(game.price / rate, 'EUR') +
      ' · 1 EUR = ' + new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB' }).format(rate) +
      ' · курс ЦБ РФ за ' + new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Moscow' }).format(new Date(date));
  } catch {
    output.textContent = 'Не удалось получить курс ЦБ РФ. Цена в рублях доступна, курс можно запросить повторно.';
  } finally {
    button.disabled = false;
  }
}

export async function loadDetail() {
  const id = new URLSearchParams(location.search).get('id');
  if (!id) {
    status.textContent = 'Выберите игру в каталоге.';
    return;
  }
  if (!/^\d{1,9}$/.test(id)) throw new Error('Игра не найдена.');
  const game = await api('/api/games/' + id);
  $('#game-title').textContent = game.title;
  document.title = game.title + ' · Игротека';
  const detail = $('#game-detail');
  const content = node('div', null);
  const summary = node('dl', null);
  for (const [label, value] of specs) {
    const item = node('div', null);
    item.append(node('dt', label), node('dd', value(game)));
    summary.append(item);
  }
  const add = node('button', 'Добавить к сравнению', { class: 'button', type: 'button' });
  const exchange = node('button', 'Цена в евро', { class: 'button outline', type: 'button' });
  const actions = node('div', null, { class: 'form-actions' });
  actions.append(add, exchange);
  const result = node('p', '', { role: 'status', class: 'form-status' });
  const euro = node('p', '', { role: 'status', class: 'form-status' });
  content.append(node('p', game.description), summary, actions, result, euro);
  detail.append(picture(game), content);
  detail.hidden = false;
  status.textContent = '';
  await showPreferences(game, content);
  exchange.addEventListener('click', () => loadExchange(game, euro, exchange));
  add.addEventListener('click', async () => {
    add.disabled = true;
    result.textContent = 'Сохраняем…';
    try {
      const games = await api('/api/comparison');
      createComparisonList(games.map(item => item.id)).add(game.id);
      await api('/api/comparison/' + game.id, 'PUT');
      result.replaceChildren('Игра в списке. ', node('a', 'Открыть сравнение', { href: '/comparison.html', class: 'text-link' }));
    } catch (error) {
      result.textContent = '';
      if (error.status === 401) {
        result.append('Чтобы сохранить игру, ', node('a', 'войдите в аккаунт', { href: returnLogin, class: 'text-link' }), '.');
      } else {
        result.textContent = error.message;
      }
    } finally {
      add.disabled = false;
    }
  });
}

async function showPreferences(game, content) {
  let preferences;
  try {
    preferences = await api('/api/preferences');
  } catch (error) {
    if (error.status === 401) return;
    content.append(node('p', error.message));
    return;
  }
  const saved = preferences.find(item => item.game_id === game.id);
  const rating = node('select', null, { 'aria-label': 'Ваша оценка' });
  rating.append(node('option', 'Без оценки', { value: '' }));
  for (let score = 1; score <= 5; score++) rating.append(node('option', score, { value: score }));
  rating.value = saved?.rating ?? '';
  const favorite = node('input', null, { type: 'checkbox' });
  favorite.checked = Boolean(saved?.favorite);
  const label = node('label', null, { class: 'checkbox-label' });
  label.append(favorite, 'В избранном');
  const save = node('button', 'Сохранить', { class: 'button outline', type: 'button' });
  const result = node('p', '', { role: 'status' });
  const controls = node('div', null, { class: 'form-actions preferences' });
  controls.append(rating, label, save);
  content.append(controls, result);
  save.addEventListener('click', async () => {
    save.disabled = true;
    try {
      await api('/api/preferences/' + game.id, 'PUT', {
        favorite: favorite.checked, rating: rating.value ? Number(rating.value) : null,
      });
      result.textContent = 'Оценка и избранное сохранены.';
    } catch (error) {
      result.textContent = error.message;
    } finally {
      save.disabled = false;
    }
  });
}

