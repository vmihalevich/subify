#!/usr/bin/env node
/**
 * build-landing.js
 * Generates localized landing pages for SEO from the English index.html template
 * and per-language JSON files in lang/ directory.
 *
 * Usage: node build-landing.js
 */

const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const DOMAIN = 'https://subify.nextwell.top';
const LANGS = ['en', 'ru', 'de', 'es', 'fr', 'it', 'pt', 'pl', 'tr', 'uk', 'zh', 'ja', 'ko'];
const NON_EN = LANGS.filter(l => l !== 'en');

const LOCALE_MAP = {
  en: 'en_US',
  ru: 'ru_RU',
  de: 'de_DE',
  es: 'es_ES',
  fr: 'fr_FR',
  it: 'it_IT',
  pt: 'pt_BR',
  pl: 'pl_PL',
  tr: 'tr_TR',
  uk: 'uk_UA',
  zh: 'zh_CN',
  ja: 'ja_JP',
  ko: 'ko_KR'
};

const LANG_NAMES = {
  en: 'English',
  ru: 'Русский',
  de: 'Deutsch',
  es: 'Español',
  fr: 'Français',
  it: 'Italiano',
  pt: 'Português',
  pl: 'Polski',
  tr: 'Türkçe',
  uk: 'Українська',
  zh: '中文',
  ja: '日本語',
  ko: '한국어'
};

const FLAG_MAP = {
  en: 'us', ru: 'ru', de: 'de', es: 'es', fr: 'fr', it: 'it',
  pt: 'pt', pl: 'pl', tr: 'tr', uk: 'ua', zh: 'cn', ja: 'jp', ko: 'kr'
};

// ── Load i18n data from per-language JSON files ──
const i18n = {};
for (const lang of LANGS) {
  const langPath = path.join(ROOT, 'lang', lang + '.json');
  if (fs.existsSync(langPath)) {
    i18n[lang] = JSON.parse(fs.readFileSync(langPath, 'utf-8'));
  } else {
    console.warn(`  ⚠ Missing lang/${lang}.json`);
    i18n[lang] = {};
  }
}

// ── Read template ──
const template = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf-8');

// ── Extract English title & description from template (fallbacks) ──
const enTitle = template.match(/<title>([^<]+)<\/title>/)?.[1] || 'Subify';
const enDesc = template.match(/<meta name="description" content="([^"]+)"/)?.[1] || '';
const enOgTitle = template.match(/<meta property="og:title" content="([^"]+)"/)?.[1] || enTitle;
const enOgDesc = template.match(/<meta property="og:description" content="([^"]+)"/)?.[1] || enDesc;
const enTwitterTitle = template.match(/<meta name="twitter:title" content="([^"]+)"/)?.[1] || enTitle;
const enTwitterDesc = template.match(/<meta name="twitter:description" content="([^"]+)"/)?.[1] || enDesc;

// ── Build hreflang links block ──
function buildHreflangLinks() {
  const lines = [];
  lines.push(`  <link rel="alternate" hreflang="x-default" href="${DOMAIN}/"/>`);
  lines.push(`  <link rel="alternate" hreflang="en" href="${DOMAIN}/"/>`);
  for (const lang of NON_EN) {
    lines.push(`  <link rel="alternate" hreflang="${lang}" href="${DOMAIN}/${lang}/"/>`);
  }
  return lines.join('\n');
}

const hreflangBlock = buildHreflangLinks();

// ── Build language switcher HTML (with <a> links) ──
function buildLangSwitcher(currentLang) {
  const lines = [];
  for (const lang of LANGS) {
    const href = lang === 'en' ? '/' : `/${lang}/`;
    const activeClass = lang === currentLang ? ' class="active"' : '';
    const flag = `<span class="fi fi-${FLAG_MAP[lang]}"></span>`;
    lines.push(`          <a href="${href}" data-lang="${lang}"${activeClass}>${flag}${LANG_NAMES[lang]}</a>`);
  }
  return lines.join('\n');
}

// ── Replace data-i18n attribute content ──
// Matches: data-i18n="KEY">CONTENT</  (greedy on content, non-greedy wouldn't work for multiline)
// We handle both data-i18n and data-i18n-html
function applyTranslations(html, translations, enTranslations) {
  // data-i18n="key">content</tag
  // The content can span the text up to the closing tag
  html = html.replace(/data-i18n="([^"]+)">([^<]*)<\//g, (match, key, oldContent) => {
    const text = translations[key] || enTranslations[key] || oldContent;
    return `data-i18n="${key}">${text}</`;
  });

  // data-i18n-html="key">content</tag — content can include inner HTML tags
  // Strategy: find the opening tag with data-i18n-html, determine the tag name,
  // then match everything up to that specific closing tag.
  html = html.replace(/<(\w+)(\s[^>]*?)data-i18n-html="([^"]+)"([^>]*)>([\s\S]*?)<\/\1>/g, (match, tag, before, key, after, oldContent) => {
    const text = translations[key] || enTranslations[key] || oldContent;
    return `<${tag}${before}data-i18n-html="${key}"${after}>${text}</${tag}>`;
  });

  return html;
}

