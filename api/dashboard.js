/* Subify Admin — dashboard logic.
 *
 * Two data sources are kept strictly apart:
 *   frontend — reported by the browser (opt-in "Share statistics")
 *   server   — the backend's own access log + AI request log
 * The source switch in the header decides which one the Overview / Users /
 * Geography / Features sections read. Subscriptions are frontend-only (the
 * server never sees what people pay for); AI is server-only.
 */

// ── State ────────────────────────────────────────────────────────────────────
let token   = sessionStorage.getItem('subify_admin_token');
let period  = localStorage.getItem('subify_admin_period') || '7d';
let source  = localStorage.getItem('subify_admin_source') || 'frontend';
let view    = localStorage.getItem('subify_admin_view')   || 'overview';
let isDark  = localStorage.getItem('subify_admin_theme') === 'dark';
let logTab  = 'ai';

let charts     = {};
let analytics  = null;   // payload for the active source+period
let subsData   = null;
let loading    = false;

let visPage = 1, aiLogsPage = 1, hitsPage = 1;

const SECTIONS = [
  { id: 'overview', label: 'Overview',      icon: 'grid',   sub: 'Traffic, devices and headline numbers' },
  { id: 'users',    label: 'Users',         icon: 'users',  sub: 'Unique visitors, return rate and timing' },
  { id: 'geo',      label: 'Geography',     icon: 'globe',  sub: 'Countries, languages and timezones' },
  { id: 'features', label: 'Features',      icon: 'spark',  sub: 'Voice, photo and text recognition usage' },
  { id: 'ai',       label: 'AI models',     icon: 'chip',   sub: 'Providers, models, cost and failures' },
  { id: 'subs',     label: 'Subscriptions', icon: 'wallet', sub: 'What people track and how much they spend' },
  { id: 'logs',     label: 'Logs',          icon: 'list',   sub: 'Raw request logs, errors and short links' },
  { id: 'settings', label: 'Settings',      icon: 'gear',   sub: 'AI key, retention, database size and cleanup' },
];

// Sections that always read one specific source
const FIXED_SOURCE = { ai: 'server', subs: 'frontend' };

const ICONS = {
  grid:  '<path stroke-linecap="round" stroke-linejoin="round" d="M4 5a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1H5a1 1 0 01-1-1V5zm10 0a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1h-4a1 1 0 01-1-1V5zM4 15a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1H5a1 1 0 01-1-1v-4zm10 0a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1h-4a1 1 0 01-1-1v-4z"/>',
  users: '<path stroke-linecap="round" stroke-linejoin="round" d="M17 20h5v-1a4 4 0 00-3-3.87M9 20H4v-1a4 4 0 013-3.87m10-4.13a4 4 0 10-8 0 4 4 0 008 0zm4-3a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0zM8 8.5a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0z"/>',
  globe: '<path stroke-linecap="round" stroke-linejoin="round" d="M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9-9c2.5 2.5 3.5 5.8 3.5 9s-1 6.5-3.5 9c-2.5-2.5-3.5-5.8-3.5-9s1-6.5 3.5-9zM3.5 9h17m-17 6h17"/>',
  spark: '<path stroke-linecap="round" stroke-linejoin="round" d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3zm6 10l.9 2.1L21 16l-2.1.9L18 19l-.9-2.1L15 16l2.1-.9L18 13z"/>',
  chip:  '<path stroke-linecap="round" stroke-linejoin="round" d="M9 3v2m6-2v2M9 19v2m6-2v2M3 9h2m-2 6h2m14-6h2m-2 6h2M7 7h10v10H7V7zm3 3h4v4h-4v-4z"/>',
  wallet:'<path stroke-linecap="round" stroke-linejoin="round" d="M3 8a2 2 0 012-2h12a2 2 0 012 2m-16 0v10a2 2 0 002 2h14a2 2 0 002-2v-3m-16-7h16m0 0v4m0 0h-3a2 2 0 100 4h3"/>',
  list:  '<path stroke-linecap="round" stroke-linejoin="round" d="M4 6h16M4 12h16M4 18h10"/>',
  gear:  '<path stroke-linecap="round" stroke-linejoin="round" d="M10.3 4.3a1 1 0 011-.8h1.4a1 1 0 011 .8l.2 1.2a6.6 6.6 0 011.6.9l1.1-.4a1 1 0 011.2.4l.7 1.2a1 1 0 01-.2 1.3l-.9.8a6.7 6.7 0 010 1.8l.9.8a1 1 0 01.2 1.3l-.7 1.2a1 1 0 01-1.2.4l-1.1-.4a6.6 6.6 0 01-1.6.9l-.2 1.2a1 1 0 01-1 .8h-1.4a1 1 0 01-1-.8l-.2-1.2a6.6 6.6 0 01-1.6-.9l-1.1.4a1 1 0 01-1.2-.4l-.7-1.2a1 1 0 01.2-1.3l.9-.8a6.7 6.7 0 010-1.8l-.9-.8a1 1 0 01-.2-1.3l.7-1.2a1 1 0 011.2-.4l1.1.4a6.6 6.6 0 011.6-.9l.2-1.2zM12 14.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z"/>',
  eye:   '<path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path stroke-linecap="round" stroke-linejoin="round" d="M2.5 12S5.9 5.5 12 5.5 21.5 12 21.5 12 18.1 18.5 12 18.5 2.5 12 2.5 12z"/>',
  clock: '<path stroke-linecap="round" stroke-linejoin="round" d="M12 8v4l3 2m6-2a9 9 0 11-18 0 9 9 0 0118 0z"/>',
  bolt:  '<path stroke-linecap="round" stroke-linejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z"/>',
  alert: '<path stroke-linecap="round" stroke-linejoin="round" d="M12 9v4m0 4h.01M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z"/>',
  coin:  '<path stroke-linecap="round" stroke-linejoin="round" d="M12 8c-1.7 0-3 .9-3 2s1.3 2 3 2 3 .9 3 2-1.3 2-3 2m0-8c1.1 0 2.1.4 2.6 1M12 8V6.5M12 16v1.5M12 16c-1.1 0-2.1-.4-2.6-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/>',
  server:'<path stroke-linecap="round" stroke-linejoin="round" d="M4 6a1 1 0 011-1h14a1 1 0 011 1v3a1 1 0 01-1 1H5a1 1 0 01-1-1V6zm0 9a1 1 0 011-1h14a1 1 0 011 1v3a1 1 0 01-1 1H5a1 1 0 01-1-1v-3zm3.5-7h.01M7.5 17h.01"/>',
  check: '<path stroke-linecap="round" stroke-linejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/>',
};

// ── Small helpers ────────────────────────────────────────────────────────────
const $ = (id) => document.getElementById(id);
const n = (x) => (Number(x) || 0).toLocaleString('en');
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);

function money(x) {
  const v = Number(x) || 0;
  if (v === 0) return '$0';
  if (v < 0.01) return '<$0.01';
  if (v < 100) return '$' + v.toFixed(2);
  return '$' + Math.round(v).toLocaleString('en');
}

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

// ISO country code as a compact chip. Flag emoji are skipped on purpose —
// Windows renders regional-indicator pairs as bare letters, so a chip is the
// one thing that looks the same everywhere.
function flag(code) {
  const c = code && /^[A-Za-z]{2}$/.test(code) ? code.toUpperCase() : '??';
  return `<span class="inline-block px-1.5 py-0.5 rounded text-[10px] font-bold tracking-wide bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-300 align-middle">${c}</span>`;
}

let COUNTRY_NAMES = null;
function countryName(code) {
  if (!code) return 'Unknown';
  try {
    if (!COUNTRY_NAMES) COUNTRY_NAMES = new Intl.DisplayNames(['en'], { type: 'region' });
    return COUNTRY_NAMES.of(code.toUpperCase()) || code;
  } catch (e) { return code; }
}

function label(key) {
  const map = {
    chrome_desktop: 'Chrome · desktop', chrome_mobile: 'Chrome · mobile',
    safari_desktop: 'Safari · desktop', safari_mobile: 'Safari · mobile',
    firefox_desktop: 'Firefox · desktop', firefox_mobile: 'Firefox · mobile',
    other_desktop: 'Other · desktop', other_mobile: 'Other · mobile',
    voice: 'Voice recognition', audio: 'Voice recognition',
    photo: 'Photo recognition', text: 'Text recognition',
    manual: 'Manual add', preset: 'From preset', edit: 'Edit', delete: 'Delete',
    share: 'Share', export: 'Export', import: 'Import', save_image: 'Save image',
    install_pwa: 'Install PWA', share_create: 'Share link created', share_open: 'Share link opened',
    categorize: 'Auto-categorize', tips: 'AI tips', logo: 'Logo fetch', rates: 'Exchange rates',
    windows: 'Windows', macos: 'macOS', ios: 'iOS', android: 'Android', linux: 'Linux',
    mobile: 'Mobile', desktop: 'Desktop', tablet: 'Tablet', bot: 'Bots',
    treemap: 'Treemap', beeswarm: 'Beeswarm', circlepack: 'Circle pack',
    trends: 'Trends', calendar: 'Calendar', table: 'Table', list: 'List',
  };
  return map[key] || (key ? String(key).replace(/_/g, ' ') : '—');
}

