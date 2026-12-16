import { $, api, errors, status, bindForm, validEmail } from './shared.js';

export async function loadAccount() {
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

