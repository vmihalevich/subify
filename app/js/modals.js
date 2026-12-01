const backdrop = document.getElementById("modal-backdrop");
const panel = document.getElementById("modal-panel");
const modalInner = panel ? panel.querySelector("div") : null;

// ── Theme-color dimming when modals are open ──────────────────────────────────
var _modalThemeDepth = 0;

function _getModalThemeColor() {
  var isDark = document.documentElement.classList.contains('dark');
  var isOpen = _modalThemeDepth > 0;
  // Dark theme: modal open → slightly LIGHTER (#1e293b) to lift the chrome
  // Light theme: modal open → dimmed (#9b9ea8) to match overlay
  if (isDark) return isOpen ? '#1e293b' : '#0f172a';
  return isOpen ? '#9b9ea8' : '#f8f9fb';
}

function _setModalThemeColor(opening) {
  _modalThemeDepth += opening ? 1 : -1;
  if (_modalThemeDepth < 0) _modalThemeDepth = 0;
  document.querySelectorAll('meta[name="theme-color"]').forEach(function(m) {
    m.setAttribute('content', _getModalThemeColor());
  });
}

// Called from applyTheme() to keep meta in sync when theme changes
function syncThemeColorMeta() {
  document.querySelectorAll('meta[name="theme-color"]').forEach(function(m) {
    m.setAttribute('content', _getModalThemeColor());
  });
}

function showModal() {
  backdrop.classList.remove("hidden");
  panel.classList.remove("hidden");

  _toggleScaleDown(true);
  _setModalThemeColor(true);

  // rAF or the transition won't fire
  requestAnimationFrame(function() {
    backdrop.classList.add("active");
    backdrop.classList.remove("opacity-0");
    if (modalInner) {
      modalInner.classList.add("active");
    }
  });
}

function hideModal() {
  if (typeof closeAllDropdowns === 'function') closeAllDropdowns();

  backdrop.classList.remove("active");
  backdrop.classList.add("opacity-0");

  _toggleScaleDown(false);
  _setModalThemeColor(false);

  if (modalInner) {
    modalInner.classList.remove("active");
  }

  setTimeout(function() {
    backdrop.classList.add("hidden");
    panel.classList.add("hidden");
  }, 380);
}

function openModal() {
  document.getElementById("sub-form").reset();
  document.getElementById("entry-id").value = "";
  document.getElementById("sub-currency").value = selectedCurrency;

  // Warm the icon library while the user fills the form, so the picker opens
  // instantly instead of showing a spinner on first use.
  if (typeof ensureIconLibrary === 'function') ensureIconLibrary();

  // Clear custom icon
  var ciEl = document.getElementById('selected-custom-icon');
  if (ciEl) ciEl.value = '';
  updateFavicon("");

  if (typeof initColorPicker === 'function') initColorPicker();
  pickColor(''); // default: rainbow auto tile → app assigns random color on save

  // Pre-fill default payment day if set
  const defaultDay = typeof loadDefaultPaymentDay === 'function' ? loadDefaultPaymentDay() : null;
  const pdInput = document.getElementById("payment-day");
  pdInput.value = defaultDay || "";
  if (pdInput._dayPicker) pdInput._dayPicker.setValue(defaultDay);

  if (typeof setDropdownValue === 'function') {
    setDropdownValue('sub-category-select', 'Other');
  } else {
    const catSel = document.getElementById("sub-category-select");
    if (catSel) catSel.value = 'Other';
  }

  document.getElementById("modal-title").innerText = t('addSubscription');
  document.getElementById("sub-form-submit").innerText = t('saveItem');

  showModal();
}

function closeModal() {
  hideModal();
}

