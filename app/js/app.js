let subs = [];
let step = 1;
let selectedCurrency = "USD";
let currentView = (function() {
  try {
    var v = localStorage.getItem('SUBIFY:lastView') || 'treemap';
    var valid = ['treemap', 'beeswarm', 'circlepack', 'trends', 'calendar', 'table'];
    return valid.indexOf(v) !== -1 ? v : 'treemap';
  } catch(e) { return 'treemap'; }
})();

// Canonical subscription categories (order matters for display)
const SUBIFY_CATEGORIES = [
  'Streaming', 'Music', 'Gaming', 'AI', 'Productivity', 'Cloud',
  'Security', 'Fitness', 'News', 'Learning', 'Developer Tools',
  'Dating', 'Marketing', 'Communication', 'Creative', 'Food',
  'Finance', 'Health', 'Other'
];

// Subscription list sorting
var _listSort = 'added';     // 'added' | 'price' | 'paymentDay' | 'alpha' | 'category'
var _listSortAsc = true;
var _listGroupByCategory = false;

window.currencies = {
  USD: { symbol: "$", name: "US Dollar", rate: 1 },
  EUR: { symbol: "€", name: "Euro", rate: 0.92 },
  GBP: { symbol: "£", name: "British Pound", rate: 0.79 },
  RUB: { symbol: "₽", name: "Russian Ruble", rate: 92.5 },
  BYN: { symbol: "B", name: "Belarusian Ruble", rate: 3.27 },
  UAH: { symbol: "₴", name: "Ukrainian Hryvnia", rate: 41.5 },
  PLN: { symbol: "zł", name: "Polish Zloty", rate: 3.98 },
  TRY: { symbol: "₺", name: "Turkish Lira", rate: 32.2 },
  GEL: { symbol: "₾", name: "Georgian Lari", rate: 2.74 },
  CNY: { symbol: "¥", name: "Chinese Yuan", rate: 7.24 },
  JPY: { symbol: "¥", name: "Japanese Yen", rate: 149.5 },
  KRW: { symbol: "₩", name: "South Korean Won", rate: 1320 },
  INR: { symbol: "₹", name: "Indian Rupee", rate: 83.12 },
  ILS: { symbol: "₪", name: "Israeli Shekel", rate: 3.68 },
  THB: { symbol: "฿", name: "Thai Baht", rate: 35.2 },
};

// tailwind color palette - bg/accent for light mode, darkBg/darkAccent for dark mode
const colors = [
  { id: "purple", bg: "#FAF5FF", accent: "#E9D5FF", darkBg: "#2e1065", darkAccent: "#4c1d95" },
  { id: "blue",   bg: "#EFF6FF", accent: "#BFDBFE", darkBg: "#172554", darkAccent: "#1e3a8a" },
  { id: "cyan",   bg: "#ECFEFF", accent: "#A5F3FC", darkBg: "#083344", darkAccent: "#155e75" },
  { id: "green",  bg: "#F0FDF4", accent: "#BBF7D0", darkBg: "#052e16", darkAccent: "#14532d" },
  { id: "yellow", bg: "#FEFCE8", accent: "#FEF08A", darkBg: "#2d1d00", darkAccent: "#ca8a04" },
  { id: "orange", bg: "#FFF7ED", accent: "#FED7AA", darkBg: "#2a0d00", darkAccent: "#ea580c" },
  { id: "pink",   bg: "#FDF2F8", accent: "#FBCFE8", darkBg: "#4a044e", darkAccent: "#701a75" },
  { id: "rose",   bg: "#FFF1F2", accent: "#FECDD3", darkBg: "#4c0519", darkAccent: "#881337" },
  { id: "slate",  bg: "#F8FAFC", accent: "#E2E8F0", darkBg: "#0f172a", darkAccent: "#334155" },
  { id: "indigo", bg: "#EEF2FF", accent: "#C7D2FE", darkBg: "#1e1b4b", darkAccent: "#312e81" },
  { id: "teal",   bg: "#F0FDFA", accent: "#99F6E4", darkBg: "#042f2e", darkAccent: "#134e4a" },
  { id: "amber",  bg: "#FFFBEB", accent: "#FDE68A", darkBg: "#451a03", darkAccent: "#78350f" },
];

// Pick a random color, preferring ones not already used by existing subscriptions
function randColor() {
  const used = new Set(subs.map(function(s) { return s.color; }));
  const unused = colors.filter(function(c) { return !used.has(c.id); });
  const pool = unused.length > 0 ? unused : colors;
  return pool[Math.floor(Math.random() * pool.length)];
}

function getColor(colorId) {
  const found = colors.find(c => c.id === colorId);
  return found ? found : randColor();
}

const currencyLocales = {
  USD: "en-US", EUR: "de-DE", GBP: "en-GB", RUB: "ru-RU", BYN: "be-BY",
  UAH: "uk-UA", PLN: "pl-PL", TRY: "tr-TR", GEL: "ka-GE",
  CNY: "zh-CN", JPY: "ja-JP", KRW: "ko-KR", INR: "en-IN", ILS: "he-IL",
  THB: "th-TH"
};

function convertToBase(amount, fromCurrency) {
  const from = currencies[fromCurrency] || currencies.USD;
  const to = currencies[selectedCurrency];
  const usdAmount = amount / from.rate;
  return usdAmount * to.rate;
}

function formatNum(amount, decimals, currencyCode) {
  const locale = currencyLocales[currencyCode] || "en-US";
  return amount.toLocaleString(locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
}

function formatCurrency(baseAmount, decimals = 2) {
  const curr = currencies[selectedCurrency];
  const dec = curr.rate > 100 ? 0 : decimals;
  return curr.symbol + formatNum(baseAmount, dec, selectedCurrency);
}

function formatCurrencyShort(baseAmount) {
  const curr = currencies[selectedCurrency];
  if (baseAmount >= 1_000_000) return curr.symbol + (baseAmount / 1_000_000).toFixed(1) + "M";
  if (baseAmount >= 10_000) return curr.symbol + (baseAmount / 1_000).toFixed(0) + "k";
  if (curr.rate > 100) return curr.symbol + formatNum(Math.round(baseAmount), 0, selectedCurrency);
  return curr.symbol + formatNum(baseAmount, 0, selectedCurrency);
}

function formatOriginalPrice(sub) {
  const code = sub.currency || selectedCurrency || "USD";
  const curr = currencies[code] || currencies.USD;
  const dec = curr.rate > 100 ? 0 : 2;
  return curr.symbol + formatNum(sub.price, dec, code);
}

// One place that knows what a billing cycle costs per month / per year. Every
// caller used to inline the same two branches, which is how Quarterly ended up
// counted as Monthly here while analytics.js divided it by three.
const CYCLE_TO_MONTHLY = { Monthly: 1, Yearly: 1 / 12, Weekly: 4.33, Quarterly: 1 / 3 };
const CYCLE_TO_YEARLY  = { Monthly: 12, Yearly: 1, Weekly: 52, Quarterly: 4 };

function cycleMonthly(sub) {
  return (Number(sub.price) || 0) * (CYCLE_TO_MONTHLY[sub.cycle] || 1);
}

function cycleYearly(sub) {
  return (Number(sub.price) || 0) * (CYCLE_TO_YEARLY[sub.cycle] || 12);
}

function formatOriginalMonthly(sub) {
  const code = sub.currency || selectedCurrency || "USD";
  const curr = currencies[code] || currencies.USD;
  const monthly = cycleMonthly(sub);
  const dec = curr.rate > 100 ? 0 : 2;
  return curr.symbol + formatNum(monthly, dec, code);
}

function formatOriginalMonthlyShort(sub) {
  const code = sub.currency || selectedCurrency || "USD";
  const curr = currencies[code] || currencies.USD;
  const monthly = cycleMonthly(sub);
  if (monthly >= 1_000_000) return curr.symbol + (monthly / 1_000_000).toFixed(1) + "M";
  if (monthly >= 10_000) return curr.symbol + (monthly / 1_000).toFixed(0) + "k";
  if (curr.rate > 100) return curr.symbol + formatNum(Math.round(monthly), 0, code);
  return curr.symbol + formatNum(monthly, 0, code);
}

function formatOriginalYearlyShort(sub) {
  const code = sub.currency || selectedCurrency || "USD";
  const curr = currencies[code] || currencies.USD;
  const yearly = cycleYearly(sub);
  if (yearly >= 1_000_000) return curr.symbol + (yearly / 1_000_000).toFixed(1) + "M";
  if (yearly >= 10_000) return curr.symbol + (yearly / 1_000).toFixed(0) + "k";
  if (curr.rate > 100) return curr.symbol + formatNum(Math.round(yearly), 0, code);
  return curr.symbol + formatNum(yearly, 0, code);
}

function toMonthly(sub) {
  const subCurrency = sub.currency || selectedCurrency || "USD";
  return convertToBase(cycleMonthly(sub), subCurrency);
}

function getApiBase() {
  var h = window.location.hostname;
  if (h === 'localhost' || h === '127.0.0.1') return window.location.origin;
  // Local network (e.g. 192.168.x.x) — API server on same host
  if (/^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h)) return window.location.origin;
  return '';
}