function timeAgo(ts) {
  if (!ts) return '—';
  const d = Date.now() - ts;
  if (d < 60000) return 'just now';
  if (d < 3600000) return Math.floor(d / 60000) + 'm ago';
  if (d < 86400000) return Math.floor(d / 3600000) + 'h ago';
  if (d < 2592000000) return Math.floor(d / 86400000) + 'd ago';
  return new Date(ts).toLocaleDateString('en', { month: 'short', day: 'numeric' });
}

function dateTime(ts) {
  const d = new Date(ts);
  return d.toLocaleDateString('en', { month: 'short', day: 'numeric' }) + ' ' +
         d.toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' });
}

function bytes(x) {
  if (!x) return '0 B';
  if (x < 1024) return x + ' B';
  if (x < 1048576) return (x / 1024).toFixed(0) + ' KB';
  return (x / 1048576).toFixed(1) + ' MB';
}

function toast(msg) {
  const el = $('toast');
  el.firstElementChild.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.add('hidden'), 2600);
}

// ── Palette (validated: see the <style> block in dashboard.html) ──────────────
function cssVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}
function series() {
  return ['--s1', '--s2', '--s3', '--s4', '--s5', '--s6', '--s7', '--s8'].map(cssVar);
}
// Sequential blue ramp for magnitude (heatmap). Low values must sit closest to
// the surface, so the order flips in dark mode instead of staying light→dark.
const RAMP_STEPS = ['#cde2fb', '#9ec5f4', '#6da7ec', '#3987e5', '#256abf', '#184f95', '#0d366b'];
function ramp() {
  return isDark ? [...RAMP_STEPS].reverse() : RAMP_STEPS;
}

// ── Boot ─────────────────────────────────────────────────────────────────────
applyTheme();
renderNav();
$('period-select').value = period;
if (token) { showApp(); switchView(view); } else { boot(); }

// Signed in through the edge: the server accepts every admin call without a token.
async function boot() {
  const s = await fetch('/api/admin/session').then((r) => r.json()).catch(() => ({}));
  if (s.edge) { token = 'edge'; showApp(); switchView(view); return; }
  $('login-wrap').classList.remove('hidden');
}

// ── Theme ────────────────────────────────────────────────────────────────────
function applyTheme() {
  document.documentElement.classList.toggle('dark', isDark);
  ['theme-sun', 'login-sun'].forEach((id) => { const e = $(id); if (e) e.classList.toggle('hidden', !isDark); });
  ['theme-moon', 'login-moon'].forEach((id) => { const e = $(id); if (e) e.classList.toggle('hidden', isDark); });
}

function toggleTheme() {
  isDark = !isDark;
  localStorage.setItem('subify_admin_theme', isDark ? 'dark' : 'light');
  applyTheme();
  if (token) { destroyCharts(); renderActiveView(); }
}

// ── Auth ─────────────────────────────────────────────────────────────────────
async function handleLogin(e) {
  e.preventDefault();
  const pwd = $('pwd-input').value.trim();
  if (!pwd) return;
  const btn = $('login-btn'), err = $('login-err');
  btn.disabled = true; btn.textContent = 'Signing in…'; err.classList.add('hidden');
  try {
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: pwd }),
    });
    if (!res.ok) throw new Error('bad');
    token = (await res.json()).token;
    sessionStorage.setItem('subify_admin_token', token);
    showApp();
    switchView(view);
  } catch (_) {
    err.classList.remove('hidden');
    $('pwd-input').value = '';
    $('pwd-input').focus();
  } finally {
    btn.disabled = false; btn.textContent = 'Sign In';
  }
}

async function logout() {
  try { await apiFetch('/api/admin/logout', { method: 'POST' }); } catch (_) {}
  token = null;
  sessionStorage.removeItem('subify_admin_token');
  destroyCharts();
  $('app').classList.add('hidden');
  $('login-wrap').classList.remove('hidden');
  $('pwd-input').value = '';
}

function showApp() {
  $('login-wrap').classList.add('hidden');
  $('app').classList.remove('hidden');
}

async function apiFetch(url, opts = {}) {
  let res;
  try {
    res = await fetch(url, { ...opts, headers: { ...opts.headers, Authorization: 'Bearer ' + token } });
  } catch (err) {
    // A dropped connection used to reject silently and leave the panel spinning
    toast('Network error — is the API running?');
    return null;
  }

  if (res.status === 401) {
    token = null;
    sessionStorage.removeItem('subify_admin_token');
    $('app').classList.add('hidden');
    $('login-wrap').classList.remove('hidden');
    return null;
  }

  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch (err) {
    toast(`Unexpected response from ${url} (${res.status})`);
    return null;
  }
}

// ── Navigation ───────────────────────────────────────────────────────────────
function renderNav() {
  $('nav').innerHTML = SECTIONS.map((s) => `
    <button onclick="switchView('${s.id}')" data-nav="${s.id}"
      class="nav-item w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700/60">
      <svg class="w-[18px] h-[18px] shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8">${ICONS[s.icon]}</svg>
      <span>${s.label}</span>
    </button>`).join('');
}

function toggleSidebar(open) {
  $('sidebar').classList.toggle('-translate-x-full', !open);
  $('sidebar-backdrop').classList.toggle('hidden', !open);
}

function switchView(id) {
  view = id;
  localStorage.setItem('subify_admin_view', id);
  const meta = SECTIONS.find((s) => s.id === id) || SECTIONS[0];

  document.querySelectorAll('[data-view]').forEach((el) => el.classList.toggle('hidden', el.dataset.view !== id));
  document.querySelectorAll('[data-nav]').forEach((el) => el.classList.toggle('active', el.dataset.nav === id));
  $('page-title').textContent = meta.label;
  $('page-sub').textContent = meta.sub;
  toggleSidebar(false);

  // Source switch only makes sense where both sources exist. Toggling `hidden`
  // would lose to the element's own `sm:flex`, so drive display directly.
  const fixed = FIXED_SOURCE[id];
  const hideSwitch = !!fixed || id === 'logs' || id === 'settings';
  $('source-switch').style.display = hideSwitch ? 'none' : '';
  updateSourceButtons();

  loadView();
}

function updateSourceButtons() {
  document.querySelectorAll('.source-btn').forEach((b) => {
    const on = b.dataset.source === source;
    b.classList.toggle('bg-white', on);
    b.classList.toggle('dark:bg-slate-800', on);
    b.classList.toggle('shadow-sm', on);
    b.classList.toggle('text-[#2a78d6]', on);
    b.classList.toggle('text-slate-500', !on);
    b.classList.toggle('dark:text-slate-300', !on);
  });
}

function setSource(s) {
  if (source === s) return;
  source = s;
  localStorage.setItem('subify_admin_source', s);
  updateSourceButtons();
  analytics = null;
  loadView();
}

function setPeriod(p) {
  period = p;
  localStorage.setItem('subify_admin_period', p);
  analytics = null;
  subsData = null;
  loadView();
}

function refresh() {
  analytics = null;
  subsData = null;
  loadView();
}

// ── Data loading ─────────────────────────────────────────────────────────────
function activeSource() {
  return FIXED_SOURCE[view] || source;
}

async function loadView() {
  if (!token || loading) return;
  loading = true;
  $('refresh-icon').classList.add('animate-spin');
  try {
    if (['overview', 'users', 'geo', 'features', 'ai'].includes(view)) {
      const src = activeSource();
      if (!analytics || analytics.source !== src || analytics.period !== period) {
        const res = await apiFetch(`/api/admin/analytics?source=${src}&period=${period}`);
        analytics = res ? { source: res.source, period: res.period, data: res.data || {} } : null;
      }
    }
    if (view === 'subs' && !subsData) {
      const res = await apiFetch(`/api/admin/subs?period=${period}`);
      subsData = res ? res.data : null;
    }
    if (view === 'users' && activeSource() === 'frontend') await loadVisitors(1, true);
    if (view === 'logs') { await loadLogTab(); }
    if (view === 'settings') await loadSettings();
    loadDbBadge();

    renderActiveView();
    $('last-updated').textContent = 'updated ' + new Date().toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' });
  } catch (e) {
    console.error('[Dashboard] load failed', e);
    toast('Failed to load data');
  } finally {
    loading = false;
    $('refresh-icon').classList.remove('animate-spin');
  }
}

function renderActiveView() {
  destroyCharts();
  const d = analytics ? analytics.data : null;
  if (view === 'overview') renderOverview(d);
  if (view === 'users')    renderUsers(d);
  if (view === 'geo')      renderGeo(d);
  if (view === 'features') renderFeatures(d);
  if (view === 'ai')       renderAI(d);
  if (view === 'subs')     renderSubs(subsData);
}

// ── Chart.js base config ─────────────────────────────────────────────────────
function destroyCharts() {
  Object.values(charts).forEach((c) => { try { c && c.destroy(); } catch (_) {} });
  charts = {};
}

