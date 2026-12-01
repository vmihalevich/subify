**English** · [Русский](README_ru.md)

# Subify

See what your subscriptions really cost. Add them by hand, from 160 presets, or
let the import read a screenshot, a voice note or a pasted list — then look at
the total as a treemap, a circle pack, a beeswarm, a table or a payment calendar.

Everything you enter stays in your browser. There is no account and no sign-up.

## Features

- **Views:** treemap, circle pack, beeswarm, trends, table and a monthly payment
  calendar; any of them can show services or whole categories.
- **Totals:** monthly, daily and yearly spend in one of 15 currencies, with live
  exchange rates (cached, with offline fallbacks).
- **Import:** photo or screenshot, voice, free text, a Notion / Google Sheets
  link, an Excel file or a JSON backup. Imported names are sanitized before they
  are rendered anywhere.
- **Presets:** 160 services in 19 categories, prices in USD and converted on the
  fly.
- **Reminders** a set number of days before each payment, and optional tips on
  where the money could be saved.
- **Sharing:** a compressed link or a short link, plus PNG export.
- **13 languages** in the app and on the landing: English, Russian, Ukrainian,
  German, French, Spanish, Italian, Portuguese, Polish, Turkish, Chinese,
  Japanese, Korean.
- **PWA:** installable, works offline once loaded; light, dark and system theme.
- **No third-party requests:** fonts, icons and libraries are self-hosted under
  `vendor/`.

## How it is built

| Part | Stack |
| --- | --- |
| Landing (`/`) and app (`/app/`) | Plain HTML, CSS and JavaScript — no framework, no bundler. Tailwind is a frozen stylesheet ([how to regenerate](scripts/build-tailwind.md)) |
| API (`api/`) | Node.js + Express, SQLite (`better-sqlite3`) for short links and anonymous usage statistics |
| AI import | [Z.AI](https://docs.z.ai/) through the API — the browser never holds a key |
| Deployment | Two containers: Caddy serves the static site and proxies `/api` and `/dashboard` to the API |

## Running locally

```bash
cd api
npm install
cp .env.example .env   # every value is optional
npm start              # http://localhost:3002 — landing, app and API on one origin
```

Without the API the frontend still works (`npx serve .` from the root): rates
fall back to built-in values, logos to letters, and AI import is switched off.
Without `ZAI_API_KEY` the app says that AI import is not set up and everything
else keeps working.

Tests: `cd api && npm test` — a smoke suite that boots the real server against a
temporary database and a mock AI endpoint, so it never touches the network.

After editing the root `index.html` or `lang/*.json`, run `node build-landing.js`
to regenerate the 12 localized landings, `sitemap.xml` and `robots.txt`.

## Deployment

`compose.stack.yaml` defines `subify-web` (Caddy, `deploy/Caddyfile`) and
`subify-api` (Express, with the SQLite databases and the logo cache on volumes).
Configuration goes into `api/.env`; see `api/.env.example` and
[`api/README.md`](api/README.md) for every variable, the admin dashboard and the
statistics endpoints.

## Privacy

Subscriptions live in `localStorage` and never leave the browser except in a
share link you create yourself. AI import sends only what you submit — the
picture, recording or text — and only at that moment.

Anonymous usage statistics are on by default, announced on first launch and can
be turned off in Settings → Privacy; turning them off deletes everything stored
for that browser on the server. They carry a random id, never an IP address.

## Credits

Third-party code and assets are listed with versions and licences in
[`NOTICE`](NOTICE) and [`vendor/VENDOR.md`](vendor/VENDOR.md): Phosphor icons,
Plus Jakarta Sans and Manrope, flag-icons, Tailwind CSS, Chart.js, SheetJS,
modern-screenshot and lz-string. Exchange rates come from
[open.er-api.com](https://open.er-api.com/), logos from
[logo.dev](https://logo.dev/) when a token is set and from the sites themselves
otherwise.

## License

[MIT](LICENSE) © Vladimir Mihalevich
