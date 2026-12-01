// Photo import with AI analysis

function getApiBase() {
  var h = window.location.hostname;
  if (h === 'localhost' || h === '127.0.0.1') return window.location.origin;
  return '';
}

function getBrowserFingerprint() {
  // Simple browser fingerprint based on available info
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  ctx.textBaseline = 'top';
  ctx.font = '14px Arial';
  ctx.fillText('fingerprint', 0, 0);
  const canvasData = canvas.toDataURL();

  const fingerprint = [
    navigator.userAgent,
    navigator.language,
    screen.width + 'x' + screen.height,
    new Date().getTimezoneOffset(),
    canvasData.slice(-50)
  ].join('|');

  return btoa(unescape(encodeURIComponent(fingerprint))).slice(0, 32);
}

async function analyzePhoto(imageData) {
  const apiBase = getApiBase();
  const fingerprint = getBrowserFingerprint();

  try {
    const response = await fetch(apiBase + '/api/analyze-photo', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        image: imageData,
        fingerprint: fingerprint,
        currency: (typeof selectedCurrency !== 'undefined' ? selectedCurrency : null)
      })
    });

    let data;
    try { data = await response.json(); } catch (e) { data = {}; }

    if (!response.ok) {
      const tFn = window.t || function(k) { return k; };
      const code = data.error || '';
      if (code === 'rate_limited' || code === 'Rate limit exceeded') {
        throw new Error(tFn('rateLimitExceeded', { limit: data.limit || 5, hours: data.resetIn || '?' }));
      }
      throw new Error(typeof aiErrorMessage === 'function' ? aiErrorMessage(code, data) : (code || tFn('analysisError')));
    }

    return data;

  } catch (error) {
    console.error('Photo analysis error:', error);
    throw error;
  }
}