function baseOptions(extra = {}) {
  const axis = cssVar('--axis'), grid = cssVar('--grid');
  return Object.assign({
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: isDark ? '#0f172a' : '#0f172a',
        titleColor: '#f8fafc',
        bodyColor: '#cbd5e1',
        padding: 10,
        cornerRadius: 8,
        displayColors: true,
        boxWidth: 8,
        boxHeight: 8,
        usePointStyle: true,
      },
    },
    scales: {
      x: { grid: { display: false }, ticks: { color: axis, font: { size: 10 } }, border: { color: grid } },
      y: { beginAtZero: true, grid: { color: grid, drawTicks: false }, ticks: { color: axis, font: { size: 10 }, precision: 0 }, border: { display: false } },
    },
  }, extra);
}

// Chart.js takes the swatch colour from backgroundColor, which is a canvas
// gradient on the filled series — resolve it to the line colour instead.
function legendConfig() {
  return {
    display: true,
    position: 'bottom',
    labels: {
      boxWidth: 8,
      boxHeight: 8,
      usePointStyle: true,
      pointStyle: 'circle',
      color: cssVar('--ink-2'),
      font: { size: 11 },
      padding: 16,
      generateLabels: (chart) => chart.data.datasets.map((ds, i) => {
        const solid = typeof ds.backgroundColor === 'string' && ds.backgroundColor !== 'transparent';
        return {
          text: ds.label,
          fillStyle: solid ? ds.backgroundColor : (typeof ds.borderColor === 'string' ? ds.borderColor : '#94a3b8'),
          strokeStyle: 'transparent',
          lineWidth: 0,
          hidden: !chart.isDatasetVisible(i),
          datasetIndex: i,
        };
      }),
    },
  };
}

function legendRow(items, total) {
  return items.map((it) => `
    <div class="flex items-center gap-2">
      <span class="w-2.5 h-2.5 rounded-sm shrink-0" style="background:${it.color}"></span>
      <span class="text-slate-600 dark:text-slate-300 truncate">${esc(it.label)}</span>
      <span class="ml-auto tabular-nums font-semibold">${n(it.value)}</span>
      ${total ? `<span class="text-slate-400 tabular-nums w-9 text-right">${pct(it.value, total)}%</span>` : ''}
    </div>`).join('');
}

// Horizontal "bar in a row" list — used wherever a ranked breakdown is clearer
// than a chart (countries, features, languages…)
function barList(rows, opts = {}) {
  if (!rows.length) return '<p class="text-sm text-slate-400 py-4 text-center">No data for this period</p>';
  const max = Math.max(...rows.map((r) => r.value)) || 1;
  const color = opts.color || cssVar('--s1');
  return rows.map((r) => `
    <div>
      <div class="flex items-baseline gap-2 text-xs mb-1">
        <span class="truncate text-slate-600 dark:text-slate-300">${r.html || esc(r.label)}</span>
        <span class="ml-auto font-semibold tabular-nums">${r.display || n(r.value)}</span>
        ${r.note ? `<span class="text-slate-400 tabular-nums">${esc(r.note)}</span>` : ''}
      </div>
      <div class="bar-track h-1.5"><div class="bar-fill" style="width:${Math.max(2, (r.value / max) * 100)}%;background:${color}"></div></div>
    </div>`).join('');
}

function kpi(cards) {
  return cards.map((c) => `
    <div class="card bg-white dark:bg-slate-800 rounded-2xl p-5 border border-slate-200 dark:border-slate-700">
      <div class="flex items-start justify-between mb-2">
        <span class="text-[11px] font-bold uppercase tracking-wider text-slate-400">${esc(c.label)}</span>
        <span class="w-8 h-8 rounded-xl flex items-center justify-center shrink-0" style="background:${c.color}1a;color:${c.color}">
          <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8">${ICONS[c.icon] || ICONS.grid}</svg>
        </span>
      </div>
      <div class="text-[26px] leading-tight font-black tabular-nums">${c.value}</div>
      <div class="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">${c.hint || ''}</div>
    </div>`).join('');
}

// ── OVERVIEW ─────────────────────────────────────────────────────────────────
function renderOverview(d) {
  if (!d) return;
  const S = series();
  const isServer = activeSource() === 'server';
  const t = d.totals || {};

  $('ov-kpis').innerHTML = isServer
    ? kpi([
        { label: 'Requests', value: n(t.hits), icon: 'server', color: S[0], hint: `${n(t.pages)} pages · ${n(t.apiCalls)} API` },
        { label: 'Visitors', value: n(t.visitors), icon: 'users', color: S[2], hint: 'Distinct daily hashes (no IP stored)' },
        { label: 'AI requests', value: n(t.aiTotal), icon: 'chip', color: S[6], hint: `${n(t.aiSuccess)} ok · ${n(t.aiError)} failed` },
        { label: 'AI cost', value: money(t.cost), icon: 'coin', color: S[3], hint: `avg API ${n(t.avgDur)} ms · ${n(t.botHits)} bot hits` },
      ])
    : kpi([
        { label: 'Visits', value: n(t.visits), icon: 'eye', color: S[0], hint: `${n(t.sessions)} sessions` },
        { label: 'Unique users', value: n(t.users), icon: 'users', color: S[2], hint: `${n(t.newUsers)} new · ${n(t.returningUsers)} returning` },
        { label: 'Installed as app', value: n(t.pwa), icon: 'bolt', color: S[6], hint: 'Visitors running the PWA standalone' },
        { label: 'Errors', value: n(t.errors), icon: 'alert', color: t.errors ? '#d03b3b' : S[5], hint: t.errors ? 'Reported by the app' : 'No client errors reported' },
      ]);

  renderTraffic(d.timeSeries, isServer);
  renderDonut('chart-devices', 'ov-device-legend', d.devices || {});

  const countryTotal = (d.countries || []).reduce((s, c) => s + c.visits, 0);
  $('ov-countries').innerHTML = barList((d.countries || []).slice(0, 8).map((c) => ({
    html: `${flag(c.code)} <span class="ml-1">${esc(countryName(c.code))}</span>`,
    value: c.visits,
    note: pct(c.visits, countryTotal) + '%',
  })));

  const feats = (d.features || []).slice(0, 8).map((f) => ({ label: label(f.name), value: f.n }));
  $('ov-features').innerHTML = barList(feats, { color: series()[2] });

  // Third row differs per source
  if (isServer) {
    const paths = (d.topPaths || []).slice(0, 10);
    $('ov-extra').innerHTML = `
      <div class="card bg-white dark:bg-slate-800 rounded-2xl p-5 border border-slate-200 dark:border-slate-700">
        <h3 class="font-semibold text-sm mb-4">Busiest endpoints</h3>
        ${barList(paths.map((p) => ({ label: p.path, value: p.n, note: (p.avg_dur || 0) + ' ms' })), { color: series()[6] })}
      </div>
      <div class="card bg-white dark:bg-slate-800 rounded-2xl p-5 border border-slate-200 dark:border-slate-700">
        <h3 class="font-semibold text-sm mb-4">Browsers</h3>
        ${barList(Object.entries(d.browsers || {}).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => ({ label: label(k), value: v })), { color: series()[1] })}
      </div>`;
  } else {
    // Share links are created server-side, so the client-side count for them
    // comes from the "share" feature event, not from the share_create event.
    const a = d.actions || {};
    const byName = {};
    for (const f of d.features || []) byName[f.name] = f.n;
    $('ov-extra').innerHTML = `
      <div class="card bg-white dark:bg-slate-800 rounded-2xl p-5 border border-slate-200 dark:border-slate-700">
        <h3 class="font-semibold text-sm mb-4">Actions</h3>
        ${barList([
          { label: 'Shares started', value: byName.share || 0 },
          { label: 'Images saved', value: (a.save_image || 0) + (byName.save_image || 0) },
          { label: 'Exports', value: (a.export || 0) + (byName.export || 0) },
          { label: 'Imports', value: (a.import || 0) + (byName.import || 0) },
          { label: 'Subscriptions edited', value: byName.edit || 0 },
          { label: 'Subscriptions deleted', value: byName.delete || 0 },
        ], { color: series()[6] })}
      </div>
      <div class="card bg-white dark:bg-slate-800 rounded-2xl p-5 border border-slate-200 dark:border-slate-700">
        <h3 class="font-semibold text-sm mb-4">Browsers</h3>
        ${barList(Object.entries(d.browsers || {}).sort((a2, b2) => b2[1] - a2[1]).slice(0, 8).map(([k, v]) => ({ label: label(k), value: v })), { color: series()[1] })}
      </div>`;
  }
}

