import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../src/app.js';
import { openStore, SlotTakenError } from '../src/db.js';
import { createNotifier } from '../src/notify.js';
import { freeSlots } from '../src/slots.js';
import { addDays, nowIn, weekday } from '../src/time.js';
import { normalizePhone, parseBooking } from '../src/validate.js';

const salon = JSON.parse(readFileSync(new URL('../config/salon.json', import.meta.url), 'utf8'));
const NOW = { date: '2027-01-11', minutes: 9 * 60 }; // Monday
const TUESDAY = '2027-01-12';
const service = (id) => salon.services.find((s) => s.id === id);
const request = (over = {}) => ({ service: service('haircut'), masterId: 'any', date: TUESDAY, time: '12:00', name: 'Test', phone: '+380670000000', comment: '', ...over });
const times = (slots) => slots.map((s) => s.time);

test('time in the salon does not depend on the server', () => {
  assert.deepEqual(nowIn('Europe/Kyiv', new Date('2027-01-10T22:30:00Z')), { date: '2027-01-11', minutes: 30 });
  assert.equal(weekday(NOW.date), 1);
});

test('slots follow working hours, service length and days off', () => {
  const haircut = freeSlots({ salon, serviceId: 'haircut', date: TUESDAY, busy: [], now: NOW });
  assert.equal(haircut[0].time, '10:00');
  assert.equal(haircut.at(-1).time, '19:00');
  assert.deepEqual(haircut[0].masters, ['ira', 'max']);
  assert.equal(freeSlots({ salon, serviceId: 'color', date: TUESDAY, busy: [], now: NOW }).at(-1).time, '18:00');
  assert.deepEqual(freeSlots({ salon, serviceId: 'haircut', masterId: 'ira', date: NOW.date, busy: [], now: NOW }), [], 'Ira is off on Monday');
  assert.deepEqual(freeSlots({ salon, serviceId: 'haircut', date: '2027-01-17', busy: [], now: NOW }), [], 'closed on Sunday');
});

test('no slots in the past, too soon or too far ahead', () => {
  const now = { date: TUESDAY, minutes: 11 * 60 + 10 };
  assert.equal(freeSlots({ salon, serviceId: 'haircut', date: TUESDAY, busy: [], now })[0].time, '12:30');
  assert.deepEqual(freeSlots({ salon, serviceId: 'haircut', date: '2027-01-09', busy: [], now }), []);
  assert.deepEqual(freeSlots({ salon, serviceId: 'haircut', date: addDays(now.date, 31), busy: [], now }), []);
});

test('one time cannot be booked twice', () => {
  const store = openStore(':memory:', salon);
  const first = store.book(request({ masterId: 'ira' }), NOW);
  assert.equal(first.until, '13:00');
  assert.throws(() => store.book(request({ masterId: 'ira' }), NOW), SlotTakenError);
  assert.throws(() => store.book(request({ masterId: 'ira', time: '11:30' }), NOW), SlotTakenError, 'overlap from the left');
  assert.throws(() => store.book(request({ masterId: 'ira', time: '12:30' }), NOW), SlotTakenError, 'overlap from the right');
  assert.equal(store.book(request({ masterId: 'ira', time: '13:00' }), NOW).time, '13:00', 'back to back is fine');
  assert.equal(store.book(request(), NOW).master, 'max', '"any" finds the free master');
  assert.throws(() => store.book(request(), NOW), SlotTakenError, 'everyone is busy');
  assert.ok(!times(freeSlots({ salon, serviceId: 'haircut', date: TUESDAY, busy: store.busy(TUESDAY), now: NOW })).includes('12:00'));
});

test('cancelling frees the time and cannot be undone', () => {
  const store = openStore(':memory:', salon);
  const booking = store.book(request({ masterId: 'ira' }), NOW);
  assert.equal(store.setStatus(booking.id, 'cancelled').status, 'cancelled');
  assert.equal(store.setStatus(booking.id, 'confirmed'), null);
  assert.ok(store.book(request({ masterId: 'ira' }), NOW));
});