// Presets and user input both carry things like "adobe.com/lightroom",
// "https://vk.ru/music" or "www.netflix.com". Everything downstream needs the
// bare host: the logo endpoint is /api/logo/:domain (a single path segment), and
// the old code stripped the slash instead of the path — turning that first
// example into "adobe.comlightroom", which of course has no logo.
function normalizeDomain(input) {
  if (!input) return '';
  return String(input)
    .trim()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//i, '')   // scheme
    .replace(/^www\./i, '')
    .split(/[/?#]/)[0]                          // path, query, fragment
    .replace(/:\d+$/, '')                       // port
    .toLowerCase()
    .replace(/[^a-z0-9.\-]/g, '');
}
if (typeof window !== 'undefined') window.normalizeDomain = normalizeDomain;

function getLogoUrl(domain, kind) {
  var host = normalizeDomain(domain);
  if (!host) return '';
  return getApiBase() + '/api/logo/' + host + (kind ? '?kind=' + encodeURIComponent(kind) : '');
}

var LOGO_BG_PALETTE = ['#6366f1','#8b5cf6','#ec4899','#f43f5e','#f97316','#eab308','#22c55e','#14b8a6','#06b6d4','#3b82f6'];

// Returns { letter, bg } — letter from name (first real letter char, up to 2 tries), then domain, then '?'
// Color is deterministic from domain hash
// A char that can stand on its own in an avatar — not a digit, space or symbol.
function _isLetterish(ch) {
  return /[^\d\s!"#$%&'()*+,\-./:;<=>?@[\\\]^_{|}~`]/.test(ch);
}

// First usable character of a word, scanning past leading junk ("@handle" → H).
function _firstLetter(word) {
  for (var i = 0; i < word.length && i < 4; i++) {
    if (_isLetterish(word.charAt(i))) return word.charAt(i).toUpperCase();
  }
  return '';
}

// Initials for the automatic avatar, taken from the service name:
//   two or more words → first letter of each of the first two ("Яндекс Плюс" → ЯП)
//   one word, 2+ capitals → the first two capitals ("КиноПоиск" → КП)
//   one word otherwise → just the first letter ("википедия" → В)
function _initialsFromName(name) {
  var words = String(name || '').trim().split(/\s+/).filter(function(w) { return _firstLetter(w); });
  if (!words.length) return '';

  if (words.length >= 2) return _firstLetter(words[0]) + _firstLetter(words[1]);

  var word = words[0];
  var capitals = word.split('').filter(function(ch) {
    return _isLetterish(ch) && ch === ch.toUpperCase() && ch !== ch.toLowerCase();
  });
  if (capitals.length >= 2) return (capitals[0] + capitals[1]).toUpperCase();
  return _firstLetter(word);
}

// The name decides the initials; the domain is only a fallback for entries that
// have an address but no name yet.
function getLetterAvatar(domain, name) {
  var letter = _initialsFromName(name);

  if (!letter && domain) {
    var host = String(domain).replace(/^www\./i, '').split('.')[0];
    letter = _initialsFromName(host);
  }

  if (!letter) letter = '?';
  var hash = (domain || name || '').split('').reduce(function(a, c) { return a + c.charCodeAt(0); }, 0);
  var bg = LOGO_BG_PALETTE[hash % LOGO_BG_PALETTE.length];
  // Initials need to shrink or they overflow the tile at small sizes
  return { letter: letter, bg: bg, fontSize: letter.length > 1 ? '80%' : '120%' };
}

// Track which logo domains have already loaded successfully
var _loadedLogoDomains = {};

// Force-load any data-lazy-src images inside container (used after dynamic renders)
function _triggerLazyLogos(container) {
  var imgs = (container || document).querySelectorAll('img[data-lazy-src]');
  for (var i = 0; i < imgs.length; i++) {
    imgs[i].src = imgs[i].getAttribute('data-lazy-src');
    imgs[i].removeAttribute('data-lazy-src');
  }
}

// The "Default" choices offered in the icon picker. Stored in sub.customIcon
// with an `auto:` prefix so they survive sanitizeImportedSubs (which only allows
// icon-name syntax) and are trivially distinguished from a real Iconify id.
var AUTO_ICON_MODES = ['auto:app', 'auto:favicon', 'auto:app-mono', 'auto:favicon-mono',
                       'auto:letter-domain', 'auto:letter-name', 'auto:initials'];

function isAutoIcon(v) {
  return typeof v === 'string' && v.indexOf('auto:') === 0;
}

// Avatar text for a given mode: the domain's first letter, the name's first
// letter, or the two-letter initials.
function avatarTextFor(mode, domain, name) {
  var host = normalizeDomain(domain);
  if (mode === 'auto:letter-domain') return _firstLetter(host.split('.')[0]) || '?';
  if (mode === 'auto:letter-name')   return _firstLetter(String(name || '').trim()) || '?';
  if (mode === 'auto:initials')      return getLetterAvatar(host, name).letter;
  return getLetterAvatar(host, name).letter;
}

// Letter avatar shown immediately; img loads on top, removed on error.
// opts: { kind: 'favicon', mono: true, letter: 'AB' } — used by the picker's
// Default variants so the same markup covers every automatic mode.
function logoAvatarHtml(domain, name, className, lazy, opts) {
  opts = opts || {};
  // Reduce to the bare host — this also strips anything unsafe to interpolate
  // into the img src / onload attributes below.
  domain = normalizeDomain(domain);
  var av = getLetterAvatar(domain, name);
  var letter = opts.letter != null ? opts.letter : av.letter;
  var fontSize = opts.letter != null ? (String(letter).length > 1 ? '80%' : '120%') : av.fontSize;
  var logoUrl = getLogoUrl(domain, opts.kind);
  var cacheKey = domain + (opts.kind ? ':' + opts.kind : '');
  var cached = domain && _loadedLogoDomains[cacheKey];
  var imgAttr = (lazy && !cached) ? 'data-lazy-src="' + logoUrl + '"' : 'src="' + logoUrl + '"';
  var initOpacity = cached ? '1' : '0';
  var initBg = cached ? 'transparent' : av.bg;
  var letterHidden = cached ? ' style="display:none"' : '';
  var monoStyle = opts.mono ? 'filter:grayscale(1);' : '';

  // letters-only mode: no image at all
  if (opts.lettersOnly || !domain) {
    return '<div class="' + className + ' flex items-center justify-center rounded-[20%] shrink-0 font-semibold text-white select-none"' + _dataName(name) +
      ' style="background:' + av.bg + ';font-family:system-ui,sans-serif;font-size:' + fontSize + ';">' +
      escapeHtml(letter) + '</div>';
  }

  return '<div class="' + className + ' relative flex items-center justify-center rounded-[20%] overflow-hidden shrink-0 font-semibold text-white select-none"' + _dataName(name) + ' style="background:' + initBg + ';font-family:system-ui,sans-serif;font-size:' + fontSize + ';">' +
    '<span class="logo-letter"' + letterHidden + '>' + escapeHtml(letter) + '</span>' +
    '<img ' + imgAttr + ' class="absolute inset-0 w-full h-full object-contain" style="opacity:' + initOpacity + ';transition:opacity .2s;' + monoStyle + '" onload="this.style.opacity=\'1\';this.parentNode.style.background=\'transparent\';var s=this.parentNode.querySelector(\'.logo-letter\');if(s)s.style.display=\'none\';if(window._loadedLogoDomains)window._loadedLogoDomains[\'' + cacheKey.replace(/'/g, "\\'") + '\']=1" onerror="this.remove()">' +
    '</div>';
}

// Kick off logo requests immediately so they're cached when views render
function preloadLogos() {
  subs.forEach(function(sub) {
    if (sub.customIcon) return; // has custom icon, no need for logo
    var domain = '';
    if (sub.url) domain = normalizeDomain(sub.url);
    if (!domain && sub.domain) domain = normalizeDomain(sub.domain);
    if (!domain) return;
    var img = new Image();
    img.src = getLogoUrl(domain);
  });
}

// Keep for backwards-compat with any existing onerror="logoFallback(...)" in old DOM nodes
function logoFallback(img, domain) {
  img.onerror = null;
  img.remove();
}

function _dataName(name) {
  if (!name) return '';
  return ' data-name="' + name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9\u0400-\u04ff\u3000-\u9fff-]/g, '') + '"';
}

function iconHtml(sub, className) {
  var dn = _dataName(sub.name);

  // 0. One of the "Default" variants picked in the icon picker
  if (isAutoIcon(sub.customIcon)) {
    var mode = sub.customIcon;
    var host = normalizeDomain(sub.url) || normalizeDomain(sub.domain);
    var lettersOnly = mode.indexOf('auto:letter') === 0 || mode === 'auto:initials';
    return logoAvatarHtml(host, sub.name, className, false, {
      kind:        mode.indexOf('auto:favicon') === 0 ? 'favicon' : undefined,
      mono:        mode.indexOf('-mono') !== -1,
      letter:      avatarTextFor(mode, host, sub.name),
      lettersOnly: lettersOnly,
    });
  }

  // 1. Custom icon (Iconify) selected by user
  if (sub.customIcon) {
    var color = getColor(sub.color);
    var dark = document.documentElement.classList.contains('dark');
    var bg1 = dark ? (color.darkBg  || color.bg)     : color.bg;
    var bg2 = dark ? (color.darkAccent || color.accent) : color.accent;
    return '<div class="' + className + ' flex items-center justify-center rounded-[20%] shrink-0 overflow-hidden"' + dn + ' style="background:linear-gradient(135deg,' + bg2 + ',' + bg1 + ')">' +
      '<span class="iconify h-[55%] w-[55%]" style="color:' + (dark ? 'rgba(255,255,255,0.9)' : 'rgba(0,0,0,0.55)') + '" data-icon="' + escapeHtml(sub.customIcon) + '"></span>' +
      '</div>';
  }
  // 2. Category item (from _getCatItems): show category icon with gradient
  if (sub.isCategory) {
    var color = getColor(sub.color);
    var dark = document.documentElement.classList.contains('dark');
    var bg1 = dark ? (color.darkBg || color.bg) : color.bg;
    var bg2 = dark ? (color.darkAccent || color.accent) : color.accent;
    var iconColor = dark ? 'rgba(255,255,255,0.85)' : 'rgba(0,0,0,0.5)';
    return '<div class="' + className + ' flex items-center justify-center rounded-[20%] shrink-0 overflow-hidden"' + dn + ' style="background:linear-gradient(135deg,' + bg2 + ',' + bg1 + ')">' +
      '<span class="iconify h-[55%] w-[55%]" style="color:' + iconColor + '" data-icon="' + getCategoryIcon(sub.category) + '"></span>' +
      '</div>';
  }
  // 3. Logo from URL / domain
  var domain = '';
  if (sub.url)    domain = normalizeDomain(sub.url);
  if (!domain && sub.domain) domain = normalizeDomain(sub.domain);
  if (domain) return logoAvatarHtml(domain, sub.name, className);
  // 4. Fallback: letter avatar
  var av = getLetterAvatar('', sub.name);
  return '<div class="' + className + ' flex items-center justify-center rounded-[20%] shrink-0 font-semibold text-white select-none"' + dn + ' style="background:' + av.bg + ';font-family:system-ui,sans-serif;font-size:' + av.fontSize + ';">' + escapeHtml(av.letter) + '</div>';
}

function updateHeaderSummary() {
  const el    = document.getElementById("sub-summary");
  const mobEl = document.getElementById("mob-sub-summary");
  const mobEl2 = document.getElementById("mob-sub-summary-2");
  if (!el && !mobEl && !mobEl2) return;
  let text;
  if (!subs || subs.length === 0) {
    text = t('noSubs');
  } else {
    const total = subs.reduce((sum, sub) => sum + toMonthly(sub), 0);
    text = subs.length + " " + t('subsLabel') + " · " + formatCurrencyShort(total) + t('perMonth');
  }
  if (el)     el.textContent     = text;
  if (mobEl)  mobEl.textContent  = text;
  if (mobEl2) mobEl2.textContent = text;

  var has5 = subs && subs.length >= 5;
  // Hide Quick Add section when user has 5+ subscriptions
  var presetsSection = document.getElementById('presets-section');
  if (presetsSection) presetsSection.style.display = has5 ? 'none' : '';
  // Show quick-add list button when section is hidden
  var quickAddBtn = document.getElementById('quick-add-list-btn');
  if (quickAddBtn) quickAddBtn.style.display = has5 ? '' : 'none';
}

var _stepTransitioning = false;
function goToStep(newStep) {
  if (newStep === step || _stepTransitioning) return;
  _stepTransitioning = true;

  const oldPanel  = document.getElementById("step-" + step);
  const newPanel  = document.getElementById("step-" + newStep);
  const container = oldPanel.parentElement;

  // Collect ALL fixed-position bar elements (footer-fade + mobile-bar) from each panel.
  // They must be detached to <body> BEFORE filter:blur() is applied to the panel,
  // because filter creates a new stacking context that repositions fixed children.
  const oldBars = Array.from(oldPanel.querySelectorAll(".footer-fade, .mobile-bar"));
  const newBars = Array.from(newPanel.querySelectorAll(".footer-fade, .mobile-bar"));

  step = newStep;

  // Snapshot dimensions before any DOM changes
  const panelW = oldPanel.offsetWidth;
  const panelH = oldPanel.offsetHeight;

  // Detach all bars to body before applying blur filter
  oldBars.forEach(function(b) { document.body.appendChild(b); });
  newBars.forEach(function(b) {
    b.style.transition = "none";
    b.style.opacity    = "0";
    b.style.filter     = "blur(6px)";
    document.body.appendChild(b);
  });

  // Lock container height so new panel's min-height can't expand it
  container.style.position = "relative";
  container.style.height   = panelH + "px";

  // Old panel: absolute with explicit pixel width (left/right: 0 would expand
  // it into the container's padding, making it visually wider)
  oldPanel.style.position = "absolute";
  oldPanel.style.top      = "0";
  oldPanel.style.width    = panelW + "px";
  oldPanel.style.zIndex   = "1";

  // New panel: invisible + blurred before becoming visible
  newPanel.style.opacity = "0";
  newPanel.style.filter  = "blur(6px)";
  newPanel.style.zIndex  = "2";

  newPanel.classList.add("active");
  if (newStep === 2) setView(currentView, true); // step transition already animates the panel

  // Simultaneous cross-fade with blur
  requestAnimationFrame(function() {
    requestAnimationFrame(function() {
      const ease = "cubic-bezier(0.4, 0, 0.2, 1)";
      const dur  = "0.32s";
      const t    = "opacity " + dur + " " + ease + ", filter " + dur + " " + ease;

      oldPanel.style.transition = t;
      oldPanel.style.opacity    = "0";
      oldPanel.style.filter     = "blur(6px)";

      newPanel.style.transition = t;
      newPanel.style.opacity    = "1";
      newPanel.style.filter     = "blur(0px)";

      oldBars.forEach(function(b) {
        b.style.transition = t;
        b.style.opacity    = "0";
        b.style.filter     = "blur(6px)";
      });
      newBars.forEach(function(b) {
        b.style.transition = t;
        b.style.opacity    = "1";
        b.style.filter     = "blur(0px)";
      });
    });
  });

  setTimeout(function() {
    oldPanel.classList.remove("active");
    ["position","top","width","zIndex","transition","opacity","filter"].forEach(function(p) {
      oldPanel.style[p] = "";
    });
    ["zIndex","transition","opacity","filter"].forEach(function(p) {
      newPanel.style[p] = "";
    });
    // Restore all bars to their panels and clear inline styles
    var clearProps = ["transition","opacity","filter"];
    oldBars.forEach(function(b) {
      clearProps.forEach(function(p) { b.style[p] = ""; });
      oldPanel.appendChild(b);
    });
    newBars.forEach(function(b) {
      clearProps.forEach(function(p) { b.style[p] = ""; });
      newPanel.appendChild(b);
    });
    container.style.height   = "";
    container.style.position = "";
    window.scrollTo({ top: 0, behavior: "smooth" });
    checkStepOverflow();
    _stepTransitioning = false;
    // Animate stats numbers after step transition completes
    if (newStep === 2) _countUpStepStats();
  }, 360);
}

// Count-up animation for step-2 header stats
function _countUpStepStats() {
  var totalEl  = document.getElementById('step-2-total');
  var yearlyEl = document.getElementById('step-2-yearly');
  var dailyEl  = document.getElementById('step-2-daily');
  if (!totalEl || !yearlyEl) return;
  var mt = subs.reduce(function(s, sub) { return s + toMonthly(sub); }, 0);
  _countUpEl(totalEl,  mt,      500);
  _countUpEl(yearlyEl, mt * 12, 600);
  if (dailyEl) _countUpEl(dailyEl, mt / 30.44, 400);
}

function _countUpEl(el, target, duration) {
  var startTime = null;
  function tick(ts) {
    if (!startTime) startTime = ts;
    var progress = Math.min((ts - startTime) / duration, 1);
    var eased    = 1 - Math.pow(1 - progress, 3); // ease-out cubic
    el.innerText = formatCurrency(target * eased);
    if (progress < 1) requestAnimationFrame(tick);
    else el.innerText = formatCurrency(target);
  }
  requestAnimationFrame(tick);
}

// _immediate = true skips fade animation (e.g. when entering step-2 via step transition)
function setView(view, _immediate) {
  var _prevView = currentView;
  currentView = view;
  try { localStorage.setItem('SUBIFY:lastView', view); } catch(e) {}
  if (_prevView !== view && typeof trackView === 'function') trackView(view);

  // Update step-2 totals
  var totalEl = document.getElementById('step-2-total');
  var yearlyEl = document.getElementById('step-2-yearly');
  var dailyEl = document.getElementById('step-2-daily');
  if (totalEl && yearlyEl) {
    var mt = subs.reduce(function(s, sub) { return s + toMonthly(sub); }, 0);
    totalEl.innerText = formatCurrency(mt);
    yearlyEl.innerText = formatCurrency(mt * 12);
    if (dailyEl) dailyEl.innerText = formatCurrency(mt / 30.44);
  }

  // Update button active states
  const views = ["treemap", "beeswarm", "circlepack", "trends", "calendar", "table"];
  const activeClass = "bg-white text-indigo-600 shadow-sm";
  const inactiveClass = "bg-transparent text-slate-500";
  views.forEach(v => {
    const btn = document.getElementById("view-" + v);
    if (btn) {
      btn.classList.remove(...activeClass.split(" "), ...inactiveClass.split(" "));
      btn.classList.add(...(v === view ? activeClass : inactiveClass).split(" "));
    }
  });

  const _containerMap = {
    treemap:    'bento-grid',
    beeswarm:   'beeswarm-container',
    circlepack: 'circlepack-container',
    trends:     'trends-container',
    table:      'table-container',
    calendar:   'calendar-container'
  };
  const _allContainerIds = [
    'bento-grid', 'beeswarm-container', 'circlepack-container',
    'trends-container', 'category-container', 'table-container', 'calendar-container'
  ];

  // Find currently visible container for fade-out
  var _prevId = _containerMap[_prevView];
  var _prevEl = _prevId ? document.getElementById(_prevId) : null;
  var _canFade = !_immediate && _prevView !== view && _prevEl && !_prevEl.classList.contains('hidden');

  function _doSwitch() {
    // Hide all containers
    _allContainerIds.forEach(function(id) {
      var el = document.getElementById(id);
      if (el) el.classList.add('hidden');
    });

    // Show and animate in the new container
    var _newId = _containerMap[view];
    var _newEl = _newId ? document.getElementById(_newId) : null;
    if (_newEl) {
      _newEl.classList.remove('hidden');
      if (!_immediate) {
        _newEl.style.opacity = '0';
        _newEl.style.transform = 'scale(0.97) translateY(6px)';
        void _newEl.offsetWidth; // force reflow
        _newEl.style.transition = 'opacity 0.22s cubic-bezier(0.4,0,0.2,1), transform 0.28s cubic-bezier(0.34,1.56,0.64,1)';
        _newEl.style.opacity = '1';
        _newEl.style.transform = 'scale(1) translateY(0)';
        setTimeout(function() {
          _newEl.style.transition = '';
          _newEl.style.opacity = '';
          _newEl.style.transform = '';
        }, 300);
      }
    }

    // Render the selected view
    if (view === "treemap") {
      document.getElementById("bento-grid").classList.remove("hidden");
      renderGrid();
      if (!_immediate) _animateTreemapCells();
    } else if (view === "beeswarm") {
      renderBeeswarm();
      if (!_immediate) _animateBeeswarmDots();
    } else if (view === "circlepack") {
      renderCirclePack();
    } else if (view === "trends") {
      if (typeof renderTrendChart === 'function') renderTrendChart();
    } else if (view === "table") {
      if (typeof renderTable === 'function') renderTable();
    } else if (view === "calendar") {
      if (typeof renderCalendar === 'function') renderCalendar();
    }

    if (typeof _updateVizModeToggleVisibility === 'function') _updateVizModeToggleVisibility(view);
  }

  if (_canFade) {
    // Fade out old container, then switch
    _prevEl.style.transition = 'opacity 0.13s ease, transform 0.13s ease';
    _prevEl.style.opacity = '0';
    _prevEl.style.transform = 'scale(0.97)';
    setTimeout(function() {
      _prevEl.style.transition = '';
      _prevEl.style.opacity = '';
      _prevEl.style.transform = '';
      _doSwitch();
    }, 140);
  } else {
    _doSwitch();
  }
}

// Stagger-animate treemap cells when entering treemap view
function _animateTreemapCells() {
  var cells = document.querySelectorAll('#bento-grid .treemap-cell');
  var total = cells.length;
  if (!total) return;
  cells.forEach(function(cell, i) {
    var delay = Math.min(i * 35, 280);
    cell.style.opacity = '0';
    cell.style.transform = 'scale(0.88)';
    setTimeout(function() {
      cell.style.transition = 'opacity 0.2s ease, transform 0.26s cubic-bezier(0.34,1.56,0.64,1)';
      cell.style.opacity = '1';
      cell.style.transform = 'scale(1)';
      setTimeout(function() {
        cell.style.transition = '';
        cell.style.opacity = '';
        cell.style.transform = '';
      }, 300);
    }, delay);
  });
}

function _animateBeeswarmDots() {
  var dots = document.querySelectorAll('#beeswarm-container .beeswarm-dot-inner');
  if (!dots.length) return;
  dots.forEach(function(dot, i) {
    var delay = Math.min(i * 35, 280);
    dot.style.transition = 'none'; // override transition-all class so initial state applies instantly
    dot.style.opacity = '0';
    dot.style.transform = 'scale(0.75)';
    setTimeout(function() {
      dot.style.transition = 'opacity 0.2s ease, transform 0.28s cubic-bezier(0.34,1.56,0.64,1)';
      dot.style.opacity = '1';
      dot.style.transform = 'scale(1)';
      setTimeout(function() {
        dot.style.transition = '';
        dot.style.opacity = '';
        dot.style.transform = '';
      }, 320);
    }, delay);
  });
}

function renderList() {
  const listContainer = document.getElementById("sub-list-container");
  const emptyState = document.getElementById("empty-state");
  const emptyImportRow = document.getElementById("empty-import-row");
  // Select all Generate buttons (desktop footer + mobile top bar)
  const nextBtns = document.querySelectorAll(".js-next-btn-1");

  if (subs.length === 0) {
    listContainer.classList.add("hidden");
    emptyState.classList.remove("hidden");
    if (emptyImportRow) emptyImportRow.style.display = 'flex';
    nextBtns.forEach(function(btn) {
      btn.disabled = true;
      btn.classList.add("opacity-50", "cursor-not-allowed");
    });
    updateHeaderSummary();
    return;
  }

  emptyState.classList.add("hidden");
  if (emptyImportRow) emptyImportRow.style.display = 'none';
  listContainer.classList.remove("hidden");
  nextBtns.forEach(function(btn) {
    btn.disabled = false;
    btn.classList.remove("opacity-50", "cursor-not-allowed");
  });

  // Ensure sort-bar container exists (only created once)
  if (!document.getElementById('sort-bar-container')) {
    listContainer.innerHTML = '<div id="sort-bar-container"></div><div id="sub-list-items" class="space-y-3"></div>';
  }
  _updateSortBar();

  // Render list items into sub-container (sort-bar stays untouched)
  var itemsContainer = document.getElementById('sub-list-items');

  // Capture existing IDs to detect new items after re-render
  const existingIds = new Set();
  itemsContainer.querySelectorAll('[data-sub-id]').forEach(function(el) {
    existingIds.add(el.dataset.subId);
  });
  const isFirstRender = existingIds.size === 0;

  var html = _buildListItemsHtml();

  itemsContainer.innerHTML = html;

  // Animate new or first-render items
  itemsContainer.querySelectorAll('[data-sub-id]').forEach(function(el, i) {
    const isNew = !existingIds.has(el.dataset.subId);
    if (isNew) {
      const delay = isFirstRender ? Math.min(i * 50, 200) : 0;
      el.style.animationDelay = delay + 'ms';
      el.classList.add('entering');
      el.addEventListener('animationend', function() {
        el.classList.remove('entering');
        el.style.animationDelay = '';
      }, { once: true });
    }
  });

  updateHeaderSummary();
  checkStepOverflow();
}


function renderPresets() {
  const grid = document.getElementById("presets-grid");
  if (!grid) return;

  // Always render 12; CSS hides extras on small screens
  const shuffled = presets.slice().sort(() => Math.random() - 0.5);
  const shown = shuffled.slice(0, 12);

  let html = "";
  for (let i = 0; i < shown.length; i++) {
    const preset = shown[i];
    const presetIndex = presets.indexOf(preset);
    html += '<button onclick="openModalWithPreset(' + presetIndex + ')" ';
    html += 'class="flex flex-col items-center gap-1.5 rounded-xl border border-slate-100 bg-white p-2.5 shadow-sm transition-all hover:border-indigo-200 hover:shadow-md active:scale-95 sm:p-3">';
    html += logoAvatarHtml(preset.domain, preset.name, 'h-12 w-12 sm:h-10 sm:w-10 rounded-lg');
    html += '<span class="text-[11px] font-semibold text-slate-600 truncate w-full text-center sm:text-xs">' + escapeHtml(preset.name) + '</span>';
    html += '</button>';
  }
  grid.innerHTML = html;
}

let _deletedSub = null;
let _deletedSubIdx = -1;
let _deleteTimer = null;
let _deleteCountdownInterval = null;

function removeSub(subId) {
  // Commit any pending undo timer first
  if (_deleteTimer) {
    clearTimeout(_deleteTimer);
    clearInterval(_deleteCountdownInterval);
    _deleteTimer = null;
    _deletedSub = null;
  }

  const idx = subs.findIndex(s => s.id === subId);
  if (idx === -1) return;

  if (typeof trackFeature === 'function') trackFeature('delete');
  _deletedSub = subs[idx];
  _deletedSubIdx = idx;

  const el = document.querySelector('[data-sub-id="' + subId + '"]');
  if (el) {
    el.classList.remove('entering');
    el.classList.add('removing');
    setTimeout(function() {
      var i = subs.indexOf(_deletedSub);
      if (i !== -1) subs.splice(i, 1);
      localStorage.setItem('SUBIFY:data', JSON.stringify(subs));
      el.remove();
      updateHeaderSummary();
      _updateSortBar();
      if (typeof checkUpcomingPayments === 'function') checkUpcomingPayments();
      if (subs.length === 0) renderList(); // show empty state
      showUndoToast();
    }, 230);
  } else {
    subs.splice(idx, 1);
    save();
    showUndoToast();
  }
}

function showUndoToast() {
  const toast = document.getElementById("undo-toast");
  const textEl = document.getElementById("undo-toast-text");
  const undoBtn = document.getElementById("undo-btn");
  const countdownEl = document.getElementById("undo-countdown");
  const ring = document.getElementById("undo-countdown-ring");
  if (!toast || !_deletedSub) return;

  const circumference = 50.27;
  textEl.textContent = t("deleted") + " · " + _deletedSub.name;
  undoBtn.textContent = t("undo");
  countdownEl.textContent = "3";
  if (ring) { ring.style.transition = "none"; ring.style.strokeDashoffset = "0"; }

  toast.classList.add("toast-visible");

  // Kick off ring animation after paint
  requestAnimationFrame(function() {
    if (ring) {
      ring.style.transition = "stroke-dashoffset 3s linear";
      ring.style.strokeDashoffset = circumference;
    }
  });

  let seconds = 3;
  _deleteCountdownInterval = setInterval(function() {
    seconds--;
    if (countdownEl) countdownEl.textContent = seconds;
    if (seconds <= 0) clearInterval(_deleteCountdownInterval);
  }, 1000);

  _deleteTimer = setTimeout(function() {
    hideUndoToast();
    _deletedSub = null;
    _deletedSubIdx = -1;
  }, 3000);
}

// Generic transient toast (no undo, just a message)
var _infoToastTimer = null;
function showToast(message, isError) {
  var existing = document.getElementById('info-toast');
  if (existing) existing.remove();
  clearTimeout(_infoToastTimer);

  var el = document.createElement('div');
  el.id = 'info-toast';
  el.style.cssText = 'position:fixed;width:calc(100% - 32px);max-width:min(420px,calc(100% - 32px));top:calc(1rem + env(safe-area-inset-top, 0px));left:50%;transform:translateX(-50%) translateY(-120%) scale(0.85);z-index:9999;pointer-events:auto;opacity:0;filter:blur(2px);transition:opacity .4s cubic-bezier(.34,1.56,.64,1),transform .4s cubic-bezier(.34,1.56,.64,1),filter .32s ease;will-change:transform,opacity,filter;cursor:pointer';
  var icon = isError ? 'ph:warning-circle-bold' : 'ph:check-circle-bold';
  var stateClass = isError ? 'info-toast-error' : 'info-toast-success';
  el.innerHTML =
    '<div class="info-toast-inner ' + stateClass + '">' +
      '<span class="iconify info-toast-icon shrink-0" data-icon="' + icon + '"></span>' +
      '<span class="info-toast-text">' + escapeHtml(message) + '</span>' +
    '</div>';
  document.body.appendChild(el);

  function dismissToast() {
    clearTimeout(_infoToastTimer);
    el.style.opacity = '0';
    el.style.transform = 'translateX(-50%) translateY(-120%) scale(0.85)';
    el.style.filter = 'blur(2px)';
    setTimeout(function() { if (el.parentNode) el.remove(); }, 400);
  }

  el.addEventListener('click', dismissToast);
  el.addEventListener('touchend', function(e) { e.preventDefault(); dismissToast(); });

  requestAnimationFrame(function() {
    el.style.opacity = '1';
    el.style.transform = 'translateX(-50%) translateY(0) scale(1)';
    el.style.filter = 'blur(0)';
  });

  _infoToastTimer = setTimeout(dismissToast, isError ? 6000 : 3000);
}

function hideUndoToast() {
  const toast = document.getElementById("undo-toast");
  if (!toast) return;
  toast.classList.remove("toast-visible");
}

function undoDelete() {
  if (!_deletedSub) return;
  clearTimeout(_deleteTimer);
  clearInterval(_deleteCountdownInterval);
  _deleteTimer = null;
  subs.splice(_deletedSubIdx, 0, _deletedSub);
  _deletedSub = null;
  _deletedSubIdx = -1;
  save();
  hideUndoToast();
}

function clearAllSubs() {
  if (!confirm(t('confirmClearAll'))) return;
  subs = [];
  save();
}

function editSub(subId) {
  const sub = subs.find(s => s.id === subId);
  if (!sub) return;

  // Same warm-up as openModal(): the picker is one tap away from here
  if (typeof ensureIconLibrary === 'function') ensureIconLibrary();

  document.getElementById("entry-id").value = sub.id;
  document.getElementById("name").value = sub.name;
  document.getElementById("price").value = sub.price;
  document.getElementById("sub-currency").value = sub.currency || selectedCurrency;
  document.getElementById("cycle").value = sub.cycle;
  document.getElementById("url").value = sub.url || "";
  const pdInput = document.getElementById("payment-day");
  pdInput.value = sub.paymentDay || "";
  if (pdInput._dayPicker) pdInput._dayPicker.setValue(sub.paymentDay || null);

  // Restore custom icon
  const customIconEl = document.getElementById("selected-custom-icon");
  if (customIconEl) customIconEl.value = sub.customIcon || '';
  updateFaviconPreview(sub.url || '', sub.customIcon || null, true);

  initColorPicker();
  pickColor(sub.color || randColor().id);
  if (typeof setDropdownValue === 'function') {
    setDropdownValue('sub-category-select', sub.category || 'Other');
  } else {
    const catSel = document.getElementById("sub-category-select");
    if (catSel) catSel.value = sub.category || 'Other';
  }

  document.getElementById("modal-title").innerText = t("editSubscription");
  document.getElementById("sub-form-submit").innerText = t("saveChanges");

  showModal();
}

function initColorPicker() {
  const container = document.getElementById("color-selector");
  if (!container) return;
  const dark = document.documentElement.classList.contains('dark');
  let html = "";
  // Render all colors except the last ("amber", index 11).
  // Rainbow tile takes its place at the end, keeping the total at 12.
  for (let i = 0; i < colors.length; i++) {
    if (i === colors.length - 1) {
      // Rainbow "auto" tile — app assigns a random color on save
      html += '<div onclick="pickColor(\'\')" ';
      html += 'class="color-option cursor-pointer rounded-sm h-10 border-2 border-transparent transition-all hover:scale-105 color-option-auto" ';
      html += 'data-val="" ';
      html += 'style="background:conic-gradient(from 0deg,#f43f5e,#f97316,#eab308,#22c55e,#06b6d4,#818cf8,#ec4899,#f43f5e);position:relative;overflow:hidden;">';
      html += '<span style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:14px;filter:drop-shadow(0 1px 2px rgba(0,0,0,0.4));">✦</span></div>';
      continue;
    }
    const color = colors[i];
    const bg = dark ? (color.darkBg || color.bg) : color.bg;
    const acc = dark ? (color.darkAccent || color.accent) : color.accent;
    html += '<div onclick="pickColor(\'' + color.id + '\')" ';
    html += 'class="color-option cursor-pointer rounded-sm h-10 border-2 border-transparent transition-all hover:scale-105" ';
    html += 'data-val="' + color.id + '" ';
    html += 'style="background:linear-gradient(135deg,' + bg + ' 0%,' + acc + ' 100%)"></div>';
  }
  container.innerHTML = html;
}

function pickColor(colorId) {
  document.getElementById("selected-color").value = colorId;

  const options = document.querySelectorAll(".color-option");
  for (const opt of options) {
    if (opt.dataset.val === colorId) {
      opt.classList.add("ring-2", "ring-indigo-500", "ring-offset-2");
    } else {
      opt.classList.remove("ring-2", "ring-indigo-500", "ring-offset-2");
    }
  }

  // Update favicon preview if a custom icon is selected (so it reflects the new color)
  var customIconEl = document.getElementById('selected-custom-icon');
  if (customIconEl && customIconEl.value) {
    updateFaviconPreview('', customIconEl.value);
  }
}

// debounce the favicon preview so we're not hammering the api on every keystroke
let faviconDebounce = null;

// Render the favicon-preview area depending on customIcon and URL
// immediate=true: skip debounce (used when opening edit modal, not when user is typing)
function updateFaviconPreview(urlInput, customIconId, immediate) {
  const preview = document.getElementById("favicon-preview");
  if (!preview) return;

  // One of the automatic variants (app icon / favicon / grayscale / letters)
  if (isAutoIcon(customIconId)) {
    var nameEl = document.getElementById('name');
    var host = normalizeDomain(urlInput || (document.getElementById('url') || {}).value || '');
    var subLike = {
      customIcon: customIconId,
      url: host,
      name: nameEl ? nameEl.value : '',
      color: (document.getElementById('selected-color') || {}).value,
    };
    preview.innerHTML =
      '<div class="w-full h-full relative rounded-xl overflow-hidden">' +
      iconHtml(subLike, 'w-full h-full') +
      '<button type="button" onclick="event.stopPropagation();_clearCustomIcon()" ' +
      'class="absolute -top-0 -right-0 flex h-4 w-4 items-center justify-center rounded-bl-md pt-[1px] pr-[1px] bg-white text-slate-500 shadow ring-1 ring-slate-200 hover:text-rose-500 dark:bg-slate-700 dark:ring-slate-600 z-[3]">' +
      '<span class="iconify h-2.5 w-2.5" data-icon="ph:x-bold"></span></button>' +
      '</div>';
    if (window.Iconify) Iconify.scan(preview);
    return;
  }

  // Custom icon takes visual priority
  if (customIconId) {
    var dark = document.documentElement.classList.contains('dark');
    var selColorEl = document.getElementById('selected-color');
    var color = getColor(selColorEl ? selColorEl.value : 'indigo');
    var bg1 = dark ? (color.darkBg || color.bg) : color.bg;
    var bg2 = dark ? (color.darkAccent || color.accent) : color.accent;
    var iconColor = dark ? 'rgba(255,255,255,0.9)' : 'rgba(0,0,0,0.55)';
    preview.innerHTML =
      '<div class="w-full h-full relative flex items-center justify-center rounded-xl overflow-hidden"' +
      ' style="background:linear-gradient(135deg,' + bg2 + ',' + bg1 + ')">' +
      '<span class="iconify h-6 w-6" style="color:' + iconColor + '" data-icon="' + escapeHtml(customIconId) + '"></span>' +
      '<button type="button" onclick="event.stopPropagation();_clearCustomIcon()" ' +
      'class="absolute -top-0 -right-0 flex h-4 w-4 items-center justify-center rounded-bl-md pt-[1px] pr-[1px] bg-white text-slate-500 shadow ring-1 ring-slate-200 hover:text-rose-500 dark:bg-slate-700 dark:ring-slate-600 z-[3]">' +
      '<span class="iconify h-2.5 w-2.5" data-icon="ph:x-bold"></span></button>' +
      '</div>';
    if (window.Iconify) Iconify.scan(preview);
    return;
  }

  updateFavicon(urlInput || '', immediate);
}

function _clearCustomIcon() {
  var el = document.getElementById('selected-custom-icon');
  if (el) el.value = '';
  var urlEl = document.getElementById('url');
  updateFavicon(urlEl ? urlEl.value : '');
}

// immediate=true — no debounce (opening modal); false — debounce (user typing)
function updateFavicon(urlInput, immediate) {
  clearTimeout(faviconDebounce);

  const preview = document.getElementById("favicon-preview");
  if (!preview) return;

  // If a custom icon is selected, don't override the preview
  var customIconEl = document.getElementById('selected-custom-icon');
  if (customIconEl && customIconEl.value) return;

  if (!urlInput) {
    preview.innerHTML = '<span class="iconify text-slate-300 w-5 h-5" data-icon="ph:globe-simple"></span>';
    return;
  }

  const domain = normalizeDomain(urlInput);

  if (domain.length > 3) {
    var subName = document.getElementById('name') ? document.getElementById('name').value : '';
    var av = getLetterAvatar(domain, subName);
    var cached = window._loadedLogoDomains && window._loadedLogoDomains[domain];

    if (cached) {
      // Domain was loaded this session → browser HTTP cache hit → show logo instantly
      preview.innerHTML = '<div class="w-full h-full relative flex items-center justify-center rounded-lg overflow-hidden font-semibold text-white select-none" style="background:transparent;font-family:system-ui,sans-serif;font-size:130%;">' +
        '<span class="logo-letter" style="display:none">' + av.letter + '</span></div>';
      var cachedDiv = preview.querySelector('div');
      var cachedImg = document.createElement('img');
      cachedImg.src = getLogoUrl(domain);
      cachedImg.className = 'absolute inset-0 w-full h-full object-contain';
      cachedImg.style.cssText = 'opacity:1;';
      cachedImg.onerror = function() {
        this.remove();
        var s = cachedDiv.querySelector('.logo-letter');
        if (s) { s.style.display = ''; cachedDiv.style.background = av.bg; }
      };
      cachedDiv.appendChild(cachedImg);
      return;
    }

    // Show letter avatar immediately
    preview.innerHTML = '<div class="w-full h-full relative flex items-center justify-center rounded-lg overflow-hidden font-semibold text-white select-none" style="background:' + av.bg + ';font-family:system-ui,sans-serif;font-size:130%;"><span class="logo-letter">' + av.letter + '</span></div>';

    // immediate=true (opening modal): no debounce; false (user typing): 400ms debounce
    var delay = immediate ? 0 : 400;
    faviconDebounce = setTimeout(function() {
      var avatarDiv = preview.querySelector('div');
      if (!avatarDiv) return;
      var img = document.createElement('img');
      img.src = getLogoUrl(domain);
      img.className = 'absolute inset-0 w-full h-full object-contain';
      img.style.cssText = 'opacity:0;transition:opacity 0.15s;';
      img.onload = function() {
        this.style.opacity = '1';
        this.parentNode.style.background = 'transparent';
        var s = this.parentNode.querySelector('.logo-letter');
        if (s) s.style.display = 'none';
      };
      img.onerror = function() { this.remove(); };
      avatarDiv.appendChild(img);
    }, delay);
  } else {
    preview.innerHTML = '<span class="iconify text-slate-300 w-5 h-5" data-icon="ph:globe-simple"></span>';
  }
}

function initCurrencySelector() {
  const dropdown = document.getElementById("currency-selector");
  if (!dropdown) return;

  const currencyCodes = Object.keys(currencies);
  dropdown.innerHTML = "";

  for (let i = 0; i < currencyCodes.length; i++) {
    const code = currencyCodes[i];
    const curr = currencies[code];
    const opt = document.createElement("option");
    opt.value = code;
    opt.textContent = curr.symbol + " " + code + " - " + curr.name;
    opt.dataset.symbol = curr.symbol;
    opt.dataset.code = code;
    if (code === selectedCurrency) opt.selected = true;
    dropdown.appendChild(opt);
  }

  dropdown.addEventListener("change", function(e) {
    saveCurrency(e.target.value);
  });
}

function _getApiBase() {
  var h = window.location.hostname;
  if (h === 'localhost' || h === '127.0.0.1') return window.location.origin;
  if (/^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h)) return window.location.origin;
  return '';
}

async function _autoCategorize(subId, name, url) {
  try {
    var fp = typeof getBrowserFingerprint === 'function' ? getBrowserFingerprint() : '';
    var resp = await fetch(_getApiBase() + '/api/categorize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: name, url: url || '', fingerprint: fp })
    });
    if (!resp.ok) return;
    var data = await resp.json();
    if (data.category && data.category !== 'Other') {
      var idx = subs.findIndex(function(s) { return s.id === subId; });
      if (idx !== -1 && subs[idx].category === 'Other') {
        subs[idx].category = data.category;
        save();
      }
    }
  } catch(e) {}
}