function openModalWithPreset(presetIdx) {
  const preset = presets[presetIdx];
  if (!preset) return;

  document.getElementById("sub-form").reset();
  document.getElementById("entry-id").value = "";
  document.getElementById("sub-currency").value = selectedCurrency;
  document.getElementById("name").value = preset.name;
  // Preset prices are in USD — convert to user's selected currency
  var convertedPrice = convertToBase(preset.price, 'USD');
  var curr = currencies[selectedCurrency];
  var dec = curr && curr.rate > 100 ? 0 : 2;
  document.getElementById("price").value = parseFloat(convertedPrice.toFixed(dec));
  document.getElementById("cycle").value = preset.cycle;
  document.getElementById("url").value = preset.domain;

  // Pre-fill default payment day if set
  const defaultDay = typeof loadDefaultPaymentDay === 'function' ? loadDefaultPaymentDay() : null;
  const pdInput = document.getElementById("payment-day");
  pdInput.value = defaultDay || "";
  if (pdInput._dayPicker) pdInput._dayPicker.setValue(defaultDay);

  // Clear any previously selected custom icon
  var ciEl = document.getElementById('selected-custom-icon');
  if (ciEl) ciEl.value = '';
  updateFavicon(preset.domain);
  if (typeof initColorPicker === 'function') initColorPicker();
  pickColor(preset.color);
  if (typeof setDropdownValue === 'function') {
    setDropdownValue('sub-category-select', preset.category || 'Other');
  } else {
    const catSel = document.getElementById("sub-category-select");
    if (catSel) catSel.value = preset.category || 'Other';
  }

  document.getElementById("modal-title").innerText = t('addSubscription');
  document.getElementById("sub-form-submit").innerText = t('saveItem');

  showModal();
}


const settingsBackdrop = document.getElementById("settings-backdrop");
const settingsPanel = document.getElementById("settings-panel");
const settingsInner = settingsPanel ? settingsPanel.querySelector("div") : null;

const _scaleIds = [
  "empty-state", "empty-import-row", "upcoming-payments-section",
  "sub-list-container", "presets-section", "import-section",
  "export-container", "preview-toggles"
];

function _toggleScaleDown(add) {
  _scaleIds.forEach(function(id) {
    var el = document.getElementById(id);
    if (el) el.classList[add ? "add" : "remove"]("modal-scale-down");
  });
}

function openSettings() {
  settingsBackdrop.classList.remove("hidden");
  settingsPanel.classList.remove("hidden");

  // Sync default screen button state
  if (typeof _applyDefaultScreenBtnState === 'function' && typeof loadDefaultScreen === 'function') {
    _applyDefaultScreenBtnState(loadDefaultScreen());
  }

  _toggleScaleDown(true);
  _setModalThemeColor(true);

  requestAnimationFrame(function() {
    settingsBackdrop.classList.add("active");
    settingsBackdrop.classList.remove("opacity-0");
    if (settingsInner) {
      settingsInner.classList.add("active");
    }
  });
}

function closeSettings() {
  if (typeof closeAllDropdowns === 'function') closeAllDropdowns();

  settingsBackdrop.classList.remove("active");
  settingsBackdrop.classList.add("opacity-0");

  _toggleScaleDown(false);
  _setModalThemeColor(false);

  if (settingsInner) {
    settingsInner.classList.remove("active");
  }

  setTimeout(function() {
    settingsBackdrop.classList.add("hidden");
    settingsPanel.classList.add("hidden");
  }, 380);
}

let selectedCategory = null;

const presetsBackdrop = document.getElementById("presets-backdrop");
const presetsPanel = document.getElementById("presets-panel");
const presetsInner = presetsPanel ? presetsPanel.querySelector("div") : null;

var _presetsRenderedOnce = false;

