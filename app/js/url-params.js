// URL parameter handling for sharing functionality

const URL_PARAMS = {
  DATA: 'data',
  EMBED: 'embed',
  VIEW: 'view',
  CURRENCY: 'currency'
};

// Parse URL parameters synchronously
function parseUrlParams() {
  const params = new URLSearchParams(window.location.search);
  return {
    data: params.get(URL_PARAMS.DATA),
    embed: params.get(URL_PARAMS.EMBED) === 'true',
    view: params.get(URL_PARAMS.VIEW),
    currency: params.get(URL_PARAMS.CURRENCY)
  };
}

// Compress subscription data for URL sharing using LZ-string
function compressData(data) {
  try {
    const json = JSON.stringify(data);
    return LZString.compressToEncodedURIComponent(json);
  } catch (e) {
    console.error('Failed to compress data:', e);
    return null;
  }
}

// Decompress data from URL
function decompressData(compressed) {
  try {
    const json = LZString.decompressFromEncodedURIComponent(compressed);
    if (!json) return null;
    return JSON.parse(json);
  } catch (e) {
    console.error('Failed to decompress URL data:', e);
    return null;
  }
}

// Sanitize subscriptions coming from an untrusted source (?data= blob or a
// resolved ?s= short link). Coerces types and drops dangerous values so hostile
// payloads can't corrupt totals (NaN) or break out of inline handlers via id.
// Text fields stay raw here — they are HTML-escaped at every render site.
const _VALID_CYCLES = { Monthly: 1, Yearly: 1, Weekly: 1, Quarterly: 1 };
function sanitizeImportedSubs(arr) {
  if (!Array.isArray(arr)) return [];
  const out = [];
  for (let i = 0; i < arr.length; i++) {
    const x = arr[i];
    if (!x || typeof x !== 'object') continue;
    const price = Number(x.price);
    x.price = (isFinite(price) && price >= 0) ? price : 0;
    if (!(typeof currencies !== 'undefined' && x.currency && currencies[x.currency])) {
      x.currency = (typeof selectedCurrency !== 'undefined' && selectedCurrency) ? selectedCurrency : 'USD';
    }
    if (!_VALID_CYCLES[x.cycle]) x.cycle = 'Monthly';
    // id is interpolated into inline onclick handlers — keep it to a safe charset
    const id = String(x.id == null ? '' : x.id).replace(/[^A-Za-z0-9_-]/g, '');
    x.id = id || ('imp' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8));
    if (x.name != null) x.name = String(x.name).slice(0, 300);
    if (x.category != null) x.category = String(x.category).slice(0, 120);
    // customIcon → data-icon attribute / Iconify: only allow icon-name syntax
    if (x.customIcon != null && !/^[a-z0-9][a-z0-9:_-]*$/i.test(String(x.customIcon))) delete x.customIcon;
    // color → CSS gradient values: only allow palette ids
    if (x.color != null && !/^[A-Za-z0-9_-]+$/.test(String(x.color))) delete x.color;
    out.push(x);
  }
  return out;
}

// Only accept a known visualization id from URL/short-link (mirrors app.js init)
function _validView(v) {
  return ['treemap', 'beeswarm', 'circlepack', 'trends', 'calendar', 'table'].indexOf(v) !== -1 ? v : null;
}

// Generate shareable URL with compressed data
function generateShareUrl(subscriptions, options = {}) {
  const base = window.location.origin + '/app/';
  const params = new URLSearchParams();

  if (subscriptions && subscriptions.length > 0) {
    const compressed = compressData(subscriptions);
    if (compressed) {
      params.set(URL_PARAMS.DATA, compressed);
    }
  }

  if (options.embed) params.set(URL_PARAMS.EMBED, 'true');
  if (options.view) params.set(URL_PARAMS.VIEW, options.view);
  if (options.currency) params.set(URL_PARAMS.CURRENCY, options.currency);

  const queryString = params.toString();
  return queryString ? `${base}?${queryString}` : base;
}

// Load data from URL (priority) or return null to use localStorage
function loadDataFromUrl() {
  const params = parseUrlParams();

  // URL data takes priority
  if (params.data) {
    const urlSubs = decompressData(params.data);
    if (urlSubs && Array.isArray(urlSubs)) {
      return { source: 'url', subs: urlSubs, params };
    }
  }

  return { source: 'storage', subs: null, params };
}

