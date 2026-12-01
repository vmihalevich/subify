// PWA Install prompt — guides users to add the app to their home screen
// Shows a settings button (always, if not standalone) and an auto-banner (mobile, 2nd visit, then every 10)

(function() {
  var VISIT_KEY = 'SUBIFY:visitCount';
  var BANNER_DISMISSED_KEY = 'SUBIFY:pwaBannerDismissedAt';

  // ── Detection helpers ─────────────────────────────────────────────────────

  function isStandalone() {
    if (window.navigator.standalone === true) return true; // iOS
    if (window.matchMedia('(display-mode: standalone)').matches) return true;
    if (window.matchMedia('(display-mode: fullscreen)').matches) return true;
    return false;
  }

  function isMobile() {
    return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  }

  function isIOS() {
    return /iPhone|iPad|iPod/i.test(navigator.userAgent);
  }

  // ── Visit counter ─────────────────────────────────────────────────────────

  function getVisitCount() {
    return parseInt(localStorage.getItem(VISIT_KEY) || '0', 10);
  }

  function incrementVisitCount() {
    var count = getVisitCount() + 1;
    localStorage.setItem(VISIT_KEY, String(count));
    return count;
  }

  // ── Native Android install prompt ─────────────────────────────────────────

  var _deferredPrompt = null;

  window.addEventListener('beforeinstallprompt', function(e) {
    e.preventDefault();
    _deferredPrompt = e;
  });

  function triggerNativeInstall() {
    if (!_deferredPrompt) return false;
    _deferredPrompt.prompt();
    _deferredPrompt.userChoice.then(function(result) {
      if (result.outcome === 'accepted') {
        hideBanner();
      }
      _deferredPrompt = null;
    });
    return true;
  }

  // ── Build slides for the instruction modal ────────────────────────────────

  function buildSlides() {
    var tFn = window.t || function(k) { return k; };

    if (isIOS()) {
      return [
        {
          icon: 'ph:export-bold',
          title: tFn('pwaStep1iOS'),
          text: tFn('pwaStep1IOSHint')
        },
        {
          icon: 'ph:plus-square-bold',
          title: tFn('pwaStep2iOS'),
          text: tFn('pwaStep2IOSHint')
        },
        {
          icon: 'ph:check-circle-bold',
          title: tFn('pwaStep3iOS'),
          text: tFn('pwaStep3IOSHint')
        }
      ];
    }

    // Android / other
    return [
      {
        icon: 'ph:dots-three-vertical-bold',
        title: tFn('pwaStep1Android'),
        text: tFn('pwaStep1AndroidHint')
      },
      {
        icon: 'ph:download-simple-bold',
        title: tFn('pwaStep2Android'),
        text: tFn('pwaStep2AndroidHint')
      },
      {
        icon: 'ph:check-circle-bold',
        title: tFn('pwaStep3Android'),
        text: tFn('pwaStep3AndroidHint')
      }
    ];
  }

  // ── Install modal (slider) ────────────────────────────────────────────────

  function showInstallModal() {
    var tFn = window.t || function(k) { return k; };

    // If native prompt is available, use it directly
    if (_deferredPrompt) {
      triggerNativeInstall();
      return;
    }

    var existing = document.getElementById('pwa-install-modal');
    if (existing) existing.remove();

    var slides = buildSlides();
    var totalSlides = slides.length;

    var slidesHtml = '';
    for (var i = 0; i < totalSlides; i++) {
      var s = slides[i];
      slidesHtml +=
        '<div class="pwa-slide">' +
          '<div class="pwa-slide-step">' + (i + 1) + ' / ' + totalSlides + '</div>' +
          '<div class="pwa-slide-icon-wrap">' +
            '<span class="iconify pwa-slide-icon" data-icon="' + s.icon + '"></span>' +
          '</div>' +
          '<div class="pwa-slide-title">' + s.title + '</div>' +
          '<div class="pwa-slide-text">' + s.text + '</div>' +
        '</div>';
    }

    var dotsHtml = '';
    for (var d = 0; d < totalSlides; d++) {
      dotsHtml += '<span class="pwa-dot' + (d === 0 ? ' active' : '') + '" data-index="' + d + '"></span>';
    }

    var overlay = document.createElement('div');
    overlay.id = 'pwa-install-modal';
    overlay.className = 'pwa-overlay';
    overlay.innerHTML =
      '<div class="pwa-modal">' +
        '<div class="pwa-modal-header">' +
          '<div class="bottom-sheet-handle" aria-hidden="true"></div>' +
          '<div class="pwa-modal-header-row">' +
            '<span class="pwa-modal-title">' + tFn('pwaTitle') + '</span>' +
            '<button type="button" class="pwa-modal-close" id="pwa-modal-close-btn">' +
              '<span class="iconify" style="width:16px;height:16px" data-icon="ph:x-bold"></span>' +
            '</button>' +
          '</div>' +
        '</div>' +
        '<div class="pwa-slides" id="pwa-slides-container">' +
          slidesHtml +
        '</div>' +
        '<div class="pwa-dots" id="pwa-dots">' + dotsHtml + '</div>' +
        '<div class="pwa-modal-footer">' +
          '<button type="button" class="pwa-nav-btn pwa-nav-prev" id="pwa-prev-btn" disabled>' +
            '<span class="iconify" style="width:16px;height:16px" data-icon="ph:arrow-left-bold"></span>' +
          '</button>' +
          '<button type="button" class="pwa-nav-btn pwa-nav-next" id="pwa-next-btn">' +
            '<span class="iconify" style="width:16px;height:16px" data-icon="ph:arrow-right-bold"></span>' +
          '</button>' +
        '</div>' +
      '</div>';

    document.body.appendChild(overlay);

    // Wire up events
    var allSlides = overlay.querySelectorAll('.pwa-slide');
    var dots = document.querySelectorAll('#pwa-dots .pwa-dot');
    var prevBtn = document.getElementById('pwa-prev-btn');
    var nextBtn = document.getElementById('pwa-next-btn');
    var currentSlide = 0;

    function applySlideStates() {
      for (var s = 0; s < allSlides.length; s++) {
        var slide = allSlides[s];
        if (s === currentSlide) {
          slide.classList.add('active');
          slide.classList.remove('prev', 'next');
        } else if (s < currentSlide) {
          slide.classList.add('prev');
          slide.classList.remove('active', 'next');
        } else {
          slide.classList.add('next');
          slide.classList.remove('active', 'prev');
        }
      }
    }

    function goTo(idx) {
      if (idx < 0 || idx >= totalSlides) return;
      currentSlide = idx;
      applySlideStates();
      updateControls();
    }

    function updateControls() {
      for (var j = 0; j < dots.length; j++) {
        dots[j].classList.toggle('active', j === currentSlide);
      }
      prevBtn.disabled = currentSlide === 0;
      if (currentSlide === totalSlides - 1) {
        nextBtn.innerHTML = '<span class="iconify" style="width:16px;height:16px" data-icon="ph:check-bold"></span>';
      } else {
        nextBtn.innerHTML = '<span class="iconify" style="width:16px;height:16px" data-icon="ph:arrow-right-bold"></span>';
      }
    }

    // Set initial states
    applySlideStates();

    nextBtn.addEventListener('click', function() {
      if (currentSlide === totalSlides - 1) {
        closeInstallModal();
      } else {
        goTo(currentSlide + 1);
      }
    });

    prevBtn.addEventListener('click', function() {
      goTo(currentSlide - 1);
    });

    for (var di = 0; di < dots.length; di++) {
      dots[di].addEventListener('click', function() {
        goTo(parseInt(this.dataset.index, 10));
      });
    }

    // Swipe support
    var _touchStartX = 0;
    var slidesContainer = document.getElementById('pwa-slides-container');
    slidesContainer.addEventListener('touchstart', function(e) {
      _touchStartX = e.touches[0].clientX;
    }, { passive: true });
    slidesContainer.addEventListener('touchend', function(e) {
      var dx = e.changedTouches[0].clientX - _touchStartX;
      if (Math.abs(dx) > 40) {
        if (dx < 0 && currentSlide < totalSlides - 1) goTo(currentSlide + 1);
        else if (dx > 0 && currentSlide > 0) goTo(currentSlide - 1);
      }
    }, { passive: true });

    document.getElementById('pwa-modal-close-btn').addEventListener('click', closeInstallModal);
    overlay.addEventListener('click', function(e) {
      if (e.target === overlay) closeInstallModal();
    });

    // Drag-to-dismiss
    if (typeof initSheetDrag === 'function') {
      initSheetDrag(overlay.querySelector('.pwa-modal'), closeInstallModal, overlay);
    }

    // Animate in
    requestAnimationFrame(function() {
      overlay.classList.add('open');
      overlay.querySelector('.pwa-modal').classList.add('open');
    });
  }

  function closeInstallModal() {
    var overlay = document.getElementById('pwa-install-modal');
    if (!overlay) return;
    var modal = overlay.querySelector('.pwa-modal');
    overlay.classList.remove('open');
    if (modal) modal.classList.remove('open');
    setTimeout(function() { overlay.remove(); }, 350);
  }

  // ── Auto-show banner ──────────────────────────────────────────────────────

  function showBanner() {
    if (document.getElementById('pwa-install-banner')) return;

    var tFn = window.t || function(k) { return k; };

    var banner = document.createElement('div');
    banner.id = 'pwa-install-banner';
    banner.className = 'pwa-banner';
    banner.innerHTML =
      '<div class="pwa-banner-inner">' +
        '<span class="iconify pwa-banner-icon" data-icon="ph:device-mobile-bold"></span>' +
        '<span class="pwa-banner-text">' + tFn('pwaBannerText') + '</span>' +
        '<button type="button" class="pwa-banner-btn" id="pwa-banner-install-btn">' + tFn('pwaBannerBtn') + '</button>' +
        '<button type="button" class="pwa-banner-dismiss" id="pwa-banner-dismiss-btn">' +
          '<span class="iconify" style="width:14px;height:14px" data-icon="ph:x-bold"></span>' +
        '</button>' +
      '</div>';

    document.body.appendChild(banner);

    requestAnimationFrame(function() {
      requestAnimationFrame(function() {
        banner.classList.add('visible');
      });
    });

    document.getElementById('pwa-banner-install-btn').addEventListener('click', function() {
      hideBanner();
      showInstallModal();
    });

    document.getElementById('pwa-banner-dismiss-btn').addEventListener('click', function() {
      dismissBanner();
    });
  }

  function hideBanner() {
    var banner = document.getElementById('pwa-install-banner');
    if (!banner) return;
    banner.classList.remove('visible');
    setTimeout(function() { banner.remove(); }, 350);
  }

  function dismissBanner() {
    localStorage.setItem(BANNER_DISMISSED_KEY, String(getVisitCount()));
    hideBanner();
  }

  // ── Settings button visibility ────────────────────────────────────────────

  function updateSettingsButton() {
    var btn = document.getElementById('pwa-install-settings-btn');
    if (!btn) return;
    btn.style.display = isStandalone() ? 'none' : '';
  }

  // ── Init ──────────────────────────────────────────────────────────────────

  function init() {
    var visitCount = incrementVisitCount();

    // In standalone mode — hide settings button, no banner
    if (isStandalone()) return;

    updateSettingsButton();

    // Auto-banner: only on mobile
    if (!isMobile()) return;

    // Show on 2nd visit, then every 10 (12, 22, 32...)
    var shouldShow = (visitCount === 2) || (visitCount > 2 && (visitCount - 2) % 10 === 0);
    if (!shouldShow) return;

    // Check if already dismissed at this "round"
    var dismissedAt = parseInt(localStorage.getItem(BANNER_DISMISSED_KEY) || '0', 10);
    if (dismissedAt >= visitCount) return;

    // Small delay so page finishes rendering
    setTimeout(showBanner, 1200);
  }

  // Expose for settings button
  window.showInstallModal = showInstallModal;
  window._pwaUpdateSettingsBtn = updateSettingsButton;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
