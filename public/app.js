import { api, applyTexts, currentLang, longDate, setLang, t } from './i18n.js';

const $ = (id) => document.getElementById(id);
const form = $('form');
const salon = await api('/api/salon');
const pick = { service: null, master: 'any', date: null, time: null };
let request = 0;

const title = (x) => x.title[currentLang()] ?? x.title.en;
const money = (n) => `${n.toLocaleString('uk-UA')} ${salon.currency}`;
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const option = (label, active, onPick, className = '') => {
  const node = el('button', { type: 'button', className, onclick: onPick }, ...label);
  node.setAttribute('aria-pressed', active);
  return node;
};

function openStep(id) {
  const step = $(id);
  if (!step.hidden) return;
  step.hidden = false;
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) step.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function drawServices() {
  $('services').replaceChildren(...salon.services.map((s) => option(
    [el('span', {}, title(s)), el('small', {}, `${s.minutes} ${t('min')}`), el('b', {}, money(s.price))],
    pick.service === s.id,
    () => {
      pick.service = s.id;
      if (pick.master !== 'any' && !salon.masters.find((m) => m.id === pick.master).services.includes(s.id)) pick.master = 'any';
      pick.time = null;
      draw();
      openStep('s-master');
      openStep('s-time');
      loadTimes();
    },
  )));
}

function drawMasters() {
  const able = salon.masters.filter((m) => m.services.includes(pick.service));
  $('masters').replaceChildren(...[{ id: 'any', title: { [currentLang()]: t('any') } }, ...able].map((m) => option(
    [title(m)], pick.master === m.id, () => { pick.master = m.id; pick.time = null; draw(); loadTimes(); },
  )));
}

const dayList = [];
for (let d = new Date(`${salon.today}T12:00:00Z`); d.toISOString().slice(0, 10) <= salon.lastDay; d.setUTCDate(d.getUTCDate() + 1)) {
  if (salon.openDays.includes(d.getUTCDay())) dayList.push(d.toISOString().slice(0, 10));
}
pick.date = dayList[0];

function drawDays() {
  const locale = t('locale');
  const strip = $('days');
  const { scrollLeft } = strip;
  strip.replaceChildren(...dayList.map((iso) => {
    const d = new Date(`${iso}T12:00:00Z`);
    const part = (opts) => d.toLocaleDateString(locale, { ...opts, timeZone: 'UTC' });
    return option([el('small', {}, part({ weekday: 'short' })), el('b', {}, String(d.getUTCDate())), el('small', {}, part({ month: 'short' }).replace('.', ''))],
      pick.date === iso, () => { pick.date = iso; pick.time = null; draw(); loadTimes(); });
  }));
  strip.scrollLeft = scrollLeft;
}

let slots = null;
function drawTimes() {
  if (!slots) return $('times').replaceChildren(el('p', {}, t('loading')));
  if (!slots.length) return $('times').replaceChildren(el('p', {}, t('noTime')));
  $('times').replaceChildren(...slots.map((s) => option([s.time], pick.time === s.time, () => {
    pick.time = s.time;
    draw();
    openStep('s-contact');
  })));
}

async function loadTimes() {
  const mine = ++request;
  slots = null;
  drawTimes();
  const query = new URLSearchParams({ service: pick.service, master: pick.master, date: pick.date });
  const data = await api(`/api/slots?${query}`).catch(() => ({ slots: [] }));
  if (mine !== request) return; // a newer choice is already loading
  slots = data.slots;
  drawTimes();
}

function draw() {
  applyTexts();
  drawServices();
  drawMasters();
  drawDays();
  drawTimes();
  $('sum').textContent = pick.time ? pick.time : '';
  $('submit').disabled = !pick.time;
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  $('error').textContent = '';
  $('submit').disabled = true;
  try {
    const { booking } = await api('/api/bookings', { ...pick, ...Object.fromEntries(new FormData(form)) });
    if (!booking) return;
    const service = salon.services.find((s) => s.id === booking.service);
    const master = salon.masters.find((m) => m.id === booking.master);
    $('ticket').replaceChildren(el('b', {}, title(service)), el('span', {}, `${longDate(booking.date)} ${t('at')} ${booking.time}`), el('span', {}, `${t('with')} ${title(master)}`));
    $('manage').href = `/booking?key=${booking.key}`;
    form.hidden = true;
    $('done').hidden = false;
    $('done').scrollIntoView({ block: 'center' });
  } catch (error) {
    const key = `e_${error.message}`;
    $('error').textContent = t(key) === key ? t('e_other') : t(key);
    if (error.message === 'slot_taken') { pick.time = null; draw(); loadTimes(); }
  } finally {
    $('submit').disabled = !pick.time;
  }
});

document.querySelector('.langs').addEventListener('click', ({ target }) => {
  if (target.dataset.lang) { setLang(target.dataset.lang); draw(); }
});
draw();
