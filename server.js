import { mkdirSync, readFileSync } from 'node:fs';
import { createApp } from './src/app.js';
import { openStore } from './src/db.js';
import { createNotifier } from './src/notify.js';

try { process.loadEnvFile(); } catch { /* .env is optional */ }

const { env } = process;
const salon = JSON.parse(readFileSync(new URL('./config/salon.json', import.meta.url), 'utf8'));
mkdirSync('data', { recursive: true });

const store = openStore(env.DB_FILE || 'data/bookings.db', salon);
const server = createApp({ salon, store, env, notify: createNotifier({ env, salon }) });
const port = Number(env.PORT) || 3000;

server.listen(port, () => {
  console.info(`${salon.name}: http://localhost:${port}`);
  if (!env.ADMIN_PASSWORD) console.info('Set ADMIN_PASSWORD in .env to open /admin');
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close(() => { store.close(); process.exit(0); }));
}
