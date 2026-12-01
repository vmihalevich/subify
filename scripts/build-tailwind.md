# Regenerating `app/tailwind.css`

`app/tailwind.css` is generated output — never edit it by hand. It holds exactly
the Tailwind utilities the app uses, compiled once and committed, so the app needs
neither the Play CDN nor a build step. `app/tailwind.config.js` keeps the config
(brand colours, fonts, shadows, keyframes, `darkMode: 'class'`); it is not loaded
at runtime and exists only so the sheet can be regenerated.

## Check coverage after touching markup

```bash
node scripts/collect-tailwind-classes.js --audit
```

It lists classes used in the app that the frozen sheet is missing. Project CSS
classes and words from comments show up as noise; what matters is Tailwind
utilities, especially arbitrary values such as `z-[3]` or `h-[55%]`.

## Regenerate

1. `node scripts/collect-tailwind-classes.js` writes `app/tw-classes-tmp.txt`.
2. Create `app/tailwind-regen.html`: a page that loads the Tailwind Play CDN
   (v3.4.17), applies `app/tailwind.config.js` and renders an element carrying
   every collected class. Open it and copy `window.__twCss` into
   `app/tailwind.css`.
3. Delete both temporary files and bump `CACHE_VERSION` in `app/sw.js`.

Classes assembled by string concatenation (`'w-' + n`) are invisible to the
collector — write them out in full.

The admin panel's sheet, `vendor/tailwind/dashboard.css`, is built the same way;
see `build-dashboard-css.md`.