function initCategorySelector() {
  const sel = document.getElementById("sub-category-select");
  if (!sel || sel.children.length > 0) return;
  for (var i = 0; i < SUBIFY_CATEGORIES.length; i++) {
    var cat = SUBIFY_CATEGORIES[i];
    var opt = document.createElement('option');
    opt.value = cat;
    var key = 'cat_' + cat.replace(/\s+/g, '');
    var label = t(key);
    opt.textContent = label !== key ? label : cat;
    sel.appendChild(opt);
  }
  sel.value = 'Other';
}

function initFormCurrencySelector() {
  const dropdown = document.getElementById("sub-currency");
  if (!dropdown) return;

  const currencyCodes = Object.keys(currencies);
  dropdown.innerHTML = "";

  for (let i = 0; i < currencyCodes.length; i++) {
    const code = currencyCodes[i];
    const curr = currencies[code];
    const opt = document.createElement("option");
    opt.value = code;
    opt.textContent = curr.symbol + " " + code + " - " + curr.name;
    opt.dataset.symbol = curr.symbol;
    opt.dataset.code = code;
    dropdown.appendChild(opt);
  }

  dropdown.value = selectedCurrency;
}

function handleFormSubmit(evt) {
  evt.preventDefault();

  const existingId = document.getElementById("entry-id").value;
  const paymentDayValue = document.getElementById("payment-day").value;

  const categoryEl = document.getElementById("sub-category-select");
  const customIconEl = document.getElementById("selected-custom-icon");
  const subData = {
    id: existingId || Date.now().toString(),
    name: document.getElementById("name").value,
    price: parseFloat(document.getElementById("price").value),
    currency: document.getElementById("sub-currency").value,
    cycle: document.getElementById("cycle").value,
    url: document.getElementById("url").value,
    color: document.getElementById("selected-color").value || randColor().id,
    date: document.getElementById("date").value || "",
    paymentDay: paymentDayValue ? parseInt(paymentDayValue, 10) : null,
    category: categoryEl ? categoryEl.value : 'Other',
    customIcon: customIconEl ? (customIconEl.value || null) : null,
  };

  if (existingId) {
    const index = subs.findIndex(s => s.id === existingId);
    if (index !== -1) {
      subs[index] = subData;
    }
  } else {
    subs.push(subData);
  }

  if (typeof trackFeature === 'function') trackFeature(existingId ? 'edit' : 'manual');
  save();
  hideModal();

  // Auto-categorize in background if category is still "Other" and we have a name
  if (subData.category === 'Other' && subData.name) {
    _autoCategorize(subData.id, subData.name, subData.url);
  }
}

