# Regenerating `vendor/tailwind/dashboard.css`

The admin panel's Tailwind is compiled once and committed, the same way
`app/tailwind.css` is. Run this after adding a Tailwind class to
`api/dashboard.html` or `api/dashboard.js` — a class that is not in the file
simply does nothing, silently.

The app's procedure says to open every view by hand so the runtime markup is in
the DOM. That misses anything built inside a JavaScript template that has no
path through the UI you happen to click. This one collects the class names from
the source instead, which is both faster and more complete.

## 1. Collect the class names

```bash
cd apps/subify
python - <<'PY'
import io, re, json
tokens = set()
for p in ('api/dashboard.html', 'api/dashboard.js'):
    s = io.open(p, encoding='utf-8', errors='ignore').read()
    for m in re.findall(r'class(?:Name)?\s*=\s*["\']([^"\']+)["\']', s):
        tokens |= set(m.split())
    for m in re.findall(r'classList\.(?:add|remove|toggle)\(([^)]*)\)', s):
        tokens |= set(re.findall(r'["\']([^"\']+)["\']', m))
    for m in re.findall(r'class=\\?["\']([^"\'`]+)', s):
        tokens |= set(m.split())
clean = sorted(t for t in tokens if re.fullmatch(r'[a-zA-Z0-9:\[\]\-\./%_#()!,]+', t or ''))
io.open('harvest.html', 'w', encoding='utf-8', newline='\n').write(
    '<!doctype html><html lang="en" class="dark"><head><meta charset="utf-8">'
    '<script src="https://cdn.tailwindcss.com"></script>'
    "<script>tailwind.config = { darkMode: 'class' };</script>"
    '</head><body><div class="' + ' '.join(clean) + '"></div></body></html>')
print(len(clean), 'tokens')
PY
```

`class="dark"` on `<html>` matters: without it Tailwind skips every `dark:`
variant and the panel loses its dark theme.

## 2. Let Tailwind compile them

Serve the folder over http (`python -m http.server 8139`) and open
`harvest.html`. The Play CDN compiles in the page; take the generated
stylesheet out of the DOM:

```js
copy([...document.querySelectorAll('style')].sort((a, b) => b.textContent.length - a.textContent.length)[0].textContent)
```

## 3. Save it

Paste into `vendor/tailwind/dashboard.css`, keeping the comment header at the
top, and delete `harvest.html`.

## 4. Check it

Load `/dashboard` with `cdn.tailwindcss.com` blocked in the browser's network
conditions. Nothing should look different from before, and the network panel
should show no request leaving the origin.
