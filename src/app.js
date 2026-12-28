import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SlotTakenError } from './db.js';
import { createSessions, rateLimiter, sameText } from './guard.js';
import { freeSlots } from './slots.js';
import { addDays, nowIn } from './time.js';
import { isDateSafe, parseBooking } from './validate.js';

const PUBLIC = fileURLToPath(new URL('../public/', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };
const PAGES = { '/': 'index.html', '/admin': 'admin.html', '/booking': 'booking.html' };

class HttpError extends Error {
  constructor(status, code, extra = {}) { super(code); this.status = status; this.body = { error: code, ...extra }; }
}

async function readJson(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 10_000) throw new HttpError(413, 'too_large');
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { throw new HttpError(400, 'bad_json'); }
}

const cookie = (req, name) =>
  (req.headers.cookie ?? '').split(';').map((c) => c.trim().split('=')).find(([k]) => k === name)?.[1];

export function createApp({ salon, store, notify, env = {}, log = console }) {
  const sessions = createSessions();
  const canBook = rateLimiter({ max: Number(env.BOOKINGS_PER_HOUR ?? 6), windowMs: 60 * 60 * 1000 });
  const canLogin = rateLimiter({ max: 8, windowMs: 15 * 60 * 1000 });
  // Trust the proxy header only when the owner says that there is a proxy
  const address = (req) =>
    (env.TRUST_PROXY === '1' && req.headers['x-forwarded-for']?.split(',').at(-1).trim()) || req.socket.remoteAddress;
  const needAdmin = (req) => { if (!sessions.check(cookie(req, 'admin'))) throw new HttpError(401, 'login_required'); };

  const routes = {
    'GET /api/salon': () => {
      const today = nowIn(salon.timeZone).date;
      return { name: salon.name, currency: salon.currency, services: salon.services, today, lastDay: addDays(today, salon.daysAhead),
        openDays: Object.keys(salon.hours).map(Number),
        masters: salon.masters.map(({ id, title, services, daysOff }) => ({ id, title, services, daysOff })) };
    },

    'GET /api/slots': (req, url) => {
      const date = url.searchParams.get('date') ?? '';
      if (!isDateSafe(date)) throw new HttpError(400, 'invalid', { fields: ['date'] });
      return { date, slots: freeSlots({ salon, date, busy: store.busy(date),
        serviceId: url.searchParams.get('service'), masterId: url.searchParams.get('master') || 'any' }) };
    },

    'POST /api/bookings': async (req) => {
      const { errors, isBot, value } = parseBooking(await readJson(req), salon);
      if (isBot) return { ok: true };
      if (errors.length) throw new HttpError(400, 'invalid', { fields: errors });
      if (!canBook(address(req))) throw new HttpError(429, 'too_many');
      try {
        const booking = store.book(value);
        notify('created', booking);
        return { ok: true, booking };
      } catch (error) {
        if (error instanceof SlotTakenError) throw new HttpError(409, 'slot_taken');
        throw error;
      }
    },

    'GET /api/booking': (req, url) => {
      const booking = store.find(url.searchParams.get('key') ?? '');
      if (!booking) throw new HttpError(404, 'not_found');
      return { booking };
    },

    'POST /api/booking/cancel': async (req) => {
      const booking = store.find(String((await readJson(req)).key ?? ''));
      if (!booking) throw new HttpError(404, 'not_found');
      const cancelled = store.setStatus(booking.id, 'cancelled');
      if (cancelled) notify('cancelled', cancelled);
      return { ok: true };
    },

    'POST /api/admin/login': async (req, url, res) => {
      if (!env.ADMIN_PASSWORD) throw new HttpError(503, 'admin_password_not_set');
      if (!canLogin(address(req))) throw new HttpError(429, 'too_many');
      if (!sameText((await readJson(req)).password ?? '', env.ADMIN_PASSWORD)) throw new HttpError(401, 'wrong_password');
      const secure = env.PUBLIC_URL?.startsWith('https://') ? '; Secure' : '';
      res.setHeader('set-cookie', `admin=${sessions.issue()}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200${secure}`);
      return { ok: true };
    },

    'GET /api/admin/day': (req, url) => {
      needAdmin(req);
      const date = url.searchParams.get('date') || nowIn(salon.timeZone).date;
      if (!isDateSafe(date)) throw new HttpError(400, 'invalid', { fields: ['date'] });
      return { date, bookings: store.day(date).map(({ key, ...b }) => b) };
    },

    'POST /api/admin/status': async (req) => {
      needAdmin(req);
      const { id, status } = await readJson(req);
      if (!['confirmed', 'cancelled'].includes(status)) throw new HttpError(400, 'invalid', { fields: ['status'] });
      const booking = store.setStatus(Number(id), status);
      if (!booking) throw new HttpError(409, 'cannot_change');
      const { key, ...safe } = booking;
      return { ok: true, booking: safe };
    },
  };

  async function sendFile(res, path) {
    const file = normalize(join(PUBLIC, PAGES[path] ?? path));
    if (!file.startsWith(PUBLIC.endsWith(sep) ? PUBLIC : PUBLIC + sep) || !TYPES[extname(file)]) throw new HttpError(404, 'not_found');
    const data = await readFile(file).catch(() => { throw new HttpError(404, 'not_found'); });
    res.writeHead(200, { 'content-type': TYPES[extname(file)], 'cache-control': 'no-cache' }).end(data);
  }

  return createServer(async (req, res) => {
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('referrer-policy', 'no-referrer');
    res.setHeader('content-security-policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'");
    try {
      const url = new URL(req.url, 'http://localhost');
      const handler = routes[`${req.method} ${url.pathname}`];
      if (!handler) {
        if (req.method !== 'GET' || url.pathname.startsWith('/api/')) throw new HttpError(404, 'not_found');
        return await sendFile(res, decodeURIComponent(url.pathname));
      }
      const body = await handler(req, url, res);
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }).end(JSON.stringify(body));
    } catch (error) {
      const known = error instanceof HttpError;
      if (!known) log.error(error);
      res.writeHead(known ? error.status : 500, { 'content-type': 'application/json; charset=utf-8' })
        .end(JSON.stringify(known ? error.body : { error: 'server_error' }));
    }
  });
}
