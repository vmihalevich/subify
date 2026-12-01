// Internationalization system for Subify
// Translations are loaded on demand from /lang/{code}.json
// English is bundled inline as the fallback language

const AVAILABLE_LANGUAGES = [
  { code: 'en', name: 'English' },
  { code: 'ru', name: 'Русский' },
  { code: 'pl', name: 'Polski' },
  { code: 'uk', name: 'Українська' },
  { code: 'tr', name: 'Türkçe' },
  { code: 'fr', name: 'Français' },
  { code: 'de', name: 'Deutsch' },
  { code: 'it', name: 'Italiano' },
  { code: 'es', name: 'Español' },
  { code: 'zh', name: '中文' },
  { code: 'ko', name: '한국어' },
  { code: 'ja', name: '日本語' },
  { code: 'pt', name: 'Português' }
];

const AVAILABLE_LANG_CODES = new Set(AVAILABLE_LANGUAGES.map(l => l.code));

// Cache: loaded translation objects keyed by language code
const _loadedTranslations = {};

// English is always available (inline fallback)
let _enFallback = null;

let currentLang = 'en';

// ── Load a language JSON file ────────────────────────────────────────────────
async function _fetchLang(code) {
  if (_loadedTranslations[code]) return _loadedTranslations[code];

  try {
    const res = await fetch('/app/lang/' + code + '.json');
    if (!res.ok) throw new Error(res.status);
    const data = await res.json();
    _loadedTranslations[code] = data;
    return data;
  } catch (e) {
    console.warn('[i18n] Failed to load lang/' + code + '.json:', e.message);
    return null;
  }
}

// Ensure English fallback is loaded (called once at init)
async function _ensureEnglish() {
  if (_enFallback) return;
  _enFallback = await _fetchLang('en');
  if (!_enFallback) {
    // Absolute last resort — empty object, keys will render as-is
    console.error('[i18n] Could not load English fallback');
    _enFallback = {};
  }
}

// ── Public API ───────────────────────────────────────────────────────────────

function t(key, params) {
  const lang = _loadedTranslations[currentLang];
  let text = (lang && lang[key]) || (_enFallback && _enFallback[key]) || key;

  if (params) {
    var keys = Object.keys(params);
    for (var i = 0; i < keys.length; i++) {
      text = text.replace(new RegExp('\\{' + keys[i] + '\\}', 'g'), params[keys[i]]);
    }
  }

  return text;
}

// `persist` is false only for a language handed to us by the URL — see loadLanguage()
async function setLanguage(lang, persist = true) {
  if (!AVAILABLE_LANG_CODES.has(lang)) {
    console.warn('[i18n] Language ' + lang + ' not available, falling back to English');
    lang = 'en';
  }

  // Load the language file if not cached
  const data = await _fetchLang(lang);
  if (!data && lang !== 'en') {
    console.warn('[i18n] Could not load ' + lang + ', falling back to English');
    lang = 'en';
    await _ensureEnglish();
  }

  currentLang = lang;
  if (persist) localStorage.setItem('SUBIFY:language', lang);
  document.documentElement.lang = lang;

  if (typeof updateAllText === 'function') {
    updateAllText();
  }
}

// ?lang= lets whoever built the link (the gallery frame, a shared URL) pick the
// language for this load. It is their instruction, not the visitor's own choice,
// so it wins over the stored value but is never written back.
function _langFromQuery() {
  const m = /[?&]lang=([a-z-]{2,5})/i.exec(window.location.search);
  return m ? m[1].slice(0, 2).toLowerCase() : null;
}

async function loadLanguage() {
  await _ensureEnglish();

  const fromQuery = _langFromQuery();
  if (fromQuery && AVAILABLE_LANG_CODES.has(fromQuery)) {
    await setLanguage(fromQuery, false);
    return;
  }

  const saved = localStorage.getItem('SUBIFY:language');

  if (!saved) {
    const browserLang = (navigator.language || navigator.userLanguage || 'en').split('-')[0];
    if (AVAILABLE_LANG_CODES.has(browserLang)) {
      await setLanguage(browserLang);
      return;
    }
  }

  if (saved && AVAILABLE_LANG_CODES.has(saved)) {
    await setLanguage(saved);
  } else {
    await setLanguage('en');
  }
}

function getAvailableLanguages() {
  return AVAILABLE_LANGUAGES;
}
