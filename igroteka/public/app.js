import { $, status } from './shared.js';
import { loadCatalog } from './catalog.js';
import { loadDetail } from './game.js';
import { loadComparison } from './comparison.js';
import { loadAccount } from './account.js';
import { bindFeedback } from './contacts.js';

const path = location.pathname;
const initialization = $('#game-list') ? loadCatalog
  : path === '/game.html' ? loadDetail
  : path === '/comparison.html' ? loadComparison
  : path === '/account.html' ? loadAccount
  : path === '/contacts.html' ? bindFeedback
  : null;
if (initialization) Promise.resolve().then(initialization).catch(error => {
  if (status) status.textContent = error.message || 'Не удалось загрузить данные.';
});