// Update all text elements with translations
function updateAllText() {
  // Update elements with data-i18n attribute
  document.querySelectorAll('[data-i18n]').forEach(el => {
    const key = el.getAttribute('data-i18n');
    if (key) {
      // Parse params if present
      let params = {};
      const paramsAttr = el.getAttribute('data-i18n-params');
      if (paramsAttr) {
        try {
          params = JSON.parse(paramsAttr);
        } catch (e) {
          console.warn('Invalid data-i18n-params:', paramsAttr);
        }
      }

      const translation = t(key, params);
      if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
        // Don't overwrite input values, only placeholders if needed
        if (el.hasAttribute('data-i18n-placeholder')) {
          el.placeholder = translation;
        }
      } else {
        el.textContent = translation;
      }
    }
  });

  // Update placeholders
  document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
    const key = el.getAttribute('data-i18n-placeholder');
    if (key) {
      el.placeholder = t(key);
    }
  });

  // Re-render dynamic content
  if (subs && subs.length > 0) {
    renderList();
  } else {
    updateHeaderSummary();
  }

  renderPresets();

  // Refresh day pickers (translated labels)
  if (typeof refreshDayPickers === 'function') refreshDayPickers();

  // Refresh category selector (translated category names)
  var catSel = document.getElementById('sub-category-select');
  if (catSel) {
    var currentCatVal = catSel.value;
    catSel.innerHTML = '';
    initCategorySelector();
    catSel.value = currentCatVal || 'Other';
    // Refresh custom dropdown wrapper if initialized
    if (typeof refreshDropdown === 'function') refreshDropdown('sub-category-select');
  }
}

