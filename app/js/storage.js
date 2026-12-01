// Subify localStorage keys
const STORAGE_KEY = "SUBIFY:data";
const CURRENCY_KEY = "SUBIFY:currency";
const THEME_KEY = "SUBIFY:theme";
const REMINDER_KEY = "SUBIFY:reminderDays";
const DEFAULT_PAYMENT_DAY_KEY = "SUBIFY:defaultPaymentDay";
const PAID_KEY = "SUBIFY:paidPayments";

// Guarded write — a failing localStorage (Safari private mode, quota exceeded)
// must not throw and abort the caller's follow-up work (render, reminders, …).
function _safeSet(key, value) {
  try { localStorage.setItem(key, value); return true; }
  catch (err) { console.warn('storage write failed:', err); return false; }
}

// Migrate data from old keys to new ones (one-time operation)
function migrateOldData() {
  if (localStorage.getItem(STORAGE_KEY)) return;

  // Try migrating from SUBLY: keys (previous name)
  var legacyPrefixes = ["SUBLY:", "SUBGRID:"];
  var keyMap = { data: STORAGE_KEY, currency: CURRENCY_KEY, theme: THEME_KEY, reminderDays: REMINDER_KEY, paidPayments: PAID_KEY };
  for (var p = 0; p < legacyPrefixes.length; p++) {
    var prefix = legacyPrefixes[p];
    if (localStorage.getItem(prefix + "data") || localStorage.getItem(prefix + "currency")) {
      console.log("Migrating data from " + prefix + " to SUBIFY keys...");
      for (var k in keyMap) {
        var old = localStorage.getItem(prefix + k);
        if (old) { localStorage.setItem(keyMap[k], old); localStorage.removeItem(prefix + k); }
      }
      // Clean up lastView key too
      var lv = localStorage.getItem(prefix.replace(":", "") + ":lastView") || localStorage.getItem("SUBGRID:lastView") || localStorage.getItem("SUBLY:lastView");
      if (lv) { localStorage.setItem("SUBIFY:lastView", lv); }
      localStorage.removeItem("SUBGRID:lastView");
      localStorage.removeItem("SUBLY:lastView");
      return;
    }
  }

  // Migrate from vexly_ keys (original name)
  var oldData     = localStorage.getItem("vexly_flow_data");
  var oldCurrency = localStorage.getItem("vexly_currency");
  if (oldData) {
    console.log("Migrating data from vexly to SUBIFY keys...");
    localStorage.setItem(STORAGE_KEY, oldData);
    localStorage.removeItem("vexly_flow_data");
  }
  if (oldCurrency) {
    localStorage.setItem(CURRENCY_KEY, oldCurrency);
    localStorage.removeItem("vexly_currency");
  }
}

// Subscriptions can arrive from a backup file or from a stored payload that was
// imported before this guard existed. url-params.js owns the rules (price, id
// charset, cycle, icon, colour) — reuse them instead of trusting the input.
function _sanitizeSubs(list) {
  if (!Array.isArray(list)) return [];
  return typeof sanitizeImportedSubs === 'function' ? sanitizeImportedSubs(list) : list;
}

function _inferCategory(sub) {
  // Try to infer from presets by name or domain match
  if (typeof presets !== 'undefined') {
    var name = (sub.name || '').toLowerCase();
    var url = (sub.url || '').toLowerCase();
    for (var i = 0; i < presets.length; i++) {
      var p = presets[i];
      if (p.name.toLowerCase() === name || (url && p.domain && url.includes(p.domain))) {
        return p.category;
      }
    }
  }
  return 'Other';
}

function load() {
  // Run migration first
  migrateOldData();

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      // Anything on disk went through an import at some point, so treat it as
      // untrusted: a hostile id would otherwise reach the inline handlers.
      subs = _sanitizeSubs(Array.isArray(parsed) ? parsed : []);
      // Migrate: add category to existing subs that don't have one
      var changed = false;
      for (var i = 0; i < subs.length; i++) {
        if (!subs[i].category) {
          subs[i].category = _inferCategory(subs[i]);
          changed = true;
        }
      }
      if (changed) _safeSet(STORAGE_KEY, JSON.stringify(subs));
    }
  } catch (err) {
    console.warn("failed to load saved data:", err);
    subs = [];
  }
}

