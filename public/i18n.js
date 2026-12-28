const TEXT = {
  uk: { locale: 'uk-UA', title: 'Запис без дзвінків', lead: 'Оберіть послугу, майстра й вільний час. Це займе хвилину.',
    service: 'Послуга', master: 'Майстер', any: 'Будь-хто вільний', when: 'День і час', contact: 'Ваші контакти', name: 'Ім’я', phone: 'Телефон',
    book: 'Записатися', min: 'хв', noTime: 'На цей день вільного часу немає. Спробуйте інший.', loading: 'Шукаю вільний час…',
    doneTitle: 'Вас записано', doneText: 'Збережіть посилання: за ним можна скасувати запис.', manage: 'Мій запис',
    e_invalid: 'Перевірте ім’я і номер телефону.', e_slot_taken: 'Цей час щойно зайняли. Оберіть інший.', e_too_many: 'Забагато записів поспіль. Спробуйте пізніше.', e_other: 'Не вийшло зберегти запис. Спробуйте ще раз.',
    at: 'о', with: 'майстер', cancel: 'Скасувати запис', cancelled: 'Запис скасовано', back: 'Записатися знову', notFound: 'Запис не знайдено', status_new: 'Очікує на підтвердження', status_confirmed: 'Підтверджено', status_cancelled: 'Скасовано' },
  ru: { locale: 'ru-RU', title: 'Запись без звонков', lead: 'Выберите услугу, мастера и свободное время. Это займёт минуту.',
    service: 'Услуга', master: 'Мастер', any: 'Любой свободный', when: 'День и время', contact: 'Ваши контакты', name: 'Имя', phone: 'Телефон',
    book: 'Записаться', min: 'мин', noTime: 'На этот день свободного времени нет. Попробуйте другой.', loading: 'Ищу свободное время…',
    doneTitle: 'Вы записаны', doneText: 'Сохраните ссылку: по ней можно отменить запись.', manage: 'Моя запись',
    e_invalid: 'Проверьте имя и номер телефона.', e_slot_taken: 'Это время только что заняли. Выберите другое.', e_too_many: 'Слишком много записей подряд. Попробуйте позже.', e_other: 'Не получилось сохранить запись. Попробуйте ещё раз.',
    at: 'в', with: 'мастер', cancel: 'Отменить запись', cancelled: 'Запись отменена', back: 'Записаться снова', notFound: 'Запись не найдена', status_new: 'Ждёт подтверждения', status_confirmed: 'Подтверждена', status_cancelled: 'Отменена' },
  en: { locale: 'en-GB', title: 'Book without calling', lead: 'Pick a service, a stylist and a free time. It takes a minute.',
    service: 'Service', master: 'Stylist', any: 'Anyone available', when: 'Day and time', contact: 'Your contacts', name: 'Name', phone: 'Phone',
    book: 'Book', min: 'min', noTime: 'No free time on this day. Try another one.', loading: 'Looking for free time…',
    doneTitle: 'You are booked', doneText: 'Keep the link: you can cancel the booking there.', manage: 'My booking',
    e_invalid: 'Please check the name and the phone number.', e_slot_taken: 'This time has just been taken. Pick another one.', e_too_many: 'Too many bookings in a row. Try again later.', e_other: 'The booking was not saved. Please try again.',
    at: 'at', with: 'with', cancel: 'Cancel booking', cancelled: 'The booking is cancelled', back: 'Book again', notFound: 'Booking not found', status_new: 'Waiting for confirmation', status_confirmed: 'Confirmed', status_cancelled: 'Cancelled' },
};

const asked = new URLSearchParams(location.search).get('lang');
let lang = [asked, localStorage.getItem('lang'), navigator.language.slice(0, 2), 'uk'].find((l) => TEXT[l]);

export const currentLang = () => lang;
export const t = (key) => TEXT[lang][key] ?? key;
export const setLang = (next) => { lang = TEXT[next] ? next : lang; localStorage.setItem('lang', lang); };
export const longDate = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString(TEXT[lang].locale, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
export const applyTexts = () => {
  document.documentElement.lang = lang;
  for (const el of document.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t);
  for (const b of document.querySelectorAll('[data-lang]')) b.setAttribute('aria-pressed', b.dataset.lang === lang);
};
export async function api(path, body) {
  const response = await fetch(path, body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.error ?? 'other'), { data });
  return data;
}