const langFlagMap = {
  en: 'us', ru: 'ru', pl: 'pl', uk: 'ua', tr: 'tr',
  fr: 'fr', de: 'de', it: 'it', es: 'es', zh: 'cn',
  ko: 'kr', ja: 'jp', pt: 'pt'
};

function initLanguageSelector() {
  const dropdown = document.getElementById("language-selector");
  if (!dropdown) return;

  const languages = getAvailableLanguages();
  dropdown.innerHTML = "";

  for (let i = 0; i < languages.length; i++) {
    const lang = languages[i];
    const opt = document.createElement("option");
    opt.value = lang.code;
    opt.textContent = lang.name;
    if (langFlagMap[lang.code]) opt.dataset.flag = langFlagMap[lang.code];
    if (lang.code === currentLang) opt.selected = true;
    dropdown.appendChild(opt);
  }
}

function initThemeButtons() {
  const currentTheme = loadTheme();
  updateThemeButtons(currentTheme);
}

function initReminderDays() {
  const input = document.getElementById("reminder-days");
  if (!input) return;

  const days = loadReminderDays();
  input.value = days;
  if (input._dayPicker) input._dayPicker.setValue(days);

  input.addEventListener("change", () => {
    saveReminderDays(input.value);
  });
}

// ─── Share-statistics switch ─────────────────────────────────────────────────
function _renderShareStatsToggle(on) {
  const btn = document.getElementById("share-stats-toggle");
  if (!btn) return;
  btn.classList.toggle("on", on);
  btn.setAttribute("aria-pressed", on ? "true" : "false");
}

