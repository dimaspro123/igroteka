import { $, bindForm, validEmail } from './shared.js';

export function bindFeedback() {
  bindForm($('#feedback'), ({ name, email, message }) => {
    const fields = {};
    if (name.trim().length < 2 || name.length > 80) fields.name = 'Введите имя от 2 до 80 символов.';
    if (!validEmail(email.trim()) || email.length > 254) fields.email = 'Введите корректный email.';
    if (message.trim().length < 10 || message.length > 2000) fields.message = 'Введите от 10 до 2000 символов.';
    return fields;
  }, () => '/api/feedback', (result, output) => { output.textContent = result.message; });
}

