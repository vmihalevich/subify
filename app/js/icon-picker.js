// ── Icon Picker ───────────────────────────────────────────────────────────────
// Library of personal expense icons with multilingual search aliases.
// Icons use Phosphor (ph:) set which is already loaded in the app.

// The icon library (60 entries with aliases in 13 languages, ~35 KB) lives in
// app/data/icons.json and is fetched the first time the picker opens. It used to
// sit inline in this file and load on every visit, though it is only ever needed
// once the user goes looking for an icon.
var ICON_LIBRARY = null;
var _iconLibraryPromise = null;

function ensureIconLibrary() {
  if (ICON_LIBRARY) return Promise.resolve(ICON_LIBRARY);
  if (!_iconLibraryPromise) {
    _iconLibraryPromise = fetch('/app/data/icons.json')
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (data) {
        ICON_LIBRARY = Array.isArray(data) ? data : [];
        return ICON_LIBRARY;
      })
      .catch(function (err) {
        console.warn('[IconPicker] Could not load icon library:', err.message);
        _iconLibraryPromise = null;  // let the next open retry
        ICON_LIBRARY = [];
        return ICON_LIBRARY;
      });
  }
  return _iconLibraryPromise;
}

// Group labels (for the icon picker UI header)
const ICON_GROUPS = {
  home:      { en: 'Home & Living',  ru: 'Дом и быт',       icon: 'ph:house-bold' },
  transport: { en: 'Transport',      ru: 'Транспорт',        icon: 'ph:car-bold' },
  health:    { en: 'Health & Beauty',ru: 'Здоровье',         icon: 'ph:heartbeat-bold' },
  finance:   { en: 'Finance',        ru: 'Финансы',          icon: 'ph:credit-card-bold' },
  food:      { en: 'Food & Shopping',ru: 'Еда и покупки',    icon: 'ph:fork-knife-bold' },
  entertain: { en: 'Entertainment',  ru: 'Развлечения',      icon: 'ph:television-bold' },
  education: { en: 'Education',      ru: 'Образование',      icon: 'ph:book-open-bold' },
  tech:      { en: 'Technology',     ru: 'Технологии',       icon: 'ph:laptop-bold' },
  other:     { en: 'Other',          ru: 'Разное',           icon: 'ph:star-bold' },
};

// ── Icon Picker Modal ─────────────────────────────────────────────────────────

var _iconPickerCallback = null;
var _iconPickerOpen = false;

function openIconPicker(onSelectCallback) {
  _iconPickerCallback = onSelectCallback || null;

  var modal = document.getElementById('icon-picker-modal');
  if (!modal) { _buildIconPickerModal(); modal = document.getElementById('icon-picker-modal'); }

  // Clear search, reset view
  var search = document.getElementById('icon-picker-search');
  if (search) { search.value = ''; }
  _renderIconPickerColors();
  _renderIconGrid('');                                  // draws a spinner if the library isn't in yet
  ensureIconLibrary().then(function () {
    if (_iconPickerOpen || document.getElementById('icon-picker-grid')) _renderIconGrid(search ? search.value : '');
  });

  // Show
  var backdrop = document.getElementById('icon-picker-backdrop');
  var panel    = document.getElementById('icon-picker-panel');
  if (!backdrop || !panel) return;

  backdrop.classList.remove('hidden');
  panel.classList.remove('hidden');
  requestAnimationFrame(function() {
    requestAnimationFrame(function() {
      backdrop.style.opacity = '1';
      panel.querySelector('.modal-content').classList.add('active');
      setTimeout(function() {
        if (search) search.focus();
      }, 300);
    });
  });

  _iconPickerOpen = true;
  document.body.style.overflow = 'hidden';
  document.body.classList.add('icon-picker-open');

  // Init drag-to-dismiss (only once)
  var content = panel.querySelector('.modal-content');
  if (content && !content._sheetDragInited && typeof initSheetDrag === 'function') {
    initSheetDrag(content, closeIconPicker, backdrop, {
      onProgress: function(progress, dragging) {
        var mc = document.querySelector('#modal-panel .modal-content');
        if (!mc) return;
        if (dragging) {
          mc.style.transition = 'none';
          var p = Math.min(Math.max(progress, 0), 1);
          mc.style.filter = 'blur(' + (2 * (1 - p)).toFixed(2) + 'px)';
          mc.style.transform = 'translateY(' + (-5 * (1 - p)).toFixed(2) + 'px) scale(' + (0.95 + 0.05 * p).toFixed(4) + ')';
        } else if (progress <= 0) {
          // Snap back: remove inline overrides, CSS class takes over
          mc.style.removeProperty('transition');
          mc.style.removeProperty('filter');
          mc.style.removeProperty('transform');
        } else {
          // Dismiss: immediately animate parent modal back to resting state
          mc.style.transition = 'transform 0.25s cubic-bezier(0.32,0.72,0,1), filter 0.2s ease';
          mc.style.filter = 'blur(0px)';
          mc.style.transform = 'translateY(0) scale(1)';
        }
      }
    });
    content._sheetDragInited = true;
  }
}

