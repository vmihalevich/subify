// Analytics module — fire-and-forget, fully fault-tolerant
// If DB is unavailable, events are silently dropped (never blocks the app)
//
// Two independent data sources feed the dashboard:
//   • frontend — what the browser reports (visits, sessions, features, subscription
//     snapshots). Only sent when the user keeps "Share statistics" enabled.
//   • server   — what the backend observes on its own (HTTP hits, AI requests,
//     country from IP, daily visitor hash). Never depends on the client.

const Database = require('better-sqlite3');
const fs   = require('fs');
const path = require('path');
const crypto = require('crypto');

// ── Model pricing (per 1M tokens, USD) ───────────────────────────────────────
const PRICING = {
  // Z.AI — https://docs.z.ai/guides/overview/pricing
  'glm-5.3-flash':  { in: 0.15, out: 0.50 },
  'glm-5.3-flashx': { in: 0.37, out: 1.25 },
  'glm-4.7-flash':  { in: 0,    out: 0    },
  'glm-4.6v-flash': { in: 0,    out: 0    },
};

function calcCost(model, inputTokens = 0, outputTokens = 0) {
  const p = PRICING[model];
  if (!p) return 0;
  return (inputTokens * p.in + outputTokens * p.out) / 1_000_000;
}

// ── Bot / device detection ────────────────────────────────────────────────────
const BOT_RE = /bot|crawler|spider|scraper|curl|wget|python-requests|go-http|java|axios|node-fetch|libwww|httpclient|scan|monitor|probe|ping|headless|puppeteer|playwright/i;

function detectDevice(ua = '') {
  if (!ua || BOT_RE.test(ua)) return 'bot';
  if (/iPad|Tablet|PlayBook|Silk|(Android(?!.*Mobile))/i.test(ua)) return 'tablet';
  if (/Mobile|Android|iPhone|iPod/i.test(ua)) return 'mobile';
  return 'desktop';
}