function save() {
  _safeSet(STORAGE_KEY, JSON.stringify(subs));
  renderList();
  checkUpcomingPayments(); // Check for upcoming payments after each save
  if (typeof preloadLogos === 'function') preloadLogos();
}

function loadCurrency() {
  const saved = localStorage.getItem(CURRENCY_KEY);

  if (saved && currencies[saved]) {
    selectedCurrency = saved;
  } else {
    selectedCurrency = "USD";
  }
}

function saveCurrency(code) {
  selectedCurrency = code;
  _safeSet(CURRENCY_KEY, code);

  // Invalidate presets browser cache so prices update in new currency
  if (typeof _presetsRenderedOnce !== 'undefined') _presetsRenderedOnce = false;

  renderList();
  if (step === 2) {
    if (currentView === "treemap") renderGrid();
    else if (currentView === "beeswarm") renderBeeswarm();
    else if (currentView === "circlepack") renderCirclePack();
  }
}

function loadTheme() {
  const saved = localStorage.getItem(THEME_KEY);
  return saved || "auto"; // Default to auto
}

function saveTheme(theme) {
  _safeSet(THEME_KEY, theme);
  applyTheme(theme);
  updateThemeButtons(theme);
  // Re-render to apply dark/light color variants
  if (typeof renderList === 'function') renderList();
  if (typeof initColorPicker === 'function') initColorPicker();
  if (typeof step !== 'undefined' && step === 2 && typeof setView === 'function') {
    setView(currentView);
  }
}

function applyTheme(theme) {
  // Handle auto mode
  let isDark;
  if (theme === "auto") {
    isDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  } else {
    isDark = theme === "dark";
  }

  if (isDark) {
    document.documentElement.classList.add("dark");
  } else {
    document.documentElement.classList.remove("dark");
  }

  // Sync ALL <meta name="theme-color"> with actual app theme
  // (overrides OS media-query defaults so manual theme choice wins on iOS)
  const themeColor = isDark ? "#0f172a" : "#F8F9FB";
  document.querySelectorAll('meta[name="theme-color"]').forEach(function(m) {
    m.setAttribute("content", themeColor);
  });
  document.documentElement.style.backgroundColor = themeColor;
  document.body.style.backgroundColor = themeColor;

  // Keep modal-dimmed theme-color in sync
  if (typeof syncThemeColorMeta === 'function') syncThemeColorMeta();
}

function updateThemeButtons(theme) {
  const lightBtn = document.getElementById("theme-light-btn");
  const autoBtn = document.getElementById("theme-auto-btn");
  const darkBtn = document.getElementById("theme-dark-btn");

  if (!lightBtn || !autoBtn || !darkBtn) return;

  // Remove active class from all
  [lightBtn, autoBtn, darkBtn].forEach(btn => btn.classList.remove("active"));

  // Add active class to current theme
  if (theme === "light") {
    lightBtn.classList.add("active");
  } else if (theme === "auto") {
    autoBtn.classList.add("active");
  } else {
    darkBtn.classList.add("active");
  }
}

// Listen for system theme changes when in auto mode
if (window.matchMedia) {
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", function() {
    const currentTheme = loadTheme();
    if (currentTheme === "auto") {
      applyTheme("auto");
    }
  });
}

function loadReminderDays() {
  const saved = localStorage.getItem(REMINDER_KEY);
  return saved ? parseInt(saved, 10) : 3; // Default: 3 days before
}

function saveReminderDays(days) {
  _safeSet(REMINDER_KEY, days.toString());
  checkUpcomingPayments(); // Recheck payments with new reminder setting
}

function loadDefaultPaymentDay() {
  const saved = localStorage.getItem(DEFAULT_PAYMENT_DAY_KEY);
  return saved ? parseInt(saved, 10) : null;
}

function saveDefaultPaymentDay(day) {
  if (day) _safeSet(DEFAULT_PAYMENT_DAY_KEY, day.toString());
  else localStorage.removeItem(DEFAULT_PAYMENT_DAY_KEY);
}