// ── Build footer language switcher HTML ──
function buildFooterLangSwitcher(currentLang) {
  const lines = [];
  for (const lang of LANGS) {
    const href = lang === 'en' ? '/' : `/${lang}/`;
    const activeClass = lang === currentLang ? ' class="active"' : '';
    const flag = `<span class="fi fi-${FLAG_MAP[lang]}"></span>`;
    lines.push(`        <a href="${href}" data-lang="${lang}"${activeClass}>${flag}${LANG_NAMES[lang]}</a>`);
  }
  return lines.join('\n');
}

// ── Replace all lang menus with <a> links ──
function replaceLangMenu(html, currentLang) {
  // Header menu
  const menuRegex = /<div class="lang-menu" id="lang-menu">([\s\S]*?)<\/div>/;
  const menuMatch = html.match(menuRegex);
  if (menuMatch) {
    const newMenu = `<div class="lang-menu" id="lang-menu">\n${buildLangSwitcher(currentLang)}\n        </div>`;
    html = html.replace(menuRegex, newMenu);
  }

  // Footer menu
  const footerMenuRegex = /<div class="footer-lang-menu" id="footer-lang-menu">([\s\S]*?)<\/div>/;
  const footerMatch = html.match(footerMenuRegex);
  if (footerMatch) {
    const newFooterMenu = `<div class="footer-lang-menu" id="footer-lang-menu">\n${buildFooterLangSwitcher(currentLang)}\n      </div>`;
    html = html.replace(footerMenuRegex, newFooterMenu);
  }

  // Footer button label & flag
  const curName = LANG_NAMES[currentLang] || 'English';
  const curFlag = FLAG_MAP[currentLang] || 'us';
  html = html.replace(
    /<span class="fi fi-[^"]*" id="footer-lang-flag"><\/span>/,
    `<span class="fi fi-${curFlag}" id="footer-lang-flag"></span>`
  );
  html = html.replace(
    /<span id="footer-lang-code">[^<]*<\/span>/,
    `<span id="footer-lang-code">${curName}</span>`
  );

  return html;
}

// ── Generate a localized page ──
function generatePage(lang) {
  const translations = i18n[lang] || {};
  const enTranslations = i18n['en'] || {};
  let html = template;

  // 1. Apply text translations
  html = applyTranslations(html, translations, enTranslations);

  // 2. Update <html lang>
  html = html.replace(/<html lang="en"/, `<html lang="${lang}"`);

  // 3. Update <title>
  const metaTitle = translations.meta_title || enTitle;
  html = html.replace(/<title>[^<]+<\/title>/, `<title>${metaTitle}</title>`);

  // 4. Update <meta name="description">
  const metaDesc = translations.meta_desc || enDesc;
  html = html.replace(
    /<meta name="description" content="[^"]+"/,
    `<meta name="description" content="${escapeAttr(metaDesc)}"`
  );

  // 5. Update canonical
  const langPath = lang === 'en' ? '/' : `/${lang}/`;
  html = html.replace(
    /<link rel="canonical" href="[^"]+"/,
    `<link rel="canonical" href="${DOMAIN}${langPath}"`
  );

  // 6. Update og:url
  html = html.replace(
    /<meta property="og:url" content="[^"]+"/,
    `<meta property="og:url" content="${DOMAIN}${langPath}"`
  );

  // 7. Update og:locale
  html = html.replace(
    /<meta property="og:locale" content="[^"]+"/,
    `<meta property="og:locale" content="${LOCALE_MAP[lang]}"`
  );

  // 8. Update og:title
  const ogTitle = translations.meta_title || enOgTitle;
  html = html.replace(
    /<meta property="og:title" content="[^"]+"/,
    `<meta property="og:title" content="${escapeAttr(ogTitle)}"`
  );

  // 9. Update og:description
  const ogDesc = translations.meta_desc || enOgDesc;
  html = html.replace(
    /<meta property="og:description" content="[^"]+"/,
    `<meta property="og:description" content="${escapeAttr(ogDesc)}"`
  );

  // 10. Update twitter:title
  const twTitle = translations.meta_title || enTwitterTitle;
  html = html.replace(
    /<meta name="twitter:title" content="[^"]+"/,
    `<meta name="twitter:title" content="${escapeAttr(twTitle)}"`
  );

  // 11. Update twitter:description
  const twDesc = translations.meta_desc || enTwitterDesc;
  html = html.replace(
    /<meta name="twitter:description" content="[^"]+"/,
    `<meta name="twitter:description" content="${escapeAttr(twDesc)}"`
  );

  // 12. Remove existing hreflang links, then add fresh ones
  html = html.replace(/\s*<link rel="alternate" hreflang="[^"]*" href="[^"]*"\/?>[ \t]*/g, '');
  html = html.replace('</head>', `${hreflangBlock}\n</head>`);

  // 13. Replace language menu with <a> links
  html = replaceLangMenu(html, lang);

  // 14. Update lang-code display
  html = html.replace(
    /<span id="lang-code">[^<]*<\/span>/,
    `<span id="lang-code">${lang.toUpperCase()}</span>`
  );

  // 15. Carry the language into the app — the landing has it in its path, the
  // app only ever sees the query string
  html = html.replace(/href="\/app\/"/g, `href="/app/?lang=${lang}"`);

  return html;
}

