// ── Short link redirect ──────────────────────
(function() {
  var p = new URLSearchParams(window.location.search);
  var s = p.get('s');
  if (s) {
    // Localized landings know their language from the path; the app only reads ?lang=
    var l = document.documentElement.lang;
    window.location.replace('/app/?s=' + encodeURIComponent(s) + (l && l !== 'en' ? '&lang=' + l : ''));
    return;
  }
})();

// ── i18n (per-language files loaded on demand) ──
var _curLang = 'en';
var _langCache = {};       // loaded language data cache
var _langLoading = {};     // in-flight fetch promises
var SUPPORTED_LANGS = ['en','ru','de','es','fr','it','pt','pl','tr','uk','zh','ja','ko'];

function t(key) {
  var lang = _langCache[_curLang];
  var en = _langCache.en;
  return (lang && lang[key]) || (en && en[key]) || key;
}

function updateAllText() {
  var els = document.querySelectorAll('[data-i18n]');
  for (var i = 0; i < els.length; i++) {
    els[i].textContent = t(els[i].getAttribute('data-i18n'));
  }
  var htmlEls = document.querySelectorAll('[data-i18n-html]');
  for (var j = 0; j < htmlEls.length; j++) {
    htmlEls[j].innerHTML = t(htmlEls[j].getAttribute('data-i18n-html'));
  }
}

function _loadLang(code) {
  if (_langCache[code]) return Promise.resolve(_langCache[code]);
  if (_langLoading[code]) return _langLoading[code];
  _langLoading[code] = fetch('/lang/' + code + '.json')
    .then(function(r) { return r.json(); })
    .then(function(data) {
      _langCache[code] = data;
      delete _langLoading[code];
      return data;
    })
    .catch(function() {
      delete _langLoading[code];
      return null;
    });
  return _langLoading[code];
}

var LANG_NAMES = {
  en:'English',ru:'\u0420\u0443\u0441\u0441\u043a\u0438\u0439',de:'Deutsch',es:'Espa\u00f1ol',
  fr:'Fran\u00e7ais',it:'Italiano',pt:'Portugu\u00eas',pl:'Polski',tr:'T\u00fcrk\u00e7e',
  uk:'\u0423\u043a\u0440\u0430\u0457\u043d\u0441\u044c\u043a\u0430',zh:'\u4e2d\u6587',
  ja:'\u65e5\u672c\u8a9e',ko:'\ud55c\uad6d\uc5b4'
};
var FLAG_MAP = {en:'us',ru:'ru',de:'de',es:'es',fr:'fr',it:'it',pt:'pt',pl:'pl',tr:'tr',uk:'ua',zh:'cn',ja:'jp',ko:'kr'};

function _applyLang(code) {
  _curLang = code;
  document.documentElement.lang = code;
  localStorage.setItem('SUBIFY:language', code);
  var langCodeEl = document.getElementById('lang-code');
  if (langCodeEl) langCodeEl.textContent = code.toUpperCase();

  // Mark active in header menu
  var items = document.querySelectorAll('#lang-menu a[data-lang], #lang-menu button[data-lang]');
  for (var i = 0; i < items.length; i++) {
    items[i].classList.toggle('active', items[i].getAttribute('data-lang') === code);
  }

  // Sync footer switcher
  var fCode = document.getElementById('footer-lang-code');
  var fFlag = document.getElementById('footer-lang-flag');
  if (fCode) fCode.textContent = LANG_NAMES[code] || code;
  if (fFlag) { fFlag.className = 'fi fi-' + (FLAG_MAP[code] || 'us'); }
  var fItems = document.querySelectorAll('#footer-lang-menu a[data-lang]');
  for (var j = 0; j < fItems.length; j++) {
    fItems[j].classList.toggle('active', fItems[j].getAttribute('data-lang') === code);
  }

  updateAllText();

  // Update <title> and meta description if translations have them
  var lang = _langCache[code];
  if (lang && lang.meta_title) document.title = lang.meta_title;
  if (lang && lang.meta_desc) {
    var metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) metaDesc.setAttribute('content', lang.meta_desc);
  }
}

