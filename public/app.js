const path = location.pathname;
const $ = selector => document.querySelector(selector);
const status = $('#status');
const formatMoney = (value, currency) => new Intl.NumberFormat('ru-RU', {
  style: 'currency', currency, maximumFractionDigits: currency === 'RUB' ? 0 : 2,
}).format(value);

function node(tag, text, attributes = {}) {
  const element = document.createElement(tag);
  if (text !== null) element.textContent = text;
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  return element;
}

async function api(url, method = 'GET', data) {
  const options = { method };
  if (data !== undefined) {
    options.headers = { 'Content-Type': 'application/json' };
    options.body = JSON.stringify(data);
  }
  const response = await fetch(url, options);
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error(result.error), { status: response.status, fields: result.fields });
  return result;
}

const gameUrl = game => '/game.html?id=' + game.id;
const playerRange = game => game.players_min === game.players_max ? String(game.players_min) : game.players_min + '–' + game.players_max;
const timeRange = game => game.time_min + '–' + game.time_max + ' мин';
const rubles = game => formatMoney(game.price, 'RUB');
const picture = game => node('img', null, {
  src: '/img/' + game.id + '.webp',
  alt: 'Тематическая иллюстрация игры «' + game.title + '»',
  width: '720', height: '420',
});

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
    node('p', playerRange(game) + ' чел. · ' + timeRange(game)), bottom);
  article.append(cover, content);
  return article;
}

function errors(form, fields = {}) {
  let firstInvalid;
  for (const input of form.querySelectorAll('[aria-describedby]')) {
    const message = fields[input.name] || '';
    document.getElementById(input.getAttribute('aria-describedby')).textContent = message;
    if (message) {
      input.setAttribute('aria-invalid', 'true');
      firstInvalid ??= input;
    } else {
      input.removeAttribute('aria-invalid');
    }
  }
  return firstInvalid;
}

async function loadCatalog() {
  const games = await api('/api/games');
  const list = $('#game-list');
  const form = $('#filters');
  if (!form) {
    list.replaceChildren(...games.slice(0, 6).map(card));
    status.textContent = '';
    return;
  }
  function filter(focus = false) {
    const { search, players, minutes, sort } = form.elements;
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
      && (!minutes.value || game.time_max <= +minutes.value));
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

const specs = [
  ['Жанр', game => game.genre],
  ['Игроки', playerRange],
  ['Время партии', timeRange],
  ['Возраст', game => game.age + '+'],
  ['Ориентировочная цена', rubles],
];
const returnLogin = '/account.html';

async function loadDetail() {
  const id = new URLSearchParams(location.search).get('id') || '1';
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
  exchange.addEventListener('click', () => loadExchange(game, euro, exchange));
  add.addEventListener('click', async () => {
    add.disabled = true;
    result.textContent = 'Сохраняем…';
    try {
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

async function loadComparison() {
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
  region.replaceChildren(table);
  region.hidden = false;
}

const validEmail = email => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

function bindForm(form, validation, endpoint, success) {
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const output = form.querySelector('.form-status');
    output.textContent = '';
    const values = Object.fromEntries(new FormData(form));
    const invalid = errors(form, validation(values));
    if (invalid) { invalid.focus(); return; }
    const button = form.querySelector('button[type=submit]');
    button.disabled = true;
    output.textContent = 'Отправляем…';
    try {
      const result = await api(endpoint(), 'POST', values);
      form.reset();
      output.textContent = '';
      success(result, output);
    } catch (error) {
      output.textContent = error.status ? error.message : 'Не удалось связаться с сервером. Попробуйте ещё раз.';
      errors(form, error.fields)?.focus();
    } finally {
      button.disabled = false;
    }
  });
}

function bindFeedback() {
  bindForm($('#feedback'), ({ name, email, message }) => {
    const fields = {};
    if (name.trim().length < 2 || name.length > 80) fields.name = 'Введите имя от 2 до 80 символов.';
    if (!validEmail(email.trim()) || email.length > 254) fields.email = 'Введите корректный email.';
    if (message.trim().length < 10 || message.length > 2000) fields.message = 'Введите от 10 до 2000 символов.';
    return fields;
  }, () => '/api/feedback', (result, output) => { output.textContent = result.message; });
}

async function loadAccount() {
  const form = $('#auth'), guest = $('#guest'), profile = $('#profile');
  const login = $('#login-tab'), register = $('#register-tab'), logout = $('#logout');
  let mode = 'login';
  const setMode = value => {
    mode = value;
    const isLogin = mode === 'login';
    $('#auth-heading').textContent = isLogin ? 'Вход' : 'Регистрация';
    form.querySelector('button[type=submit]').textContent = isLogin ? 'Войти' : 'Создать аккаунт';
    form.elements.password.autocomplete = isLogin ? 'current-password' : 'new-password';
    login.classList.toggle('outline', !isLogin);
    register.classList.toggle('outline', isLogin);
    login.setAttribute('aria-pressed', String(isLogin));
    register.setAttribute('aria-pressed', String(!isLogin));
    errors(form);
    form.querySelector('.form-status').textContent = '';
  };
  const render = user => {
    status.textContent = '';
    guest.hidden = Boolean(user);
    profile.hidden = !user;
    $('#profile-email').textContent = user?.email || '';
  };
  login.addEventListener('click', () => setMode('login'));
  register.addEventListener('click', () => setMode('register'));
  logout.addEventListener('click', async () => {
    logout.disabled = true;
    try {
      await api('/api/logout', 'POST');
      render(null);
      setMode('login');
      login.focus();
    } catch (error) {
      status.textContent = error.message;
    } finally {
      logout.disabled = false;
    }
  });
  bindForm(form, ({ email, password }) => {
    const fields = {};
    if (!validEmail(email.trim()) || email.length > 254) fields.email = 'Введите корректный email.';
    if (password.length < 8 || password.length > 128) fields.password = 'Введите от 8 до 128 символов.';
    return fields;
  }, () => '/api/' + mode, user => { render(user); logout.focus(); });
  try {
    render(await api('/api/profile'));
  } catch (error) {
    if (error.status !== 401) throw error;
    render(null);
  }
}

const initialization = $('#game-list') ? loadCatalog
  : path === '/game.html' ? loadDetail
  : path === '/comparison.html' ? loadComparison
  : path === '/account.html' ? loadAccount
  : path === '/contacts.html' ? bindFeedback
  : null;
if (initialization) Promise.resolve().then(initialization).catch(error => {
  if (status) status.textContent = error.status || error.message === 'Игра не найдена.'
    ? error.message : 'Не удалось загрузить данные. Проверьте соединение и обновите страницу.';
});