function openPresetsBrowser() {
  _presetsModalReady = false;
  selectedCategory = null;
  document.getElementById("presets-search").value = "";

  renderCategoryFilters();

  // Only rebuild DOM on first open; reuse cached DOM on subsequent opens
  if (!_presetsRenderedOnce) {
    renderPresetsBrowserList();
    _presetsRenderedOnce = true;
  }

  // Scroll list back to top
  var listEl = document.getElementById("presets-browser-list");
  if (listEl) listEl.scrollTop = 0;

  if (presetsBackdrop) presetsBackdrop.classList.remove("hidden");
  if (presetsPanel) presetsPanel.classList.remove("hidden");

  _toggleScaleDown(true);
  _setModalThemeColor(true);

  // Double-rAF ensures the browser paints the initial (off-screen) state before transitioning
  requestAnimationFrame(function() {
    requestAnimationFrame(function() {
      if (presetsBackdrop) {
        presetsBackdrop.classList.add("active");
        presetsBackdrop.classList.remove("opacity-0");
      }
      if (presetsInner) {
        presetsInner.classList.add("active");
      }
    });
  });

  // Delay logo loading to let modal open animation finish first
  setTimeout(function() {
    _presetsModalReady = true;
    _initPresetsLazyLoad();
  }, 350);
}

function closePresetsBrowser() {
  _presetsModalReady = false;
  if (_presetsLazyObserver) { _presetsLazyObserver.disconnect(); _presetsLazyObserver = null; }

  if (presetsBackdrop) {
    presetsBackdrop.classList.remove("active");
    presetsBackdrop.classList.add("opacity-0");
  }

  _toggleScaleDown(false);
  _setModalThemeColor(false);

  if (presetsInner) {
    presetsInner.classList.remove("active");
  }

  setTimeout(function() {
    if (presetsBackdrop) presetsBackdrop.classList.add("hidden");
    if (presetsPanel) presetsPanel.classList.add("hidden");
  }, 380);
}

function _tCat(cat) {
  var key = 'cat_' + cat.replace(/\s+/g, '');
  var translated = t(key);
  return translated === key ? cat : translated;
}

function renderCategoryFilters() {
  const filtersEl = document.getElementById("category-filters");
  if (!filtersEl) return;
  if (!filtersEl._scrollInited) {
    filtersEl._scrollInited = true;
    if (typeof _initHorizontalScroll === 'function') _initHorizontalScroll(filtersEl);
  }

  const cats = getCategories();

  let html = '<button onclick="selectCategory(null)" class="category-btn ';
  html += selectedCategory ? 'bg-slate-100 text-slate-600 hover:bg-slate-200' : 'bg-slate-900 text-white';
  html += '">' + t('categoryAll') + '</button>';

  for (let i = 0; i < cats.length; i++) {
    const cat = cats[i];
    const isActive = (selectedCategory === cat);
    html += '<button onclick="selectCategory(\'' + cat + '\')" class="category-btn ';
    html += isActive ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200';
    html += '">' + (typeof categoryIconHtml === 'function' ? categoryIconHtml(cat, 'h-3 w-3') + ' ' : '') + _tCat(cat) + '</button>';
  }

  filtersEl.innerHTML = html;
}

function selectCategory(cat) {
  selectedCategory = cat;
  renderCategoryFilters();

  const searchInput = document.getElementById("presets-search");
  const query = searchInput ? searchInput.value : "";
  filterPresets(query);
}

function filterPresets(searchQuery) {
  const q = searchQuery.toLowerCase().trim();
  let results = presets;

  if (selectedCategory) {
    results = results.filter(function(p) {
      return p.category === selectedCategory;
    });
  }

  if (q.length > 0) {
    results = results.filter(function(p) {
      return p.name.toLowerCase().includes(q) ||
             p.category.toLowerCase().includes(q) ||
             p.domain.toLowerCase().includes(q);
    });
  }

  renderPresetsBrowserList(results);
}

var _presetsLazyObserver = null;
var _presetsModalReady = false;

