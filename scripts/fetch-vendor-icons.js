#!/usr/bin/env node
/**
 * Regenerates vendor/iconify/icons-ph.js — the offline Phosphor icon data.
 *
 * The app used to pull the Iconify runtime from code.iconify.design, which then
 * fetched every icon body from api.iconify.design on demand. Two third-party
 * hosts on the critical path for a UI that is mostly icons; when they were
 * unreachable half the interface rendered blank.
 *
 * Every icon the app can ever ask for is enumerable, so we resolve the whole set
 * here, at development time, and ship it as data:
 *
 *   1. scan the markup and JS for `ph:*` names (they are all literals — names
 *      built by concatenation would be invisible to this scan, so don't write
 *      any),
 *   2. add every id from app/data/icons.json — that file is the icon picker's
 *      library, so the user can pick any of them,
 *   3. fetch the bodies from the Iconify API in batches,
 *   4. write them out as one plain-script global.
 *
 * Run after adding an icon to the markup or to app/data/icons.json:
 *
 *   node scripts/fetch-vendor-icons.js
 *
 * Then bump CACHE_VERSION in app/sw.js.
 */

'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'vendor', 'iconify', 'icons-ph.js');
const API = 'https://api.iconify.design';
const PREFIX = 'ph';
const BATCH = 40;

// Files that may mention an icon name.
const SCAN_DIRS = [path.join(ROOT, 'app')];
const SCAN_FILES = [path.join(ROOT, 'index.html'), path.join(ROOT, 'landing.js')];
const SCAN_EXT = new Set(['.html', '.js', '.json', '.css']);
const SKIP_DIRS = new Set(['node_modules', 'vendor', '.git']);

function walk(dir, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) walk(full, out);
    } else if (SCAN_EXT.has(path.extname(entry.name))) {
      out.push(full);
    }
  }
  return out;
}

function collectNames() {
  const files = [...SCAN_FILES.filter(f => fs.existsSync(f))];
  for (const dir of SCAN_DIRS) if (fs.existsSync(dir)) walk(dir, files);

  const re = new RegExp('\\b' + PREFIX + ':([a-z0-9]+(?:-[a-z0-9]+)*)', 'g');
  const names = new Set();
  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8');
    let m;
    while ((m = re.exec(text)) !== null) names.add(m[1]);
  }
  return [...names].sort();
}

async function fetchBatch(names) {
  const url = `${API}/${PREFIX}.json?icons=${names.join(',')}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${names.length} icons`);
  return res.json();
}

(async () => {
  const names = collectNames();
  console.log(`Found ${names.length} distinct ${PREFIX}: icons`);

  const icons = {};
  let defaults = { width: 256, height: 256 };
  const missing = [];

  for (let i = 0; i < names.length; i += BATCH) {
    const batch = names.slice(i, i + BATCH);
    const data = await fetchBatch(batch);
    if (data.width) defaults = { width: data.width, height: data.height };
    for (const name of batch) {
      const icon = data.icons && data.icons[name];
      if (!icon) { missing.push(name); continue; }
      // Only the fields the renderer understands. Phosphor uses a uniform
      // 256x256 grid, so per-icon width/height are almost always absent.
      const entry = { body: icon.body };
      if (icon.width && icon.width !== defaults.width) entry.width = icon.width;
      if (icon.height && icon.height !== defaults.height) entry.height = icon.height;
      icons[name] = entry;
    }
    process.stdout.write(`  ${Math.min(i + BATCH, names.length)}/${names.length}\r`);
  }
  console.log('');

  if (missing.length) {
    console.warn(`WARNING: the API returned nothing for: ${missing.join(', ')}`);
    console.warn('Those will render as empty space. Fix the name or drop it.');
  }

  const payload = {
    prefix: PREFIX,
    width: defaults.width,
    height: defaults.height,
    icons,
  };

  const header =
    '/* GENERATED FILE — DO NOT EDIT.\n' +
    ' *\n' +
    ' * Phosphor Icons (https://phosphoricons.com), MIT licence, fetched from the\n' +
    ' * Iconify API (https://api.iconify.design/' + PREFIX + '.json) at build time so the app\n' +
    ' * never talks to a third-party host at runtime. See vendor/VENDOR.md.\n' +
    ' *\n' +
    ' * Regenerate: node scripts/fetch-vendor-icons.js\n' +
    ' * Icons: ' + names.length + '\n' +
    ' */\n';

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, header + 'window.__subifyIconSet = ' + JSON.stringify(payload) + ';\n', 'utf8');

  const kb = (fs.statSync(OUT).size / 1024).toFixed(1);
  console.log(`Wrote ${path.relative(ROOT, OUT)} — ${Object.keys(icons).length} icons, ${kb} KB`);
})().catch(err => {
  console.error(err);
  process.exit(1);
});