function renderTraffic(ts, isServer) {
  const el = $('chart-traffic');
  if (!el) return;
  const buckets = (ts && ts.buckets) || [];
  const bucketMs = (ts && ts.bucketMs) || 86400000;
  const hourly = bucketMs < 86400000;
  const S = series();

  const labels = [], main = [], users = [];
  if (buckets.length) {
    const map = {};
    for (const b of buckets) map[b.bucket] = b;
    for (let t = buckets[0].bucket; t <= buckets[buckets.length - 1].bucket; t += bucketMs) {
      const d = new Date(t);
      labels.push(hourly ? d.getHours() + ':00' : d.toLocaleDateString('en', { month: 'short', day: 'numeric' }));
      main.push(map[t] ? map[t].n : 0);
      users.push(map[t] ? map[t].users || 0 : 0);
    }
  }
  $('ov-trend-note').textContent = hourly ? 'hourly buckets' : 'daily buckets';

  const ctx = el.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 230);
  g.addColorStop(0, S[0] + '38');
  g.addColorStop(1, S[0] + '00');

  charts.traffic = new Chart(el, {
    type: 'line',
    data: {
      labels: labels.length ? labels : ['No data'],
      datasets: [
        { label: isServer ? 'Requests' : 'Visits', data: main.length ? main : [0], borderColor: S[0], backgroundColor: g, borderWidth: 2, fill: true, tension: 0.35, pointRadius: 0, pointHoverRadius: 4, pointHoverBorderWidth: 2, pointHoverBackgroundColor: S[0], pointHoverBorderColor: cssVar('--surface') },
        { label: isServer ? 'Visitors' : 'Unique users', data: users.length ? users : [0], borderColor: S[2], backgroundColor: 'transparent', borderWidth: 2, borderDash: [4, 3], fill: false, tension: 0.35, pointRadius: 0, pointHoverRadius: 4, pointHoverBackgroundColor: S[2] },
      ],
    },
    options: baseOptions({
      plugins: {
        legend: legendConfig(),
        tooltip: baseOptions().plugins.tooltip,
      },
    }),
  });
}