test('phones come to one format', () => {
  assert.equal(normalizePhone('067 000 00 00'), '+380670000000');
  assert.equal(normalizePhone('+38 (067) 000-00-00'), '+380670000000');
  assert.equal(normalizePhone('call me'), null);
  assert.equal(normalizePhone('12345'), null);
});

test('bad input is named, bots are recognised', () => {
  assert.deepEqual(parseBooking({}, salon).errors, ['service', 'date', 'time', 'name', 'phone']);
  assert.ok(parseBooking({ date: '2027-02-31' }, salon).errors.includes('date'));
  assert.equal(parseBooking({ company_site: 'http://spam.example' }, salon).isBot, true);
});

test('a broken notification does not break the booking and hides the token', async () => {
  const errors = [];
  const notify = createNotifier({ salon, env: { TELEGRAM_BOT_TOKEN: 'secret-token', TELEGRAM_CHAT_ID: '1' },
    log: { error: (m) => errors.push(m), info() {} }, fetch: async () => { throw new TypeError('no network'); } });
  await notify('created', { service: 'haircut', master: 'ira', date: TUESDAY, time: '12:00', name: '<b>x</b>', phone: '+380670000000', comment: '' });
  assert.equal(errors.length, 1);
  assert.ok(!errors[0].includes('secret-token'));
});

test('the whole path over HTTP', async (t) => {
  const events = [];
  const store = openStore(':memory:', salon);
  const server = createApp({ salon, store, env: { ADMIN_PASSWORD: 'test-password', BOOKINGS_PER_HOUR: '30' }, notify: (e, b) => events.push([e, b.id]) });
  await new Promise((done) => server.listen(0, done));
  t.after(() => server.close());
  const base = `http://localhost:${server.address().port}`;
  const post = (path, body, headers = {}) => fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });

  const { today, services } = await (await fetch(`${base}/api/salon`)).json();
  assert.equal(services.length, 4);
  let date = addDays(today, 1);
  while (!salon.hours[weekday(date)] || weekday(date) === 1) date = addDays(date, 1); // a day when Ira works
  const body = { service: 'haircut', master: 'ira', date, time: '15:00', name: 'Test', phone: '067 000 00 00' };

  // Ten clients press the button at the same moment
  const answers = await Promise.all(Array.from({ length: 10 }, () => post('/api/bookings', body)));
  assert.deepEqual(answers.map((r) => r.status).sort(), [200, ...Array(9).fill(409)]);
  const { booking } = await answers.find((r) => r.ok).json();

  assert.equal((await post('/api/bookings', { ...body, phone: 'x' })).status, 400);
  assert.equal((await fetch(`${base}/api/booking?key=wrong`)).status, 404);
  assert.equal((await fetch(`${base}/api/booking?key=${booking.key}`)).status, 200);

  assert.equal((await fetch(`${base}/api/admin/day?date=${date}`)).status, 401);
  assert.equal((await post('/api/admin/login', { password: 'wrong' })).status, 401);
  const login = await post('/api/admin/login', { password: 'test-password' });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const day = await (await fetch(`${base}/api/admin/day?date=${date}`, { headers: { cookie } })).json();
  assert.equal(day.bookings.length, 1);
  assert.equal(day.bookings[0].key, undefined, 'the client key is not shown to the admin page');
  assert.equal((await post('/api/admin/status', { id: booking.id, status: 'confirmed' }, { cookie })).status, 200);

  assert.equal((await post('/api/booking/cancel', { key: booking.key })).status, 200);
  assert.deepEqual(events.map(([e]) => e), ['created', 'cancelled']);

  assert.equal((await fetch(`${base}/`)).status, 200);
  assert.equal((await fetch(`${base}/..%2fserver.js`)).status, 404, 'files outside public stay closed');
  assert.equal((await fetch(`${base}/.env`)).status, 404);
});
