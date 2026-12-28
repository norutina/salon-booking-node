import { api, applyTexts, currentLang, longDate, setLang, t } from './i18n.js';

const box = document.getElementById('box');
const key = new URLSearchParams(location.search).get('key') ?? '';
const [salon, found] = await Promise.all([api('/api/salon'), api(`/api/booking?${new URLSearchParams({ key })}`).catch(() => null)]);
let booking = found?.booking;

const node = (tag, text, props = {}) => Object.assign(document.createElement(tag), { textContent: text }, props);
const title = (list, id) => { const x = list.find((i) => i.id === id); return x?.title[currentLang()] ?? id; };

function draw() {
  applyTexts();
  const home = node('a', t('back'), { className: 'ghost', href: '/' });
  if (!booking) return box.replaceChildren(node('h2', t('notFound')), home);

  const ticket = node('p', '', { className: 'ticket' });
  ticket.append(node('b', title(salon.services, booking.service)), node('span', `${longDate(booking.date)} ${t('at')} ${booking.time}`), node('span', `${t('with')} ${title(salon.masters, booking.master)}`));
  const cancel = node('button', t('cancel'), { className: 'ghost', onclick: async () => {
    cancel.disabled = true;
    await api('/api/booking/cancel', { key });
    booking.status = 'cancelled';
    draw();
  } });
  box.replaceChildren(node('h2', t(`status_${booking.status}`)), ticket, booking.status === 'cancelled' ? home : cancel);
}

document.querySelector('.langs').addEventListener('click', ({ target }) => {
  if (target.dataset.lang) { setLang(target.dataset.lang); draw(); }
});
draw();