function renderDonut(canvasId, legendId, obj) {
  const el = $(canvasId);
  if (!el) return;
  const S = series();
  const entries = Object.entries(obj).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const total = entries.reduce((s, [, v]) => s + v, 0);

  if (!entries.length) {
    if (legendId) $(legendId).innerHTML = '<p class="text-slate-400 text-center py-2">No data</p>';
    return;
  }

  charts[canvasId] = new Chart(el, {
    type: 'doughnut',
    data: {
      labels: entries.map(([k]) => label(k)),
      datasets: [{
        data: entries.map(([, v]) => v),
        backgroundColor: entries.map((_, i) => S[i % S.length]),
        borderColor: cssVar('--surface'),
        borderWidth: 2,
        hoverOffset: 4,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '64%',
      plugins: { legend: { display: false }, tooltip: baseOptions().plugins.tooltip },
    },
  });

  if (legendId) {
    $(legendId).innerHTML = legendRow(entries.map(([k, v], i) => ({ label: label(k), value: v, color: S[i % S.length] })), total);
  }
}

// ── USERS ────────────────────────────────────────────────────────────────────
function renderUsers(d) {
  if (!d) return;
  const S = series();
  const isServer = activeSource() === 'server';
  const t = d.totals || {};

  $('us-kpis').innerHTML = isServer
    ? kpi([
        { label: 'Visitors', value: n(t.visitors), icon: 'users', color: S[0], hint: 'Daily hash of IP + user agent' },
        { label: 'Requests', value: n(t.hits), icon: 'server', color: S[2], hint: `${n(t.pages)} page loads` },
        { label: 'Requests / visitor', value: t.visitors ? (t.hits / t.visitors).toFixed(1) : '0', icon: 'bolt', color: S[6], hint: 'Average over the period' },
        { label: 'Bot traffic', value: n(t.botHits), icon: 'alert', color: S[3], hint: 'Excluded from all other numbers' },
      ])
    : kpi([
        { label: 'Unique users', value: n(t.users), icon: 'users', color: S[0], hint: `${n(t.activeUsers)} active profiles` },
        { label: 'New', value: n(t.newUsers), icon: 'spark', color: S[2], hint: 'First seen in this period' },
        { label: 'Returning', value: n(t.returningUsers), icon: 'check', color: S[6], hint: t.activeUsers ? pct(t.returningUsers, t.activeUsers) + '% of active users' : '—' },
        { label: 'Visits / user', value: t.users ? (t.visits / t.users).toFixed(1) : '0', icon: 'clock', color: S[3], hint: `${n(t.sessions)} sessions total` },
      ]);

  $('us-heat-note').textContent = isServer ? 'Server time (UTC)' : "Visitor's own local time";
  renderHeatmap(d.heatmap || []);
  renderHourly(d.hourly || []);

  // Return-frequency histogram (frontend only — the server has no cross-day id)
  const freqEl = $('chart-freq');
  if (isServer) {
    freqEl.parentElement.parentElement.classList.add('hidden');
  } else {
    freqEl.parentElement.parentElement.classList.remove('hidden');
    const order = ['1', '2', '3-5', '6-10', '11-30', '30+'];
    const map = {};
    for (const f of d.freq || []) map[f.bucket] = f.n;
    charts.freq = new Chart(freqEl, {
      type: 'bar',
      data: {
        labels: order,
        datasets: [{ label: 'Users', data: order.map((k) => map[k] || 0), backgroundColor: S[0], borderRadius: 4, borderSkipped: false, maxBarThickness: 34 }],
      },
      options: baseOptions(),
    });
  }

  // Visitor table is frontend-only
  const table = $('vis-tbody').closest('.card');
  table.classList.toggle('hidden', isServer);
}

function renderHeatmap(rows) {
  const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const grid = Array.from({ length: 7 }, () => new Array(24).fill(0));
  let max = 0;
  for (const r of rows) {
    // SQLite/JS weekday 0=Sunday → shift so Monday leads
    const day = ((r.d + 6) % 7);
    if (day < 0 || day > 6 || r.h < 0 || r.h > 23) continue;
    grid[day][r.h] = r.n;
    if (r.n > max) max = r.n;
  }

  const steps = ramp();
  const cell = (v) => {
    if (!v) return isDark ? 'rgba(148,163,184,.10)' : 'rgba(100,116,139,.10)';
    const idx = Math.min(steps.length - 1, Math.floor((v / max) * (steps.length - 1) + 0.5));
    return steps[idx];
  };

  let html = '<div class="overflow-x-auto"><div style="min-width:520px">';
  html += '<div class="grid gap-1" style="grid-template-columns:34px repeat(24,1fr)">';
  html += '<span></span>' + Array.from({ length: 24 }, (_, h) =>
    `<span class="text-[9px] text-slate-400 text-center">${h % 3 === 0 ? h : ''}</span>`).join('');
  for (let d = 0; d < 7; d++) {
    html += `<span class="text-[10px] text-slate-400 self-center">${DAYS[d]}</span>`;
    for (let h = 0; h < 24; h++) {
      const v = grid[d][h];
      html += `<div class="heat-cell" style="background:${cell(v)}" title="${DAYS[d]} ${h}:00 — ${n(v)}"></div>`;
    }
  }
  html += '</div>';
  html += `<div class="flex items-center gap-2 mt-3 text-[10px] text-slate-400">
      <span>Less</span>
      ${steps.map((c) => `<span class="w-4 h-2.5 rounded-sm" style="background:${c}"></span>`).join('')}
      <span>More</span>
      <span class="ml-auto tabular-nums">peak ${n(max)}</span>
    </div></div></div>`;
  $('us-heatmap').innerHTML = html;
}

function renderHourly(rows) {
  const el = $('chart-hourly');
  if (!el) return;
  const map = {};
  for (const r of rows) map[r.h] = r.n;
  const S = series();
  charts.hourly = new Chart(el, {
    type: 'bar',
    data: {
      labels: Array.from({ length: 24 }, (_, h) => (h % 2 === 0 ? h + ':00' : '')),
      datasets: [{ label: 'Events', data: Array.from({ length: 24 }, (_, h) => map[h] || 0), backgroundColor: S[0], borderRadius: 4, borderSkipped: false, maxBarThickness: 22 }],
    },
    options: baseOptions(),
  });
}

async function loadVisitors(page, silent) {
  if (!token) return;
  page = Math.max(1, page || 1);
  const params = new URLSearchParams({
    page,
    limit: 25,
    sort: $('vis-sort').value,
    country: $('vis-country').value,
  });
  const data = await apiFetch('/api/admin/visitors?' + params);
  if (!data) return;
  visPage = data.page || 1;

  const sel = $('vis-country');
  if (sel.options.length <= 1 && data.countries) {
    sel.innerHTML = '<option value="all">All countries</option>' +
      data.countries.map((c) => `<option value="${esc(c)}">${flag(c)} ${esc(countryName(c))}</option>`).join('');
  }

  $('vis-count').textContent = n(data.total);
  $('vis-tbody').innerHTML = (data.rows || []).length
    ? data.rows.map((r) => `
        <tr onclick="openVisitor('${esc(r.anon_id)}')" class="border-b border-slate-100 dark:border-slate-700/60 hover:bg-slate-50 dark:hover:bg-slate-700/40 cursor-pointer">
          <td class="px-5 py-3">
            <span class="font-mono text-xs">${esc(r.anon_id.slice(0, 10))}</span>
            ${r.pwa ? '<span class="ml-1.5 text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#2a78d6]/10 text-[#2a78d6]">PWA</span>' : ''}
          </td>
          <td class="px-4 py-3 text-xs">${flag(r.country)} <span class="text-slate-500">${esc(countryName(r.country))}</span></td>
          <td class="px-4 py-3 text-xs text-slate-500 hidden md:table-cell">${esc(label(r.device))}</td>
          <td class="px-4 py-3 text-right tabular-nums">${n(r.visits)}</td>
          <td class="px-4 py-3 text-right tabular-nums hidden sm:table-cell">${r.subs_count == null ? '—' : n(r.subs_count)}</td>
          <td class="px-4 py-3 text-right tabular-nums font-semibold">${r.monthly_usd == null ? '—' : money(r.monthly_usd)}</td>
          <td class="px-4 py-3 text-xs text-slate-500 hidden lg:table-cell">${timeAgo(r.last_seen)}</td>
        </tr>`).join('')
    : '<tr><td colspan="7" class="px-5 py-10 text-center text-slate-400 text-sm">No visitors yet — data appears once someone opens the app with sharing enabled.</td></tr>';

  const pages = Math.max(1, Math.ceil((data.total || 0) / (data.limit || 25)));
  $('vis-page-info').textContent = `Page ${visPage} of ${pages} · ${n(data.total)} visitors`;
  $('vis-prev').disabled = visPage <= 1;
  $('vis-next').disabled = visPage >= pages;
  if (!silent) window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
}

async function openVisitor(anonId) {
  const d = await apiFetch('/api/admin/visitors/' + encodeURIComponent(anonId));
  if (!d) return;
  const p = d.profile;
  const rowsHtml = (d.items || []).length
    ? d.items.map((i) => `
        <tr class="border-b border-slate-100 dark:border-slate-700/60">
          <td class="py-2 pr-2">${esc(i.name || i.domain || '—')}</td>
          <td class="py-2 pr-2 text-xs text-slate-500">${esc(i.cycle || '')}</td>
          <td class="py-2 text-right tabular-nums">${money(i.monthly_usd)}</td>
        </tr>`).join('')
    : '<tr><td colspan="3" class="py-4 text-center text-slate-400 text-sm">No subscription snapshot</td></tr>';

  $('visitor-body').innerHTML = `
    <div class="flex items-center gap-3">
      <div class="w-11 h-11 rounded-xl bg-[#2a78d6]/10 text-[#2a78d6] flex items-center justify-center font-bold text-sm">${esc((p.country || '??').toUpperCase())}</div>
      <div class="min-w-0">
        <p class="font-mono text-xs truncate">${esc(p.anon_id)}</p>
        <p class="text-xs text-slate-500">${esc(countryName(p.country))} · ${esc(p.tz || 'unknown tz')} · ${esc(p.lang || '—')}</p>
      </div>
    </div>

    <div class="grid grid-cols-2 gap-3 text-sm">
      ${[['Visits', n(p.visits)], ['Sessions', n(p.sessions)],
         ['First seen', dateTime(p.first_seen)], ['Last seen', timeAgo(p.last_seen)],
         ['Device', label(p.device) + ' · ' + label(p.os)], ['Browser', label(p.browser)],
         ['Currency', p.currency || '—'], ['Installed PWA', p.pwa ? 'yes' : 'no']]
        .map(([k, v]) => `<div class="bg-slate-50 dark:bg-slate-700/40 rounded-xl px-3 py-2">
            <p class="text-[10px] uppercase tracking-wider text-slate-400 font-bold">${k}</p>
            <p class="font-semibold text-sm mt-0.5">${esc(v)}</p></div>`).join('')}
    </div>

    <div>
      <div class="flex items-baseline justify-between mb-2">
        <h4 class="font-semibold text-sm">Subscriptions</h4>
        <span class="text-sm font-bold tabular-nums">${money(p.monthly_usd)}<span class="text-xs font-normal text-slate-400">/mo</span></span>
      </div>
      <table class="w-full text-sm"><tbody>${rowsHtml}</tbody></table>
    </div>

    ${(d.features || []).length ? `<div>
      <h4 class="font-semibold text-sm mb-2">Features used</h4>
      <div class="space-y-2">${barList(d.features.map((f) => ({ label: label(f.name), value: f.n })), { color: series()[2] })}</div>
    </div>` : ''}

    <button onclick="forgetVisitor('${esc(p.anon_id)}')"
      class="w-full py-2.5 text-xs font-semibold border border-[#d03b3b]/50 text-[#d03b3b] hover:bg-[#d03b3b]/10 rounded-xl transition">
      Delete all data for this visitor
    </button>`;
  $('visitor-modal').classList.remove('hidden');
}

function closeVisitor() { $('visitor-modal').classList.add('hidden'); }

async function forgetVisitor(anonId) {
  if (!confirm('Delete every stored event, profile and snapshot for this visitor?')) return;
  await apiFetch('/api/admin/visitors/' + encodeURIComponent(anonId), { method: 'DELETE' });
  closeVisitor();
  toast('Visitor data deleted');
  refresh();
}

// ── GEO ──────────────────────────────────────────────────────────────────────
function renderGeo(d) {
  if (!d) return;
  const isServer = activeSource() === 'server';
  const countries = d.countries || [];
  const total = countries.reduce((s, c) => s + c.visits, 0);

  $('geo-count').textContent = countries.length + ' countries';
  $('geo-tbody').innerHTML = countries.length
    ? countries.map((c) => `
        <tr class="border-b border-slate-100 dark:border-slate-700/60">
          <td class="px-5 py-2.5"><span class="mr-1.5">${flag(c.code)}</span>${esc(countryName(c.code))}</td>
          <td class="px-4 py-2.5 text-right tabular-nums">${n(c.users)}</td>
          <td class="px-4 py-2.5 text-right tabular-nums font-semibold">${n(c.visits)}</td>
          <td class="px-4 py-2.5">
            <div class="flex items-center gap-2">
              <div class="bar-track h-1.5 flex-1"><div class="bar-fill" style="width:${Math.max(2, pct(c.visits, total))}%;background:${series()[0]}"></div></div>
              <span class="text-xs text-slate-400 tabular-nums w-9 text-right">${pct(c.visits, total)}%</span>
            </div>
          </td>
        </tr>`).join('')
    : '<tr><td colspan="4" class="px-5 py-10 text-center text-slate-400 text-sm">No country data yet</td></tr>';

  const S = series();
  if (isServer) {
    $('geo-b1-title').textContent = 'Browsers';
    $('geo-b1').innerHTML = barList(Object.entries(d.browsers || {}).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => ({ label: label(k), value: v })), { color: S[1] });
    $('geo-b2-title').textContent = 'Operating systems';
    $('geo-b2').innerHTML = barList(Object.entries(d.os || {}).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => ({ label: label(k), value: v })), { color: S[2] });
    $('geo-b3-title').textContent = 'Devices';
    $('geo-b3').innerHTML = barList(Object.entries(d.devices || {}).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ label: label(k), value: v })), { color: S[6] });
  } else {
    $('geo-b1-title').textContent = 'Languages';
    $('geo-b1').innerHTML = barList((d.languages || []).slice(0, 8).map((l) => ({ label: l.code, value: l.n })), { color: S[1] });
    $('geo-b2-title').textContent = 'Timezones';
    $('geo-b2').innerHTML = barList((d.timezones || []).slice(0, 8).map((z) => ({ label: z.code, value: z.n })), { color: S[2] });
    $('geo-b3-title').textContent = 'Currencies';
    $('geo-b3').innerHTML = barList((d.currencies || []).slice(0, 8).map((c) => ({ label: c.code, value: c.n })), { color: S[6] });
  }
}