function closeIconPicker() {
  var backdrop = document.getElementById('icon-picker-backdrop');
  var panel    = document.getElementById('icon-picker-panel');
  if (!backdrop || !panel) return;

  backdrop.style.opacity = '0';
  panel.querySelector('.modal-content').classList.remove('active');
  setTimeout(function() {
    backdrop.classList.add('hidden');
    panel.classList.add('hidden');
  }, 220);

  _iconPickerOpen = false;
  document.body.style.overflow = '';
  document.body.classList.remove('icon-picker-open');
  // Clean up any inline drag-progress styles on modal-panel after transition
  setTimeout(function() {
    var mc = document.querySelector('#modal-panel .modal-content');
    if (mc) {
      mc.style.removeProperty('transition');
      mc.style.removeProperty('filter');
      mc.style.removeProperty('transform');
    }
  }, 350);
}

function _buildIconPickerModal() {
  var backdrop = document.createElement('div');
  backdrop.id = 'icon-picker-backdrop';
  backdrop.className = 'fixed inset-0 hidden bg-slate-900/40';
  backdrop.style.zIndex = '60';
  backdrop.style.opacity = '0';
  backdrop.style.transition = 'opacity 0.2s';
  backdrop.onclick = function(e) { if (e.target === backdrop) closeIconPicker(); };

  var panel = document.createElement('div');
  panel.id = 'icon-picker-panel';
  panel.className = 'pointer-events-none fixed inset-0 flex hidden items-end justify-center sm:items-center sm:p-4';
  panel.style.zIndex = '60';
  panel.innerHTML = `
    <div class="modal-content pointer-events-auto flex w-full flex-col overflow-hidden rounded-t-3xl shadow-2xl sm:max-w-lg sm:rounded-3xl" style="max-height:calc(85dvh - 10px)">
      <!-- Header -->
      <div class="icon-picker-header flex shrink-0 flex-col border-b px-5 pb-3 backdrop-blur">
        <div class="bottom-sheet-handle" aria-hidden="true"></div>
        <div class="flex items-center justify-between pt-0 sm:pt-3">
          <h3 class="text-lg font-bold text-slate-900 dark:text-white" data-i18n="chooseIcon">Choose Icon</h3>
          <button onclick="closeIconPicker()" class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-400 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-400">
            <span class="iconify h-4 w-4" data-icon="ph:x-bold"></span>
          </button>
        </div>
      </div>
      <!-- Icon grid -->
      <div id="icon-picker-grid" class="overflow-y-auto p-4 flex-1 min-h-0"></div>
      <!-- Bottom: search + clear -->
      <div class="icon-picker-bottom shrink-0 border-t px-4 pt-3 pb-1">
        <div class="relative mb-1.5">
          <span class="iconify absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" data-icon="ph:magnifying-glass"></span>
          <input id="icon-picker-search" type="text" placeholder="Search icons…"
            oninput="window._renderIconGrid(this.value)"
            class="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-9 text-sm font-medium placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100" />
          <button type="button" class="input-clear-btn" style="top:50%;right:0.75rem;transform:translateY(-50%)" onclick="var inp=document.getElementById('icon-picker-search');inp.value='';window._renderIconGrid('');this.parentElement.classList.remove('show-clear');inp.focus();" aria-label="Clear"><svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><line x1="1" y1="1" x2="9" y2="9"/><line x1="9" y1="1" x2="1" y2="9"/></svg></button>
        </div>
        <div id="icon-picker-colors" class="flex justify-center max-[439px]:justify-start gap-1.5 overflow-x-auto py-2 px-4 -mx-[1rem]" style="scrollbar-width:none;-ms-overflow-style:none;"></div>
      </div>
    </div>`;

  document.body.appendChild(backdrop);
  document.body.appendChild(panel);

  // Initial render
  _renderIconGrid('');
  _renderIconPickerColors();

  // Attach clear-button events to search input
  var searchEl = document.getElementById('icon-picker-search');
  if (searchEl && typeof _attachClearEvents === 'function') _attachClearEvents(searchEl);

  // Mouse wheel → horizontal scroll on color palette
  var colorRow = document.getElementById('icon-picker-colors');
  if (colorRow) {
    colorRow.addEventListener('wheel', function(e) {
      if (e.deltaY !== 0) {
        e.preventDefault();
        colorRow.scrollLeft += e.deltaY;
      }
    }, { passive: false });
  }
}

