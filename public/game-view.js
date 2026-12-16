import { node, formatMoney } from './shared.js';

export const gameUrl = game => '/game.html?id=' + game.id;
export const playerRange = game => game.players_min === game.players_max ? String(game.players_min) : game.players_min + '–' + game.players_max;
export const timeRange = game => game.time_min + '–' + game.time_max + ' мин';
export const rubles = game => formatMoney(game.price, 'RUB');
export const picture = game => node('img', null, {
  src: '/img/' + game.id + '.webp',
  alt: 'Тематическая иллюстрация игры «' + game.title + '»',
  width: '720', height: '420',
});

export const specs = [
  ['Жанр', game => game.genre],
  ['Игроки', playerRange],
  ['Время партии', timeRange],
  ['Возраст', game => game.age + '+'],
  ['Ориентировочная цена', rubles],
];
export const returnLogin = '/account.html';

