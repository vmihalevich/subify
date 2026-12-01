// AI Insight strip — single quiet observation at the bottom of the list

var TIPS_KEY      = 'SUBIFY:tips';
var TIPS_DATE_KEY = 'SUBIFY:tipsLastFetch';
var DEFAULT_TIPS_REFRESH_HOURS = 12;

function _getTipsRefreshMs() {
  try {
    var h = parseInt(localStorage.getItem('SUBIFY:tipsRefreshHours') || '', 10);
    if (!isNaN(h) && h > 0) return h * 3600000;
  } catch(e) {}
  return DEFAULT_TIPS_REFRESH_HOURS * 3600000;
}

function _getCachedInsight() {
  try {
    var raw = localStorage.getItem(TIPS_KEY);
    var ts  = parseInt(localStorage.getItem(TIPS_DATE_KEY) || '0', 10);
    if (!raw) return null;
    return { insight: JSON.parse(raw), ts: ts };
  } catch(e) { return null; }
}

function _saveInsight(insight) {
  try {
    localStorage.setItem(TIPS_KEY, JSON.stringify(insight));
    localStorage.setItem(TIPS_DATE_KEY, Date.now().toString());
  } catch(e) {}
}

function getApiBaseTips() {
  var h = window.location.hostname;
  if (h === 'localhost' || h === '127.0.0.1') return window.location.origin;
  if (/^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h)) return window.location.origin;
  return '';
}

async function fetchTips(force) {
  if (!force) {
    var cached = _getCachedInsight();
    if (cached && (Date.now() - cached.ts) < _getTipsRefreshMs()) {
      _renderInsight(cached.insight);
      return;
    }
  }

  if (subs.length < 3) return; // not enough data

  var card = document.getElementById('tips-card');
  var textEl = card && card.querySelector('.tips-insight-text');
  if (textEl) {
    textEl.innerHTML = '<span class="iconify tips-loading-icon" data-icon="ph:spinner-gap-bold"></span>';
    if (window.Iconify) try { Iconify.scan(textEl); } catch(e) {}
    if (card) card.classList.remove('hidden');
  }

  try {
    var fingerprint = typeof getBrowserFingerprint === 'function' ? getBrowserFingerprint() : '';
    var lang = typeof currentLang !== 'undefined' ? currentLang : 'en';
    var body = {
      subscriptions: subs.map(function(s) {
        return { name: s.name, category: s.category || 'Other', price: s.price, currency: s.currency, cycle: s.cycle };
      }),
      currency: typeof selectedCurrency !== 'undefined' ? selectedCurrency : 'USD',
      language: lang,
      fingerprint: fingerprint
    };

    var resp = await fetch(getApiBaseTips() + '/api/tips', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });

    if (resp.status === 429) {
      // Rate limited — show cached if available, else hide
      var c = _getCachedInsight();
      if (c && c.insight) { _renderInsight(c.insight); } else { _hideCard(); }
      return;
    }

    if (!resp.ok) { _hideCard(); return; }

    var data = await resp.json();
    var insight = (data && typeof data.insight === 'string' && data.insight.trim()) ? data.insight.trim() : null;
    _saveInsight(insight);
    _renderInsight(insight);
  } catch(e) {
    console.warn('[Tips] fetch error:', e.message);
    _hideCard();
  }
}

function _renderInsight(insight) {
  var card = document.getElementById('tips-card');
  if (!card) return;

  if (!insight) {
    _hideCard();
    return;
  }

  var textEl = card.querySelector('.tips-insight-text');
  if (textEl) textEl.textContent = insight;
  card.classList.remove('hidden');
}

function _hideCard() {
  var card = document.getElementById('tips-card');
  if (card) card.classList.add('hidden');
}

function initTipsCard() {
  if (subs.length >= 3) fetchTips(false);
}

function refreshTips() {
  fetchTips(true);
}
