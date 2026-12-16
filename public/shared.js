export const $ = selector => document.querySelector(selector);
export const status = $('#status');
export const formatMoney = (value, currency) => new Intl.NumberFormat('ru-RU', {
  style: 'currency', currency, maximumFractionDigits: currency === 'RUB' ? 0 : 2,
}).format(value);

export function node(tag, text, attributes = {}) {
  const element = document.createElement(tag);
  if (text !== null) element.textContent = text;
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  return element;
}

export async function api(url, method = 'GET', data) {
  const options = { method };
  if (data !== undefined) {
    options.headers = { 'Content-Type': 'application/json' };
    options.body = JSON.stringify(data);
  }
  let response;
  try {
    response = await fetch(url, options);
  } catch {
    throw new Error('Не удалось связаться с сервером. Проверьте соединение.');
  }
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    throw Object.assign(new Error(result?.error || 'Сервер вернул ошибку HTTP ' + response.status + '.'), {
      status: response.status, fields: result?.fields, code: result?.code,
    });
  }
  if (result === null && response.status !== 204) throw new Error('Сервер вернул ответ в неожиданном формате.');
  return result ?? {};
}

export function errors(form, fields = {}) {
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

export const validEmail = email => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

export function bindForm(form, validation, endpoint, success) {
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
      output.textContent = error.message;
      errors(form, error.fields)?.focus();
    } finally {
      button.disabled = false;
    }
  });
}