// ── FEATURES ─────────────────────────────────────────────────────────────────
function renderFeatures(d) {
  if (!d) return;
  const S = series();
  const isServer = activeSource() === 'server';
  const features = d.features || [];
  const byName = {};
  for (const f of features) byName[f.name] = f;

  const RECOG = [
    { key: 'voice', title: 'Voice', desc: 'Speech → subscriptions', color: S[0], icon: 'bolt' },
    { key: 'photo', title: 'Photo', desc: 'Screenshot recognition', color: S[2], icon: 'eye' },
    { key: 'text',  title: 'Text',  desc: 'Pasted text parsing', color: S[6], icon: 'list' },
  ];
  const recogTotal = RECOG.reduce((s, r) => s + ((byName[r.key] || {}).n || 0), 0);

  $('ft-recognition').innerHTML = RECOG.map((r) => {
    const row = byName[r.key] || { n: 0, users: 0 };
    return `
      <div class="card bg-white dark:bg-slate-800 rounded-2xl p-5 border border-slate-200 dark:border-slate-700">
        <div class="flex items-start justify-between mb-3">
          <div>
            <p class="font-bold">${r.title}</p>
            <p class="text-[11px] text-slate-400">${r.desc}</p>
          </div>
          <span class="w-9 h-9 rounded-xl flex items-center justify-center" style="background:${r.color}1a;color:${r.color}">
            <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8">${ICONS[r.icon]}</svg>
          </span>
        </div>
        <div class="text-3xl font-black tabular-nums">${n(row.n)}</div>
        <div class="text-xs text-slate-500 mt-1">${n(row.users)} ${isServer ? 'visitors' : 'users'} · ${pct(row.n, recogTotal)}% of imports</div>
        <div class="bar-track h-1.5 mt-3"><div class="bar-fill" style="width:${Math.max(2, pct(row.n, recogTotal))}%;background:${r.color}"></div></div>
      </div>`;
  }).join('');

  // All features — horizontal bars, one color (magnitude, not identity)
  const el = $('chart-features');
  const top = features.slice(0, 12);
  if (top.length) {
    charts.features = new Chart(el, {
      type: 'bar',
      data: {
        labels: top.map((f) => label(f.name)),
        datasets: [{ label: 'Uses', data: top.map((f) => f.n), backgroundColor: S[0], borderRadius: 4, borderSkipped: false, maxBarThickness: 18 }],
      },
      options: baseOptions({
        indexAxis: 'y',
        scales: {
          x: { beginAtZero: true, grid: { color: cssVar('--grid'), drawTicks: false }, ticks: { color: cssVar('--axis'), font: { size: 10 }, precision: 0 }, border: { display: false } },
          y: { grid: { display: false }, ticks: { color: cssVar('--ink-2'), font: { size: 11 } }, border: { display: false } },
        },
      }),
    });
    el.parentElement.style.height = Math.max(240, top.length * 30) + 'px';
  }

  $('ft-table-title').textContent = isServer ? 'Server-side endpoint usage' : 'Client-reported usage';
  $('ft-tbody').innerHTML = features.length
    ? features.map((f) => `
        <tr class="border-b border-slate-100 dark:border-slate-700/60">
          <td class="px-5 py-2.5">${esc(label(f.name))}</td>
          <td class="px-4 py-2.5 text-right tabular-nums font-semibold">${n(f.n)}</td>
          <td class="px-4 py-2.5 text-right tabular-nums">${n(f.users)}</td>
          <td class="px-4 py-2.5 text-right tabular-nums text-slate-500">${f.users ? (f.n / f.users).toFixed(1) : '—'}</td>
        </tr>`).join('')
    : '<tr><td colspan="4" class="px-5 py-10 text-center text-slate-400 text-sm">No feature events in this period</td></tr>';

  // Views are frontend-only
  const viewsCard = $('ft-views-card');
  viewsCard.classList.toggle('hidden', isServer);
  if (!isServer) {
    const views = Object.entries(d.views || {}).sort((a, b) => b[1] - a[1]);
    $('ft-views').innerHTML = barList(views.map(([k, v]) => ({ label: label(k), value: v })), { color: S[6] });
  }
}

// ── AI ───────────────────────────────────────────────────────────────────────
function renderAI(d) {
  if (!d) return;
  const S = series();
  const t = d.totals || {};
  const models = d.aiByModel || [];
  const cost = models.reduce((s, m) => s + (m.cost || 0), 0);

  $('ai-kpis').innerHTML = kpi([
    { label: 'AI requests', value: n(t.aiTotal), icon: 'chip', color: S[0], hint: 'Across every provider' },
    { label: 'Success rate', value: t.aiTotal ? pct(t.aiSuccess, t.aiTotal) + '%' : '—', icon: 'check', color: S[5], hint: `${n(t.aiSuccess)} succeeded` },
    { label: 'Failures', value: n(t.aiError), icon: 'alert', color: t.aiError ? '#d03b3b' : S[2], hint: t.aiError ? 'See the breakdown below' : 'No failures' },
    { label: 'Estimated cost', value: money(cost), icon: 'coin', color: S[3], hint: 'Token pricing from analytics.js' },
  ]);

  const el = $('chart-models');
  const top = models.slice(0, 12);
  if (top.length) {
    charts.models = new Chart(el, {
      type: 'bar',
      data: {
        labels: top.map((m) => `${m.provider}/${m.model}`),
        datasets: [
          { label: 'Success', data: top.map((m) => m.success || 0), backgroundColor: S[0], borderRadius: 4, borderSkipped: false, maxBarThickness: 18, stack: 'a', borderColor: cssVar('--surface'), borderWidth: { right: 2 } },
          { label: 'Errors',  data: top.map((m) => m.errors || 0),  backgroundColor: '#d03b3b', borderRadius: 4, borderSkipped: false, maxBarThickness: 18, stack: 'a' },
        ],
      },
      options: baseOptions({
        indexAxis: 'y',
        plugins: {
          legend: legendConfig(),
          tooltip: baseOptions().plugins.tooltip,
        },
        scales: {
          x: { stacked: true, beginAtZero: true, grid: { color: cssVar('--grid'), drawTicks: false }, ticks: { color: cssVar('--axis'), font: { size: 10 }, precision: 0 }, border: { display: false } },
          y: { stacked: true, grid: { display: false }, ticks: { color: cssVar('--ink-2'), font: { size: 10 } }, border: { display: false } },
        },
      }),
    });
    el.parentElement.style.height = Math.max(240, top.length * 32) + 'px';
  }

  renderDonut('chart-aitypes', 'ai-type-legend', d.aiByType || {});

  $('ai-models-tbody').innerHTML = models.length
    ? models.map((m) => `
        <tr class="border-b border-slate-100 dark:border-slate-700/60">
          <td class="px-5 py-2.5">
            <span class="text-xs text-slate-400">${esc(m.provider)}</span>
            <span class="font-medium">/${esc(m.model)}</span>
          </td>
          <td class="px-4 py-2.5 text-right tabular-nums font-semibold">${n(m.total)}</td>
          <td class="px-4 py-2.5 text-right tabular-nums" style="color:${S[5]}">${n(m.success)}</td>
          <td class="px-4 py-2.5 text-right tabular-nums" style="color:${m.errors ? '#d03b3b' : 'inherit'}">${n(m.errors)}</td>
          <td class="px-4 py-2.5 text-right tabular-nums">${m.total ? pct(m.success, m.total) + '%' : '—'}</td>
          <td class="px-4 py-2.5 text-right tabular-nums">${m.cost ? money(m.cost) : '—'}</td>
        </tr>`).join('')
    : '<tr><td colspan="6" class="px-5 py-10 text-center text-slate-400 text-sm">No AI requests in this period</td></tr>';

  $('ai-errors').innerHTML = (d.aiErrors || []).length
    ? d.aiErrors.map((e) => `
        <div class="px-5 py-3 flex items-center gap-3">
          <span class="w-2 h-2 rounded-full shrink-0" style="background:#d03b3b"></span>
          <div class="min-w-0">
            <p class="text-sm font-medium truncate">${esc(e.code || 'unknown error')}</p>
            <p class="text-xs text-slate-400 truncate">${esc(e.provider)}/${esc(e.model)}</p>
          </div>
          <span class="ml-auto text-sm font-bold tabular-nums">${n(e.n)}</span>
        </div>`).join('')
    : '<p class="px-5 py-8 text-center text-slate-400 text-sm">No failures in this period</p>';
}

