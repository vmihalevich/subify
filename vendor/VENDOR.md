# `vendor/` — third-party assets, served from our own origin

Everything in here used to be fetched from a CDN at runtime. It is not any more.

The app is served from `subify.<domain>`; there is no reason for a second, third
and fourth hostname to sit on the critical path of its first paint. Any of them
can be blocked by an ad blocker, refused by a corporate proxy, unreachable from a
whole country, or simply having a bad day — and when `code.iconify.design` did
exactly that, half the interface rendered with no icons at all. So the rule for
this project is now: **the app talks to its own origin and nowhere else.**

The one deliberate exception is `/api/logo/<host>`, which is *our* endpoint on
*our* backend, with its own cache volume. That is not a CDN.

## Inventory

| Path | Upstream | Version | Licence |
| --- | --- | --- | --- |
| `iconify/icons-ph.js` | Phosphor Icons via the Iconify API — <https://api.iconify.design/ph.json> (icon set <https://github.com/phosphor-icons/core>) | icon set as of `lastModified` 2024‑05‑06, fetched 2026‑08‑28 | MIT |
| `iconify/iconify-lite.js` | Written here, not vendored — see below | — | — |
| `fonts/plus-jakarta-sans/*.woff2` | Google Fonts, `fonts.gstatic.com/s/plusjakartasans/v12` (project <https://github.com/tokotype/PlusJakartaSans>) | v12, variable 400–800 | SIL Open Font License 1.1 |
| `fonts/manrope/*.woff2` | Google Fonts, `fonts.gstatic.com/s/manrope/v20` (project <https://github.com/sharanda/manrope>) | v20, variable 400–800 | SIL Open Font License 1.1 |
| `flag-icons/flags/4x3/*.svg`, `flag-icons/LICENSE` | <https://github.com/lipis/flag-icons> | 7.2.3 | MIT |
| `flag-icons/flag-icons.css` | Subset written here from the upstream 7.2.3 stylesheet | 7.2.3 | MIT |
| `lz-string/lz-string.min.js` | <https://github.com/pieroxy/lz-string> (npm `lz-string`) | 1.5.0 | MIT |
| `chart.js/chart.umd.min.js` | <https://github.com/chartjs/Chart.js> (npm `chart.js`) | 4.4.1 | MIT |
| `xlsx/xlsx.full.min.js` | SheetJS Community Edition, <https://git.sheetjs.com/sheetjs/sheetjs> (npm `xlsx`) | 0.18.5 | Apache-2.0 |
| `modern-screenshot/modern-screenshot.js` | <https://github.com/qq15725/modern-screenshot> (npm `modern-screenshot`, `dist/index.js`) | 4.6.7 | MIT |

Licence texts: `flag-icons/LICENSE` is copied verbatim; the rest are recorded in
the root `NOTICE`.

Everything except the two files noted as written here is **byte-for-byte
upstream** — do not hand-edit. Re-vendor with the same URL at a new version tag.

## Icons: why there is a renderer here instead of Iconify

The markup is `<span class="iconify" data-icon="ph:…">` in ~110 places, and the
picker (`app/data/icons.json`) can produce any of the rest. Two hosts were
involved: `code.iconify.design` for the runtime, and `api.iconify.design`, which
the runtime called for the icon **bodies**. Vendoring the script alone would have
fixed nothing.

Every name the app can ask for is enumerable, so `scripts/fetch-vendor-icons.js`
resolves the whole set at development time and writes `iconify/icons-ph.js`
(129 icons, 56 KB — smaller than the runtime it replaces). Then the choice was:

* keep the upstream runtime (25.7 KB minified) and feed it `addCollection()`, or
* render the SVGs ourselves.

**We render them ourselves** (`iconify/iconify-lite.js`, ~120 lines). The app only
ever used one Iconify feature — swap the placeholder for the matching `<svg>` —
and the rest of the upstream bundle is an API client, a localStorage icon cache,
an async loading queue and a provider registry: machinery for fetching icons at
runtime, which is the thing being removed. And `addCollection()` only pre-fills
that cache: ask the upstream runtime for a name it does not have — a stale share
link, a typo, an entry added to `icons.json` without re-running the script — and
it goes to `api.iconify.design` for it. Silencing that needs a custom-provider
config, which is more moving parts than the renderer. `iconify-lite.js` contains
no `fetch`: an unknown name renders an empty `<svg>`, so it holds its layout box
and shows nothing — blank space, never a broken-image box. It also watches the
DOM, so the lists and modals the app builds at runtime still get their icons.

The full reasoning, and the compatibility contract with the existing call sites,
is in the comment at the top of the file.

## Fonts: Plus Jakarta Sans has no Cyrillic

Not "not in this subset" — the family has no Cyrillic letters. Google's own
metadata lists its `cyrillic-ext` coverage as U+000D, U+0020, U+00A0 and U+20B4
(the hryvnia sign), and there is no `cyrillic` subset at all. The Russian and
Ukrainian UI has therefore always fallen through to the system sans, both before
and after this change.

Since the app is used in Russian, **Manrope is registered under the same family
name for the Cyrillic ranges only** — the same trick Google uses to compose one
family out of per-subset files. It is the closest geometric-humanist match to
Plus Jakarta Sans that carries a full Cyrillic set. To undo it, delete the two
Manrope `@font-face` blocks in `fonts/fonts.css` and `fonts/manrope/`.

`U+20B4` (₴, the UAH symbol) is cut out of Manrope's `cyrillic-ext` range on
purpose: Plus Jakarta Sans has that glyph in `latin-ext` and should keep drawing
it.

## Flags

Upstream ships ~250 countries × 2 aspect ratios ≈ 500 SVGs plus a 60 KB
stylesheet. The app draws thirteen flags — one per UI language, from
`langFlagMap` (`app/js/app.js`) and `FLAG_MAP` (`landing.js`) — and never uses
the square `.fis` variant, so only those thirteen 4x3 files are here. The base
`.fi` rules in `flag-icons.css` are copied from upstream; only `.fis`/`.fib` are
dropped. `es.svg` is 91 KB because of the coat of arms — it is only fetched when
a Spanish flag is actually painted, i.e. when the language menu opens.

**Adding a language** means adding its `.fi-<cc>` rule *and* downloading
`flags/4x3/<cc>.svg` from the same upstream tag.

## Loading

Blocking in `<head>` on both the landing and the app, because the first paint
needs them: `fonts/fonts.css`, `iconify/icons-ph.js`, `iconify/iconify-lite.js`,
`flag-icons/flag-icons.css`, and `lz-string` (app only — share links).

Still lazy, via `loadScriptOnce()` in `app/js/app.js`, exactly as before — only
the URL changed: Chart.js (trends/category views), SheetJS (`.xlsx` import) and
modern-screenshot (image export). SheetJS alone is 860 KB and most visits never
import a spreadsheet.

`app/sw.js` precaches the blocking set and serves everything else under
`/vendor/` cache-first — these files are version-pinned, so a change arrives with
a `CACHE_VERSION` bump, which drops the old cache wholesale.

## Updating

* **Icons** — after adding an icon to the markup or to `app/data/icons.json`:
  `node scripts/fetch-vendor-icons.js`, then bump `CACHE_VERSION` in `app/sw.js`.
  Names built by string concatenation are invisible to that script; write them
  out in full.
* **Fonts** — request the CSS from `fonts.googleapis.com` with a current Chrome
  `User-Agent` (an older one gets you `.ttf`), download the `woff2` it points at,
  and copy the `unicode-range` values into `fonts/fonts.css` verbatim.
* **Tailwind (admin panel)** — `tailwind/dashboard.css` is compiled from the
  classes used in `api/dashboard.html` and `api/dashboard.js`, Tailwind v3.4.17,
  MIT. It is not a download: follow `scripts/build-dashboard-css.md`.
* **Libraries** — re-download from the URL in the table at the new version and
  update the version here and in the root `NOTICE`.

After any change here, bump `CACHE_VERSION` in `app/sw.js`.
