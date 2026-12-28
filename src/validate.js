import { isDate } from './time.js';

const clean = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** "067 111 22 33" and "+38 (067) 111-22-33" become the same number. */
export function normalizePhone(value) {
  const raw = clean(value, 40);
  if (!/^[+\d\s().-]+$/.test(raw)) return null;
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10 && digits.startsWith('0')) return `+38${digits}`;
  return digits.length >= 10 && digits.length <= 15 ? `+${digits}` : null;
}

export function parseBooking(body, salon) {
  const errors = [];
  const service = salon.services.find((s) => s.id === body?.service);
  if (!service) errors.push('service');

  const masterId = clean(body?.master, 40) || 'any';
  if (masterId !== 'any' && !salon.masters.some((m) => m.id === masterId)) errors.push('master');

  const date = clean(body?.date, 10);
  if (!isDateSafe(date)) errors.push('date');
  const time = clean(body?.time, 5);
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) errors.push('time');

  const name = clean(body?.name, 60);
  if (name.length < 2) errors.push('name');
  const phone = normalizePhone(body?.phone);
  if (!phone) errors.push('phone');

  return {
    errors,
    // Hidden field: people never see it, spam bots fill it in
    isBot: Boolean(clean(body?.company_site, 200)),
    value: { service, masterId, date, time, name, phone, comment: clean(body?.comment, 300) },
  };
}

export function isDateSafe(value) {
  try { return isDate(value); } catch { return false; }
}