// ── SUBSCRIPTIONS ────────────────────────────────────────────────────────────
function renderSubs(d) {
  if (!d) return;
  const S = series();
  const t = d.totals || {};

  $('sb-kpis').innerHTML = kpi([
    { label: 'Sharing users', value: n(t.users), icon: 'users', color: S[0], hint: `${n(t.subs)} subscriptions tracked` },
    { label: 'Monthly volume', value: money(t.monthly), icon: 'coin', color: S[2], hint: `${money(t.yearly)} per year` },
    { label: 'Average per user', value: money(t.avgMonthly), icon: 'wallet', color: S[6], hint: `median ${money(t.medianMonthly)} · max ${money(t.maxMonthly)}` },
    { label: 'Subs per user', value: (t.avgSubs || 0).toFixed(1), icon: 'grid', color: S[3], hint: 'Average list size' },
  ]);

  // Spend distribution
  const spendOrder = ['<$10', '$10-25', '$25-50', '$50-100', '$100-250', '$250+'];
  const spendMap = {};
  for (const b of d.spendBuckets || []) spendMap[b.bucket] = b.n;
  charts.spend = new Chart($('chart-spend'), {
    type: 'bar',
    data: { labels: spendOrder, datasets: [{ label: 'Users', data: spendOrder.map((k) => spendMap[k] || 0), backgroundColor: S[0], borderRadius: 4, borderSkipped: false, maxBarThickness: 40 }] },
    options: baseOptions(),
  });

  const countOrder = ['1-2', '3-5', '6-10', '11-20', '20+'];
  const countMap = {};
  for (const b of d.countBuckets || []) countMap[b.bucket] = b.n;
  charts.subcount = new Chart($('chart-subcount'), {
    type: 'bar',
    data: { labels: countOrder, datasets: [{ label: 'Users', data: countOrder.map((k) => countMap[k] || 0), backgroundColor: S[2], borderRadius: 4, borderSkipped: false, maxBarThickness: 40 }] },
    options: baseOptions(),
  });

  // Services
  const services = d.topServices || [];
  const maxUsers = Math.max(1, ...services.map((s) => s.users));
  $('sb-services-count').textContent = services.length + ' services';
  $('sb-services-tbody').innerHTML = services.length
    ? services.map((s) => `
        <tr class="border-b border-slate-100 dark:border-slate-700/60">
          <td class="px-5 py-2.5">
            <span class="font-medium">${esc(s.name)}</span>
            ${s.domain ? `<span class="block text-[11px] text-slate-400">${esc(s.domain)}</span>` : ''}
          </td>
          <td class="px-4 py-2.5 text-right tabular-nums font-semibold">${n(s.users)}</td>
          <td class="px-4 py-2.5 text-right tabular-nums">${money(s.avgPrice)}</td>
          <td class="px-4 py-2.5 text-right tabular-nums">${money(s.monthly)}</td>
          <td class="px-4 py-2.5 hidden sm:table-cell">
            <div class="bar-track h-1.5"><div class="bar-fill" style="width:${Math.max(3, (s.users / maxUsers) * 100)}%;background:${S[0]}"></div></div>
          </td>
        </tr>`).join('')
    : '<tr><td colspan="5" class="px-5 py-10 text-center text-slate-400 text-sm">No snapshots yet — they arrive once users with sharing enabled open the app.</td></tr>';

  // Categories
  const cats = (d.byCategory || []).slice(0, 12);
  if (cats.length) {
    charts.categories = new Chart($('chart-categories'), {
      type: 'bar',
      data: { labels: cats.map((c) => c.name), datasets: [{ label: 'Monthly $', data: cats.map((c) => c.monthly), backgroundColor: S[0], borderRadius: 4, borderSkipped: false, maxBarThickness: 18 }] },
      options: baseOptions({
        indexAxis: 'y',
        plugins: {
          legend: { display: false },
          tooltip: Object.assign(baseOptions().plugins.tooltip, {
            callbacks: { label: (c) => ' ' + money(c.parsed.x) + ' / month' },
          }),
        },
        scales: {
          x: { beginAtZero: true, grid: { color: cssVar('--grid'), drawTicks: false }, ticks: { color: cssVar('--axis'), font: { size: 10 }, callback: (v) => '$' + v }, border: { display: false } },
          y: { grid: { display: false }, ticks: { color: cssVar('--ink-2'), font: { size: 11 } }, border: { display: false } },
        },
      }),
    });
    $('chart-categories').parentElement.style.height = Math.max(240, cats.length * 30) + 'px';
  }

  const cycleObj = {};
  for (const c of d.byCycle || []) cycleObj[c.name] = c.count;
  renderDonut('chart-cycles', 'sb-cycle-legend', cycleObj);

  // Spend trend
  const trend = d.trend || [];
  charts.spendTrend = new Chart($('chart-spend-trend'), {
    type: 'line',
    data: {
      labels: trend.length ? trend.map((p) => new Date(p.bucket).toLocaleDateString('en', { month: 'short', day: 'numeric' })) : ['No data'],
      datasets: [{
        label: 'Average monthly spend',
        data: trend.length ? trend.map((p) => p.avgMonthly) : [0],
        borderColor: S[2], backgroundColor: 'transparent', borderWidth: 2, tension: 0.35,
        pointRadius: 0, pointHoverRadius: 4, pointHoverBackgroundColor: S[2],
      }],
    },
    options: baseOptions({
      plugins: {
        legend: { display: false },
        tooltip: Object.assign(baseOptions().plugins.tooltip, { callbacks: { label: (c) => ' ' + money(c.parsed.y) + ' avg' } }),
      },
      scales: {
        x: { grid: { display: false }, ticks: { color: cssVar('--axis'), font: { size: 10 } }, border: { color: cssVar('--grid') } },
        y: { beginAtZero: true, grid: { color: cssVar('--grid'), drawTicks: false }, ticks: { color: cssVar('--axis'), font: { size: 10 }, callback: (v) => '$' + v }, border: { display: false } },
      },
    }),
  });

  $('sb-country-tbody').innerHTML = (d.byCountry || []).length
    ? d.byCountry.map((c) => `
        <tr class="border-b border-slate-100 dark:border-slate-700/60">
          <td class="px-5 py-2.5">${flag(c.code)} ${esc(countryName(c.code))}</td>
          <td class="px-4 py-2.5 text-right tabular-nums">${n(c.users)}</td>
          <td class="px-4 py-2.5 text-right tabular-nums">${money(c.avgMonthly)}</td>
          <td class="px-4 py-2.5 text-right tabular-nums font-semibold">${money(c.monthly)}</td>
        </tr>`).join('')
    : '<tr><td colspan="4" class="px-5 py-8 text-center text-slate-400 text-sm">No data</td></tr>';
}

// ── LOGS ─────────────────────────────────────────────────────────────────────
function setLogTab(tab) {
  logTab = tab;
  document.querySelectorAll('[data-logtab]').forEach((b) => b.classList.toggle('active', b.dataset.logtab === tab));
  document.querySelectorAll('[data-logpane]').forEach((p) => p.classList.toggle('hidden', p.dataset.logpane !== tab));
  loadLogTab();
}

async function loadLogTab() {
  document.querySelectorAll('[data-logtab]').forEach((b) => b.classList.toggle('active', b.dataset.logtab === logTab));
  document.querySelectorAll('[data-logpane]').forEach((p) => p.classList.toggle('hidden', p.dataset.logpane !== logTab));
  if (logTab === 'ai')     return loadAiLogs(aiLogsPage);
  if (logTab === 'hits')   return loadHits(hitsPage);
  if (logTab === 'errors') return loadErrors();
  if (logTab === 'links')  return loadLinks();
}

async function loadAiLogs(page) {
  page = Math.max(1, page || 1);
  const params = new URLSearchParams({
    page,
    limit: $('log-size').value,
    status: $('log-status').value,
    provider: $('log-provider').value,
    model: $('log-model').value,
    type: $('log-type').value,
  });
  const d = await apiFetch('/api/admin/ai-logs?' + params);
  if (!d) return;
  aiLogsPage = d.page || 1;

  fillSelect('log-provider', d.providers, 'All providers');
  fillSelect('log-model', d.models, 'All models');
  fillSelect('log-type', d.types, 'All types');

  $('ai-log-count').textContent = n(d.total);
  $('ai-logs-tbody').innerHTML = (d.logs || []).length
    ? d.logs.map((l) => `
        <tr class="border-b border-slate-100 dark:border-slate-700/60">
          <td class="px-4 py-2.5 text-xs text-slate-500 whitespace-nowrap">${dateTime(l.ts)}</td>
          <td class="px-4 py-2.5 text-xs">${esc(l.req_type)}</td>
          <td class="px-4 py-2.5 text-xs">${esc(l.provider)}</td>
          <td class="px-4 py-2.5 text-xs font-medium">${esc(l.model)}</td>
          <td class="px-4 py-2.5 text-xs text-slate-500 hidden sm:table-cell">#${l.key_index}</td>
          <td class="px-4 py-2.5">
            <span class="text-[11px] font-bold px-2 py-0.5 rounded-full ${l.status === 'success' ? 'bg-[#0ca30c]/10 text-[#0ca30c]' : 'bg-[#d03b3b]/10 text-[#d03b3b]'}">${esc(l.status)}</span>
          </td>
          <td class="px-4 py-2.5 text-xs text-slate-500 hidden lg:table-cell max-w-xs truncate" title="${esc(l.error_msg || '')}">${esc(l.error_code || l.error_msg || '')}</td>
        </tr>`).join('')
    : '<tr><td colspan="7" class="px-4 py-10 text-center text-slate-400 text-sm">No AI requests logged</td></tr>';

  const pages = Math.max(1, Math.ceil((d.total || 0) / (d.limit || 25)));
  $('ai-logs-info').textContent = `Page ${aiLogsPage} of ${pages} · ${n(d.total)} records`;
  $('ai-logs-prev').disabled = aiLogsPage <= 1;
  $('ai-logs-next').disabled = aiLogsPage >= pages;
}

function fillSelect(id, values, allLabel) {
  const sel = $(id);
  if (!sel || !values || sel.options.length > 1) return;
  sel.innerHTML = `<option value="all">${allLabel}</option>` +
    values.map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join('');
}

