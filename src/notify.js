const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Tells the owner about a booking. A failed notification never breaks the booking itself. */
export function createNotifier({ env, salon, log = console, fetch = globalThis.fetch }) {
  const title = (list, id) => list.find((x) => x.id === id)?.title.ru ?? id;

  async function post(url, body) {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
  }

  return async function notify(event, booking) {
    const head = event === 'created' ? '🗓 <b>Новая запись</b>' : '✖️ <b>Клиент отменил запись</b>';
    const text = [
      head,
      `${title(salon.services, booking.service)}, мастер ${title(salon.masters, booking.master)}`,
      `${booking.date.split('-').reverse().slice(0, 2).join('.')} в ${booking.time}`,
      `${esc(booking.name)}, ${esc(booking.phone)}`,
      booking.comment && `«${esc(booking.comment)}»`,
    ].filter(Boolean).join('\n');

    const jobs = [];
    if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) {
      jobs.push(['Telegram', post(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`,
        { chat_id: env.TELEGRAM_CHAT_ID, text, parse_mode: 'HTML' })]);
    }
    if (env.WEBHOOK_URL) {
      const { key, ...safe } = booking; // the key opens the booking, so it stays here
      jobs.push(['Webhook', post(env.WEBHOOK_URL, { event, booking: safe })]);
    }
    if (!jobs.length) log.info(`[demo] ${text.replace(/<[^>]+>/g, '').replace(/\n/g, ' · ')}`);

    // The token is a part of the Telegram address, so only the name of the channel goes to the log
    await Promise.all(jobs.map(([name, job]) =>
      job.catch((error) => log.error(`${name} notification failed: ${error.name}`))));
  };
}