function _initPresetsLazyLoad() {
  if (_presetsLazyObserver) { _presetsLazyObserver.disconnect(); _presetsLazyObserver = null; }
  var container = document.getElementById("presets-browser-list");
  if (!container) return;
  var imgs = container.querySelectorAll('img[data-lazy-src]');
  if (!imgs.length) return;

  // root stays null (the viewport) on purpose. Using the scroll container looked
  // tidier but broke outright: the observer is built while the sheet is still
  // hidden, so the container measures 0×0 and nothing ever intersects — every
  // logo that wasn't already cached stayed a letter. Against the viewport the
  // computation is correct no matter when the observer is created.
  var bufferPx = Math.round(window.innerHeight);

  function reveal(img) {
    var src = img.getAttribute('data-lazy-src');
    if (!src) return;
    img.src = src;
    img.removeAttribute('data-lazy-src');
  }

  _presetsLazyObserver = new IntersectionObserver(function(entries) {
    for (var i = 0; i < entries.length; i++) {
      if (entries[i].isIntersecting) {
        reveal(entries[i].target);
        _presetsLazyObserver.unobserve(entries[i].target);
      }
    }
  }, { rootMargin: bufferPx + 'px 0px ' + bufferPx + 'px 0px' });

  for (var i = 0; i < imgs.length; i++) _presetsLazyObserver.observe(imgs[i]);

  // Belt and braces: load whatever is already on screen without waiting for the
  // observer to fire. Re-rendering a filtered list rebuilds these nodes while the
  // sheet is mid-animation, and the first callback could arrive too late (or not
  // at all) — leaving visible tiles stuck on their letter.
  requestAnimationFrame(function() {
    for (var j = 0; j < imgs.length; j++) {
      var r = imgs[j].getBoundingClientRect();
      if (r.bottom > -bufferPx && r.top < window.innerHeight + bufferPx) reveal(imgs[j]);
    }
  });
}

function renderPresetsBrowserList(presetsToShow) {
  if (_presetsLazyObserver) { _presetsLazyObserver.disconnect(); _presetsLazyObserver = null; }
  var isFiltered = !!presetsToShow;
  if (!presetsToShow) presetsToShow = presets;
  // If filtering, mark cache stale so next open rebuilds full list
  if (isFiltered) _presetsRenderedOnce = false;

  const container = document.getElementById("presets-browser-list");
  if (!container) return;

  if (presetsToShow.length === 0) {
    container.innerHTML = '<div class="text-center text-slate-400 py-8">' + t('noSubscriptionsFound') + '</div>';
    return;
  }

  const byCategory = {};
  for (let i = 0; i < presetsToShow.length; i++) {
    const p = presetsToShow[i];
    if (!byCategory[p.category]) {
      byCategory[p.category] = [];
    }
    byCategory[p.category].push(p);
  }

  let html = "";
  const categoryNames = Object.keys(byCategory);

  for (let c = 0; c < categoryNames.length; c++) {
    const catName = categoryNames[c];
    const items = byCategory[catName];

    html += '<div class="mb-5">';
    html += '<h4 class="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2 flex items-center gap-1.5">' + (typeof categoryIconHtml === 'function' ? categoryIconHtml(catName) : '') + _tCat(catName) + '</h4>';
    html += '<div class="grid grid-cols-2 gap-2">';

    for (let i = 0; i < items.length; i++) {
      const p = items[i];
      const idx = presets.indexOf(p);
      html += '<button onclick="selectPresetFromBrowser(' + idx + ')" ';
      html += 'class="flex items-center gap-2 min-[360px]:gap-3 rounded-xl border border-slate-100 bg-white p-1.5 min-[360px]:p-2 min-[390px]:p-3 text-left shadow-sm transition-all hover:border-indigo-200 hover:shadow-md active:scale-[0.98]">';
      html += logoAvatarHtml(p.domain, p.name, 'h-10 w-10 rounded-lg', true);
      html += '<div class="min-w-0 flex-1">';
      html += '<div class="font-semibold text-slate-900 text-sm truncate">' + escapeHtml(p.name) + '</div>';
      var displayPrice = convertToBase(p.cycle === 'Yearly' ? p.price / 12 : p.price, 'USD');
      html += '<div class="text-xs text-slate-500">' + formatCurrency(displayPrice) + '/mo</div>';
      html += '</div></button>';
    }

    html += '</div></div>';
  }

  container.innerHTML = html;

  // Lazy-load logos: if modal just opened, wait 750ms; if filtering, load immediately
  if (_presetsModalReady) {
    _initPresetsLazyLoad();
  }
}

