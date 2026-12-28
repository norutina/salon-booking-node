import { api } from './i18n.js';

const $ = (id) => document.getElementById(id);
const salon = await api('/api/salon');
let date = new URLSearchParams(location.search).get('date') ?? salon.today;
const STATUS = { new: 'Новая', confirmed: 'Подтверждена', cancelled: 'Отменена' };
const node = (tag, text = '', props = {}) => Object.assign(document.createElement(tag), { textContent: text }, props);
const title = (list, id) => list.find((x) => x.id === id)?.title.ru ?? id;
const shift = (days) => { date = new Date(Date.parse(`${date}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10); load(); };

function card(b) {
  const box = node('article', '', { className: `visit ${b.status}` });
  box.append(node('time', `${b.time}–${b.until}`), node('b', title(salon.services, b.service)), node('span', `${b.name}, ${b.phone}`), node('small', STATUS[b.status]));
  if (b.comment) box.append(node('em', b.comment));
  if (b.status !== 'cancelled') {
    const row = node('div', '', { className: 'row' });
    const change = (text, status) => row.append(node('button', text, { onclick: async () => { await api('/api/admin/status', { id: b.id, status }); load(); } }));
    if (b.status === 'new') change('Подтвердить', 'confirmed');
    change('Отменить', 'cancelled');
    box.append(row);
  }
  return box;
}

async function load() {
  try {
    const { bookings } = await api(`/api/admin/day?date=${date}`);
    $('login').hidden = true;
    $('board').hidden = false;
    $('day').textContent = new Date(`${date}T12:00:00Z`).toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
    $('columns').replaceChildren(...salon.masters.map((m) => {
      const column = node('section');
      const visits = bookings.filter((b) => b.master === m.id);
      column.append(node('h2', m.title.ru), ...(visits.length ? visits.map(card) : [node('p', 'Записей нет')]));
      return column;
    }));
  } catch (error) {
    if (error.message !== 'login_required') throw error;
    $('board').hidden = true;
    $('login').hidden = false;
  }
}

$('login').addEventListener('submit', async (event) => {
  event.preventDefault();
  const messages = { wrong_password: 'Пароль не подошёл.', too_many: 'Слишком много попыток. Подождите 15 минут.', admin_password_not_set: 'Сначала задайте ADMIN_PASSWORD в файле .env.' };
  try {
    await api('/api/admin/login', { password: new FormData(event.target).get('password') });
    event.target.reset();
    load();
  } catch (error) { $('error').textContent = messages[error.message] ?? 'Не получилось войти.'; }
});
$('prev').onclick = () => shift(-1);
$('next').onclick = () => shift(1);
load();
