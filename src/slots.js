import { addDays, nowIn, toMinutes, toTime, weekday } from './time.js';

const overlaps = (aStart, aEnd, bStart, bEnd) => aStart < bEnd && bStart < aEnd;

/** True when the master works at this time and nobody is booked over it. */
export function isFree({ salon, master, service, date, start, busy, now }) {
  const hours = salon.hours[weekday(date)];
  if (!hours || master.daysOff.includes(weekday(date))) return false;
  if (!master.services.includes(service.id)) return false;

  const end = start + service.minutes;
  if (start < toMinutes(hours[0]) || end > toMinutes(hours[1])) return false;
  if (start % salon.slotStepMinutes !== 0) return false;
  if (date < now.date || date > addDays(now.date, salon.daysAhead)) return false;
  if (date === now.date && start < now.minutes + salon.minNoticeMinutes) return false;

  return !busy.some((b) => b.master_id === master.id && overlaps(start, end, b.start_min, b.end_min));
}

/** Free start times for a day: [{ time: '11:30', masters: ['ira', 'max'] }]. */
export function freeSlots({ salon, serviceId, masterId = 'any', date, busy, now = nowIn(salon.timeZone) }) {
  const service = salon.services.find((s) => s.id === serviceId);
  const hours = salon.hours[weekday(date)];
  if (!service || !hours) return [];

  const masters = salon.masters.filter((m) => masterId === 'any' || m.id === masterId);
  const slots = [];
  for (let start = toMinutes(hours[0]); start + service.minutes <= toMinutes(hours[1]); start += salon.slotStepMinutes) {
    const free = masters.filter((master) => isFree({ salon, master, service, date, start, busy, now }));
    if (free.length) slots.push({ time: toTime(start), masters: free.map((m) => m.id) });
  }
  return slots;
}