function _renderIconPickerColors() {
  var row = document.getElementById('icon-picker-colors');
  if (!row || typeof colors === 'undefined') return;

  var isDark = document.documentElement.classList.contains('dark');
  var selColorEl = document.getElementById('selected-color');
  var currentColor = selColorEl ? selColorEl.value : '';

  var html = '';
  colors.forEach(function(c) {
    var isSelected = c.id === currentColor;
    var swatch = isDark ? (c.darkAccent || c.accent) : c.accent;
    var ring = isSelected ? 'outline:2.5px solid ' + swatch + ';outline-offset:2px;' : '';
    html += '<button type="button" onclick="window._iconPickerPickColor(\'' + c.id + '\')" ' +
      'style="flex-shrink:0;width:28px;height:28px;border-radius:50%;background:' + swatch + ';' + ring + 'border:none;cursor:pointer;transition:outline 0.15s,transform 0.15s;" ' +
      'title="' + c.id + '"' +
      (isSelected ? ' data-selected="1"' : '') + '>' +
      '</button>';
  });
  row.innerHTML = html;
}

window._iconPickerPickColor = function(colorId) {
  // Update main modal's color picker
  var selColorEl = document.getElementById('selected-color');
  if (selColorEl) {
    selColorEl.value = colorId;
    // Trigger pickColor in main modal to update preview
    if (typeof pickColor === 'function') pickColor(colorId);
  }
  // Re-render icon grid with new color and update swatch selection
  _renderIconPickerColors();
  window._renderIconGrid(document.getElementById('icon-picker-search') ? document.getElementById('icon-picker-search').value : '');
};

// What the form currently holds — '' means the icon is resolved automatically.
function _currentCustomIcon() {
  var el = document.getElementById('selected-custom-icon');
  return el ? (el.value || '') : '';
}

function _tIcon(key, fallback) {
  return typeof t === 'function' ? (t(key) !== key ? t(key) : fallback) : fallback;
}

// What the form knows about the subscription being edited — the Default tiles
// render actual previews, so they need the live URL and name.
function _pickerContext() {
  var urlEl  = document.getElementById('url');
  var nameEl = document.getElementById('name');
  return {
    domain: typeof normalizeDomain === 'function' ? normalizeDomain(urlEl ? urlEl.value : '') : '',
    name:   nameEl ? nameEl.value : '',
  };
}

function _tileWrap(selected, dark, onclick, title, inner, label, labelSelected) {
  var ring = selected
    ? (dark ? 'outline:2px solid #818cf8;outline-offset:2px;' : 'outline:2px solid #6366f1;outline-offset:2px;')
    : '';
  return '<button type="button" onclick="' + onclick + '" ' +
    'class="icon-tile flex flex-col items-center gap-1.5 rounded-xl p-1 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800" ' +
    'style="' + ring + '" title="' + escapeHtml(title) + '">' +
    inner +
    '<span class="w-full truncate text-center text-[10px] font-medium leading-tight ' +
    (selected || labelSelected ? 'text-indigo-500' : 'text-slate-500 dark:text-slate-400') + '">' +
    escapeHtml(label) + '</span>' +
    '</button>';
}

// Pinned "Auto" card — always first, selected while nothing custom is set.
// It previews the icon that would actually be used rather than a generic wand.
function _autoTileHtml(dark) {
  var selected = !_currentCustomIcon();
  var ctx = _pickerContext();
  var inner;

  if (ctx.domain && typeof logoAvatarHtml === 'function') {
    inner = logoAvatarHtml(ctx.domain, ctx.name, 'h-10 w-10 rounded-xl');
  } else {
    inner = '<div class="flex h-10 w-10 items-center justify-center rounded-xl border border-dashed ' +
      (dark ? 'border-slate-600 bg-slate-800' : 'border-slate-300 bg-slate-50') + '">' +
      '<span class="iconify h-5 w-5" style="color:' + (selected ? '#6366f1' : (dark ? 'rgba(255,255,255,0.55)' : 'rgba(0,0,0,0.4)')) + '" data-icon="ph:magic-wand-bold"></span>' +
      '</div>';
  }

  return _tileWrap(selected, dark, 'window._iconPickerSelectIcon(null)',
    _tIcon('iconAutoHint', 'Site icon, or initials as a fallback'),
    inner, _tIcon('iconAuto', 'Auto'), selected);
}