function setLandingLang(code, pushUrl) {
  if (SUPPORTED_LANGS.indexOf(code) === -1) code = 'en';

  // Update URL without reload (SEO pages exist at these paths)
  if (pushUrl) {
    var newPath = code === 'en' ? '/' : '/' + code + '/';
    if (window.location.pathname !== newPath) {
      history.pushState({ lang: code }, '', newPath);
    }
  }

  // If already cached, apply immediately
  if (_langCache[code]) {
    _applyLang(code);
    return;
  }

  // Load English fallback + target language in parallel
  var promises = [_loadLang('en')];
  if (code !== 'en') promises.push(_loadLang(code));

  Promise.all(promises).then(function() {
    if (!_langCache[code]) code = 'en';
    _applyLang(code);
  });
}

function getLangFromPath() {
  var match = window.location.pathname.match(/^\/([a-z]{2})\//);
  return match ? match[1] : null;
}

// The localized pages are pre-rendered by build-landing.js — their text, title
// and description are already correct. Re-fetching the language file just to
// rewrite identical strings costs a request and a full DOM pass on every visit,
// so when the page already matches, only the switcher state is synced.
function _adoptPrerenderedLang(code) {
  _curLang = code;
  try { localStorage.setItem('SUBIFY:language', code); } catch (e) {}

  var langCodeEl = document.getElementById('lang-code');
  if (langCodeEl) langCodeEl.textContent = code.toUpperCase();

  var items = document.querySelectorAll('#lang-menu a[data-lang], #lang-menu button[data-lang]');
  for (var i = 0; i < items.length; i++) {
    items[i].classList.toggle('active', items[i].getAttribute('data-lang') === code);
  }

  var fCode = document.getElementById('footer-lang-code');
  var fFlag = document.getElementById('footer-lang-flag');
  if (fCode) fCode.textContent = LANG_NAMES[code] || code;
  if (fFlag) fFlag.className = 'fi fi-' + (FLAG_MAP[code] || 'us');
  var fItems = document.querySelectorAll('#footer-lang-menu a[data-lang]');
  for (var j = 0; j < fItems.length; j++) {
    fItems[j].classList.toggle('active', fItems[j].getAttribute('data-lang') === code);
  }
}

function initLang() {
  // 1. URL path takes priority (e.g. /ru/ → Russian)
  var fromPath = getLangFromPath();
  if (fromPath && SUPPORTED_LANGS.indexOf(fromPath) !== -1) {
    if (document.documentElement.lang === fromPath) _adoptPrerenderedLang(fromPath);
    else setLandingLang(fromPath);
    return;
  }

  // Root path is the English build — same shortcut when nothing overrides it.
  var saved0 = null;
  try { saved0 = localStorage.getItem('SUBIFY:language'); } catch (e) {}
  if (!fromPath && document.documentElement.lang === 'en' && (!saved0 || saved0 === 'en')) {
    _adoptPrerenderedLang('en');
    return;
  }
  // 2. Saved preference
  var saved = localStorage.getItem('SUBIFY:language');
  if (saved && SUPPORTED_LANGS.indexOf(saved) !== -1) {
    setLandingLang(saved);
    return;
  }
  // 3. Browser language
  var browser = (navigator.language || navigator.userLanguage || 'en').split('-')[0];
  if (SUPPORTED_LANGS.indexOf(browser) !== -1) {
    setLandingLang(browser);
  } else {
    setLandingLang('en');
  }
}

// Handle browser back/forward
window.addEventListener('popstate', function(e) {
  var lang = (e.state && e.state.lang) || getLangFromPath() || 'en';
  if (SUPPORTED_LANGS.indexOf(lang) !== -1) {
    setLandingLang(lang);
  }
});

// ── Language dropdown ────────────────────────
(function() {
  var dd = document.getElementById('lang-dd');
  var btn = document.getElementById('lang-btn');
  var menu = document.getElementById('lang-menu');

  btn.addEventListener('click', function(e) {
    e.stopPropagation();
    dd.classList.toggle('open');
  });

  menu.addEventListener('click', function(e) {
    var a = e.target.closest('a[data-lang]');
    if (!a) return;
    e.preventDefault();
    var lang = a.getAttribute('data-lang');
    if (lang) {
      setLandingLang(lang, true);
      dd.classList.remove('open');
    }
  });

  document.addEventListener('click', function() {
    dd.classList.remove('open');
    // Also close footer lang dropdown
    var fdd = document.getElementById('footer-lang-dd');
    if (fdd) fdd.classList.remove('open');
  });
})();

// ── Footer language dropdown ────────────────
(function() {
  var dd = document.getElementById('footer-lang-dd');
  var btn = document.getElementById('footer-lang-btn');
  if (!dd || !btn) return;

  btn.addEventListener('click', function(e) {
    e.stopPropagation();
    dd.classList.toggle('open');
    // Close header dropdown
    document.getElementById('lang-dd').classList.remove('open');
  });

  dd.querySelector('.footer-lang-menu').addEventListener('click', function(e) {
    var a = e.target.closest('a[data-lang]');
    if (a) {
      e.preventDefault();
      var lang = a.getAttribute('data-lang');
      if (lang) {
        setLandingLang(lang, true);
        dd.classList.remove('open');
      }
    }
  });
})();

// ── Theme ────────────────────────────────────
(function() {
  var html = document.documentElement;
  var btn = document.getElementById('theme-toggle');
  var icon = btn.querySelector('.iconify');
  var saved = localStorage.getItem('SUBIFY:landing-theme');

  function isDark() { return html.classList.contains('dark'); }

  function applyTheme(dark) {
    html.classList.toggle('dark', dark);
    icon.setAttribute('data-icon', dark ? 'ph:moon-bold' : 'ph:sun-bold');
  }

  if (saved === 'dark') applyTheme(true);
  else if (saved === 'light') applyTheme(false);
  else applyTheme(window.matchMedia('(prefers-color-scheme: dark)').matches);

  btn.addEventListener('click', function() {
    var next = !isDark();
    applyTheme(next);
    localStorage.setItem('SUBIFY:landing-theme', next ? 'dark' : 'light');
  });

  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function(e) {
    if (!localStorage.getItem('SUBIFY:landing-theme')) applyTheme(e.matches);
  });
})();