// Initialize drag & drop for photo import
document.addEventListener('DOMContentLoaded', function() {
  const dropzone = document.getElementById('photo-import-dropzone');
  const input = document.getElementById('photo-import-input');

  if (!dropzone || !input) return;

  // Handle file input change
  input.addEventListener('change', function(e) {
    const file = e.target.files && e.target.files[0];
    if (file) {
      handlePhotoFile(file);
    }
  });

  // On <label> elements, a drop event can still trigger the browser's file picker.
  // Track drag state and suppress the label click immediately after a drop.
  let _dropHandled = false;
  dropzone.addEventListener('click', function(e) {
    if (_dropHandled) {
      e.preventDefault();
      _dropHandled = false;
    }
  }, true); // capture phase so it runs before the label's default

  // Ctrl+V paste from clipboard — only on step 1, no modal open, no text field focused
  document.addEventListener('paste', function(e) {
    // Must be on step 1
    if (typeof step !== 'undefined' && step !== 1) return;

    // Settings panel must be closed
    var settingsBackdrop = document.getElementById('settings-backdrop');
    if (settingsBackdrop && !settingsBackdrop.classList.contains('hidden')) return;

    // Add/edit modal must be closed
    var modalBackdrop = document.getElementById('modal-backdrop');
    if (modalBackdrop && !modalBackdrop.classList.contains('hidden')) return;

    // Focus must not be in a text field
    var active = document.activeElement;
    if (active) {
      var tag = active.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (active.isContentEditable) return;
    }

    // Look for an image in clipboard items
    var items = e.clipboardData && e.clipboardData.items;
    if (!items) return;
    for (var i = 0; i < items.length; i++) {
      if (items[i].type.startsWith('image/')) {
        var file = items[i].getAsFile();
        if (file) {
          e.preventDefault();
          handlePhotoFile(file);
          return;
        }
      }
    }
  });

  // Drag & drop handlers for photo dropzone
  dropzone.addEventListener('dragover', function(e) {
    e.preventDefault();
    e.stopPropagation();
    dropzone.classList.add('drag-over');
  });

  dropzone.addEventListener('dragleave', function(e) {
    e.preventDefault();
    e.stopPropagation();
    dropzone.classList.remove('drag-over');
  });

  dropzone.addEventListener('drop', function(e) {
    e.preventDefault();
    e.stopPropagation();
    _dropHandled = true; // suppress the label click that follows a drop
    dropzone.classList.remove('drag-over');
    const files = e.dataTransfer.files;
    if (files && files[0]) handlePhotoFile(files[0]);
  });

  // Empty state drag & drop (desktop)
  var emptyState = document.getElementById('empty-state');
  if (emptyState) {
    emptyState.addEventListener('dragover', function(e) {
      e.preventDefault();
      e.stopPropagation();
      emptyState.classList.add('drag-over');
    });
    emptyState.addEventListener('dragleave', function(e) {
      e.preventDefault();
      e.stopPropagation();
      emptyState.classList.remove('drag-over');
    });
    emptyState.addEventListener('drop', function(e) {
      e.preventDefault();
      e.stopPropagation();
      emptyState.classList.remove('drag-over');
      var files = e.dataTransfer.files;
      if (!files || !files[0]) return;
      var file = files[0];
      if (file.name.endsWith('.json') || file.type === 'application/json') {
        if (typeof importSubsOnly === 'function') importSubsOnly({ target: { files: [file] } });
      } else if (file.type.startsWith('image/')) {
        handlePhotoFile(file);
      } else {
        if (typeof showToast === 'function') showToast('Please drop an image or .json file', true);
      }
    });
  }

  // Drag & drop for JSON backup
  var backupDropzone = document.getElementById('backup-import-dropzone');
  if (backupDropzone) {
    let _backupDropHandled = false;
    backupDropzone.addEventListener('click', function(e) {
      if (_backupDropHandled) {
        e.preventDefault();
        _backupDropHandled = false;
      }
    }, true);

    backupDropzone.addEventListener('dragover', function(e) {
      e.preventDefault();
      e.stopPropagation();
      backupDropzone.classList.add('drag-over');
    });
    backupDropzone.addEventListener('dragleave', function(e) {
      e.preventDefault();
      e.stopPropagation();
      backupDropzone.classList.remove('drag-over');
    });
    backupDropzone.addEventListener('drop', function(e) {
      e.preventDefault();
      e.stopPropagation();
      _backupDropHandled = true;
      backupDropzone.classList.remove('drag-over');
      var files = e.dataTransfer.files;
      if (files && files[0]) {
        var file = files[0];
        if (file.name.endsWith('.json') || file.type === 'application/json') {
          if (typeof importSubsOnly === 'function') {
            importSubsOnly({ target: { files: [file] } });
          }
        } else {
          if (typeof showToast === 'function') showToast('Please drop a .json backup file', true);
        }
      }
    });
  }
});

function _setIconBtnLoading(el, loading) {
  if (!el) return;
  var icon = el.querySelector('.iconify');
  if (!icon) return;
  if (loading) {
    el._origIcon = icon.getAttribute('data-icon');
    icon.setAttribute('data-icon', 'ph:spinner');
    icon.style.animation = 'spin 0.7s linear infinite';
    el.style.pointerEvents = 'none';
    el.style.opacity = '0.7';
  } else {
    if (el._origIcon) icon.setAttribute('data-icon', el._origIcon);
    icon.style.animation = '';
    el.style.pointerEvents = '';
    el.style.opacity = '';
  }
}