// The remaining Default variants: app icon, favicon, both in grayscale, and the
// three letter styles. Each tile is a live preview of that exact choice.
function _autoVariantTiles(dark) {
  var ctx = _pickerContext();
  var current = _currentCustomIcon();
  if (typeof logoAvatarHtml !== 'function') return '';

  var variants = [];
  if (ctx.domain) {
    variants.push(
      { mode: 'auto:app',          label: _tIcon('iconAppIcon', 'App icon'),  opts: {} },
      { mode: 'auto:favicon',      label: _tIcon('iconFavicon', 'Favicon'),   opts: { kind: 'favicon' } },
      { mode: 'auto:app-mono',     label: _tIcon('iconAppMono', 'App · B&W'), opts: { mono: true } },
      { mode: 'auto:favicon-mono', label: _tIcon('iconFaviconMono', 'Favicon · B&W'), opts: { kind: 'favicon', mono: true } }
    );
  }
  // Letter styles are always available; the domain one only when there is a domain
  if (ctx.domain) {
    variants.push({ mode: 'auto:letter-domain', label: _tIcon('iconLetterDomain', 'Domain letter'), opts: { lettersOnly: true } });
  }
  variants.push(
    { mode: 'auto:letter-name', label: _tIcon('iconLetterName', 'Name letter'), opts: { lettersOnly: true } },
    { mode: 'auto:initials',    label: _tIcon('iconInitials', 'Initials'),      opts: { lettersOnly: true } }
  );

  return variants.map(function (v) {
    var letter = typeof avatarTextFor === 'function' ? avatarTextFor(v.mode, ctx.domain, ctx.name) : '';
    var opts = Object.assign({}, v.opts, { letter: letter });
    var inner = logoAvatarHtml(ctx.domain, ctx.name, 'h-10 w-10 rounded-xl', false, opts);
    return _tileWrap(current === v.mode, dark,
      "window._iconPickerSelectIcon('" + v.mode + "')", v.label, inner, v.label, false);
  }).join('');
}

window._renderIconGrid = function(query) {
  var grid = document.getElementById('icon-picker-grid');
  if (!grid) return;

  // Library still in flight — show the Auto card (which needs no data) plus a
  // spinner, so the sheet is never blank on a slow connection.
  if (!ICON_LIBRARY) {
    var dark0 = document.documentElement.classList.contains('dark');
    grid.innerHTML =
      '<div class="mb-6"><div class="grid grid-cols-4 sm:grid-cols-8 gap-y-2 sm:gap-y-0">' + _autoTileHtml(dark0) + '</div></div>' +
      '<p class="py-6 text-center text-slate-400"><span class="iconify tips-loading-icon" data-icon="ph:spinner-gap-bold"></span></p>';
    if (window.Iconify) Iconify.scan(grid);
    return;
  }

  var lang = (typeof window.currentLang === 'string' ? window.currentLang : null) ||
             (typeof localStorage !== 'undefined' ? localStorage.getItem('SUBIFY:language') : null) || 'en';
  var q = (query || '').toLowerCase().trim();
  var dark = document.documentElement.classList.contains('dark');

  var matches = q ? ICON_LIBRARY.filter(function(icon) {
    var aliases = icon.aliases[lang] || icon.aliases['en'] || [];
    var en = icon.aliases['en'] || [];
    var all = aliases.concat(en).concat([icon.id]);
    return all.some(function(a) { return a.toLowerCase().indexOf(q) !== -1; });
  }) : null; // null = show all grouped

  if (matches && matches.length === 0) {
    grid.innerHTML = '<p class="py-8 text-center text-sm text-slate-400">No icons found</p>';
    return;
  }

  var html = '';

  if (matches) {
    // Flat grid of search results
    html += '<div class="grid grid-cols-5 gap-0">';
    matches.forEach(function(icon) {
      html += _iconTileHtml(icon, dark);
    });
    html += '</div>';
  } else {
    // "Auto" sits above the groups so returning to it never needs a search
    html += '<div class="mb-6">';
    html += '<div class="mb-2 flex items-center gap-1.5">';
    html += '<span class="iconify h-3.5 w-3.5 text-slate-400" data-icon="ph:sparkle-bold"></span>';
    html += '<span class="text-xs font-bold uppercase tracking-wider text-slate-400">' + escapeHtml(_tIcon('iconDefault', 'Default')) + '</span>';
    html += '</div>';
    html += '<div class="grid grid-cols-4 sm:grid-cols-8 gap-y-2 sm:gap-y-0">' +
            _autoTileHtml(dark) + _autoVariantTiles(dark) + '</div>';
    html += '</div>';

    // Grouped by category
    var groupKeys = Object.keys(ICON_GROUPS);
    groupKeys.forEach(function(gk) {
      var groupIcons = ICON_LIBRARY.filter(function(ic) { return ic.group === gk; });
      if (!groupIcons.length) return;
      var groupInfo = ICON_GROUPS[gk];
      var groupLabel = groupInfo[lang] || groupInfo['en'];
      html += '<div class="mb-6">';
      html += '<div class="mb-2 flex items-center gap-1.5">';
      html += '<span class="iconify h-3.5 w-3.5 text-slate-400" data-icon="' + groupInfo.icon + '"></span>';
      html += '<span class="text-xs font-bold uppercase tracking-wider text-slate-400">' + groupLabel + '</span>';
      html += '</div>';
      html += '<div class="grid grid-cols-4 sm:grid-cols-8 gap-y-2 sm:gap-y-0">';
      groupIcons.forEach(function(icon) {
        html += _iconTileHtml(icon, dark);
      });
      html += '</div></div>';
    });
  }

  grid.innerHTML = html;
  if (window.Iconify) Iconify.scan(grid);
};