// ── Scroll reveal with IntersectionObserver ──
(function() {
  var els = document.querySelectorAll('.reveal');
  var observer = new IntersectionObserver(function(entries) {
    entries.forEach(function(e) {
      if (e.isIntersecting) {
        e.target.classList.add('visible');
        observer.unobserve(e.target);
      }
    });
  }, { threshold: 0.1, rootMargin: '0px 0px -40px 0px' });
  els.forEach(function(el) { observer.observe(el); });
})();

// ── Scroll progress bar ──────────────────────
(function() {
  var bar = document.getElementById('scroll-progress');
  var ticking = false;

  function updateProgress() {
    var scrollTop = window.pageYOffset || document.documentElement.scrollTop;
    var docHeight = document.documentElement.scrollHeight - document.documentElement.clientHeight;
    var progress = docHeight > 0 ? (scrollTop / docHeight) * 100 : 0;
    bar.style.width = progress + '%';
    ticking = false;
  }

  window.addEventListener('scroll', function() {
    if (!ticking) {
      requestAnimationFrame(updateProgress);
      ticking = true;
    }
  }, { passive: true });
})();

// ── Animated counters ────────────────────────
(function() {
  var counters = document.querySelectorAll('.stat-number');
  var animated = new Set();

  function animateCounter(el) {
    var target = parseInt(el.getAttribute('data-count'), 10);
    var suffix = el.getAttribute('data-suffix') || '';
    var duration = 1500;
    var start = 0;
    var startTime = null;

    function easeOutQuart(t) {
      return 1 - Math.pow(1 - t, 4);
    }

    function step(timestamp) {
      if (!startTime) startTime = timestamp;
      var progress = Math.min((timestamp - startTime) / duration, 1);
      var easedProgress = easeOutQuart(progress);
      var current = Math.round(start + (target - start) * easedProgress);
      el.textContent = current + suffix;
      if (progress < 1) {
        requestAnimationFrame(step);
      }
    }

    requestAnimationFrame(step);
  }

  var observer = new IntersectionObserver(function(entries) {
    entries.forEach(function(e) {
      if (e.isIntersecting && !animated.has(e.target)) {
        animated.add(e.target);
        animateCounter(e.target);
      }
    });
  }, { threshold: 0.5 });

  counters.forEach(function(el) { observer.observe(el); });
})();