function initShareStatsToggle() {
  _renderShareStatsToggle(typeof isStatsSharing === "function" ? isStatsSharing() : false);
}

function toggleShareStats() {
  const btn = document.getElementById("share-stats-toggle");
  if (!btn || typeof setStatsSharing !== "function") return;
  const next = !btn.classList.contains("on");
  _renderShareStatsToggle(setStatsSharing(next));
  if (typeof showToast === "function") {
    showToast(t(next ? "shareStatsOn" : "shareStatsOff"));
  }
}

function initDefaultPaymentDay() {
  const input = document.getElementById("default-payment-day");
  if (!input) return;

  const day = loadDefaultPaymentDay();
  input.value = day || "";
  if (input._dayPicker) input._dayPicker.setValue(day);

  input.addEventListener("change", () => {
    saveDefaultPaymentDay(input.value ? parseInt(input.value, 10) : null);
  });
}

document.addEventListener("DOMContentLoaded", async () => {
  // Dismiss splash screen — guaranteed, even if init code throws
  function _dismissSplash() {
    document.body.classList.add("app-ready");
    var p = document.getElementById("app-preloader");
    if (p) p.classList.add("dismissed");
  }
  // Safety net: dismiss after 4s no matter what
  var _splashTimeout = setTimeout(_dismissSplash, 4000);

  try {

  // Load language first (async — fetches JSON)
  await loadLanguage();

  // Track page visit (fire-and-forget, honours the "Share statistics" setting)
  if (typeof trackVisit === 'function') trackVisit();

  // First run only: say that statistics are being collected, with a one-tap off.
  // Delayed so it lands after the UI has settled rather than during boot.
  if (typeof maybeShowStatsNotice === 'function') setTimeout(maybeShowStatsNotice, 2500);

  // Check URL parameters BEFORE loading from storage (URL takes priority)
  const urlData = typeof initUrlParams === 'function' ? initUrlParams() : { source: 'storage', params: {} };

  // Load data and settings - skip if already loaded from URL
  if (urlData.source !== 'url') {
    load();
  }
  preloadLogos();
  loadCurrency();

  // Apply URL currency if specified
  if (urlData.params && urlData.params.currency && currencies[urlData.params.currency]) {
    selectedCurrency = urlData.params.currency;
  }

  // Initialize UI components
  initColorPicker();
  initCurrencySelector();
  initFormCurrencySelector();
  initCategorySelector();
  initLanguageSelector();
  initThemeButtons();
  initReminderDays();
  initShareStatsToggle();

  // Initialize custom dropdowns AFTER selects are populated
  if (typeof initCustomDropdowns === 'function') {
    initCustomDropdowns();
  }

  // Initialize day pickers
  if (typeof initDayPickers === 'function') {
    initDayPickers();
  }

  initDefaultPaymentDay();

  // Render content
  renderPresets();
  renderList();

  // AI tips (defer slightly so main render is unblocked)
  setTimeout(function() {
    if (typeof initTipsCard === 'function') initTipsCard();
  }, 1500);

  // Initialize clear buttons on text inputs
  initClearButtons();

  // Update all text with current language
  updateAllText();

  // Check overflow on resize
  window.addEventListener('resize', checkStepOverflow);

  // Prevent pinch-to-zoom (Safari gesture events)
  document.addEventListener('gesturestart', function(e) { e.preventDefault(); });
  document.addEventListener('gesturechange', function(e) { e.preventDefault(); });

  // Set default date
  document.getElementById("date").value = new Date().toISOString().split("T")[0];

  // If loaded from URL with embed mode, go to step 2 and render
  if (urlData.params && urlData.params.embed && subs.length > 0) {
    goToStep(2);
  }

  // Apply URL view if specified
  if (urlData.params && urlData.params.view) {
    currentView = urlData.params.view;
  }

  // Apply default screen setting (only when not loading from URL/short link)
  if (urlData.source === 'storage' && !urlData.params.embed && !urlData.params.view && subs.length > 0) {
    var defaultScreen = loadDefaultScreen();
    if (defaultScreen === 2) {
      goToStep(2);
    }
  }

  // Fetch exchange rates in the background (non-blocking)
  // Rates update currencies for conversion; re-renders visualization if already open
  window.initRates().then(() => {
    if (step === 2) setView(currentView, true);
    updateHeaderSummary();
    // Spending snapshot needs fresh rates to convert to USD (throttled to 1/day)
    if (typeof sendSubsSnapshot === 'function') sendSubsSnapshot();
  }).catch(() => {});

  } catch (e) {
    console.error('[App] Init error:', e);
  } finally {
    clearTimeout(_splashTimeout);
    requestAnimationFrame(_dismissSplash);
  }
});

// ─── List sort bar ────────────────────────────────────────────────────────────
var _sortOptions = [
  { key: 'price', icon: 'ph:coin-bold', label: function() { return t('sortPrice'); } },
  { key: 'paymentDay', icon: 'ph:calendar-dot-bold', label: function() { return t('sortPaymentDay'); } },
  { key: 'alpha', icon: 'ph:text-aa-bold', label: function() { return t('sortAlphabetical'); } },
  { key: 'added', icon: 'ph:clock-bold', label: function() { return t('sortDateAdded'); } }
];

function _updateSortBar() {
  var container = document.getElementById('sort-bar-container');
  if (!container) return;
  if (subs.length < 3) { container.innerHTML = ''; return; }

  // Create chips once
  if (!container.querySelector('.sort-bar')) {
    var h = '<div class="sort-bar">';
    // Category group toggle (independent from sort)
    h += '<button id="cat-group-toggle" onclick="toggleCategoryGroup()" class="sort-chip cat-group-chip' + (_listGroupByCategory ? ' active' : '') + '">';
    h += '<span class="iconify sort-chip-icon" data-icon="ph:folders-bold"></span>';
    h += '<span class="sort-label">' + t('sortByCategory') + '</span>';
    h += '</button>';
    h += '<span class="sort-bar-divider"></span>';
    for (var i = 0; i < _sortOptions.length; i++) {
      var o = _sortOptions[i];
      h += '<button data-sort-key="' + o.key + '" onclick="toggleListSort(\'' + o.key + '\')" class="sort-chip">';
      h += '<span class="iconify sort-chip-icon" data-icon="' + o.icon + '"></span>';
      h += '<span class="sort-label">' + o.label() + '</span>';
      h += '<span class="sort-arrow"></span>';
      h += '</button>';
    }
    h += '</div>';
    container.innerHTML = h;
    // Enable horizontal scroll with mouse wheel
    _initHorizontalScroll(container.querySelector('.sort-bar'));
  }

  // Update labels, active state and arrow in-place (no DOM rebuild, no scroll reset)
  var arrow = _listSortAsc ? ' ↑' : ' ↓';
  container.querySelectorAll('.sort-chip[data-sort-key]').forEach(function(chip) {
    var key = chip.dataset.sortKey;
    var isActive = key === _listSort;
    chip.classList.toggle('active', isActive);
    chip.querySelector('.sort-arrow').textContent = isActive ? arrow : '';
    // Refresh label text (needed after language change)
    var opt = _sortOptions.find(function(o) { return o.key === key; });
    if (opt) chip.querySelector('.sort-label').textContent = opt.label();
  });
  // Update category group toggle
  var catToggle = document.getElementById('cat-group-toggle');
  if (catToggle) {
    catToggle.classList.toggle('active', _listGroupByCategory);
    var catLabel = catToggle.querySelector('.sort-label');
    if (catLabel) catLabel.textContent = t('sortByCategory');
  }
}

function toggleListSort(key) {
  if (_listSort === key) {
    _listSortAsc = !_listSortAsc;
  } else {
    _listSort = key;
    _listSortAsc = key === 'alpha' ? true : (key === 'price' ? false : true);
  }
  _updateSortBar();
  _rerenderListItems();
}

function toggleCategoryGroup() {
  _listGroupByCategory = !_listGroupByCategory;
  var btn = document.getElementById('cat-group-toggle');
  if (btn) btn.classList.toggle('active', _listGroupByCategory);
  _rerenderListItems();
}

function _getSortedSubs() {
  var sortedSubs = subs.slice();

  // Apply current sort
  function _applySortComparator(a, b) {
    var va, vb;
    if (_listSort === 'price') { va = toMonthly(a); vb = toMonthly(b); }
    else if (_listSort === 'paymentDay') { va = a.paymentDay || 32; vb = b.paymentDay || 32; }
    else if (_listSort === 'alpha') { return _listSortAsc ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name); }
    else if (_listSort === 'added') { return 0; } // natural order
    if (va === undefined) return 0;
    return _listSortAsc ? va - vb : vb - va;
  }

  if (_listGroupByCategory) {
    // Sort by category order first, then by current sort within groups
    sortedSubs.sort(function(a, b) {
      var ca = a.category || 'Other';
      var cb = b.category || 'Other';
      var ia = SUBIFY_CATEGORIES.indexOf(ca);
      var ib = SUBIFY_CATEGORIES.indexOf(cb);
      if (ia === -1) ia = SUBIFY_CATEGORIES.length;
      if (ib === -1) ib = SUBIFY_CATEGORIES.length;
      if (ia !== ib) return ia - ib;
      return _applySortComparator(a, b);
    });
  } else if (_listSort !== 'added') {
    sortedSubs.sort(_applySortComparator);
  }

  if (_listSort === 'added' && !_listSortAsc) {
    // When grouped by category, reverse within groups isn't needed for 'added'
    if (!_listGroupByCategory) sortedSubs.reverse();
  }

  return sortedSubs;
}

function _buildSubItemHtml(sub) {
  var color = getColor(sub.color);
  var dark = document.documentElement.classList.contains('dark');
  var stripeBg = dark ? (color.darkBg || color.bg) : color.bg;
  var stripeAcc = dark ? (color.darkAccent || color.accent) : color.accent;
  var sid = safeId(sub.id);
  var html = '<div class="sub-list-item flex items-center justify-between p-4 bg-white border border-slate-100 rounded-2xl shadow-sm" data-sub-id="' + sid + '">';
  html += '<div class="flex items-center gap-3 flex-1 min-w-0 cursor-pointer" onclick="editSub(\'' + sid + '\')">';
  html += '<div class="w-1 h-10 rounded-full shrink-0" style="background: linear-gradient(180deg, ' + stripeBg + ' 0%, ' + stripeAcc + ' 100%);"></div>';
  html += iconHtml(sub, "w-10 h-10");
  html += '<div class="min-w-0">';
  html += '<div class="font-bold text-slate-900 truncate leading-[1.2]">' + escapeHtml(sub.name) + '</div>';
  html += '<div class="text-xs text-slate-500 leading-[1.2] mt-[2px]">' + formatOriginalPrice(sub) + ' / ' + escapeHtml(sub.cycle) + '</div>';
  html += '</div></div>';
  html += '<div class="flex items-center gap-1 mt-[-3px]">';
  html += '<button onclick="editSub(\'' + sid + '\')" class="sub-action-edit p-2 transition-colors"><span class="iconify" data-icon="ph:pencil-simple-bold"></span></button>';
  html += '<button onclick="removeSub(\'' + sid + '\')" class="sub-action-delete p-2 transition-colors"><span class="iconify" data-icon="ph:trash-bold"></span></button>';
  html += '</div></div>';
  return html;
}

