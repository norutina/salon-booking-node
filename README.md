# Salon booking on Node.js

A booking site for a beauty salon: the client picks a service, a master and a free time, the owner gets a Telegram message and sees the day on an admin page. Website and server are in one small app with **no npm dependencies**.

[Русская версия](README.ru.md) · [Norutina portfolio](https://tohadev.pro)

<img src="docs/demo.webp" width="360" alt="A client books a haircut, the owner confirms it">

| Booking | Confirmation | Admin page |
| --- | --- | --- |
| ![Choosing a time](docs/booking.png) | ![Booking confirmed](docs/done.png) | ![The day of the salon](docs/admin.png) |

> My own project, not a client order. Demo Salon, its prices and bookings are demo data.

## Run

Node.js 22.13 or newer.

```bash
cp .env.example .env   # set ADMIN_PASSWORD
npm start
```

The site opens at `http://localhost:3000`, the admin page at `/admin`. With Docker:

```bash
docker build -t salon-booking .
docker run -p 3000:3000 --env-file .env -v salon-data:/app/data salon-booking
```

Services, masters, prices, working hours and days off are in [config/salon.json](config/salon.json).

## What is inside

- **Free time** is counted from working hours, service length, days off and existing bookings, in the time zone of the salon.
- **No double bookings.** The slot is checked and saved in one transaction. A test sends ten requests for the same time at once: one gets the booking, nine get "this time is taken".
- **Any free master** can be chosen automatically.
- **The client cancels** by a personal link, and the time becomes free again.
- **Notifications** go to Telegram and, if you like, to any webhook such as n8n. If Telegram is down, the booking is still saved.
- **Admin page** with a password: the day by masters, confirm or cancel in one tap.
- **Protection:** request limits, a hidden field against bots, a signed HttpOnly cookie, a strict Content Security Policy.
- **Three languages** on the booking site (Ukrainian, Russian, English), works from a phone and from the keyboard. The admin page is in Russian.

## Tests

```bash
npm test
```

## Files

```
server.js            starts the app
config/salon.json    salon settings
src/app.js           HTTP server and API
src/slots.js         free time
src/db.js            SQLite, built into Node.js
src/notify.js        Telegram and webhook
src/guard.js         limits and admin sessions
public/              website, no build step
```

---

Made by [Norutina](https://tohadev.pro). Need something like this for your business? Telegram: [@tohaxV](https://t.me/tohaxV), email: [norutinadev@gmail.com](mailto:norutinadev@gmail.com)
