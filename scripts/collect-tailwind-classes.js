#!/usr/bin/env node
/**
 * collect-tailwind-classes.js
 *
 * Collects every Tailwind class used anywhere in the app — including the ones
 * assembled inside JS strings — and writes them to app/tw-classes-tmp.txt.
 *
 * This exists because app/tailwind.css is a frozen build (no PostCSS step, see
 * scripts/build-tailwind.md). The Play CDN only emits rules for classes it can see in
 * the DOM, so regeneration means feeding it this list.
 *
 * Usage:
 *   node scripts/collect-tailwind-classes.js
 *   node scripts/collect-tailwind-classes.js --audit   # compare against the frozen sheet
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'app', 'tw-classes-tmp.txt');
const SHEET = path.join(ROOT, 'app', 'tailwind.css');

const files = [
  path.join('app', 'index.html'),
  ...fs.readdirSync(path.join(ROOT, 'app', 'js'))
    .filter(f => f.endsWith('.js'))
    .map(f => path.join('app', 'js', f)),
];

// A Tailwind utility: optional variants (hover:, dark:, sm:, min-[360px]:),
// optional leading dash, and an optional arbitrary value in brackets.
// The bracket part must be allowed *after a dash* too — missing that is how
// z-[3], h-[55%] and leading-[1.2] were silently dropped from an earlier build.
// Only real Tailwind variants — an open-ended [a-z-]+: also swallowed Iconify
// ids ("ph:caret-down-bold") and inline CSS ("overflow:hidden").
const VARIANT = String.raw`(?:hover|focus|focus-within|focus-visible|active|visited|disabled|checked|first|last|odd|even|group-hover|group-focus|peer-hover|peer-focus|dark|print|sm|md|lg|xl|2xl|rtl|ltr|motion-safe|motion-reduce|min-\[[^\]]+\]|max-\[[^\]]+\]|supports-\[[^\]]+\]|data-\[[^\]]+\]|aria-\[[^\]]+\]):`;
const BASE = String.raw`-?[a-z][a-z0-9]*(?:-[a-z0-9.]+)*(?:\/[0-9]+)?(?:-?\[[^\]\s"'\`]+\])?`;
const TOKEN = new RegExp(`(?:^|[\\s"'\`])((?:${VARIANT})*${BASE})(?=[\\s"'\`]|$)`, 'g');

// Only keep tokens rooted in a known utility family, so prose and ids stay out.
const ROOTS = /^(?:-?(?:m|p)[trblxy]?-|-?(?:top|right|bottom|left|inset)-|text-|bg-|border|rounded|shadow|flex|grid|col-|row-|gap-|space-|items-|justify-|self-|place-|w-|h-|min-|max-|size-|font-|leading-|tracking-|truncate|line-|list-|align-|whitespace-|break-|overflow-|object-|opacity-|z-|order-|absolute|relative|fixed|sticky|static|block|inline|hidden|table|contents|isolate|float-|clear-|box-|aspect-|container|columns-|cursor-|pointer-|resize|select-|scroll-|snap-|touch-|will-|transition|duration-|ease-|delay-|animate-|transform|translate-|rotate-|scale-|skew-|origin-|accent-|caret-|appearance-|outline|ring|blur|brightness|contrast|drop-|grayscale|hue-|invert|saturate|sepia|backdrop-|filter|fill-|stroke-|sr-|not-sr-|antialiased|subpixel-|italic|not-italic|normal-|uppercase|lowercase|capitalize|underline|overline|no-underline|decoration-|underline-offset-|indent-|from-|via-|to-|divide-|placeholder|caption-|basis-|grow|shrink|content-)/;

// Utilities that stand alone, with no dash or value. Anything else without a
// dash/bracket is prose ("borders", "blocks", "filters") or a project CSS class,
// and must not end up in the probe list.
const STANDALONE = new Set([
  'absolute', 'relative', 'fixed', 'sticky', 'static', 'block', 'inline', 'flex', 'grid',
  'hidden', 'contents', 'table', 'isolate', 'container', 'truncate', 'italic', 'uppercase',
  'lowercase', 'capitalize', 'underline', 'overline', 'antialiased', 'transform', 'filter',
  'transition', 'border', 'rounded', 'shadow', 'outline', 'ring', 'blur', 'grayscale',
  'invert', 'resize', 'grow', 'shrink', 'appearance-none', 'backdrop-blur',
]);

const tokens = new Set();
for (const rel of files) {
  const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  for (const m of src.matchAll(TOKEN)) {
    const token = m[1];
    const bare = token.replace(new RegExp(`^(?:${VARIANT})+`), '');
    if (!ROOTS.test(bare)) continue;
    const compound = /[-[/]/.test(bare);
    if (!compound && !STANDALONE.has(bare)) continue;
    tokens.add(token);
  }
}

const list = [...tokens].sort();

if (process.argv.includes('--audit')) {
  const css = fs.readFileSync(SHEET, 'utf8');
  // Hand-written project styles are not Tailwind's job — a class defined there
  // is not a gap in the frozen sheet.
  const ownCss = fs.readFileSync(path.join(ROOT, 'app', 'styles.css'), 'utf8');
  const escape = (t) => t.replace(/([.:[\]/%()#,!])/g, '\\$1');
  const missing = list.filter(t =>
    !css.includes('.' + escape(t)) && !ownCss.includes('.' + t)
  );
  console.log(`classes in source: ${list.length}`);
  console.log(`missing from app/tailwind.css: ${missing.length}`);
  if (missing.length) {
    console.log('\n  ' + missing.join('\n  '));
    console.log('\nRegenerate the sheet — see scripts/build-tailwind.md.');
    process.exit(1);
  }
  console.log('Frozen stylesheet covers every class in use.');
  process.exit(0);
}

fs.writeFileSync(OUT, list.join(' '));
console.log(`Collected ${list.length} classes → ${path.relative(ROOT, OUT)}`);
console.log('Now load /app/ with the Play CDN enabled, probe this list, and copy the generated <style> into app/tailwind.css.');
