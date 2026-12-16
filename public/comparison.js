import { $, api, node, status } from './shared.js';
import { gameUrl, specs, returnLogin } from './game-view.js';

export async function loadComparison() {
  const region = $('#comparison'), action = $('#compare-action');
  let games;
  try {
    games = await api('/api/comparison');
  } catch (error) {
    if (error.status !== 401) throw error;
    status.textContent = 'Войдите, чтобы увидеть и изменить ваш список сравнения.';
    action.textContent = 'Войти';
    action.href = returnLogin;
    return;
  }
  if (!games.length) {
    region.hidden = true;
    status.textContent = 'Список пуст. Откройте карточку игры и добавьте её к сравнению.';
    return;
  }
  status.textContent = 'Игр в списке: ' + games.length;
  const table = node('table', null, { 'aria-label': 'Сравнение характеристик игр' });
  const head = table.createTHead().insertRow();
  const columns = [['Игра', game => node('a', game.title, { href: gameUrl(game), class: 'text-link' })],
    ...specs, ['Действие', game => {
      const remove = node('button', 'Убрать', { class: 'button outline', type: 'button', 'aria-label': 'Убрать игру «' + game.title + '»' });
      remove.addEventListener('click', async () => {
        remove.disabled = true;
        try {
          await api('/api/comparison/' + game.id, 'DELETE');
          await loadComparison();
        } catch (error) {
          status.textContent = error.message;
          remove.disabled = false;
        }
      });
      return remove;
    }]];
  for (const [label] of columns) head.append(node('th', label, { scope: 'col' }));
  const body = table.createTBody();
  for (const game of games) {
    const row = body.insertRow();
    for (const [, value] of columns) row.insertCell().append(value(game));
  }
  const cards = node('div', null, { class: 'comparison-cards' });
  for (const game of games) {
    const card = node('article', null, { class: 'comparison-card' });
    const title = node('h2', null);
    title.append(columns[0][1](game));
    const details = node('dl', null);
    for (const [label, value] of specs) details.append(node('dt', label), node('dd', value(game)));
    card.append(title, details, columns.at(-1)[1](game));
    cards.append(card);
  }
  region.replaceChildren(table, cards);
  region.hidden = false;
}