function detectBrowser(ua = '') {
  if (!ua || BOT_RE.test(ua)) return null; // bots get null
  const mob = /Mobile|Android|iPhone|iPad|iPod/i.test(ua);
  if (/Firefox\//i.test(ua)) return mob ? 'firefox_mobile' : 'firefox_desktop';
  // Chrome check must come before Safari (Chrome UA also contains "Safari")
  if (/Chrome\/|Chromium\//i.test(ua) && !/Edg\//i.test(ua)) return mob ? 'chrome_mobile' : 'chrome_desktop';
  if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) return mob ? 'safari_mobile' : 'safari_desktop';
  return mob ? 'other_mobile' : 'other_desktop';
}

function detectOS(ua = '') {
  if (!ua || BOT_RE.test(ua)) return null;
  if (/Windows NT/i.test(ua))                 return 'windows';
  if (/iPhone|iPad|iPod/i.test(ua))           return 'ios';
  if (/Mac OS X/i.test(ua))                   return 'macos';
  if (/Android/i.test(ua))                    return 'android';
  if (/Linux/i.test(ua))                      return 'linux';
  return 'other';
}

// ── SQLite setup ──────────────────────────────────────────────────────────────
let db      = null;
let dbReady = false;

// Adds a column only when it is missing — keeps existing databases working.
function ensureColumn(table, column, definition) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!cols.some(c => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

// Overridable so the databases can live on their own volume — and so the test
// suite can point at a throwaway directory instead of the working data.
const DB_DIR = process.env.SUBIFY_DB_DIR
  ? path.resolve(process.env.SUBIFY_DB_DIR)
  : path.join(__dirname, 'db');

try {
  if (!fs.existsSync(DB_DIR)) fs.mkdirSync(DB_DIR, { recursive: true });

  db = new Database(path.join(DB_DIR, 'analytics.db'));
  db.pragma('journal_mode = WAL');    // concurrent reads during writes
  db.pragma('synchronous  = NORMAL'); // safe + fast
  db.pragma('cache_size   = -8000');  // 8 MB page cache

  db.exec(`
    CREATE TABLE IF NOT EXISTS events (
      id   INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT    NOT NULL,
      meta TEXT,
      ts   INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_events_type_ts ON events(type, ts);
    CREATE INDEX IF NOT EXISTS idx_events_ts      ON events(ts);

    CREATE TABLE IF NOT EXISTS ai_requests (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      ts         INTEGER NOT NULL,
      req_type   TEXT NOT NULL,
      provider   TEXT NOT NULL,
      model      TEXT NOT NULL,
      key_index  INTEGER NOT NULL DEFAULT 0,
      status     TEXT NOT NULL,
      error_code TEXT,
      error_msg  TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_ai_req_ts       ON ai_requests(ts);
    CREATE INDEX IF NOT EXISTS idx_ai_req_provider ON ai_requests(provider, model, ts);
    CREATE INDEX IF NOT EXISTS idx_ai_req_status   ON ai_requests(status, ts);

    CREATE TABLE IF NOT EXISTS settings (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    -- Anonymous visitor profile, built from frontend events (anon id lives in
    -- the browser's localStorage and is wiped when the user opts out).
    CREATE TABLE IF NOT EXISTS visitors (
      anon_id     TEXT PRIMARY KEY,
      first_seen  INTEGER NOT NULL,
      last_seen   INTEGER NOT NULL,
      visits      INTEGER NOT NULL DEFAULT 0,
      sessions    INTEGER NOT NULL DEFAULT 0,
      country     TEXT,
      tz          TEXT,
      lang        TEXT,
      device      TEXT,
      browser     TEXT,
      os          TEXT,
      currency    TEXT,
      pwa         INTEGER NOT NULL DEFAULT 0,
      subs_count  INTEGER,
      monthly_usd REAL
    );
    CREATE INDEX IF NOT EXISTS idx_visitors_last  ON visitors(last_seen);
    CREATE INDEX IF NOT EXISTS idx_visitors_first ON visitors(first_seen);

    -- One row per reported subscription list state (throttled to ~1/day/user).
    CREATE TABLE IF NOT EXISTS sub_snapshots (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      ts          INTEGER NOT NULL,
      anon_id     TEXT NOT NULL,
      country     TEXT,
      currency    TEXT,
      subs_count  INTEGER NOT NULL DEFAULT 0,
      monthly_usd REAL    NOT NULL DEFAULT 0,
      yearly_usd  REAL    NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_snap_ts   ON sub_snapshots(ts);
    CREATE INDEX IF NOT EXISTS idx_snap_anon ON sub_snapshots(anon_id, ts);

    -- Individual services inside a snapshot. Name/domain/price only — no dates,
    -- no notes, nothing that identifies a person.
    CREATE TABLE IF NOT EXISTS sub_items (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      snapshot_id INTEGER NOT NULL,
      anon_id     TEXT    NOT NULL,
      ts          INTEGER NOT NULL,
      name        TEXT,
      domain      TEXT,
      category    TEXT,
      cycle       TEXT,
      currency    TEXT,
      price_usd   REAL    NOT NULL DEFAULT 0,
      monthly_usd REAL    NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_items_snap ON sub_items(snapshot_id);
    CREATE INDEX IF NOT EXISTS idx_items_ts   ON sub_items(ts);
    CREATE INDEX IF NOT EXISTS idx_items_name ON sub_items(name, ts);

    -- Server-observed traffic. Independent of the frontend opt-in: this is the
    -- backend's own access log, aggregated and IP-free.
    CREATE TABLE IF NOT EXISTS server_hits (
      id       INTEGER PRIMARY KEY AUTOINCREMENT,
      ts       INTEGER NOT NULL,
      kind     TEXT    NOT NULL,   -- page | api | asset
      path     TEXT    NOT NULL,
      method   TEXT,
      status   INTEGER,
      dur      INTEGER,
      country  TEXT,
      device   TEXT,
      browser  TEXT,
      os       TEXT,
      vid      TEXT,               -- daily hash(ip+ua+salt+date), never an IP
      bot      INTEGER NOT NULL DEFAULT 0,
      feature  TEXT                -- voice | photo | text | share | logo | rates | tips
    );
    CREATE INDEX IF NOT EXISTS idx_hits_ts      ON server_hits(ts);
    CREATE INDEX IF NOT EXISTS idx_hits_kind    ON server_hits(kind, ts);
    CREATE INDEX IF NOT EXISTS idx_hits_vid     ON server_hits(vid, ts);
    CREATE INDEX IF NOT EXISTS idx_hits_feature ON server_hits(feature, ts);
  `);

  // Columns added after the first release
  ensureColumn('events', 'anon_id',   'TEXT');
  ensureColumn('events', 'country',   'TEXT');
  ensureColumn('events', 'src',       "TEXT NOT NULL DEFAULT 'frontend'");
  ensureColumn('events', 'local_hour', 'INTEGER');
  ensureColumn('events', 'local_dow',  'INTEGER');
  db.exec('CREATE INDEX IF NOT EXISTS idx_events_anon ON events(anon_id, ts)');

  dbReady = true;
  console.log('[Analytics] DB ready');
} catch (e) {
  console.error('[Analytics] DB init failed — analytics disabled:', e.message);
}

// ── Visitor id salt (rotates on restart is fine — hashes are daily anyway) ────
const VID_SALT = process.env.ANALYTICS_SALT || crypto.randomBytes(16).toString('hex');

function dailyVisitorId(ip = '', ua = '', ts = Date.now()) {
  const day = new Date(ts).toISOString().slice(0, 10);
  return crypto.createHash('sha256').update(`${ip}|${ua}|${day}|${VID_SALT}`).digest('hex').slice(0, 16);
}

// ── In-memory buffers ─────────────────────────────────────────────────────────
const MAX_BUFFER = 5000; // prevent OOM if DB is down for a long time
let buffer     = [];
let hitsBuffer = [];

function track(type, meta = {}, cols = {}) {
  // Always fire-and-forget — never throws, never blocks
  try {
    if (buffer.length < MAX_BUFFER) {
      buffer.push({
        type,
        meta: JSON.stringify(meta),
        ts: Date.now(),
        anonId:    cols.anonId    || null,
        country:   cols.country   || null,
        src:       cols.src       || 'frontend',
        localHour: Number.isInteger(cols.localHour) ? cols.localHour : null,
        localDow:  Number.isInteger(cols.localDow)  ? cols.localDow  : null,
      });
    }
  } catch (_) { /* silent */ }
}

function trackServerHit(hit) {
  try {
    if (hitsBuffer.length < MAX_BUFFER) hitsBuffer.push(hit);
  } catch (_) { /* silent */ }
}

const stmtInsert = dbReady
  ? db.prepare('INSERT INTO events (type, meta, ts, anon_id, country, src, local_hour, local_dow) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
  : null;

const stmtInsertHit = dbReady
  ? db.prepare('INSERT INTO server_hits (ts, kind, path, method, status, dur, country, device, browser, os, vid, bot, feature) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
  : null;

const insertMany = dbReady
  ? db.transaction((items) => {
      for (const i of items) stmtInsert.run(i.type, i.meta, i.ts, i.anonId, i.country, i.src, i.localHour, i.localDow);
    })
  : null;

const insertHits = dbReady
  ? db.transaction((items) => {
      for (const h of items) {
        stmtInsertHit.run(h.ts, h.kind, h.path, h.method, h.status, h.dur, h.country, h.device, h.browser, h.os, h.vid, h.bot ? 1 : 0, h.feature || null);
      }
    })
  : null;

function flushBuffer() {
  if (!dbReady) return;
  if (buffer.length) {
    const batch = buffer.splice(0, buffer.length);
    try {
      insertMany(batch);
    } catch (e) {
      console.error('[Analytics] Flush failed (data lost):', e.message);
      // Accept data loss rather than retry loops that could cause issues
    }
  }
  if (hitsBuffer.length) {
    const batch = hitsBuffer.splice(0, hitsBuffer.length);
    try {
      insertHits(batch);
    } catch (e) {
      console.error('[Analytics] Hits flush failed (data lost):', e.message);
    }
  }
}

setInterval(flushBuffer, 10_000); // flush every 10 s

// ── Visitor profile ───────────────────────────────────────────────────────────
const stmtVisitorUpsert = dbReady ? db.prepare(`
  INSERT INTO visitors (anon_id, first_seen, last_seen, visits, sessions, country, tz, lang, device, browser, os, currency, pwa)
  VALUES (@anonId, @ts, @ts, @visitInc, @sessionInc, @country, @tz, @lang, @device, @browser, @os, @currency, @pwa)
  ON CONFLICT(anon_id) DO UPDATE SET
    last_seen = @ts,
    visits    = visits   + @visitInc,
    sessions  = sessions + @sessionInc,
    country   = COALESCE(@country,  country),
    tz        = COALESCE(@tz,       tz),
    lang      = COALESCE(@lang,     lang),
    device    = COALESCE(@device,   device),
    browser   = COALESCE(@browser,  browser),
    os        = COALESCE(@os,       os),
    currency  = COALESCE(@currency, currency),
    pwa       = MAX(pwa, @pwa)
`) : null;

function upsertVisitor({ anonId, ts = Date.now(), visitInc = 0, sessionInc = 0, country = null, tz = null, lang = null, device = null, browser = null, os = null, currency = null, pwa = 0 }) {
  if (!dbReady || !anonId) return;
  try {
    stmtVisitorUpsert.run({ anonId, ts, visitInc, sessionInc, country, tz, lang, device, browser, os, currency, pwa: pwa ? 1 : 0 });
  } catch (e) { /* silent */ }
}

function forgetVisitor(anonId) {
  if (!dbReady || !anonId) return { ok: false };
  try {
    const del = db.transaction((id) => {
      db.prepare('DELETE FROM sub_items     WHERE anon_id = ?').run(id);
      db.prepare('DELETE FROM sub_snapshots WHERE anon_id = ?').run(id);
      db.prepare('DELETE FROM events        WHERE anon_id = ?').run(id);
      db.prepare('DELETE FROM visitors      WHERE anon_id = ?').run(id);
    });
    del(anonId);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

// ── Subscription snapshots ────────────────────────────────────────────────────
const CYCLES = new Set(['Weekly', 'Monthly', 'Quarterly', 'Semiannual', 'Yearly', 'Lifetime', 'Custom', 'Other']);

function clampNum(v, max = 1e7) {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(n, max);
}

function clampStr(v, max) {
  if (typeof v !== 'string') return null;
  const s = v.trim().slice(0, max);
  return s || null;
}

function saveSubsSnapshot({ anonId, country = null, currency = null, items = [] }) {
  if (!dbReady || !anonId) return { ok: false };
  try {
    const clean = [];
    for (const raw of Array.isArray(items) ? items.slice(0, 200) : []) {
      if (!raw || typeof raw !== 'object') continue;
      const monthly = clampNum(raw.monthlyUsd);
      clean.push({
        name:     clampStr(raw.name, 64),
        domain:   clampStr(raw.domain, 80),
        category: clampStr(raw.category, 40),
        cycle:    CYCLES.has(raw.cycle) ? raw.cycle : 'Other',
        currency: clampStr(raw.currency, 8),
        priceUsd: clampNum(raw.priceUsd),
        monthly,
      });
    }

    const monthlyTotal = clean.reduce((s, i) => s + i.monthly, 0);
    const ts = Date.now();

    const run = db.transaction(() => {
      const info = db.prepare(
        'INSERT INTO sub_snapshots (ts, anon_id, country, currency, subs_count, monthly_usd, yearly_usd) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).run(ts, anonId, country, currency, clean.length, monthlyTotal, monthlyTotal * 12);

      const snapId = info.lastInsertRowid;
      const ins = db.prepare(
        'INSERT INTO sub_items (snapshot_id, anon_id, ts, name, domain, category, cycle, currency, price_usd, monthly_usd) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
      );
      for (const i of clean) {
        ins.run(snapId, anonId, ts, i.name, i.domain, i.category, i.cycle, i.currency, i.priceUsd, i.monthly);
      }

      db.prepare('UPDATE visitors SET subs_count = ?, monthly_usd = ? WHERE anon_id = ?')
        .run(clean.length, monthlyTotal, anonId);
    });
    run();

    return { ok: true, count: clean.length, monthlyUsd: monthlyTotal };
  } catch (e) {
    console.error('[Analytics] saveSubsSnapshot failed:', e.message);
    return { ok: false };
  }
}

// ── AI request logging ────────────────────────────────────────────────────────
const stmtLogAi = dbReady
  ? db.prepare('INSERT INTO ai_requests (ts, req_type, provider, model, key_index, status, error_code, error_msg) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
  : null;

function logAiRequest({ reqType, provider, model, keyIndex = 0, status, errorCode = null, errorMsg = null }) {
  if (!dbReady || !stmtLogAi) return;
  try {
    stmtLogAi.run(Date.now(), reqType, provider, model, keyIndex, status, errorCode, errorMsg);
  } catch (_) { /* silent */ }
}

// ── Settings ──────────────────────────────────────────────────────────────────
function getRetentionDays() {
  if (!dbReady) return 30;
  try {
    const row = db.prepare("SELECT value FROM settings WHERE key='retention_days'").get();
    return row ? parseInt(row.value, 10) || 30 : 30;
  } catch { return 30; }
}

function setRetentionDays(days) {
  if (!dbReady) return;
  try {
    db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('retention_days', ?)").run(String(days));
  } catch (e) { console.error('[Analytics] setRetentionDays failed:', e.message); }
}

function getSetting(key) {
  if (!dbReady) return '';
  try {
    const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
    return row ? row.value : '';
  } catch { return ''; }
}

function setSetting(key, value) {
  if (!dbReady) throw new Error('database unavailable');
  if (value) db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(key, String(value));
  else db.prepare('DELETE FROM settings WHERE key = ?').run(key);
}

// ── Query helpers ─────────────────────────────────────────────────────────────
function qn(sql, ...a) { return (db.prepare(sql).get(...a) || {}).n || 0; }
function qa(sql, ...a) { return db.prepare(sql).all(...a); }
function toMap(rows, keyField = 'k', valField = 'n') {
  const out = {};
  for (const r of rows) if (r[keyField] != null) out[r[keyField]] = r[valField];
  return out;
}

// ── Stats queries (legacy shape — used by Telegram reports) ───────────────────
function getStats(startMs, endMs) {
  if (!dbReady) return null;
  flushBuffer(); // ensure latest events are in DB before querying

  try {
    const visits  = qn('SELECT COUNT(*) n FROM events WHERE type="visit"  AND ts>=? AND ts<?', startMs, endMs);
    const mobile  = qn('SELECT COUNT(*) n FROM events WHERE type="visit"  AND json_extract(meta,"$.device")="mobile"  AND ts>=? AND ts<?', startMs, endMs);
    const desktop = qn('SELECT COUNT(*) n FROM events WHERE type="visit"  AND json_extract(meta,"$.device")="desktop" AND ts>=? AND ts<?', startMs, endMs);
    const bots    = qn('SELECT COUNT(*) n FROM events WHERE type="visit"  AND json_extract(meta,"$.device")="bot"     AND ts>=? AND ts<?', startMs, endMs);
    const users   = qn('SELECT COUNT(DISTINCT anon_id) n FROM events WHERE anon_id IS NOT NULL AND ts>=? AND ts<?', startMs, endMs);

    const browsers = toMap(qa(`
      SELECT json_extract(meta,'$.browser') AS k, COUNT(*) AS n
      FROM events WHERE type='visit' AND ts>=? AND ts<?
      GROUP BY k
    `, startMs, endMs));

    const shareCreate = qn('SELECT COUNT(*) n FROM events WHERE type="share_create"  AND ts>=? AND ts<?', startMs, endMs);
    const shareOpen   = qn('SELECT COUNT(*) n FROM events WHERE type="share_resolve" AND ts>=? AND ts<?', startMs, endMs);
    const saveImage   = qn('SELECT COUNT(*) n FROM events WHERE type="save_image"    AND ts>=? AND ts<?', startMs, endMs);
    const exports     = qn('SELECT COUNT(*) n FROM events WHERE type="export"        AND ts>=? AND ts<?', startMs, endMs);
    const imports     = qn('SELECT COUNT(*) n FROM events WHERE type="import"        AND ts>=? AND ts<?', startMs, endMs);
    const errors      = qn('SELECT COUNT(*) n FROM events WHERE type="error"         AND ts>=? AND ts<?', startMs, endMs);

    // Legacy api_call events (cost data lives here)
    const models = qa(`
      SELECT
        json_extract(meta,'$.provider') AS provider,
        json_extract(meta,'$.model')    AS model,
        COUNT(*)                        AS cnt,
        COALESCE(SUM(json_extract(meta,'$.cost')), 0) AS cost
      FROM events
      WHERE type="api_call" AND ts>=? AND ts<?
      GROUP BY provider, model
      ORDER BY cnt DESC
    `, startMs, endMs);

    // AI requests from dedicated table
    const aiTotal   = qn('SELECT COUNT(*) n FROM ai_requests WHERE ts>=? AND ts<?', startMs, endMs);
    const aiSuccess = qn('SELECT COUNT(*) n FROM ai_requests WHERE status="success" AND ts>=? AND ts<?', startMs, endMs);
    const aiError   = qn('SELECT COUNT(*) n FROM ai_requests WHERE status="error"   AND ts>=? AND ts<?', startMs, endMs);

    const aiByType = toMap(qa('SELECT req_type AS k, COUNT(*) n FROM ai_requests WHERE ts>=? AND ts<? GROUP BY k', startMs, endMs));

    // By provider+model with success/error breakdown
    const aiByModel = qa(`
      SELECT provider, model,
        COUNT(*) AS total,
        SUM(CASE WHEN status='success' THEN 1 ELSE 0 END) AS success,
        SUM(CASE WHEN status='error'   THEN 1 ELSE 0 END) AS errors
      FROM ai_requests WHERE ts>=? AND ts<?
      GROUP BY provider, model
      ORDER BY total DESC
    `, startMs, endMs);

    // Attach cost from legacy api_call events
    const costMap = {};
    for (const m of models) costMap[`${m.provider}/${m.model}`] = m.cost || 0;
    for (const r of aiByModel) r.cost = costMap[`${r.provider}/${r.model}`] || 0;

    const analyzes = aiTotal || qn('SELECT COUNT(*) n FROM events WHERE type="photo_analyze" AND ts>=? AND ts<?', startMs, endMs);

    // Money tracked across the latest snapshot of every visitor
    const money = db.prepare(`
      SELECT COUNT(*) AS users, COALESCE(SUM(monthly_usd), 0) AS monthly
      FROM visitors WHERE monthly_usd IS NOT NULL AND monthly_usd > 0
    `).get() || { users: 0, monthly: 0 };

    return {
      visits, mobile, desktop, bots, users, browsers, analyzes,
      aiTotal, aiSuccess, aiError, aiByType, aiByModel,
      shareCreate, shareOpen, saveImage, exports, imports, errors, models,
      trackedUsers: money.users, trackedMonthlyUsd: money.monthly,
    };
  } catch (e) {
    console.error('[Analytics] Stats query failed:', e.message);
    return null;
  }
}

// ── Dashboard: frontend-sourced analytics ─────────────────────────────────────
function getFrontendAnalytics(startMs, endMs) {
  if (!dbReady) return null;
  flushBuffer();
  try {
    // Frontend section only ever counts browser-reported events
    const W = "src='frontend' AND ts>=? AND ts<?";
    const visits   = qn(`SELECT COUNT(*) n FROM events WHERE type='visit' AND ${W}`, startMs, endMs);
    const sessions = qn(`SELECT COUNT(*) n FROM events WHERE type='session_start' AND ${W}`, startMs, endMs);
    const users    = qn(`SELECT COUNT(DISTINCT anon_id) n FROM events WHERE anon_id IS NOT NULL AND ${W}`, startMs, endMs);
    const newUsers = qn('SELECT COUNT(*) n FROM visitors WHERE first_seen>=? AND first_seen<?', startMs, endMs);
    const activeUsers = qn('SELECT COUNT(*) n FROM visitors WHERE last_seen>=? AND last_seen<?', startMs, endMs);

    const devices  = toMap(qa(`SELECT json_extract(meta,'$.device') k, COUNT(*) n FROM events WHERE type='visit' AND ${W} GROUP BY k`, startMs, endMs));
    const browsers = toMap(qa(`SELECT json_extract(meta,'$.browser') k, COUNT(*) n FROM events WHERE type='visit' AND ${W} GROUP BY k`, startMs, endMs));
    const os       = toMap(qa('SELECT os k, COUNT(*) n FROM visitors WHERE last_seen>=? AND last_seen<? GROUP BY k', startMs, endMs));

    const countries = qa(`
      SELECT country AS code, COUNT(DISTINCT anon_id) AS users, COUNT(*) AS visits
      FROM events WHERE type='visit' AND country IS NOT NULL AND ${W}
      GROUP BY country ORDER BY visits DESC LIMIT 60
    `, startMs, endMs);

    const languages = qa(`
      SELECT json_extract(meta,'$.lang') AS code, COUNT(*) AS n
      FROM events WHERE type='visit' AND ${W}
      GROUP BY code ORDER BY n DESC LIMIT 20
    `, startMs, endMs).filter(r => r.code);

    const timezones = qa(`
      SELECT tz AS code, COUNT(*) AS n FROM visitors
      WHERE tz IS NOT NULL AND last_seen>=? AND last_seen<? GROUP BY tz ORDER BY n DESC LIMIT 20
    `, startMs, endMs);

    const currencies = qa(`
      SELECT currency AS code, COUNT(*) AS n FROM visitors
      WHERE currency IS NOT NULL AND last_seen>=? AND last_seen<? GROUP BY currency ORDER BY n DESC LIMIT 20
    `, startMs, endMs);

    // Feature usage — one row per feature name
    const features = qa(`
      SELECT json_extract(meta,'$.feature') AS name,
             COUNT(*) AS n,
             COUNT(DISTINCT anon_id) AS users
      FROM events WHERE type='feature' AND ${W}
      GROUP BY name ORDER BY n DESC
    `, startMs, endMs).filter(r => r.name);

    // Recognition funnel: how often each import method is used
    const recognition = {
      voice: 0, photo: 0, text: 0, manual: 0, preset: 0,
    };
    for (const f of features) {
      if (Object.prototype.hasOwnProperty.call(recognition, f.name)) recognition[f.name] = f.n;
    }

    const views = toMap(qa(`SELECT json_extract(meta,'$.view') k, COUNT(*) n FROM events WHERE type='view' AND ${W} GROUP BY k`, startMs, endMs));

    // Hour-of-day / day-of-week in the visitor's own local time
    const hourly = qa(`
      SELECT local_hour AS h, COUNT(*) AS n FROM events
      WHERE local_hour IS NOT NULL AND ${W} GROUP BY h ORDER BY h
    `, startMs, endMs);
    const heatmap = qa(`
      SELECT local_dow AS d, local_hour AS h, COUNT(*) AS n FROM events
      WHERE local_hour IS NOT NULL AND local_dow IS NOT NULL AND ${W} GROUP BY d, h
    `, startMs, endMs);

    // Return frequency buckets over the whole visitor table
    const freq = qa(`
      SELECT CASE
        WHEN visits <= 1  THEN '1'
        WHEN visits <= 2  THEN '2'
        WHEN visits <= 5  THEN '3-5'
        WHEN visits <= 10 THEN '6-10'
        WHEN visits <= 30 THEN '11-30'
        ELSE '30+' END AS bucket, COUNT(*) AS n
      FROM visitors WHERE last_seen>=? AND last_seen<? GROUP BY bucket
    `, startMs, endMs);

    const pwa = qn('SELECT COUNT(*) n FROM visitors WHERE pwa=1 AND last_seen>=? AND last_seen<?', startMs, endMs);
    const errors = qn(`SELECT COUNT(*) n FROM events WHERE type='error' AND ${W}`, startMs, endMs);

    const actions = {
      share_create:  qn(`SELECT COUNT(*) n FROM events WHERE type='share_create'  AND ${W}`, startMs, endMs),
      share_resolve: qn(`SELECT COUNT(*) n FROM events WHERE type='share_resolve' AND ${W}`, startMs, endMs),
      save_image:    qn(`SELECT COUNT(*) n FROM events WHERE type='save_image'    AND ${W}`, startMs, endMs),
      export:        qn(`SELECT COUNT(*) n FROM events WHERE type='export'        AND ${W}`, startMs, endMs),
      import:        qn(`SELECT COUNT(*) n FROM events WHERE type='import'        AND ${W}`, startMs, endMs),
    };

    return {
      totals: { visits, sessions, users, newUsers, returningUsers: Math.max(0, activeUsers - newUsers), activeUsers, pwa, errors },
      devices, browsers, os, countries, languages, timezones, currencies,
      features, recognition, views, hourly, heatmap, freq, actions,
      timeSeries: getTimeSeries(startMs, endMs, 'frontend'),
    };
  } catch (e) {
    console.error('[Analytics] Frontend analytics failed:', e.message);
    return null;
  }
}

// ── Dashboard: server-sourced analytics ───────────────────────────────────────
function getServerAnalytics(startMs, endMs) {
  if (!dbReady) return null;
  flushBuffer();
  try {
    const W = 'ts>=? AND ts<?';
    const hits     = qn(`SELECT COUNT(*) n FROM server_hits WHERE bot=0 AND ${W}`, startMs, endMs);
    const botHits  = qn(`SELECT COUNT(*) n FROM server_hits WHERE bot=1 AND ${W}`, startMs, endMs);
    const pages    = qn(`SELECT COUNT(*) n FROM server_hits WHERE bot=0 AND kind='page' AND ${W}`, startMs, endMs);
    const apiCalls = qn(`SELECT COUNT(*) n FROM server_hits WHERE bot=0 AND kind='api'  AND ${W}`, startMs, endMs);
    const visitors = qn(`SELECT COUNT(DISTINCT vid) n FROM server_hits WHERE bot=0 AND ${W}`, startMs, endMs);
    const failed   = qn(`SELECT COUNT(*) n FROM server_hits WHERE status>=400 AND ${W}`, startMs, endMs);
    const avgDur   = Math.round((db.prepare(`SELECT AVG(dur) v FROM server_hits WHERE bot=0 AND kind='api' AND ${W}`).get(startMs, endMs) || {}).v || 0);

    const devices  = toMap(qa(`SELECT device  k, COUNT(*) n FROM server_hits WHERE bot=0 AND ${W} GROUP BY k`, startMs, endMs));
    const browsers = toMap(qa(`SELECT browser k, COUNT(*) n FROM server_hits WHERE bot=0 AND browser IS NOT NULL AND ${W} GROUP BY k`, startMs, endMs));
    const os       = toMap(qa(`SELECT os      k, COUNT(*) n FROM server_hits WHERE bot=0 AND os IS NOT NULL AND ${W} GROUP BY k`, startMs, endMs));

    const countries = qa(`
      SELECT country AS code, COUNT(DISTINCT vid) AS users, COUNT(*) AS visits
      FROM server_hits WHERE bot=0 AND country IS NOT NULL AND ${W}
      GROUP BY country ORDER BY visits DESC LIMIT 60
    `, startMs, endMs);

    const topPaths = qa(`
      SELECT path, COUNT(*) AS n, ROUND(AVG(dur)) AS avg_dur
      FROM server_hits WHERE bot=0 AND ${W}
      GROUP BY path ORDER BY n DESC LIMIT 25
    `, startMs, endMs);

    // Server-side view of the three recognition features + supporting endpoints
    const features = qa(`
      SELECT feature AS name, COUNT(*) AS n, COUNT(DISTINCT vid) AS users
      FROM server_hits WHERE feature IS NOT NULL AND ${W}
      GROUP BY feature ORDER BY n DESC
    `, startMs, endMs);

    const aiTotal   = qn(`SELECT COUNT(*) n FROM ai_requests WHERE ${W}`, startMs, endMs);
    const aiSuccess = qn(`SELECT COUNT(*) n FROM ai_requests WHERE status='success' AND ${W}`, startMs, endMs);
    const aiError   = qn(`SELECT COUNT(*) n FROM ai_requests WHERE status='error'   AND ${W}`, startMs, endMs);
    const aiByType  = toMap(qa(`SELECT req_type k, COUNT(*) n FROM ai_requests WHERE ${W} GROUP BY k`, startMs, endMs));

    const aiByModel = qa(`
      SELECT provider, model,
        COUNT(*) AS total,
        SUM(CASE WHEN status='success' THEN 1 ELSE 0 END) AS success,
        SUM(CASE WHEN status='error'   THEN 1 ELSE 0 END) AS errors
      FROM ai_requests WHERE ${W}
      GROUP BY provider, model ORDER BY total DESC
    `, startMs, endMs);

    const costRows = qa(`
      SELECT json_extract(meta,'$.provider') AS provider, json_extract(meta,'$.model') AS model,
             COALESCE(SUM(json_extract(meta,'$.cost')), 0) AS cost
      FROM events WHERE type='api_call' AND ${W} GROUP BY provider, model
    `, startMs, endMs);
    const costMap = {};
    for (const c of costRows) costMap[`${c.provider}/${c.model}`] = c.cost || 0;
    for (const m of aiByModel) m.cost = costMap[`${m.provider}/${m.model}`] || 0;

    const aiErrors = qa(`
      SELECT provider, model, error_code AS code, COUNT(*) AS n
      FROM ai_requests WHERE status='error' AND ${W}
      GROUP BY provider, model, code ORDER BY n DESC LIMIT 20
    `, startMs, endMs);

    // Hour-of-day in server (UTC) time
    const hourly = qa(`
      SELECT CAST(strftime('%H', ts/1000, 'unixepoch') AS INTEGER) AS h, COUNT(*) AS n
      FROM server_hits WHERE bot=0 AND ${W} GROUP BY h ORDER BY h
    `, startMs, endMs);
    const heatmap = qa(`
      SELECT CAST(strftime('%w', ts/1000, 'unixepoch') AS INTEGER) AS d,
             CAST(strftime('%H', ts/1000, 'unixepoch') AS INTEGER) AS h,
             COUNT(*) AS n
      FROM server_hits WHERE bot=0 AND ${W} GROUP BY d, h
    `, startMs, endMs);

    return {
      totals: { hits, botHits, pages, apiCalls, visitors, failed, avgDur, aiTotal, aiSuccess, aiError,
                cost: aiByModel.reduce((s, m) => s + (m.cost || 0), 0) },
      devices, browsers, os, countries, topPaths, features,
      aiByType, aiByModel, aiErrors, hourly, heatmap,
      timeSeries: getTimeSeries(startMs, endMs, 'server'),
    };
  } catch (e) {
    console.error('[Analytics] Server analytics failed:', e.message);
    return null;
  }
}

// ── Subscription economics ────────────────────────────────────────────────────
// Every aggregate is built from the newest snapshot per anonymous visitor.
function getSubsAnalytics(startMs, endMs) {
  if (!dbReady) return null;
  flushBuffer();
  try {
    const LATEST = `
      SELECT s.* FROM sub_snapshots s
      JOIN (SELECT anon_id, MAX(ts) AS mts FROM sub_snapshots WHERE ts<? GROUP BY anon_id) m
        ON m.anon_id = s.anon_id AND m.mts = s.ts
    `;

    const totalsRow = db.prepare(`
      SELECT COUNT(*) AS users,
             COALESCE(SUM(subs_count), 0)  AS subs,
             COALESCE(SUM(monthly_usd), 0) AS monthly,
             COALESCE(AVG(monthly_usd), 0) AS avgMonthly,
             COALESCE(AVG(subs_count), 0)  AS avgSubs,
             COALESCE(MAX(monthly_usd), 0) AS maxMonthly
      FROM (${LATEST})
    `).get(endMs) || {};

    // Median monthly spend
    const spendVals = qa(`SELECT monthly_usd AS v FROM (${LATEST}) WHERE subs_count>0 ORDER BY monthly_usd`, endMs);
    const medianMonthly = spendVals.length
      ? (spendVals.length % 2
          ? spendVals[(spendVals.length - 1) / 2].v
          : (spendVals[spendVals.length / 2 - 1].v + spendVals[spendVals.length / 2].v) / 2)
      : 0;

    const spendBuckets = qa(`
      SELECT CASE
        WHEN monthly_usd < 10  THEN '<$10'
        WHEN monthly_usd < 25  THEN '$10-25'
        WHEN monthly_usd < 50  THEN '$25-50'
        WHEN monthly_usd < 100 THEN '$50-100'
        WHEN monthly_usd < 250 THEN '$100-250'
        ELSE '$250+' END AS bucket, COUNT(*) AS n
      FROM (${LATEST}) WHERE subs_count>0 GROUP BY bucket
    `, endMs);

    const countBuckets = qa(`
      SELECT CASE
        WHEN subs_count <= 2  THEN '1-2'
        WHEN subs_count <= 5  THEN '3-5'
        WHEN subs_count <= 10 THEN '6-10'
        WHEN subs_count <= 20 THEN '11-20'
        ELSE '20+' END AS bucket, COUNT(*) AS n
      FROM (${LATEST}) WHERE subs_count>0 GROUP BY bucket
    `, endMs);

    const LATEST_ITEMS = `
      SELECT i.* FROM sub_items i
      JOIN (SELECT anon_id, MAX(ts) AS mts FROM sub_snapshots WHERE ts<? GROUP BY anon_id) m
        ON m.anon_id = i.anon_id AND m.mts = i.ts
    `;

    const topServices = qa(`
      SELECT COALESCE(name, domain, '—') AS name, domain,
             COUNT(*) AS users,
             ROUND(SUM(monthly_usd), 2) AS monthly,
             ROUND(AVG(monthly_usd), 2) AS avgPrice
      FROM (${LATEST_ITEMS})
      GROUP BY LOWER(COALESCE(domain, name)) ORDER BY users DESC, monthly DESC LIMIT 40
    `, endMs);

    // GROUP BY must repeat the expression: an alias called "name" would bind to
    // sub_items.name (the service) instead, silently splitting every group.
    const byCategory = qa(`
      SELECT COALESCE(category, 'Other') AS name,
             COUNT(*) AS count,
             COUNT(DISTINCT anon_id) AS users,
             ROUND(SUM(monthly_usd), 2) AS monthly
      FROM (${LATEST_ITEMS}) GROUP BY COALESCE(category, 'Other') ORDER BY monthly DESC LIMIT 25
    `, endMs);

    const byCycle = qa(`
      SELECT COALESCE(cycle, 'Other') AS name, COUNT(*) AS count, ROUND(SUM(monthly_usd), 2) AS monthly
      FROM (${LATEST_ITEMS}) GROUP BY COALESCE(cycle, 'Other') ORDER BY count DESC
    `, endMs);

    const byCurrency = qa(`
      SELECT COALESCE(currency, '—') AS code, COUNT(*) AS count
      FROM (${LATEST_ITEMS}) GROUP BY code ORDER BY count DESC LIMIT 20
    `, endMs);

    const byCountry = qa(`
      SELECT COALESCE(country, '—') AS code, COUNT(*) AS users,
             ROUND(AVG(monthly_usd), 2) AS avgMonthly,
             ROUND(SUM(monthly_usd), 2) AS monthly
      FROM (${LATEST}) WHERE subs_count>0
      GROUP BY code ORDER BY monthly DESC LIMIT 30
    `, endMs);

    // Spend trend — average monthly spend per snapshot day inside the range
    const trend = qa(`
      SELECT CAST(ts/86400000 AS INTEGER)*86400000 AS bucket,
             ROUND(AVG(monthly_usd), 2) AS avgMonthly,
             COUNT(*) AS snapshots
      FROM sub_snapshots WHERE ts>=? AND ts<? GROUP BY bucket ORDER BY bucket
    `, startMs, endMs);

    return {
      totals: {
        users:      totalsRow.users      || 0,
        subs:       totalsRow.subs       || 0,
        monthly:    totalsRow.monthly    || 0,
        yearly:     (totalsRow.monthly   || 0) * 12,
        avgMonthly: totalsRow.avgMonthly || 0,
        avgSubs:    totalsRow.avgSubs    || 0,
        maxMonthly: totalsRow.maxMonthly || 0,
        medianMonthly,
      },
      spendBuckets, countBuckets, topServices, byCategory, byCycle, byCurrency, byCountry, trend,
    };
  } catch (e) {
    console.error('[Analytics] Subs analytics failed:', e.message);
    return null;
  }
}

// Paginated visitor table for the "Users" section
function getVisitors({ page = 1, limit = 25, sort = 'last_seen', dir = 'desc', country = 'all', device = 'all' } = {}) {
  if (!dbReady) return { rows: [], total: 0 };
  flushBuffer();
  try {
    const SORTABLE = { last_seen: 'last_seen', first_seen: 'first_seen', visits: 'visits', sessions: 'sessions', monthly_usd: 'monthly_usd', subs_count: 'subs_count' };
    const col = SORTABLE[sort] || 'last_seen';
    const ord = dir === 'asc' ? 'ASC' : 'DESC';

    const cond = [], params = [];
    if (country !== 'all') { cond.push('country = ?'); params.push(country); }
    if (device  !== 'all') { cond.push('device = ?');  params.push(device);  }
    const where = cond.length ? 'WHERE ' + cond.join(' AND ') : '';

    const total = qn(`SELECT COUNT(*) n FROM visitors ${where}`, ...params);
    const offset = (Math.max(1, page) - 1) * limit;
    const rows = qa(
      `SELECT anon_id, first_seen, last_seen, visits, sessions, country, tz, lang, device, browser, os, currency, pwa, subs_count, monthly_usd
       FROM visitors ${where} ORDER BY ${col} ${ord} LIMIT ? OFFSET ?`,
      ...params, limit, offset
    );
    const countries = qa('SELECT DISTINCT country AS c FROM visitors WHERE country IS NOT NULL ORDER BY c').map(r => r.c);
    return { rows, total, page, limit, countries };
  } catch (e) {
    console.error('[Analytics] getVisitors failed:', e.message);
    return { rows: [], total: 0 };
  }
}

// Every service a single visitor reported (drill-down from the Users table)
function getVisitorDetail(anonId) {
  if (!dbReady || !anonId) return null;
  try {
    const profile = db.prepare('SELECT * FROM visitors WHERE anon_id = ?').get(anonId);
    if (!profile) return null;
    const snap = db.prepare('SELECT * FROM sub_snapshots WHERE anon_id = ? ORDER BY ts DESC LIMIT 1').get(anonId);
    const items = snap
      ? qa('SELECT name, domain, category, cycle, currency, price_usd, monthly_usd FROM sub_items WHERE snapshot_id = ? ORDER BY monthly_usd DESC', snap.id)
      : [];
    const history = qa('SELECT ts, subs_count, monthly_usd FROM sub_snapshots WHERE anon_id = ? ORDER BY ts DESC LIMIT 60', anonId);
    const features = qa(`
      SELECT json_extract(meta,'$.feature') AS name, COUNT(*) AS n
      FROM events WHERE type='feature' AND anon_id = ? GROUP BY name ORDER BY n DESC
    `, anonId).filter(r => r.name);
    return { profile, snapshot: snap || null, items, history, features };
  } catch (e) {
    console.error('[Analytics] getVisitorDetail failed:', e.message);
    return null;
  }
}

// ── Report formatting ─────────────────────────────────────────────────────────
function n(x)   { return (x || 0).toLocaleString('en'); }
function pct(a, b) { return b ? ` (${Math.round(a / b * 100)}%)` : ''; }
function money(x) {
  if (!x) return '$0';
  return x >= 0.01 ? `$${x.toFixed(3)}` : '<$0.01';
}

function buildReport(title, tag, stats) {
  if (!stats) return null;
  const { visits, mobile, desktop, bots, users, analyzes, shareCreate, shareOpen, saveImage, exports, imports, errors, models } = stats;

  let t = `📊 <b>Subify — ${title}</b>\n\n`;

  t += `👁 <b>Visits</b>\n`;
  t += `  Total: <b>${n(visits)}</b>\n`;
  if (users) t += `  Unique users: <b>${n(users)}</b>\n`;
  t += `  Mobile: ${n(mobile)}${pct(mobile, visits)}\n`;
  t += `  Desktop: ${n(desktop)}${pct(desktop, visits)}\n`;
  t += `  Bots: ${n(bots)}${pct(bots, visits)}\n\n`;

  t += `🤖 <b>AI Requests</b>: ${n(analyzes)}\n`;
  if (models && models.length) {
    let totalCost = 0;
    for (const m of models) {
      totalCost += m.cost || 0;
      const costStr = m.cost ? `  ~${money(m.cost)}` : '';
      t += `  ${m.provider ? m.provider + '/' : ''}${m.model || '?'}: ${n(m.cnt)}${costStr}\n`;
    }
    t += `  <b>Total cost: ${money(totalCost)}</b>\n`;
  }
  t += '\n';

  if (stats.trackedUsers) {
    t += `💳 <b>Subscriptions tracked</b>\n`;
    t += `  Users sharing: ${n(stats.trackedUsers)}\n`;
    t += `  Monthly volume: $${(stats.trackedMonthlyUsd || 0).toFixed(2)}\n\n`;
  }

  t += `🔗 <b>Share Links</b>\n`;
  t += `  Created: ${n(shareCreate)}\n`;
  t += `  Opened: ${n(shareOpen)}\n\n`;

  t += `💾 <b>Actions</b>\n`;
  t += `  Save image: ${n(saveImage)}\n`;
  t += `  Export: ${n(exports)}\n`;
  t += `  Import: ${n(imports)}\n\n`;

  if (errors) t += `❌ <b>Errors</b>: ${n(errors)}\n\n`;

  t += `<i>${new Date().toISOString()}</i>\n`;
  t += `#subify ${tag} #subify_report`;
  return t;
}

// ── Telegram sender for reports ───────────────────────────────────────────────
async function sendReport(text) {
  const token  = process.env.TELEGRAM_REPORTS_BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_REPORTS_CHAT_ID   || process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId || !text) return;

  try {
    const fetch = require('node-fetch');
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      timeout: 15000, // node-fetch v2 has no default — a hung call would stall the scheduler
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML' }),
    });
  } catch (e) {
    console.error('[Analytics] Report send failed:', e.message);
  }
}

// ── Scheduler (no extra deps) ─────────────────────────────────────────────────
function msUntilNext(hour, min) {
  const now  = new Date();
  const next = new Date(now);
  next.setHours(hour, min, 0, 0);
  if (next <= now) next.setDate(next.getDate() + 1);
  return next - now;
}

function scheduleReports() {
  const DAY = 86_400_000;

  function loop() {
    setTimeout(async () => {
      try {
        const now   = new Date();
        const today = new Date(now); today.setHours(0, 0, 0, 0);

        // Daily — every day
        const dailyStats = getStats(+today - DAY, +today);
        const dateStr = today.toISOString().slice(0, 10);
        await sendReport(buildReport(`Daily · ${dateStr}`, '#subify_daily', dailyStats));

        // Weekly — every Monday
        if (now.getDay() === 1) {
          const weekStats = getStats(+today - 7 * DAY, +today);
          await sendReport(buildReport('Weekly', '#subify_weekly', weekStats));
        }

        // Monthly — 1st of month
        if (now.getDate() === 1) {
          const mStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
          const mEnd   = new Date(now.getFullYear(), now.getMonth(),     1);
          const label  = mStart.toISOString().slice(0, 7);
          await sendReport(buildReport(`Monthly · ${label}`, '#subify_monthly', getStats(+mStart, +mEnd)));
        }
      } catch (e) {
        console.error('[Analytics] Scheduled report error:', e.message);
      }
      loop();
    }, msUntilNext(9, 0));
  }

  loop();
  console.log('[Analytics] Reports scheduled at 09:00 daily');
}

// Cleanup old events once a day at startup — uses configurable retention
function pruneOldEvents() {
  if (!dbReady) return;
  try {
    const days = getRetentionDays();
    const cutoff = Date.now() - days * 86_400_000;
    let total = 0;
    total += db.prepare('DELETE FROM events      WHERE ts < ?').run(cutoff).changes || 0;
    total += db.prepare('DELETE FROM ai_requests WHERE ts < ?').run(cutoff).changes || 0;
    total += db.prepare('DELETE FROM server_hits WHERE ts < ?').run(cutoff).changes || 0;
    // Keep the newest snapshot per visitor even when it falls out of retention —
    // otherwise the "current spend" view empties out for inactive users.
    total += db.prepare(`
      DELETE FROM sub_items WHERE ts < ? AND snapshot_id NOT IN
        (SELECT id FROM sub_snapshots s WHERE s.ts = (SELECT MAX(ts) FROM sub_snapshots WHERE anon_id = s.anon_id))
    `).run(cutoff).changes || 0;
    total += db.prepare(`
      DELETE FROM sub_snapshots WHERE ts < ? AND ts <> (SELECT MAX(ts) FROM sub_snapshots x WHERE x.anon_id = sub_snapshots.anon_id)
    `).run(cutoff).changes || 0;

    // Visitors used to be kept forever: their events aged out but the profile and
    // its last snapshot stayed, so the table only ever grew and "current spend"
    // kept counting people who had long stopped visiting. Anyone not seen within
    // the retention window is forgotten entirely, snapshots included.
    const forgotten = db.prepare('SELECT anon_id FROM visitors WHERE last_seen < ?').all(cutoff);
    if (forgotten.length) {
      const dropVisitor = db.transaction((ids) => {
        const delItems = db.prepare('DELETE FROM sub_items     WHERE anon_id = ?');
        const delSnaps = db.prepare('DELETE FROM sub_snapshots WHERE anon_id = ?');
        const delVis   = db.prepare('DELETE FROM visitors      WHERE anon_id = ?');
        for (const { anon_id } of ids) { delItems.run(anon_id); delSnaps.run(anon_id); delVis.run(anon_id); }
      });
      dropVisitor(forgotten);
      total += forgotten.length;
    }

    // Snapshots whose visitor is already gone would otherwise linger and inflate
    // the spend aggregates.
    total += db.prepare('DELETE FROM sub_items     WHERE anon_id NOT IN (SELECT anon_id FROM visitors)').run().changes || 0;
    total += db.prepare('DELETE FROM sub_snapshots WHERE anon_id NOT IN (SELECT anon_id FROM visitors)').run().changes || 0;

    if (total) console.log(`[Analytics] Pruned ${total} old records (${days}d retention, ${forgotten.length} visitors forgotten)`);
  } catch (e) {
    console.error('[Analytics] Prune failed:', e.message);
  }
}

pruneOldEvents();
setInterval(pruneOldEvents, 86_400_000); // daily

// ── Dashboard queries ─────────────────────────────────────────────────────────
function getTimeSeries(startMs, endMs, source = 'frontend') {
  if (!dbReady) return { bucketMs: 86_400_000, buckets: [] };
  flushBuffer();
  const bucketMs = (endMs - startMs) <= 2 * 86_400_000 ? 3_600_000 : 86_400_000;
  try {
    const rows = source === 'server'
      ? db.prepare(`
          SELECT CAST(ts / ${bucketMs} AS INTEGER) * ${bucketMs} AS bucket,
                 COUNT(*) AS n,
                 COUNT(DISTINCT vid) AS users
          FROM server_hits WHERE bot=0 AND ts>=? AND ts<?
          GROUP BY bucket ORDER BY bucket
        `).all(startMs, endMs)
      : db.prepare(`
          SELECT CAST(ts / ${bucketMs} AS INTEGER) * ${bucketMs} AS bucket,
                 COUNT(*) AS n,
                 COUNT(DISTINCT anon_id) AS users
          FROM events WHERE type='visit' AND ts>=? AND ts<?
          GROUP BY bucket ORDER BY bucket
        `).all(startMs, endMs);
    return { bucketMs, buckets: rows };
  } catch (e) {
    console.error('[Analytics] TimeSeries failed:', e.message);
    return { bucketMs, buckets: [] };
  }
}

function getRecentErrors(limit = 20) {
  if (!dbReady) return [];
  flushBuffer();
  try {
    return db.prepare(
      `SELECT ts, meta, country FROM events WHERE type='error' ORDER BY ts DESC LIMIT ?`
    ).all(limit).map(r => {
      try {
        const m = JSON.parse(r.meta || '{}');
        return { ts: r.ts, context: m.context || '', msg: m.msg || m.message || '', country: r.country || null };
      } catch {
        return { ts: r.ts, context: '', msg: '', country: r.country || null };
      }
    });
  } catch (e) { return []; }
}

function getAiRequestLogs({ page = 1, limit = 25, filterStatus = 'all', filterProvider = 'all', filterModel = 'all', filterType = 'all' } = {}) {
  if (!dbReady) return { logs: [], total: 0 };
  flushBuffer();
  try {
    const conditions = [];
    const params = [];
    if (filterStatus !== 'all')   { conditions.push('status = ?');   params.push(filterStatus); }
    if (filterProvider !== 'all') { conditions.push('provider = ?'); params.push(filterProvider); }
    if (filterModel !== 'all')    { conditions.push('model = ?');    params.push(filterModel); }
    if (filterType !== 'all')     { conditions.push('req_type = ?'); params.push(filterType); }
    const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : '';
    const offset = (Math.max(1, page) - 1) * limit;
    const total = (db.prepare(`SELECT COUNT(*) n FROM ai_requests ${where}`).get(...params) || {}).n || 0;
    const logs  = db.prepare(`SELECT id, ts, req_type, provider, model, key_index, status, error_code, error_msg FROM ai_requests ${where} ORDER BY ts DESC LIMIT ? OFFSET ?`).all(...params, limit, offset);
    // Distinct values for filters
    const providers = db.prepare('SELECT DISTINCT provider FROM ai_requests ORDER BY provider').all().map(r => r.provider);
    const models    = db.prepare('SELECT DISTINCT model FROM ai_requests ORDER BY model').all().map(r => r.model);
    const types     = db.prepare('SELECT DISTINCT req_type FROM ai_requests ORDER BY req_type').all().map(r => r.req_type);
    return { logs, total, page, limit, providers, models, types };
  } catch (e) {
    console.error('[Analytics] getAiRequestLogs failed:', e.message);
    return { logs: [], total: 0 };
  }
}

function getServerHitLogs({ page = 1, limit = 25, kind = 'all', includeBots = false } = {}) {
  if (!dbReady) return { logs: [], total: 0 };
  flushBuffer();
  try {
    const cond = [], params = [];
    if (kind !== 'all') { cond.push('kind = ?'); params.push(kind); }
    if (!includeBots)   { cond.push('bot = 0'); }
    const where = cond.length ? 'WHERE ' + cond.join(' AND ') : '';
    const total = qn(`SELECT COUNT(*) n FROM server_hits ${where}`, ...params);
    const offset = (Math.max(1, page) - 1) * limit;
    const logs = qa(
      `SELECT id, ts, kind, path, method, status, dur, country, device, browser, os, bot, feature
       FROM server_hits ${where} ORDER BY ts DESC LIMIT ? OFFSET ?`,
      ...params, limit, offset
    );
    return { logs, total, page, limit };
  } catch (e) {
    console.error('[Analytics] getServerHitLogs failed:', e.message);
    return { logs: [], total: 0 };
  }
}

function clearLogs(what = 'all') {
  if (!dbReady) return { ok: false };
  try {
    let deleted = 0;
    if (what === 'analytics' || what === 'all') {
      deleted += db.prepare('DELETE FROM events').run().changes;
    }
    if (what === 'ai_requests' || what === 'all') {
      deleted += db.prepare('DELETE FROM ai_requests').run().changes;
    }
    if (what === 'server_hits' || what === 'all') {
      deleted += db.prepare('DELETE FROM server_hits').run().changes;
    }
    if (what === 'subs' || what === 'all') {
      deleted += db.prepare('DELETE FROM sub_items').run().changes;
      deleted += db.prepare('DELETE FROM sub_snapshots').run().changes;
      db.prepare('UPDATE visitors SET subs_count = NULL, monthly_usd = NULL').run();
    }
    if (what === 'visitors' || what === 'all') {
      deleted += db.prepare('DELETE FROM visitors').run().changes;
    }
    console.log(`[Analytics] Cleared ${deleted} records (${what})`);
    return { ok: true, deleted };
  } catch (e) {
    console.error('[Analytics] clearLogs failed:', e.message);
    return { ok: false, error: e.message };
  }
}

// Row counts + file size, shown in the dashboard's settings section
function getDbInfo() {
  if (!dbReady) return { ready: false };
  try {
    const count = (t) => qn(`SELECT COUNT(*) n FROM ${t}`);
    let size = 0;
    try { size = fs.statSync(path.join(DB_DIR, 'analytics.db')).size; } catch (_) {}
    return {
      ready: true,
      size,
      tables: {
        events:        count('events'),
        ai_requests:   count('ai_requests'),
        server_hits:   count('server_hits'),
        visitors:      count('visitors'),
        sub_snapshots: count('sub_snapshots'),
        sub_items:     count('sub_items'),
      },
      oldestEvent: (db.prepare('SELECT MIN(ts) v FROM events').get() || {}).v || null,
    };
  } catch (e) {
    return { ready: false, error: e.message };
  }
}

module.exports = {
  track, trackServerHit, detectDevice, detectBrowser, detectOS, calcCost, dailyVisitorId,
  scheduleReports, getStats, getTimeSeries, getRecentErrors,
  logAiRequest, getAiRequestLogs, getServerHitLogs, clearLogs,
  getRetentionDays, setRetentionDays, getSetting, setSetting,
  upsertVisitor, forgetVisitor, saveSubsSnapshot,
  getFrontendAnalytics, getServerAnalytics, getSubsAnalytics,
  getVisitors, getVisitorDetail, getDbInfo,
};