function selectPresetFromBrowser(idx) {
  if (typeof trackFeature === 'function') trackFeature('preset');
  closePresetsBrowser();
  // small delay so the close animation finishes before opening the form
  setTimeout(function() {
    openModalWithPreset(idx);
  }, 300);
}

document.addEventListener("DOMContentLoaded", function() {
  if (backdrop) backdrop.addEventListener("click", closeModal);
  if (panel) {
    panel.addEventListener("click", closeModal);
    if (modalInner) modalInner.addEventListener("click", function(e) { e.stopPropagation(); });
  }

  if (settingsBackdrop) settingsBackdrop.addEventListener("click", closeSettings);
  if (settingsPanel) {
    settingsPanel.addEventListener("click", closeSettings);
    if (settingsInner) settingsInner.addEventListener("click", function(e) { e.stopPropagation(); });
  }

  if (presetsBackdrop) presetsBackdrop.addEventListener("click", closePresetsBrowser);
  if (presetsPanel) {
    presetsPanel.addEventListener("click", closePresetsBrowser);
    if (presetsInner) presetsInner.addEventListener("click", function(e) { e.stopPropagation(); });
  }

  // Bank import modal removed - photo import is now used instead

  // ── Bottom-sheet drag-to-dismiss ──────────────────────────────────────────
  _initBottomSheetDrag('modal-panel', closeModal);
  _initBottomSheetDrag('settings-panel', closeSettings);
  _initBottomSheetDrag('presets-panel', closePresetsBrowser);
  _initBottomSheetDrag('import-methods-panel', function() { if (typeof closeImportMethods === 'function') closeImportMethods(); });
});