// ── Mouse-following glow on cards ────────────
(function() {
  var cards = document.querySelectorAll('[data-glow]');
  if (!cards.length) return;

  // Create glow elements
  cards.forEach(function(card) {
    var glow = document.createElement('div');
    glow.className = 'card-glow';
    card.insertBefore(glow, card.firstChild);
  });

  // Throttle mousemove for performance
  var rAF = null;

  document.addEventListener('mousemove', function(e) {
    if (rAF) return;
    rAF = requestAnimationFrame(function() {
      cards.forEach(function(card) {
        var rect = card.getBoundingClientRect();
        var x = e.clientX - rect.left;
        var y = e.clientY - rect.top;

        // Only apply if mouse is near card
        if (x >= -60 && x <= rect.width + 60 && y >= -60 && y <= rect.height + 60) {
          var glow = card.querySelector('.card-glow');
          if (glow) {
            glow.style.background = 'radial-gradient(300px circle at ' + x + 'px ' + y + 'px, rgba(99,102,241,.1), transparent 60%)';
          }
        }
      });
      rAF = null;
    });
  }, { passive: true });
})();

// ── Parallax on floating shapes ──────────────
(function() {
  var shapes = document.querySelectorAll('.hero-float-shape');
  if (!shapes.length) return;
  var ticking = false;

  function updateParallax() {
    var scrollY = window.pageYOffset;
    shapes.forEach(function(shape, i) {
      var speed = 0.03 + (i * 0.02);
      var yOffset = scrollY * speed;
      shape.style.transform = 'translateY(' + (-yOffset) + 'px)';
    });
    ticking = false;
  }

  window.addEventListener('scroll', function() {
    if (!ticking) {
      requestAnimationFrame(updateParallax);
      ticking = true;
    }
  }, { passive: true });
})();

// ── Smooth scroll for nav links ──────────────
(function() {
  var navLinks = document.querySelectorAll('.nav-links a[href^="#"], .footer-col a[href^="#"]');
  navLinks.forEach(function(a) {
    a.addEventListener('click', function(e) {
      var target = document.querySelector(a.getAttribute('href'));
      if (target) {
        e.preventDefault();
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  });
})();

// ── Speculative loading ─────────────────────
(function() {
  var _prefetched = {};

  // Localized landings point at /app/?lang=xx — prerendering a bare /app/ there
  // would warm a page nobody then visits.
  var firstAppLink = document.querySelector('a[href^="/app"]');
  var APP_URL = firstAppLink ? firstAppLink.getAttribute('href') : '/app/';

  function prefetchUrl(url) {
    if (_prefetched[url]) return;
    _prefetched[url] = true;
    var link = document.createElement('link');
    link.rel = 'prefetch';
    link.href = url;
    document.head.appendChild(link);
  }

  // 1. Prerender /app/ after main page tasks settle
  //    Use Speculation Rules API if available (Chrome 109+), otherwise fallback to prefetch
  function preloadApp() {
    if (HTMLScriptElement.supports && HTMLScriptElement.supports('speculationrules')) {
      var script = document.createElement('script');
      script.type = 'speculationrules';
      script.textContent = JSON.stringify({
        prerender: [{ urls: [APP_URL] }]
      });
      document.head.appendChild(script);
    } else {
      // Fallback: prefetch the app page + its key assets
      prefetchUrl(APP_URL);
      prefetchUrl('/app/tailwind.css');
      prefetchUrl('/app/styles.css');
      prefetchUrl('/app/js/app.js');
    }
    _prefetched[APP_URL] = true;
  }

  // Start app preload after page is idle
  if ('requestIdleCallback' in window) {
    requestIdleCallback(preloadApp, { timeout: 3000 });
  } else {
    setTimeout(preloadApp, 1500);
  }

  // 2. "Open App" buttons — prerender on hover for instant transition
  var appLinks = document.querySelectorAll('a[href^="/app"]');
  appLinks.forEach(function(a) {
    a.addEventListener('mouseenter', function() {
      if (!_prefetched[APP_URL]) preloadApp();
    }, { passive: true, once: true });
  });
})();

// ── Init language ────────────────────────────
initLang();