// ── Escape HTML attribute value ──
function escapeAttr(str) {
  return str.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// ══════════════════════════════════════════
// Main
// ══════════════════════════════════════════

console.log('Building localized landing pages...\n');

const generated = [];

// 1. Generate localized pages for non-English languages
for (const lang of NON_EN) {
  const html = generatePage(lang);
  const dir = path.join(ROOT, lang);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const outPath = path.join(dir, 'index.html');
  fs.writeFileSync(outPath, html, 'utf-8');
  generated.push(`  /${lang}/index.html`);
  console.log(`  ✓ ${lang}/ (${LANG_NAMES[lang]})`);
}

// 2. Update root index.html with hreflang links + <a> lang switcher
let rootHtml = template;

// Remove existing hreflang links, then add fresh ones
rootHtml = rootHtml.replace(/\s*<link rel="alternate" hreflang="[^"]*" href="[^"]*"\/?>[ \t]*/g, '');
rootHtml = rootHtml.replace('</head>', `${hreflangBlock}\n</head>`);

// Replace language menu with <a> links
rootHtml = replaceLangMenu(rootHtml, 'en');

fs.writeFileSync(path.join(ROOT, 'index.html'), rootHtml, 'utf-8');
generated.push('  /index.html (updated with hreflang + link switcher)');
console.log('  ✓ / (English — updated)');

// 3. sitemap.xml + robots.txt — every localized landing carries hreflang links,
// so the sitemap has to list them all or crawlers only ever see the English one.
const today = new Date().toISOString().slice(0, 10);
const urlEntries = LANGS.map(lang => {
  const loc = lang === 'en' ? `${DOMAIN}/` : `${DOMAIN}/${lang}/`;
  const alternates = LANGS.map(l =>
    `    <xhtml:link rel="alternate" hreflang="${l}" href="${l === 'en' ? `${DOMAIN}/` : `${DOMAIN}/${l}/`}"/>`
  ).join('\n');
  return `  <url>
    <loc>${loc}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>${lang === 'en' ? '1.0' : '0.8'}</priority>
${alternates}
    <xhtml:link rel="alternate" hreflang="x-default" href="${DOMAIN}/"/>
  </url>`;
}).join('\n');

const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urlEntries}
  <url>
    <loc>${DOMAIN}/app/</loc>
    <lastmod>${today}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.9</priority>
  </url>
</urlset>
`;
fs.writeFileSync(path.join(ROOT, 'sitemap.xml'), sitemap, 'utf-8');
generated.push('  /sitemap.xml');
console.log('  ✓ sitemap.xml');

// Shared short links (/app/?s=...) are user content, not pages to index.
const robots = `User-agent: *
Allow: /
Disallow: /dashboard
Disallow: /api/
Disallow: /app/?s=
Disallow: /app/?data=

Sitemap: ${DOMAIN}/sitemap.xml
`;
fs.writeFileSync(path.join(ROOT, 'robots.txt'), robots, 'utf-8');
generated.push('  /robots.txt');
console.log('  ✓ robots.txt');

// 4. Summary
console.log(`\nDone! Generated ${NON_EN.length} localized pages + updated root.\n`);
console.log('Files:');
generated.forEach(f => console.log(f));
console.log(`\nBase URL: ${DOMAIN}`);
console.log('Languages:', LANGS.join(', '));