async function loadHits(page) {
  page = Math.max(1, page || 1);
  const params = new URLSearchParams({
    page, limit: 50,
    kind: $('hit-kind').value,
    bots: $('hit-bots').checked ? '1' : '0',
  });
  const d = await apiFetch('/api/admin/hits?' + params);
  if (!d) return;
  hitsPage = d.page || 1;

  $('hit-count').textContent = n(d.total);
  $('hits-tbody').innerHTML = (d.logs || []).length
    ? d.logs.map((h) => `
        <tr class="border-b border-slate-100 dark:border-slate-700/60">
          <td class="px-4 py-2.5 text-xs text-slate-500 whitespace-nowrap">${dateTime(h.ts)}</td>
          <td class="px-4 py-2.5 text-xs font-mono max-w-[220px] truncate" title="${esc(h.path)}">${esc(h.method)} ${esc(h.path)}</td>
          <td class="px-4 py-2.5 text-xs hidden sm:table-cell">${h.feature ? esc(label(h.feature)) : '—'}</td>
          <td class="px-4 py-2.5">
            <span class="text-[11px] font-bold px-2 py-0.5 rounded-full ${h.status < 400 ? 'bg-[#0ca30c]/10 text-[#0ca30c]' : 'bg-[#d03b3b]/10 text-[#d03b3b]'}">${h.status}</span>
          </td>
          <td class="px-4 py-2.5 text-xs text-right tabular-nums text-slate-500 hidden sm:table-cell">${n(h.dur)} ms</td>
          <td class="px-4 py-2.5 text-xs hidden md:table-cell">${flag(h.country)}</td>
          <td class="px-4 py-2.5 text-xs text-slate-500 hidden lg:table-cell">${esc(label(h.device))}${h.bot ? ' · bot' : ''}</td>
        </tr>`).join('')
    : '<tr><td colspan="7" class="px-4 py-10 text-center text-slate-400 text-sm">No server hits logged</td></tr>';

  const pages = Math.max(1, Math.ceil((d.total || 0) / (d.limit || 50)));
  $('hits-info').textContent = `Page ${hitsPage} of ${pages} · ${n(d.total)} records`;
  $('hits-prev').disabled = hitsPage <= 1;
  $('hits-next').disabled = hitsPage >= pages;
}

async function loadErrors() {
  const d = await apiFetch('/api/admin/errors');
  if (!d) return;
  const errors = d.errors || [];
  $('err-count').textContent = n(errors.length);
  $('errors-list').innerHTML = errors.length
    ? errors.map((e) => `
        <div class="px-5 py-3">
          <div class="flex items-start gap-3">
            <span class="w-2 h-2 rounded-full mt-1.5 shrink-0" style="background:#d03b3b"></span>
            <div class="min-w-0 flex-1">
              <p class="text-sm font-medium">${esc(e.context || 'unknown')}</p>
              <p class="text-xs text-slate-500 break-words">${esc(e.msg || '')}</p>
            </div>
            <span class="text-xs text-slate-400 whitespace-nowrap">${timeAgo(e.ts)}</span>
          </div>
        </div>`).join('')
    : '<p class="px-5 py-10 text-center text-slate-400 text-sm">No errors recorded</p>';
}

async function loadLinks() {
  const d = await apiFetch('/api/admin/links');
  if (!d) return;
  const links = d.links || [];
  $('links-count').textContent = n(links.length);
  $('links-tbody').innerHTML = links.length
    ? links.map((l) => `
        <tr class="border-b border-slate-100 dark:border-slate-700/60">
          <td class="px-5 py-2.5"><a href="/app/?s=${encodeURIComponent(l.id)}" target="_blank" rel="noopener" class="text-[#2a78d6] font-medium hover:underline">/app/?s=${esc(l.id)}</a></td>
          <td class="px-5 py-2.5 text-xs text-slate-500 max-w-md truncate hidden sm:table-cell">${esc((l.long_url || '').slice(0, 120))}</td>
          <td class="px-5 py-2.5 text-xs text-slate-500 whitespace-nowrap">${timeAgo(l.created_at)}</td>
          <td class="px-5 py-2.5 text-right">
            <button onclick="deleteLink('${esc(l.id)}')" class="p-1.5 rounded-lg text-slate-400 hover:text-[#d03b3b] hover:bg-[#d03b3b]/10 transition">
              <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.9 12a2 2 0 01-2 1.9H7.9a2 2 0 01-2-1.9L5 7m5 4v6m4-6v6M4 7h16M9 7V4a1 1 0 011-1h4a1 1 0 011 1v3"/></svg>
            </button>
          </td>
        </tr>`).join('')
    : '<tr><td colspan="4" class="px-5 py-10 text-center text-slate-400 text-sm">No short links yet</td></tr>';
}

async function deleteLink(id) {
  if (!confirm('Delete this short link?')) return;
  await apiFetch('/api/admin/links/' + encodeURIComponent(id), { method: 'DELETE' });
  loadLinks();
}

// ── SETTINGS ─────────────────────────────────────────────────────────────────
async function loadSettings() {
  const [s, info] = await Promise.all([
    apiFetch('/api/admin/settings'),
    apiFetch('/api/admin/db-info'),
  ]);
  if (s) $('settings-retention').value = s.retentionDays || 30;
  if (info) renderDbInfo(info);
  loadAiSettings();
}

async function loadAiSettings() {
  const st = await apiFetch('/api/admin/ai');
  if (st) renderAiStatus(st);
}

function renderAiStatus(st) {
  const badge = $('ai-status-badge');
  badge.textContent = st.configured ? '● Active' : '● No key';
  badge.className = 'ml-auto text-xs font-semibold ' + (st.configured ? 'text-[#0ca30c]' : 'text-[#d03b3b]');
  const src = { dashboard: 'saved here', env: 'from ZAI_API_KEY (api/.env)' }[st.source];
  $('ai-status-line').innerHTML = st.configured
    ? `Key <code>${esc(st.keyHint)}</code> ${src} · model <code>${esc(st.model)}</code> · voice <code>${esc(st.asrModel)}</code>`
    : `No key — AI import is switched off and the app tells users so. Paste a key from <a class="text-[#2a78d6] hover:underline" href="https://z.ai/manage-apikey/apikey-list" target="_blank" rel="noopener">z.ai</a>.`;
  $('ai-key-remove').classList.toggle('hidden', st.source !== 'dashboard');
}

async function postAiKey(apiKey) {
  const res = await fetch('/api/admin/ai', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify({ apiKey }),
  }).catch(() => null);
  const d = res ? await res.json().catch(() => null) : null;
  if (!res || !res.ok) { toast((d && d.error) || 'Could not save the key'); return null; }
  renderAiStatus(d);
  return d;
}

async function saveAiKey(e) {
  e.preventDefault();
  const input = $('ai-key-input');
  const key = input.value.trim();
  if (!key) { toast('Paste a key first'); return; }
  const d = await postAiKey(key);
  if (d) { input.value = ''; toast('Key saved'); testAi(); }
}

async function removeAiKey() {
  if (!confirm('Remove the saved Z.AI key? The server falls back to ZAI_API_KEY from api/.env, if any.')) return;
  if (await postAiKey('')) toast('Saved key removed');
}

async function testAi() {
  const out = $('ai-test-result');
  out.className = 'text-xs text-slate-500';
  out.textContent = 'Testing…';
  const d = await apiFetch('/api/admin/ai/test', { method: 'POST' });
  if (!d) { out.classList.add('hidden'); return; }
  out.className = 'text-xs ' + (d.ok ? 'text-[#0ca30c]' : 'text-[#d03b3b]');
  out.textContent = d.ok ? `✓ ${d.model} answered in ${(d.ms / 1000).toFixed(1)} s` : `✗ ${d.error}`;
}

function renderDbInfo(info) {
  if (!info.ready) {
    $('db-info').innerHTML = '<p class="text-sm text-[#d03b3b]">Database unavailable</p>';
    return;
  }
  const rows = [
    ['Size on disk', bytes(info.size)],
    ['Frontend events', n(info.tables.events)],
    ['Server hits', n(info.tables.server_hits)],
    ['AI requests', n(info.tables.ai_requests)],
    ['Visitor profiles', n(info.tables.visitors)],
    ['Subscription items', n(info.tables.sub_items)],
  ];
  $('db-info').innerHTML = rows.map(([k, v]) => `
    <div>
      <p class="text-[10px] uppercase tracking-wider text-slate-400 font-bold">${k}</p>
      <p class="font-bold tabular-nums mt-0.5">${v}</p>
    </div>`).join('');
}

async function loadDbBadge() {
  const info = await apiFetch('/api/admin/db-info');
  if (!info || !info.ready) return;
  $('db-badge').innerHTML =
    `${n(info.tables.visitors)} visitors · ${n(info.tables.sub_items)} tracked subs<br>${bytes(info.size)} on disk`;
}

async function saveSettings() {
  const days = parseInt($('settings-retention').value, 10) || 30;
  const d = await apiFetch('/api/admin/settings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ retentionDays: days }),
  });
  if (d) {
    $('settings-retention').value = d.retentionDays;
    const msg = $('settings-saved');
    msg.classList.remove('hidden');
    setTimeout(() => msg.classList.add('hidden'), 2000);
  }
}

async function clearLogs(what) {
  const names = {
    analytics: 'all frontend events', server_hits: 'the server access log',
    ai_requests: 'the AI request log', subs: 'every subscription snapshot',
    visitors: 'every visitor profile', all: 'EVERYTHING',
  };
  if (!confirm(`Delete ${names[what] || what}? This cannot be undone.`)) return;
  const d = await apiFetch('/api/admin/clear-logs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ what }),
  });
  if (d && d.ok) {
    toast(`Deleted ${n(d.deleted)} records`);
    analytics = null; subsData = null;
    loadSettings();
    loadView();
  } else {
    toast('Delete failed');
  }
}

// Escape closes the visitor drawer
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeVisitor(); });