// Apply embed mode - hide UI elements and show only visualization
function applyEmbedMode() {
  document.body.classList.add('embed-mode');

  // Skip to step 2
  document.querySelectorAll(".step-panel").forEach(panel => panel.classList.remove("active"));
  document.getElementById("step-2").classList.add("active");
}

// Copy text to clipboard — works on HTTP and HTTPS, including iOS
function _copyText(text) {
  // Modern API (HTTPS only)
  if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext) {
    navigator.clipboard.writeText(text).catch(function() {
      _copyFallback(text);
    });
    return;
  }
  _copyFallback(text);
}
function _copyFallback(text) {
  // iOS requires <input> with setSelectionRange inside a user gesture.
  // Using a visible (but offscreen) input — iOS ignores invisible elements.
  var input = document.createElement('input');
  input.type = 'text';
  input.value = text;
  input.setAttribute('readonly', '');
  // Must be "visible" to iOS — opacity 0 is ignored, so use offscreen positioning
  input.style.cssText = 'position:fixed;top:-1px;left:0;width:1px;height:1px;padding:0;border:none;outline:none;opacity:0.01;font-size:16px;';
  document.body.appendChild(input);
  input.focus();
  // iOS needs setSelectionRange, not select()
  input.setSelectionRange(0, text.length);
  try {
    document.execCommand('copy');
  } catch (e) {
    console.warn('Copy fallback failed:', e);
  }
  document.body.removeChild(input);
}

// Share current subscriptions - shorten, then copy/share
function shareUrl(e) {
  var longUrl = generateShareUrl(subs, {
    view: currentView,
    currency: selectedCurrency
  });

  var btn = e && e.currentTarget ? e.currentTarget : null;
  _shareSetLoading(btn, true);
  if (typeof trackFeature === 'function') trackFeature('share');

  var apiBase = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1' || /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(window.location.hostname)) ? window.location.origin : '';
  fetch(apiBase + '/api/shorten', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: longUrl })
  })
  .then(function(r) { return r.ok ? r.json() : null; })
  .then(function(data) {
    var url = (data && data.shortUrl) ? window.location.origin + data.shortUrl : longUrl;
    _finishShare(url, btn);
  })
  .catch(function() {
    _finishShare(longUrl, btn);
  });
}

function _finishShare(url, btn) {
  _shareSetLoading(btn, false);

  // Touch device (iOS/Android): clipboard is unreliable on iOS HTTP PWA,
  // and navigator.share needs a fresh user gesture — show interactive toast
  if (navigator.share && navigator.maxTouchPoints > 0) {
    _showShareToast(url);
    return;
  }

  // Desktop: clipboard copy works fine
  _copyText(url);
  showToast(t('linkCopied'));
}

// Show a toast with a "Share" button — tap = fresh user gesture → navigator.share works
function _showShareToast(url) {
  var existing = document.getElementById('info-toast');
  if (existing) existing.remove();
  clearTimeout(_infoToastTimer);

  var el = document.createElement('div');
  el.id = 'info-toast';
  el.style.cssText = 'position:fixed;width:calc(100% - 32px);max-width:min(420px,calc(100% - 32px));top:calc(1rem + env(safe-area-inset-top, 0px));left:50%;transform:translateX(-50%) translateY(-120%) scale(0.85);z-index:9999;pointer-events:auto;opacity:0;filter:blur(2px);transition:opacity .4s cubic-bezier(.34,1.56,.64,1),transform .4s cubic-bezier(.34,1.56,.64,1),filter .32s ease;will-change:transform,opacity,filter;';
  el.innerHTML =
    '<div class="info-toast-inner info-toast-success" style="flex-direction:column;gap:6px;padding:12px 14px">' +
      '<div style="display:flex;align-items:center;gap:8px;width:100%">' +
        '<span class="iconify info-toast-icon shrink-0" data-icon="ph:link-bold"></span>' +
        '<span class="info-toast-text" style="flex:1;font-size:0.8rem;word-break:break-all;opacity:0.8">' + url + '</span>' +
      '</div>' +
      '<button onclick="_tapShare(this)" style="width:100%;padding:10px;border-radius:10px;font-weight:700;font-size:0.875rem;border:none;cursor:pointer;background:linear-gradient(to bottom,#6366f1,#4f46e5);color:#fff;font-family:inherit">' + t('share') + '</button>' +
    '</div>';
  el._shareUrl = url;
  document.body.appendChild(el);

  requestAnimationFrame(function() {
    el.style.opacity = '1';
    el.style.transform = 'translateX(-50%) translateY(0) scale(1)';
    el.style.filter = 'blur(0)';
  });

  _infoToastTimer = setTimeout(function() { _dismissShareToast(el); }, 15000);
}