function _buildListItemsHtml() {
  var sortedSubs = _getSortedSubs();
  var html = '';

  if (_listGroupByCategory) {
    // Group by category with section headers
    var grouped = {};
    var groupOrder = [];
    for (var i = 0; i < sortedSubs.length; i++) {
      var cat = sortedSubs[i].category || 'Other';
      if (!grouped[cat]) { grouped[cat] = []; groupOrder.push(cat); }
      grouped[cat].push(sortedSubs[i]);
    }
    for (var gi = 0; gi < groupOrder.length; gi++) {
      var groupCat = groupOrder[gi];
      var groupSubs = grouped[groupCat];
      var groupTotal = groupSubs.reduce(function(s, sub) { return s + toMonthly(sub); }, 0);
      var catKey = 'cat_' + groupCat.replace(/\s+/g, '');
      var catLabel = t(catKey) !== catKey ? t(catKey) : groupCat;
      html += '<div class="category-group-header flex items-center justify-between px-1 pt-3 pb-1">';
      html += '<span class="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">' + categoryIconHtml(groupCat) + catLabel + '</span>';
      html += '<span class="text-xs font-semibold text-slate-400">' + formatCurrencyShort(groupTotal) + '/mo</span>';
      html += '</div>';
      for (var si = 0; si < groupSubs.length; si++) {
        html += _buildSubItemHtml(groupSubs[si]);
      }
    }
  } else {
    for (var i = 0; i < sortedSubs.length; i++) {
      html += _buildSubItemHtml(sortedSubs[i]);
    }
  }

  // Add Another row
  html += '<div class="add-another-row">';
  html += '<button onclick="openModal()" class="add-another-btn add-another-main flex items-center justify-center gap-2 rounded-2xl font-bold transition-all">';
  html += '<span class="iconify w-4 h-4" data-icon="ph:plus-bold"></span>' + t('addAnother') + '</button>';
  html += '<button id="quick-add-list-btn" type="button" onclick="openPresetsBrowser()" class="add-another-icon-btn" style="' + (subs.length >= 5 ? '' : 'display:none') + '" title="' + _ea(t('browseAll')) + '">';
  html += '<span class="iconify w-[18px] h-[18px]" data-icon="ph:list-bold"></span></button>';
  html += '<div class="add-another-icons">';
  html += '<button type="button" onclick="openTextImport()" class="add-another-icon-btn" data-tip-title="' + _ea(t('importFromText')) + '" data-tip-desc="' + _ea(t('importFromTextHint')) + '">';
  html += '<span class="iconify w-[18px] h-[18px]" data-icon="ph:text-aa-bold"></span></button>';
  html += '<button type="button" onclick="startVoiceImport()" class="voice-import-btn add-another-icon-btn" data-tip-title="' + _ea(t('importFromVoice')) + '" data-tip-desc="' + _ea(t('importFromVoiceHint')) + '">';
  html += '<span class="iconify w-[18px] h-[18px]" data-icon="ph:microphone-bold"></span></button>';
  html += '<label class="add-another-icon-btn" data-tip-title="' + _ea(t('importFromPhoto')) + '" data-tip-desc="' + _ea(t('importFromPhotoHint')) + '" style="display:flex;align-items:center;justify-content:center;cursor:pointer;">';
  html += '<span class="iconify w-[18px] h-[18px]" data-icon="ph:camera-bold"></span>';
  html += '<input type="file" accept="image/*" class="hidden" onchange="(function(e){var f=e.target.files&&e.target.files[0];if(f)handlePhotoFile(f);})(event)">';
  html += '</label>';
  html += '<label class="add-another-icon-btn" data-tip-title="' + _ea(t('restoreBackup')) + '" data-tip-desc="' + _ea(t('restoreBackupHint')) + '" style="display:flex;align-items:center;justify-content:center;cursor:pointer;">';
  html += '<span class="iconify w-[18px] h-[18px]" data-icon="ph:upload-simple-bold"></span>';
  html += '<input type="file" accept=".json" class="hidden" onchange="importSubsOnly(event)">';
  html += '</label>';
  html += '</div></div>';
  return html;
}

function _rerenderListItems() {
  var container = document.getElementById('sub-list-items');
  if (!container) return;
  container.innerHTML = _buildListItemsHtml();
}

// ─── Toggle vertical centering for step panels ───────────────────────────────
function checkStepOverflow() {
  var panel = document.querySelector('.step-panel.active');
  if (!panel) return;

  var header = document.querySelector('header');
  var headerH = header ? header.offsetHeight : 0;

  var isStep2 = panel.id === 'step-2';

  // On mobile, also account for fixed top bar (may be taller than header due to safe-area)
  var topBar = document.getElementById(isStep2 ? 's2-mob-top' : 's1-mob-top');
  if (topBar && topBar.offsetHeight > 0 && !topBar.classList.contains('hidden')) {
    headerH = Math.max(headerH, topBar.offsetHeight);
  }

  var bottomBar = document.getElementById(isStep2 ? 's2-mob-bottom' : 's1-mob-bottom');
  var bottomH = (bottomBar && !bottomBar.classList.contains('hidden')) ? bottomBar.offsetHeight : 0;

  var available = window.innerHeight - headerH - bottomH;
  // Temporarily remove centering to get real content height
  panel.classList.remove('content-short');
  var contentH = panel.scrollHeight;

  if (contentH < available) {
    panel.classList.add('content-short');
  }
}

// ─── Input clear (×) buttons ──────────────────────────────────────────────────
function initClearButtons() {
  // Attach to all wrapped inputs and the presets search
  var inputs = document.querySelectorAll('.input-clear-wrap input');
  for (var i = 0; i < inputs.length; i++) _attachClearEvents(inputs[i]);

  var ps = document.getElementById('presets-search');
  if (ps) _attachClearEvents(ps);
}

function _attachClearEvents(input) {
  input.addEventListener('input', function() { _updateClearVis(this); });
  input.addEventListener('focus', function() { _updateClearVis(this); });
  input.addEventListener('blur', function() {
    var inp = this;
    // Small delay so click on the clear btn registers before we hide it
    setTimeout(function() { _hideClear(inp); }, 150);
  });
}

function _updateClearVis(input) {
  var parent = input.parentElement;
  if (!parent) return;
  // Show if focused and has content
  if (document.activeElement === input && input.value.length > 0) {
    parent.classList.add('show-clear');
  } else {
    parent.classList.remove('show-clear');
  }
}

function _hideClear(input) {
  var parent = input.parentElement;
  if (!parent) return;
  // Only hide if input is not focused
  if (document.activeElement !== input) {
    parent.classList.remove('show-clear');
  }
}

// ─── Lazy library loading ────────────────────────────────────────────────────
// Chart.js, SheetJS and modern-screenshot are each needed by exactly one action
// (trends view, .xlsx import, image export) but used to be fetched on every page
// load — over a megabyte of parser-blocking script for features most visits
// never touch. They are pulled in on first use instead and cached by the SW.
//
// They used to come from cdn.jsdelivr.net and are now vendored under /vendor
// (versions and licences in vendor/VENDOR.md). Still lazy: SheetJS alone is
// 860 KB, and most visits never import a spreadsheet.
const _loadedScripts = {};

function loadScriptOnce(url) {
  if (_loadedScripts[url]) return _loadedScripts[url];
  _loadedScripts[url] = new Promise(function(resolve, reject) {
    var s = document.createElement('script');
    s.src = url;
    s.async = true;
    s.onload = function() { resolve(); };
    s.onerror = function() { delete _loadedScripts[url]; reject(new Error('Failed to load ' + url)); };
    document.head.appendChild(s);
  });
  return _loadedScripts[url];
}

const LAZY_LIBS = {
  chart:      '/vendor/chart.js/chart.umd.min.js',
  xlsx:       '/vendor/xlsx/xlsx.full.min.js',
  screenshot: '/vendor/modern-screenshot/modern-screenshot.js',
};

function ensureChart()      { return window.Chart ? Promise.resolve() : loadScriptOnce(LAZY_LIBS.chart); }
function ensureXlsx()       { return window.XLSX ? Promise.resolve() : loadScriptOnce(LAZY_LIBS.xlsx); }
function ensureScreenshot() { return window.modernScreenshot ? Promise.resolve() : loadScriptOnce(LAZY_LIBS.screenshot); }

// ─── Utility: escape HTML attribute value ────────────────────────────────────
function _ea(s) {
  return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
}

// Full HTML escaper — safe for both text nodes and quoted attribute values.
// Use this for any user/imported/AI-supplied string interpolated into innerHTML.
function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
if (typeof window !== 'undefined') window.escapeHtml = escapeHtml;

// Ids land inside inline onclick handlers, where HTML-escaping is useless (the
// parser decodes entities before the JS is compiled). Strip to a charset that
// cannot break out of the quoted argument instead. Imported data is cleaned at
// the door too — this is the second line of defence, at every render site.
function safeId(s) {
  return String(s == null ? '' : s).replace(/[^A-Za-z0-9_-]/g, '');
}
if (typeof window !== 'undefined') window.safeId = safeId;

// ─── Icon button tooltips ─────────────────────────────────────────────────────
var _iconTipTimer  = null;
var _iconTipEl     = null;
var _iconTipAnchor = null;
var _lastTouchTime = 0; // suppress tooltip after touch events

// Mark the last touch so mouseover fired by tap is ignored
document.addEventListener('touchstart', function() { _lastTouchTime = Date.now(); }, true);

function _showIconTip(el) {
  var title = el.getAttribute('data-tip-title') || '';
  var desc  = el.getAttribute('data-tip-desc')  || '';
  if (!title) return;

  if (_iconTipEl) { _iconTipEl.remove(); _iconTipEl = null; }

  // Extract icon from the button's first iconify element
  var iconEl   = el.querySelector('[data-icon]');
  var iconName = iconEl ? iconEl.getAttribute('data-icon') : '';
  var iconHtml = iconName
    ? '<span class="iconify icon-tooltip-icon" data-icon="' + iconName + '"></span>'
    : '';

  var tip = document.createElement('div');
  tip.className = 'icon-tooltip';
  tip.innerHTML =
    '<div class="icon-tooltip-title">' + iconHtml + title + '</div>' +
    (desc ? '<div class="icon-tooltip-desc">' + desc + '</div>' : '');

  // Render off-screen first so we can measure
  tip.style.visibility = 'hidden';
  tip.style.top  = '0';
  tip.style.left = '0';
  document.body.appendChild(tip);
  _iconTipEl = tip;

  var tr   = tip.getBoundingClientRect();
  var er   = el.getBoundingClientRect();
  var btnCx = er.left + er.width / 2;

  // Horizontal: centre on button, clamp within viewport
  var left = Math.max(8, Math.min(btnCx - tr.width / 2, window.innerWidth - tr.width - 8));

  // Arrow offset: how far button centre is from tooltip left edge (clamped to stay inside)
  var arrowLeft = Math.max(12, Math.min(tr.width - 12, btnCx - left));

  // Vertical: prefer above, flip below if not enough space
  var topAbove = er.top - tr.height - 10;
  var isBelow  = topAbove < 8;
  var top      = isBelow ? er.bottom + 10 : topAbove;

  tip.style.left = left + 'px';
  tip.style.top  = top  + 'px';
  tip.style.setProperty('--arr', arrowLeft + 'px');
  if (isBelow) tip.classList.add('icon-tooltip--below');
  tip.style.visibility = '';

  requestAnimationFrame(function() { tip.classList.add('open'); });
}

