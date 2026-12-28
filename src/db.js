import { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import { isFree } from './slots.js';
import { nowIn, toMinutes, toTime } from './time.js';

export class SlotTakenError extends Error {}

export function openStore(file, salon) {
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS bookings (
      id         INTEGER PRIMARY KEY,
      key        TEXT NOT NULL UNIQUE,
      service_id TEXT NOT NULL,
      master_id  TEXT NOT NULL,
      date       TEXT NOT NULL,
      start_min  INTEGER NOT NULL,
      end_min    INTEGER NOT NULL,
      name       TEXT NOT NULL,
      phone      TEXT NOT NULL,
      comment    TEXT NOT NULL DEFAULT '',
      status     TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'confirmed', 'cancelled')),
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS bookings_day ON bookings (date, master_id);
  `);

  const q = {
    busy: db.prepare(`SELECT master_id, start_min, end_min FROM bookings WHERE date = ? AND status <> 'cancelled'`),
    insert: db.prepare(`INSERT INTO bookings (key, service_id, master_id, date, start_min, end_min, name, phone, comment, created_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`),
    byKey: db.prepare('SELECT * FROM bookings WHERE key = ?'),
    byId: db.prepare('SELECT * FROM bookings WHERE id = ?'),
    day: db.prepare('SELECT * FROM bookings WHERE date = ? ORDER BY start_min, master_id'),
    status: db.prepare('UPDATE bookings SET status = ? WHERE id = ? RETURNING *'),
  };

  const view = (row) => row && {
    id: row.id, key: row.key, service: row.service_id, master: row.master_id, date: row.date,
    time: toTime(row.start_min), until: toTime(row.end_min),
    name: row.name, phone: row.phone, comment: row.comment, status: row.status,
  };

  return {
    busy: (date) => q.busy.all(date),
    find: (key) => view(q.byKey.get(key)),
    day: (date) => q.day.all(date).map(view),

    /** Checks the slot and writes the booking in one transaction, so two clients cannot take the same time. */
    book({ service, masterId, date, time, name, phone, comment }, now = nowIn(salon.timeZone)) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const busy = q.busy.all(date);
        const start = toMinutes(time);
        const master = salon.masters.find((m) =>
          (masterId === 'any' || m.id === masterId) && isFree({ salon, master: m, service, date, start, busy, now }));
        if (!master) throw new SlotTakenError('This time is not available');

        const row = q.insert.get(randomBytes(16).toString('hex'), service.id, master.id, date, start,
          start + service.minutes, name, phone, comment, new Date().toISOString());
        db.exec('COMMIT');
        return view(row);
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },

    /** A cancelled booking stays cancelled: its time may already belong to someone else. */
    setStatus(id, status) {
      const row = q.byId.get(id);
      if (!row || row.status === 'cancelled') return null;
      return view(q.status.get(status, id));
    },

    close: () => db.close(),
  };
}
