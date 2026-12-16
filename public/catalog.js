import { $, api, errors, node, status } from './shared.js';
import { gameUrl, playerRange, timeRange, rubles, picture } from './game-view.js';

function card(game) {
  const article = node('article', null, { class: 'card' });
  const cover = node('a', null, { href: gameUrl(game), tabindex: '-1', 'aria-hidden': 'true' });
  const image = picture(game);
  image.loading = 'lazy';
  cover.append(image);
  const content = node('div', null, { class: 'card-content' });
  const title = node('h3', null);
  title.append(node('a', game.title, { href: gameUrl(game) }));
  const bottom = node('div', null, { class: 'card-bottom' });
  bottom.append(node('strong', rubles(game)), node('a', 'Подробнее', {
    href: gameUrl(game), class: 'text-link', 'aria-label': 'Подробнее: ' + game.title,
  }));
  content.append(node('span', game.genre, { class: 'tag' }), title,
    node('p', playerRange(game) + ' чел. · ' + timeRange(game)),
    node('p', game.average_rating === null ? 'Пока без оценок' : 'Средняя оценка: ' + game.average_rating + ' из 5'),
    bottom);
  article.append(cover, content);
  return article;
}

export async function loadCatalog() {
  const games = await api('/api/games');
  const list = $('#game-list');
  const form = $('#filters');
  if (!form) {
    list.replaceChildren(...games.slice(0, 6).map(card));
    status.textContent = '';
    return;
  }
  const favorites = await api('/api/preferences').catch(error => {
    if (error.status === 401) return [];
    throw error;
  });
  const favoriteIds = new Set(favorites.filter(item => item.favorite).map(item => item.game_id));
  function filter(focus = false) {
    const { search, players, minutes, sort, favoriteOnly } = form.elements;
    const fields = {};
    if (!players.validity.valid) fields.players = 'Целое число от 1 до 20.';
    if (!minutes.validity.valid) fields.minutes = 'Целое число от 1 до 600.';
    const invalid = errors(form, fields);
    if (invalid) {
      if (focus) invalid.focus();
      return;
    }
    const query = search.value.trim().toLocaleLowerCase('ru');
    const result = games.filter(game => game.title.toLocaleLowerCase('ru').includes(query)
      && (!players.value || (game.players_min <= +players.value && game.players_max >= +players.value))
      && (!minutes.value || game.time_max <= +minutes.value)
      && (!favoriteOnly.checked || favoriteIds.has(game.id)));
    if (sort.value === 'title') result.sort((a, b) => a.title.localeCompare(b.title, 'ru'));
    if (sort.value === 'time') result.sort((a, b) => a.time_max - b.time_max);
    if (sort.value === 'price') result.sort((a, b) => a.price - b.price);
    status.textContent = result.length ? 'Найдено игр: ' + result.length : 'Подходящих игр нет. Попробуйте изменить условия.';
    list.replaceChildren(...result.map(card));
  }
  form.addEventListener('submit', event => { event.preventDefault(); filter(true); });
  form.addEventListener('input', () => filter());
  form.addEventListener('reset', () => setTimeout(filter, 0));
  filter();
}