function exportData() {
  if (typeof trackEvent === 'function') trackEvent('export');
  const exportObj = {
    version: 2, // Incremented version for new format
    exportedAt: new Date().toISOString(),
    currency: selectedCurrency,
    theme: loadTheme(),
    reminderDays: loadReminderDays(),
    subscriptions: subs
  };

  const jsonStr = JSON.stringify(exportObj, null, 2);
  const blob = new Blob([jsonStr], { type: "application/json" });
  const blobUrl = URL.createObjectURL(blob);

  const link = document.createElement("a");
  link.href = blobUrl;
  link.download = "subify-backup-" + new Date().toISOString().split("T")[0] + ".json";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  URL.revokeObjectURL(blobUrl);
}

function _parseAndValidateSubs(jsonText) {
  const data = JSON.parse(jsonText);
  if (!data.subscriptions || !Array.isArray(data.subscriptions)) {
    throw new Error(t("importFailed", { error: "Invalid file format" }));
  }
  for (let i = 0; i < data.subscriptions.length; i++) {
    const sub = data.subscriptions[i];
    if (!sub.id || !sub.name || typeof sub.price !== "number") {
      throw new Error(t("importFailed", { error: "Invalid subscription data" }));
    }
  }
  return data;
}

function _mergeSubs(rawSubs) {
  const newSubs = _sanitizeSubs(rawSubs);
  let replaceExisting = true;
  if (subs.length > 0) {
    replaceExisting = confirm(
      t("confirmReplace", {
        existing: subs.length,
        imported: newSubs.length
      })
    );
  }

  if (replaceExisting || subs.length === 0) {
    subs = newSubs;
  } else {
    for (let i = 0; i < newSubs.length; i++) {
      const imported = newSubs[i];
      const merged = {
        id: Date.now().toString() + Math.random().toString(36).slice(2),
        name: imported.name,
        price: imported.price,
        currency: imported.currency || selectedCurrency || "USD",
        cycle: imported.cycle,
        url: imported.url || "",
        color: imported.color,
        paymentDay: imported.paymentDay || null,
        category: imported.category || _inferCategory(imported)
      };
      if (imported.customIcon) merged.customIcon = imported.customIcon;
      if (imported.date) merged.date = imported.date;
      subs.push(merged);
    }
  }
}

// Main screen: import subscriptions only, ignore settings
function importSubsOnly(evt) {
  const file = evt.target.files && evt.target.files[0];
  if (!file) return;
  if (typeof trackEvent === 'function') trackEvent('import', { source: 'main' });

  const reader = new FileReader();
  reader.onload = function(e) {
    try {
      const data = _parseAndValidateSubs(e.target.result);
      _mergeSubs(data.subscriptions);
      save();
      if (typeof showToast === 'function') showToast(t("importSuccess", { count: data.subscriptions.length }));
    } catch (err) {
      if (typeof showToast === 'function') showToast(t("importFailed", { error: err.message }), true);
    }
  };
  reader.readAsText(file);
  evt.target.value = "";
}

// Settings modal: full backup restore (subscriptions + currency + theme + reminderDays)
function importData(evt) {
  const file = evt.target.files && evt.target.files[0];
  if (!file) return;
  if (typeof trackEvent === 'function') trackEvent('import', { source: 'settings' });

  const reader = new FileReader();
  reader.onload = function(e) {
    try {
      const data = _parseAndValidateSubs(e.target.result);
      _mergeSubs(data.subscriptions);

      if (data.currency && currencies[data.currency]) {
        saveCurrency(data.currency);
      }
      if (data.theme) {
        saveTheme(data.theme);
      }
      if (data.reminderDays) {
        saveReminderDays(data.reminderDays);
      }

      save();
      closeSettings();
      if (typeof showToast === 'function') showToast(t("importSuccess", { count: data.subscriptions.length }));
    } catch (err) {
      if (typeof showToast === 'function') showToast(t("importFailed", { error: err.message }), true);
    }
  };
  reader.readAsText(file);
  evt.target.value = "";
}