// Universal drag-to-dismiss for bottom-sheet modals (mobile only).
// contentEl — the sheet panel to drag
// closeFn — called after dismiss animation completes
// backdropEl — backdrop element to fade during drag
function initSheetDrag(contentEl, closeFn, backdropEl, options) {
  var _onProgress = options && options.onProgress;
  if (!contentEl) return;

  var startY = 0;
  var currentY = 0;
  var dragging = false;
  var sheetH = 0;
  var isParentBackdrop = backdropEl && backdropEl.contains(contentEl);
  var initialBlur = 0;
  var initialBgAlpha = 0.4;

  function isDragZone(target, touchY) {
    if (target.classList.contains('bottom-sheet-handle')) return true;
    var rect = contentEl.getBoundingClientRect();
    return touchY - rect.top < 60;
  }

  function readBackdropValues() {
    if (!backdropEl || !isParentBackdrop) return;
    var cs = getComputedStyle(backdropEl);
    // Parse blur from computed backdropFilter, e.g. "blur(4px)"
    var bf = cs.backdropFilter || cs.webkitBackdropFilter || '';
    var m = bf.match(/blur\(([0-9.]+)px\)/);
    initialBlur = m ? parseFloat(m[1]) : 8;
    // Parse alpha from computed background, e.g. "rgba(15, 23, 42, 0.4)"
    var bg = cs.background || cs.backgroundColor || '';
    var bm = bg.match(/rgba?\([^)]*,\s*([0-9.]+)\s*\)/);
    initialBgAlpha = bm ? parseFloat(bm[1]) : 0.4;
  }

  function fadeBackdrop(progress) {
    if (!backdropEl) return;
    var fade = Math.max(0, 1 - progress * 1.5);
    if (isParentBackdrop) {
      backdropEl.style.background = 'rgba(15, 23, 42, ' + (initialBgAlpha * fade).toFixed(3) + ')';
      backdropEl.style.backdropFilter = 'blur(' + (initialBlur * fade).toFixed(1) + 'px)';
      backdropEl.style.webkitBackdropFilter = 'blur(' + (initialBlur * fade).toFixed(1) + 'px)';
    } else {
      backdropEl.style.opacity = fade;
    }
  }

  function clearBackdropStyles() {
    if (!backdropEl) return;
    backdropEl.style.transition = '';
    if (isParentBackdrop) {
      backdropEl.style.background = '';
      backdropEl.style.backdropFilter = '';
      backdropEl.style.webkitBackdropFilter = '';
    } else {
      backdropEl.style.opacity = '';
    }
  }

  function lockBodyScroll() {
    document.body.style.overflow = 'hidden';
    document.body.style.touchAction = 'none';
  }

  function unlockBodyScroll() {
    document.body.style.overflow = '';
    document.body.style.touchAction = '';
  }

  function onTouchStart(e) {
    if (window.innerWidth >= 640) return;
    if (!isDragZone(e.target, e.touches[0].clientY)) return;

    startY = e.touches[0].clientY;
    currentY = startY;
    sheetH = contentEl.offsetHeight;
    dragging = true;
    readBackdropValues();
    lockBodyScroll();
    contentEl.style.transition = 'none';
    if (backdropEl) backdropEl.style.transition = 'none';
  }

  function onTouchMove(e) {
    if (!dragging) return;
    e.preventDefault();
    currentY = e.touches[0].clientY;
    var dy = currentY - startY;
    if (dy < 0) dy = 0;
    var progress = sheetH > 0 ? Math.min(dy / sheetH, 1) : 0;
    contentEl.style.transform = 'translateY(' + dy + 'px)';
    fadeBackdrop(progress);
    if (_onProgress) _onProgress(progress, true);
  }

  function onTouchEnd() {
    if (!dragging) return;
    dragging = false;
    unlockBodyScroll();

    var dy = currentY - startY;
    var threshold = sheetH > 0 ? sheetH * 0.3 : 120;

    if (dy > threshold) {
      // Dismiss: animate the rest of the way down
      contentEl.style.transition = 'transform 0.25s cubic-bezier(0.32, 0.72, 0, 1)';
      contentEl.style.transform = 'translateY(' + sheetH + 'px)';
      if (_onProgress) _onProgress(1, false);
      // Keep backdrop faded — don't restore it
      setTimeout(function() {
        if (isParentBackdrop) {
          // Dynamic modals (text-import, voice, PWA): backdrop is the parent overlay.
          // Hide the entire overlay so closeFn's own animation can't flash anything.
          // The overlay will be removed from DOM by closeFn, so no style restore needed.
          backdropEl.style.display = 'none';
          closeFn();
        } else {
          // Static modals (settings, presets, add/edit): separate backdrop element.
          // Hide content, call close, then restore for reuse.
          contentEl.style.display = 'none';
          clearBackdropStyles();
          closeFn();
          contentEl.style.display = '';
          contentEl.style.transition = '';
          contentEl.style.transform = '';
        }
      }, 250);
    } else {
      // Snap back
      contentEl.style.transition = '';
      contentEl.style.transform = '';
      clearBackdropStyles();
      if (_onProgress) _onProgress(0, false);
    }
  }

  // If the OS interrupts the gesture (system swipe, incoming call), touchend
  // never fires — restore scrolling and snap the sheet back so the page isn't
  // left permanently scroll-locked.
  function onTouchCancel() {
    if (!dragging) return;
    dragging = false;
    unlockBodyScroll();
    contentEl.style.transition = '';
    contentEl.style.transform = '';
    clearBackdropStyles();
    if (_onProgress) _onProgress(0, false);
  }

  contentEl.addEventListener('touchstart', onTouchStart, { passive: true });
  contentEl.addEventListener('touchmove', onTouchMove, { passive: false });
  contentEl.addEventListener('touchend', onTouchEnd, { passive: true });
  contentEl.addEventListener('touchcancel', onTouchCancel, { passive: true });
}

function _initBottomSheetDrag(panelId, closeFn) {
  var panel = document.getElementById(panelId);
  if (!panel) return;
  var content = panel.querySelector('.modal-content');
  if (!content) return;
  var backdropEl = panel.previousElementSibling;
  if (backdropEl && !backdropEl.classList.contains('modal-backdrop')) backdropEl = null;
  initSheetDrag(content, closeFn, backdropEl);
}