function _tapShare(btn) {
  var toast = document.getElementById('info-toast');
  var url = toast ? toast._shareUrl : '';
  if (url && navigator.share) {
    navigator.share({ title: 'Subify', url: url }).catch(function() {});
  }
  if (toast) _dismissShareToast(toast);
}

function _dismissShareToast(el) {
  clearTimeout(_infoToastTimer);
  el.style.opacity = '0';
  el.style.transform = 'translateX(-50%) translateY(-120%) scale(0.85)';
  el.style.filter = 'blur(2px)';
  setTimeout(function() { if (el.parentNode) el.remove(); }, 400);
}

function _shareSetLoading(btn, loading) {
  if (!btn) return;
  var icon = btn.querySelector('.iconify');
  if (!icon) return;
  if (loading) {
    btn._origIcon = icon.getAttribute('data-icon');
    icon.setAttribute('data-icon', 'ph:spinner');
    icon.style.animation = 'spin 0.7s linear infinite';
    btn.style.pointerEvents = 'none';
    btn.style.opacity = '0.7';
  } else {
    if (btn._origIcon) icon.setAttribute('data-icon', btn._origIcon);
    icon.style.animation = '';
    btn.style.pointerEvents = '';
    btn.style.opacity = '';
  }
}

// Resolve a short link and load the data it points to
async function resolveShortUrl(id) {
  try {
    const apiBase = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1' || /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(window.location.hostname)) ? window.location.origin : '';
    const response = await fetch(apiBase + '/api/resolve/' + encodeURIComponent(id));

    if (!response.ok) throw new Error('not found');

    const data = await response.json();
    const parsed = new URL(data.url, window.location.origin);
    const p = new URLSearchParams(parsed.search);

    const compressed = p.get('data');
    if (compressed) {
      const urlSubs = decompressData(compressed);
      if (urlSubs && Array.isArray(urlSubs)) {
        subs = sanitizeImportedSubs(urlSubs);
      }
    }

    const currency = p.get('currency');
    if (currency && typeof currencies !== 'undefined' && currencies[currency]) {
      selectedCurrency = currency;
    }

    const view = _validView(p.get('view'));
    if (view) currentView = view;

  } catch (e) {
    showToast(t('linkNotFound'), true);
  }
}

// Generate embed URL for sharing visualization only
function generateEmbedUrl() {
  return generateShareUrl(subs, {
    embed: true,
    view: currentView,
    currency: selectedCurrency
  });
}

// Analytics lives in js/analytics.js — it owns trackEvent() and the opt-out.

// Initialize URL parameters on page load
function initUrlParams() {
  // Handle short URL: ?s=xxxxxxxx
  const shortId = new URLSearchParams(window.location.search).get('s');
  if (shortId) {
    // Resolve async — app will render after resolution
    resolveShortUrl(shortId).then(() => {
      renderList();
      if (currentView) goToStep(2);
    });
    return { source: 'short', subs: null, params: {} };
  }

  const urlData = loadDataFromUrl();

  // Apply URL currency if specified
  if (urlData.params.currency && currencies[urlData.params.currency]) {
    selectedCurrency = urlData.params.currency;
  }

  // Load subscriptions from URL if available
  if (urlData.source === 'url' && urlData.subs) {
    subs = sanitizeImportedSubs(urlData.subs);
    // Don't save to localStorage when loading from URL
  }

  // Apply embed mode if specified
  if (urlData.params.embed) {
    applyEmbedMode();
  }

  // Set view if specified (whitelisted)
  var _v = _validView(urlData.params.view);
  if (_v) {
    currentView = _v;
  }

  return urlData;
}
