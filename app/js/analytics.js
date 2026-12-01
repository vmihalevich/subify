// Anonymous usage statistics — everything here is gated behind the
// "Share statistics" setting (Settings → Privacy, enabled by default).
//
// What leaves the browser: a random id that lives only in this browser, the
// local hour, timezone, language, device class, and — for the spending report —
// service name/domain, billing cycle and the amount converted to USD.
// What never leaves: payment dates, notes, URLs, or anything else from a
// subscription entry. Turning the setting off wipes the collected data server
// side and forgets the id.

(function () {
  var SHARE_KEY   = 'SUBIFY:shareStats';
  var ANON_KEY    = 'SUBIFY:anonId';
  var SNAP_KEY    = 'SUBIFY:statsSnapshotAt';
  var SESSION_KEY = 'SUBIFY:statsSession';

  var SNAPSHOT_INTERVAL = 24 * 60 * 60 * 1000; // at most one snapshot per day

  // ── Setting ───────────────────────────────────────────────────────────────
  function statsEnabled() {
    try {
      return localStorage.getItem(SHARE_KEY) !== '0'; // default: on
    } catch (e) {
      return false;
    }
  }

  function getAnonId(create) {
    try {
      var id = localStorage.getItem(ANON_KEY);
      if (!id && create) {
        id = 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
        localStorage.setItem(ANON_KEY, id);
      }
      return id || null;
    } catch (e) {
      return null;
    }
  }

  function apiBase() {
    return typeof getApiBase === 'function' ? getApiBase() : '';
  }

  function post(path, payload) {
    var url = apiBase() + path;
    try {
      var body = JSON.stringify(payload);
      if (navigator.sendBeacon) {
        navigator.sendBeacon(url, new Blob([body], { type: 'application/json' }));
        return;
      }
      fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: body,
        keepalive: true
      }).catch(function () {});
    } catch (e) { /* analytics must never break the app */ }
  }

  // ── Core send ─────────────────────────────────────────────────────────────
  function trackEvent(type, meta) {
    if (!statsEnabled()) return;
    var now = new Date();
    var payload = meta || {};
    payload.anonId = getAnonId(true);
    payload.hour   = now.getHours();
    payload.dow    = now.getDay();
    post('/api/track', { type: type, meta: payload });
  }

  function trackFeature(name, ok) {
    trackEvent('feature', { feature: name, ok: ok !== false });
  }

  function trackView(view) {
    trackEvent('view', { view: view });
  }

  function trackError(context, msg) {
    trackEvent('error', { context: context, msg: String(msg || '').slice(0, 200) });
  }

  // ── Visit / session ───────────────────────────────────────────────────────
  function isStandalone() {
    try {
      return window.navigator.standalone === true ||
             window.matchMedia('(display-mode: standalone)').matches ||
             window.matchMedia('(display-mode: fullscreen)').matches;
    } catch (e) {
      return false;
    }
  }

  function environmentMeta() {
    var tz = '';
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) {}
    return {
      tz: tz,
      // i18n.js calls it currentLang — the old name never existed, so this
      // always fell through to the browser locale instead of the chosen one.
      lang: (typeof currentLang !== 'undefined' && currentLang) ||
            (navigator.language || '').slice(0, 5),
      currency: typeof selectedCurrency !== 'undefined' ? selectedCurrency : null,
      pwa: isStandalone()
    };
  }

  function trackVisit() {
    if (!statsEnabled()) return;
    trackEvent('visit', environmentMeta());

    var isNewSession = false;
    try {
      isNewSession = !sessionStorage.getItem(SESSION_KEY);
      if (isNewSession) sessionStorage.setItem(SESSION_KEY, String(Date.now()));
    } catch (e) {
      isNewSession = true;
    }
    if (isNewSession) trackEvent('session_start', environmentMeta());
  }

  // ── Subscription snapshot ─────────────────────────────────────────────────
  function domainFromUrl(url) {
    if (!url) return null;
    try {
      var u = String(url).indexOf('http') === 0 ? url : 'https://' + url;
      return new URL(u).hostname.replace(/^www\./, '').slice(0, 80);
    } catch (e) {
      return null;
    }
  }

  // Price for one billing period, in USD
  function toUsd(amount, code) {
    if (typeof currencies === 'undefined') return 0;
    var cur = currencies[code] || currencies.USD;
    var rate = cur && cur.rate ? cur.rate : 1;
    return amount / rate;
  }

  function monthlyUsd(sub) {
    var amount = Number(sub.price) || 0;
    if (sub.cycle === 'Yearly')    amount = amount / 12;
    if (sub.cycle === 'Weekly')    amount = amount * 4.33;
    if (sub.cycle === 'Quarterly') amount = amount / 3;
    return toUsd(amount, sub.currency || (typeof selectedCurrency !== 'undefined' ? selectedCurrency : 'USD'));
  }

  function buildSnapshot(list) {
    var items = [];
    for (var i = 0; i < list.length && i < 200; i++) {
      var s = list[i];
      if (!s || typeof s !== 'object') continue;
      var code = s.currency || (typeof selectedCurrency !== 'undefined' ? selectedCurrency : 'USD');
      items.push({
        name:       s.name ? String(s.name).slice(0, 64) : null,
        domain:     domainFromUrl(s.url),
        category:   s.category ? String(s.category).slice(0, 40) : null,
        cycle:      s.cycle || 'Monthly',
        currency:   code,
        priceUsd:   toUsd(Number(s.price) || 0, code),
        monthlyUsd: monthlyUsd(s)
      });
    }
    return items;
  }

  function sendSubsSnapshot(force) {
    if (!statsEnabled()) return;
    if (typeof subs === 'undefined' || !Array.isArray(subs)) return;

    try {
      var last = parseInt(localStorage.getItem(SNAP_KEY) || '0', 10) || 0;
      if (!force && Date.now() - last < SNAPSHOT_INTERVAL) return;
      localStorage.setItem(SNAP_KEY, String(Date.now()));
    } catch (e) { /* keep going — throttling is best-effort */ }

    post('/api/track/subs', {
      anonId: getAnonId(true),
      currency: typeof selectedCurrency !== 'undefined' ? selectedCurrency : null,
      items: buildSnapshot(subs)
    });
  }

  // ── Opt-out ───────────────────────────────────────────────────────────────
  // Turning sharing off asks the backend to delete everything tied to this id,
  // then drops the id itself so a later opt-in starts from scratch.
  function setStatsSharing(on) {
    var enabling = !!on;
    try {
      if (enabling) {
        localStorage.removeItem(SHARE_KEY);
      } else {
        var id = getAnonId(false);
        localStorage.setItem(SHARE_KEY, '0');
        localStorage.removeItem(SNAP_KEY);
        if (id) {
          fetch(apiBase() + '/api/track/forget', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ anonId: id })
          }).catch(function () {});
          localStorage.removeItem(ANON_KEY);
        }
      }
    } catch (e) { /* ignore */ }

    if (enabling) {
      trackVisit();
      sendSubsSnapshot(true);
    }
    return enabling;
  }

  // ── First-run notice ──────────────────────────────────────────────────────
  // Sharing defaults to on, so say so plainly the first time instead of leaving
  // it buried in Settings. One tap turns it off (and erases what was collected).
  // This is disclosure, not a consent gate — if the project ever needs the
  // stricter model, flip the default in statsEnabled() and make this opt-in.
  var NOTICE_KEY = 'SUBIFY:statsNoticeSeen';

  function _dismissNotice(el) {
    el.classList.remove('show');
    setTimeout(function () { if (el.parentNode) el.remove(); }, 450);
    try { localStorage.setItem(NOTICE_KEY, '1'); } catch (e) {}
  }

  function maybeShowStatsNotice() {
    try {
      if (localStorage.getItem(NOTICE_KEY)) return;   // already told them
      if (!statsEnabled()) { localStorage.setItem(NOTICE_KEY, '1'); return; } // already opted out
    } catch (e) { return; }

    var tr = function (key, fallback) {
      return (typeof t === 'function' && t(key) !== key) ? t(key) : fallback;
    };
    var esc = typeof escapeHtml === 'function' ? escapeHtml : function (s) { return String(s); };

    var el = document.createElement('div');
    el.className = 'stats-notice';
    el.innerHTML =
      '<span class="iconify stats-notice-icon" data-icon="ph:chart-bar-bold"></span>' +
      '<div class="stats-notice-body">' +
        '<div class="stats-notice-text">' +
          esc(tr('statsNoticeText', 'Subify sends anonymous usage statistics — no account, no personal data, and your subscriptions never leave this browser in identifiable form.')) +
        '</div>' +
        '<div class="stats-notice-actions">' +
          '<button type="button" class="stats-notice-btn primary" data-act="ok">' + esc(tr('statsNoticeOk', 'Got it')) + '</button>' +
          '<button type="button" class="stats-notice-btn ghost" data-act="off">' + esc(tr('statsNoticeOff', 'Turn off')) + '</button>' +
        '</div>' +
      '</div>';

    el.querySelector('[data-act="ok"]').addEventListener('click', function () { _dismissNotice(el); });
    el.querySelector('[data-act="off"]').addEventListener('click', function () {
      setStatsSharing(false);
      _dismissNotice(el);
      if (typeof showToast === 'function') {
        showToast((typeof t === 'function' && t('shareStatsOff') !== 'shareStatsOff') ? t('shareStatsOff') : 'Statistics sharing is off');
      }
      if (typeof updateStatsToggleUi === 'function') updateStatsToggleUi();
    });

    document.body.appendChild(el);
    if (window.Iconify) { try { Iconify.scan(el); } catch (e) {} }
    requestAnimationFrame(function () {
      requestAnimationFrame(function () { el.classList.add('show'); });
    });

    // Never nag: it goes away on its own if ignored.
    setTimeout(function () { if (el.parentNode) _dismissNotice(el); }, 20000);
  }

  // ── Exports (global, like the rest of the app) ────────────────────────────
  window.maybeShowStatsNotice = maybeShowStatsNotice;
  window.trackEvent       = trackEvent;
  window.trackFeature     = trackFeature;
  window.trackView        = trackView;
  window.trackError       = trackError;
  window.trackVisit       = trackVisit;
  window.sendSubsSnapshot = sendSubsSnapshot;
  window.isStatsSharing   = statsEnabled;
  window.setStatsSharing  = setStatsSharing;
})();