function _hideIconTip() {
  clearTimeout(_iconTipTimer);
  _iconTipAnchor = null;
  if (!_iconTipEl) return;
  var el = _iconTipEl;
  el.classList.remove('open');
  setTimeout(function() { if (el.parentNode) el.remove(); }, 200);
  _iconTipEl = null;
}

document.addEventListener('mouseover', function(e) {
  // Ignore hover events fired by a finger tap (within 500 ms of last touch)
  if (Date.now() - _lastTouchTime < 500) return;
  var btn = e.target.closest('[data-tip-title]');
  if (!btn || btn === _iconTipAnchor) return;
  _hideIconTip();
  _iconTipAnchor = btn;
  _iconTipTimer  = setTimeout(function() { _showIconTip(btn); }, 600);
}, true);

document.addEventListener('mouseout', function(e) {
  if (Date.now() - _lastTouchTime < 500) return;
  var btn = e.target.closest('[data-tip-title]');
  if (!btn) return;
  if (!btn.contains(e.relatedTarget)) _hideIconTip();
}, true);

// ─── Category icon map ──────────────────────────────────────────────────────
var CATEGORY_ICONS = {
  'Streaming': 'ph:play-circle-bold',
  'Music': 'ph:music-notes-bold',
  'Gaming': 'ph:game-controller-bold',
  'AI': 'ph:brain-bold',
  'Productivity': 'ph:briefcase-bold',
  'Cloud': 'ph:cloud-bold',
  'Security': 'ph:shield-check-bold',
  'Fitness': 'ph:barbell-bold',
  'News': 'ph:newspaper-bold',
  'Learning': 'ph:graduation-cap-bold',
  'Developer Tools': 'ph:code-bold',
  'Dating': 'ph:heart-bold',
  'Marketing': 'ph:megaphone-bold',
  'Communication': 'ph:chat-circle-bold',
  'Creative': 'ph:paint-brush-bold',
  'Food': 'ph:fork-knife-bold',
  'Finance': 'ph:chart-line-up-bold',
  'Health': 'ph:heartbeat-bold',
  'Other': 'ph:dots-three-bold'
};

function getCategoryIcon(category) {
  return CATEGORY_ICONS[category] || CATEGORY_ICONS['Other'];
}

function categoryIconHtml(category, extraClass) {
  var icon = getCategoryIcon(category);
  var cls = extraClass || 'h-3.5 w-3.5';
  return '<span class="iconify ' + cls + '" data-icon="' + icon + '"></span>';
}

// ─── Visualization mode: Subscriptions vs Categories ─────────────────────────
window._catMode = false;

function _getCatItems() {
  var catTotals = {};
  var CAT_COLORS = ['indigo','rose','teal','orange','purple','blue','green','pink','cyan','yellow','slate','violet','amber','lime','emerald'];
  for (var i = 0; i < subs.length; i++) {
    var s = subs[i];
    var cat = s.category || 'Other';
    if (!catTotals[cat]) catTotals[cat] = 0;
    catTotals[cat] += toMonthly(s);
  }
  var result = [];
  var cats = Object.keys(catTotals).sort(function(a, b) { return catTotals[b] - catTotals[a]; });
  for (var ci = 0; ci < cats.length; ci++) {
    var cat = cats[ci];
    var key = 'cat_' + cat.replace(/\s+/g, '');
    var label = (typeof t === 'function' && t(key) !== key) ? t(key) : cat;
    result.push({
      id: 'cat_' + cat,
      name: label,
      url: '',
      color: CAT_COLORS[ci % CAT_COLORS.length],
      price: catTotals[cat],
      currency: selectedCurrency,
      cycle: 'Monthly',
      category: cat,
      isCategory: true
    });
  }
  return result;
}

function setVizMode(mode) {
  window._catMode = (mode === 'cats');
  var subBtn = document.getElementById('viz-mode-subs-btn');
  var catBtn = document.getElementById('viz-mode-cats-btn');
  if (subBtn && catBtn) {
    subBtn.classList.toggle('active', !window._catMode);
    catBtn.classList.toggle('active', window._catMode);
  }
  _positionVizModeSlider();
  setView(currentView, true);
}

function _positionVizModeSlider() {
  var slider = document.getElementById('viz-mode-slider');
  var toggle = document.getElementById('viz-mode-toggle');
  if (!slider || !toggle) return;
  var activeBtn = toggle.querySelector('.viz-mode-btn.active');
  if (!activeBtn) return;
  var toggleRect = toggle.getBoundingClientRect();
  var btnRect = activeBtn.getBoundingClientRect();
  slider.style.left = (btnRect.left - toggleRect.left) + 'px';
  slider.style.width = btnRect.width + 'px';
}

// Show/hide the viz mode toggle based on current view
function _updateVizModeToggleVisibility(view) {
  var toggle = document.getElementById('viz-mode-toggle');
  if (!toggle) return;
  var showFor = ['treemap', 'beeswarm', 'circlepack', 'table', 'trends'];
  if (showFor.indexOf(view) !== -1) {
    toggle.classList.remove('hidden');
    // Position slider after toggle becomes visible (needs layout)
    requestAnimationFrame(_positionVizModeSlider);
  } else {
    toggle.classList.add('hidden');
  }
}

// (setView calls _updateVizModeToggleVisibility at its end — see inside setView)

// ─── Import Methods Sheet ─────────────────────────────────────────────────────

// Apple Wallet hint
function showWalletHint() {
  if (typeof showToast === 'function') {
    // Second argument is isError, not a duration — passing a number here used to
    // render this hint as a red error toast.
    showToast(typeof t === 'function' ? t('walletHint') : 'Screenshot iOS subscriptions and use Photo Import');
  }
}

// ─── File Import Handler ──────────────────────────────────────────────────────
function handleFileImport(file) {
  if (!file) return;
  var name = file.name.toLowerCase();

  // JSON backup → restore directly
  if (name.endsWith('.json')) {
    if (typeof importSubsOnly === 'function') {
      importSubsOnly({ target: { files: [file] } });
    }
    return;
  }

  // Image files → photo import
  if (file.type.startsWith('image/')) {
    if (typeof handlePhotoFile === 'function') handlePhotoFile(file);
    return;
  }

  // Text-based files (txt, csv, tsv, md) → read and send to AI text parser
  var reader = new FileReader();
  reader.onload = function(e) {
    var content = e.target.result;
    if (typeof openTextImport === 'function') {
      openTextImport();
      setTimeout(function() {
        var ta = document.getElementById('text-import-input');
        if (ta) {
          ta.value = content.substring(0, 8000); // cap at 8k chars
          ta.dispatchEvent(new Event('input'));
        }
      }, 400);
    }
  };

  // xlsx/xls — convert to CSV using SheetJS, fetched on demand
  if (name.endsWith('.xlsx') || name.endsWith('.xls')) {
    var xlsReader = new FileReader();
    xlsReader.onload = async function(e) {
      try {
        await ensureXlsx();
        var wb = XLSX.read(e.target.result, { type: 'array' });
        var csv = XLSX.utils.sheet_to_csv(wb.Sheets[wb.SheetNames[0]]);
        if (typeof openTextImport === 'function') {
          openTextImport();
          setTimeout(function() {
            var ta = document.getElementById('text-import-input');
            if (ta) { ta.value = csv.substring(0, 8000); ta.dispatchEvent(new Event('input')); }
          }, 400);
        }
      } catch(err) {
        if (typeof showToast === 'function') showToast(t('excelParseFailed'), true);
      }
    };
    xlsReader.readAsArrayBuffer(file);
    return;
  }

  reader.readAsText(file, 'utf-8');
}

// ─── Default Screen Setting ───────────────────────────────────────────────────
function saveDefaultScreen(step) {
  try { localStorage.setItem('SUBIFY:defaultScreen', step); } catch(e) {}
  _applyDefaultScreenBtnState(step);
}

function loadDefaultScreen() {
  try { return parseInt(localStorage.getItem('SUBIFY:defaultScreen') || '1', 10); } catch(e) { return 1; }
}

function _applyDefaultScreenBtnState(screenStep) {
  var btn1 = document.getElementById('default-screen-1-btn');
  var btn2 = document.getElementById('default-screen-2-btn');
  if (!btn1 || !btn2) return;
  btn1.classList.toggle('active', screenStep === 1);
  btn2.classList.toggle('active', screenStep === 2);
}

// ─── Mobile Add Button Long-Press (opens import methods) ─────────────────────
var _addBtnPressTimer = null;
var _addBtnPressed = false;

function _initAddBtnLongPress() {
  var btn = document.getElementById('mob-add-btn');
  if (!btn) return;
  btn.addEventListener('touchstart', function(e) {
    _addBtnPressed = false;
    _addBtnPressTimer = setTimeout(function() {
      _addBtnPressed = true;
      openPresetsBrowser();
    }, 850);
  }, { passive: true });
  btn.addEventListener('touchend', function(e) {
    clearTimeout(_addBtnPressTimer);
    if (_addBtnPressed) {
      e.preventDefault();
      e.stopPropagation();
    }
  });
  btn.addEventListener('touchmove', function() {
    clearTimeout(_addBtnPressTimer);
  }, { passive: true });
  btn.addEventListener('contextmenu', function(e) { e.preventDefault(); });
}

// ─── Scroll-by-wheel for horizontal chip lists ────────────────────────────────
function _initHorizontalScroll(el) {
  if (!el) return;
  el.addEventListener('wheel', function(e) {
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    }
  }, { passive: false });
}

// ─── Init: run after DOMContentLoaded ────────────────────────────────────────
document.addEventListener('DOMContentLoaded', function() {
  // File import dropzone — explicit click handling for mobile + drag-and-drop
  (function() {
    var dz = document.getElementById('file-import-dropzone');
    var inp = document.getElementById('file-import-input');
    if (!dz || !inp) return;
    var _dropped = false;
    dz.addEventListener('click', function(e) {
      if (_dropped) { e.preventDefault(); _dropped = false; return; }
      e.preventDefault();
      inp.click();
    }, true);
    inp.addEventListener('change', function() {
      var file = inp.files && inp.files[0];
      if (file) handleFileImport(file);
      inp.value = '';
    });
    dz.addEventListener('dragover', function(e) { e.preventDefault(); e.stopPropagation(); dz.classList.add('drag-over'); });
    dz.addEventListener('dragleave', function(e) { e.preventDefault(); e.stopPropagation(); dz.classList.remove('drag-over'); });
    dz.addEventListener('drop', function(e) {
      e.preventDefault(); e.stopPropagation();
      _dropped = true; dz.classList.remove('drag-over');
      var f = e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) handleFileImport(f);
    });
  })();

  // Long-press on mobile add button
  _initAddBtnLongPress();

  // Horizontal scroll for category filters
  _initHorizontalScroll(document.getElementById('category-filters'));

  // Apply default screen setting button state
  _applyDefaultScreenBtnState(loadDefaultScreen());

  // Init viz mode toggle
  _updateVizModeToggleVisibility(currentView);
});