// Resize large images before sending to AI to reduce payload and token cost.
// Returns a data-URL: the original small jpg/png, otherwise a JPEG 85% re-encode.
function _optimizeImage(file, maxSize) {
  if (maxSize === undefined) maxSize = 1800;
  return new Promise(function(resolve) {
    var img = new Image();
    img.onload = function() {
      URL.revokeObjectURL(img.src);
      var w = img.width, h = img.height;
      // Already small and in a format the vision model reads (jpg/png) — send as is
      if (w <= maxSize && h <= maxSize && /^image\/(jpeg|png)$/.test(file.type) && file.size < 4 * 1024 * 1024) {
        var reader = new FileReader();
        reader.onload = function(e) { resolve(e.target.result); };
        reader.readAsDataURL(file);
        return;
      }
      var scale = Math.min(1, maxSize / Math.max(w, h));
      var canvas = document.createElement('canvas');
      canvas.width  = Math.round(w * scale);
      canvas.height = Math.round(h * scale);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = function() {
      // If Image fails to load, fall back to original file
      URL.revokeObjectURL(img.src);
      var reader = new FileReader();
      reader.onload = function(e) { resolve(e.target.result); };
      reader.readAsDataURL(file);
    };
    img.src = URL.createObjectURL(file);
  });
}

async function handlePhotoFile(file, sourceEl) {
  if (!file.type.startsWith('image/')) {
    if (typeof showToast === 'function') showToast('Please select an image file', true);
    return;
  }

  // Show loading state on source button (mobile icon btn) if provided
  _setIconBtnLoading(sourceEl, true);

  // Show loading state on the main dropzone card
  const dropzone = document.getElementById('photo-import-dropzone');
  const originalContent = dropzone ? dropzone.innerHTML : null;
  if (dropzone) {
    dropzone.innerHTML = '<div class="flex items-center justify-center gap-2 w-full"><span class="iconify h-5 w-5 animate-spin" data-icon="ph:spinner"></span><span class="text-sm font-semibold text-slate-600">' + t('analyzing') + '</span></div>';
    dropzone.classList.add('pointer-events-none');
  }

  try {
    const imageData = await _optimizeImage(file);

    try {
      const result = await analyzePhoto(imageData);
      if (typeof trackFeature === 'function') trackFeature('photo');

      if (result.subscriptions && result.subscriptions.length > 0) {
        showPhotoImportResults(result.subscriptions, result.remaining);
      } else {
        if (typeof showToast === 'function') showToast(t('noSubscriptionsDetected'), true);
      }

    } catch (error) {
      if (typeof trackFeature === 'function') trackFeature('photo', false);
      if (typeof showToast === 'function') showToast(error.message || t('analysisError'), true);
    } finally {
      _setIconBtnLoading(sourceEl, false);
      if (dropzone && originalContent !== null) {
        dropzone.innerHTML = originalContent;
        dropzone.classList.remove('pointer-events-none');
      }
    }

  } catch (error) {
    if (typeof showToast === 'function') showToast(t('fileReadError'), true);
    _setIconBtnLoading(sourceEl, false);
    if (dropzone && originalContent !== null) {
      dropzone.innerHTML = originalContent;
      dropzone.classList.remove('pointer-events-none');
    }
  }
}

function _escAttr(s) {
  return String(s).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;');
}

function _updatePriceWidth(input) {
  var val = input.value.trim();
  if (!val) {
    input.style.width = '';
    input.classList.add('pi-price-empty');
  } else {
    input.style.width = Math.max(val.length * 7, 7) + 'px';
    input.classList.remove('pi-price-empty');
  }
}
window._updatePriceWidth = _updatePriceWidth;

function _formatFoundTitle(count, tFn) {
  var lang = typeof currentLang !== 'undefined' ? currentLang : 'en';
  if (lang === 'ru') {
    var n = Math.abs(count) % 100, n1 = n % 10, word;
    if (n > 10 && n < 20)       word = 'подписок';
    else if (n1 === 1)           word = 'подписка';
    else if (n1 >= 2 && n1 <= 4) word = 'подписки';
    else                         word = 'подписок';
    return 'Найдено ' + count + ' ' + word;
  }
  if (lang === 'uk') {
    var n = Math.abs(count) % 100, n1 = n % 10, word;
    if (n > 10 && n < 20)       word = 'підписок';
    else if (n1 === 1)           word = 'підписка';
    else if (n1 >= 2 && n1 <= 4) word = 'підписки';
    else                         word = 'підписок';
    return 'Знайдено ' + count + ' ' + word;
  }
  return tFn('foundSubscriptions', { count: count });
}

function showPhotoImportResults(subscriptions, remaining) {
  var tFn = window.t || function(k) { return k; };

  var existingModal = document.getElementById('photo-results-modal');
  if (existingModal) existingModal.remove();

  var itemsHtml = '';
  for (var i = 0; i < subscriptions.length; i++) {
    var sub = subscriptions[i];
    var isChecked = sub.confidence !== 'low';
    var cycleLabel = sub.cycle === 'Yearly' ? tFn('cycleYearly') : tFn('cycleMonthly');
    var priceVal = _escAttr(sub.price);
    var logoHtml = typeof logoAvatarHtml === 'function'
      ? logoAvatarHtml(sub.domain || '', sub.name, 'pi-item-logo')
      : '';
    itemsHtml +=
      '<div class="pi-item" data-index="' + i + '">' +
        '<input type="checkbox" ' + (isChecked ? 'checked' : '') + ' data-index="' + i + '" class="photo-import-checkbox" style="display:none">' +
        logoHtml +
        '<div class="pi-item-text">' +
          '<input class="pi-edit-name" type="text" value="' + _escAttr(sub.name) + '" data-index="' + i + '" data-field="name" oninput="updatePendingSub(this)" onclick="event.stopPropagation()">' +
          '<div class="pi-edit-meta">' +
            '<input class="pi-edit-price' + (priceVal ? '' : ' pi-price-empty') + '" type="text" inputmode="decimal" value="' + priceVal + '" data-index="' + i + '" data-field="price" oninput="updatePendingSub(this);_updatePriceWidth(this)" onclick="event.stopPropagation()">' +
            '<span class="pi-edit-currency"> ' + _escAttr(sub.currency || 'USD') + '</span>' +
            '<span class="pi-edit-sep"> / </span>' +
            '<button type="button" class="pi-edit-cycle" data-index="' + i + '" data-cycle="' + _escAttr(sub.cycle || 'Monthly') + '" onclick="togglePhotoCycle(this);event.stopPropagation()">' + cycleLabel + '</button>' +
          '</div>' +
        '</div>' +
        '<div class="pi-check' + (isChecked ? ' checked' : '') + '" onclick="togglePhotoItem(this)">' +
          '<span class="iconify" style="width:11px;height:11px;pointer-events:none" data-icon="ph:check-bold"></span>' +
        '</div>' +
      '</div>';
  }

  var overlay = document.createElement('div');
  overlay.id = 'photo-results-modal';
  overlay.className = 'text-import-overlay';

  var panel = document.createElement('div');
  panel.id = 'photo-results-panel';
  panel.className = 'text-import-panel pi-panel';
  panel.innerHTML =
    '<div class="pi-header">' +
      '<div class="bottom-sheet-handle" aria-hidden="true"></div>' +
      '<div class="pi-header-row">' +
        '<span class="pi-title">' + _formatFoundTitle(subscriptions.length, tFn) + '</span>' +
        '<button type="button" onclick="document.getElementById(\'photo-results-modal\').remove()" class="pi-close-btn">' +
          '<span class="iconify" style="width:16px;height:16px;" data-icon="ph:x-bold"></span>' +
        '</button>' +
      '</div>' +
    '</div>' +
    '<div class="pi-scroll">' +
      itemsHtml +
      '<p class="pi-edit-hint">' + tFn('importEditHint') + '</p>' +
      '<p class="pi-remaining">' + tFn('remainingAnalyses', { count: remaining }) + '</p>' +
    '</div>' +
    '<div class="pi-footer">' +
      '<button type="button" onclick="document.getElementById(\'photo-results-modal\').remove()" class="pi-cancel-btn">' + tFn('cancel') + '</button>' +
      '<button type="button" onclick="confirmPhotoImport()" class="pi-confirm-btn">' + tFn('importSelectedSubscriptions') + '</button>' +
    '</div>';

  overlay.appendChild(panel);
  document.body.appendChild(overlay);

  overlay.addEventListener('click', function(e) {
    if (e.target === overlay) overlay.remove();
  });

  window.pendingPhotoImportSubs = subscriptions;

  // Drag-to-dismiss
  if (typeof initSheetDrag === 'function') {
    initSheetDrag(panel, function() { overlay.remove(); }, overlay);
  }

  requestAnimationFrame(function() {
    overlay.classList.add('open');
    panel.classList.add('open');
    // Init dynamic widths for price inputs
    panel.querySelectorAll('.pi-edit-price').forEach(function(inp) { _updatePriceWidth(inp); });
    // Trigger lazy logo loading for items that have a domain
    if (typeof _triggerLazyLogos === 'function') _triggerLazyLogos(panel);
  });
}

function confirmPhotoImport() {
  var overlay = document.getElementById('photo-results-modal');
  var checkboxes = document.querySelectorAll('.photo-import-checkbox');
  var selected = [];
  checkboxes.forEach(function(cb) {
    if (cb.checked) {
      var idx = parseInt(cb.dataset.index, 10);
      if (window.pendingPhotoImportSubs && window.pendingPhotoImportSubs[idx]) {
        selected.push(window.pendingPhotoImportSubs[idx]);
      }
    }
  });
  if (overlay) overlay.remove();
  if (selected.length > 0) importSelectedFromPhoto(selected);
}

function togglePhotoItem(checkEl) {
  var item = checkEl.closest ? checkEl.closest('.pi-item') : checkEl.parentNode;
  var cb = item && item.querySelector('.photo-import-checkbox');
  if (!cb) return;
  cb.checked = !cb.checked;
  checkEl.classList.toggle('checked', cb.checked);
}

function togglePhotoCycle(btn) {
  var tFn = window.t || function(k) { return k; };
  var idx = parseInt(btn.dataset.index, 10);
  var next = btn.dataset.cycle === 'Monthly' ? 'Yearly' : 'Monthly';
  btn.dataset.cycle = next;
  btn.textContent = tFn(next === 'Monthly' ? 'cycleMonthly' : 'cycleYearly');
  if (window.pendingPhotoImportSubs && window.pendingPhotoImportSubs[idx]) {
    window.pendingPhotoImportSubs[idx].cycle = next;
  }
}

function updatePendingSub(input) {
  var idx = parseInt(input.dataset.index, 10);
  var field = input.dataset.field;
  if (!window.pendingPhotoImportSubs || !window.pendingPhotoImportSubs[idx]) return;
  if (field === 'price') {
    window.pendingPhotoImportSubs[idx].price = parseFloat(input.value) || 0;
  } else {
    window.pendingPhotoImportSubs[idx][field] = input.value;
  }
}

window.togglePhotoItem  = togglePhotoItem;
window.togglePhotoCycle = togglePhotoCycle;
window.updatePendingSub = updatePendingSub;

function importSelectedFromPhoto(subscriptions) {
  const colorIds = colors.map(c => c.id);

  for (let i = 0; i < subscriptions.length; i++) {
    const sub = subscriptions[i];

    // Find matching color or pick random
    let colorId = colorIds[Math.floor(Math.random() * colorIds.length)];

    // Create subscription object
    const newSub = {
      id: Date.now().toString() + Math.random().toString(36).slice(2),
      name: sub.name,
      price: parseFloat(sub.price) || 0,
      currency: sub.currency || selectedCurrency,
      cycle: sub.cycle || 'Monthly',
      url: sub.domain || '',
      color: colorId,
      paymentDay: null,
      category: sub.category || (typeof _inferCategory === 'function' ? _inferCategory({ name: sub.name, url: sub.domain || '' }) : 'Other')
    };

    subs.push(newSub);
  }

  save();
  closeSettings();
  if (typeof showToast === 'function') showToast(t('importSuccess', { count: subscriptions.length }));
}