function _iconTileHtml(icon, dark) {
  var lang = (typeof localStorage !== 'undefined' ? localStorage.getItem('SUBIFY:language') : null) || 'en';
  var aliases = icon.aliases[lang] || icon.aliases['en'] || [];
  var label = aliases[0] || icon.id.replace('ph:', '').replace('-bold', '');
  // Capitalize
  label = label.charAt(0).toUpperCase() + label.slice(1);

  // Use the currently selected subscription color from the form
  var bg1, bg2;
  if (typeof getColor === 'function') {
    var selColorEl = document.getElementById('selected-color');
    var colorKey = selColorEl ? selColorEl.value : '';
    var color = getColor(colorKey || 'indigo');
    bg1 = dark ? (color.darkBg || color.bg) : color.bg;
    bg2 = dark ? (color.darkAccent || color.accent) : color.accent;
  } else {
    bg1 = dark ? '#312e81' : '#eef2ff';
    bg2 = dark ? '#6366f1' : '#818cf8';
  }
  var grad = 'linear-gradient(135deg,' + bg2 + ',' + bg1 + ')';
  var iconColor = dark ? 'rgba(255,255,255,0.9)' : 'rgba(0,0,0,0.55)';

  var iconId = icon.id.replace(/'/g, "\\'");
  var selected = _currentCustomIcon() === icon.id;
  var ring = selected ? 'outline:2px solid ' + (dark ? '#818cf8' : '#6366f1') + ';outline-offset:2px;' : '';
  return '<button type="button" onclick="window._iconPickerSelectIcon(\'' + iconId + '\')" ' +
    'class="icon-tile flex flex-col items-center gap-1.5 rounded-xl p-1 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800" ' +
    'style="' + ring + '" ' +
    'title="' + escapeHtml(label) + (selected ? ' — ' + escapeHtml(_tIcon('iconDeselectHint', 'click again for Auto')) : '') + '">' +
    '<div class="flex h-10 w-10 items-center justify-center rounded-xl" style="background:' + grad + '">' +
    '<span class="iconify h-5 w-5" style="color:' + iconColor + '" data-icon="' + icon.id + '"></span>' +
    '</div>' +
    '<span class="w-full truncate text-center text-[10px] font-medium leading-tight ' +
    (selected ? 'text-indigo-500' : 'text-slate-500 dark:text-slate-400') + '">' + escapeHtml(label) + '</span>' +
    '</button>';
}

// null → back to Auto. Clicking the already-selected icon toggles it off, which
// is the same thing — no need to hunt for the Auto card.
window._iconPickerSelectIcon = function(iconId) {
  var next = (iconId && iconId !== _currentCustomIcon()) ? iconId : null;
  closeIconPicker();
  if (typeof _iconPickerCallback === 'function') {
    _iconPickerCallback(next);
  }
};
