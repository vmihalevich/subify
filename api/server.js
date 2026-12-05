require('dotenv').config();
const express = require('express');
const cors = require('cors');
const _nodeFetch = require('node-fetch');
// Wrap node-fetch so every outbound request has a default timeout — node-fetch v2
// has none, so a hung provider / logo.dev / rate host would otherwise keep the
// request handler and its socket alive indefinitely. Per-call options win, so
// callers that already pass their own timeout/signal are unaffected.
const DEFAULT_FETCH_TIMEOUT_MS = 30000;
function fetch(url, options = {}) {
  return _nodeFetch(url, { timeout: DEFAULT_FETCH_TIMEOUT_MS, ...options });
}
Object.assign(fetch, _nodeFetch);
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Database = require('better-sqlite3');
const {
  track, trackServerHit, detectDevice, detectBrowser, detectOS, calcCost, dailyVisitorId,
  scheduleReports, getStats, getTimeSeries, getRecentErrors,
  logAiRequest, getAiRequestLogs, getServerHitLogs, clearLogs,
  getRetentionDays, setRetentionDays, getSetting, setSetting,
  upsertVisitor, forgetVisitor, saveSubsSnapshot,
  getFrontendAnalytics, getServerAnalytics, getSubsAnalytics,
  getVisitors, getVisitorDetail, getDbInfo,
} = require('./analytics');
const { createZai } = require('./zai');

// Events the backend raises itself. Tagged as "server" so the dashboard can
// keep them apart from anything the browser reports.
const trackSrv = (type, meta = {}) => track(type, meta, { src: 'server' });

// Offline GeoIP (MaxMind-derived data bundled with the package). fast-geoip
// reads its index lazily from disk — ~2 MB resident instead of the ~140 MB the
// eager geoip-lite loader would pin for the whole process lifetime. Optional:
// if the module is missing the API keeps working, countries just stay unknown.
let geoip = null;
try {
  geoip = require('fast-geoip');
} catch (_) {
  console.warn('[Analytics] fast-geoip not installed — country stats disabled');
}

const app = express();
const PORT = process.env.PORT || 3002;

// Behind exactly one reverse proxy (Caddy) in production. This makes req.ip the
// real client IP (from X-Forwarded-For) instead of the proxy's address, so
// rate-limit buckets below are keyed on the actual caller.
app.set('trust proxy', 1);

// ── CORS ─────────────────────────────────────────────────────────────────────
// Registered before every route: mounted further down it only covered the
// handlers declared after it, so the AI endpoints answered a preflight with the
// right headers and then omitted them on the actual response — a cross-origin
// call failed with no usable error. In production everything is same-origin
// behind Caddy, so this only matters for a split deployment.
//
// FRONTEND_URL=* means "any origin"; credentials are dropped in that case,
// because reflecting an arbitrary origin *and* allowing credentials would let
// any site call this API with the visitor's ambient authority.
const CORS_WILDCARD = process.env.FRONTEND_URL === '*';
const LOCAL_ORIGIN_RE = /^https?:\/\/(localhost|127\.0\.0\.1|(192\.168|10|172\.(1[6-9]|2\d|3[01]))\.\d+\.\d+)(:\d+)?$/;

app.use(cors({
  origin(origin, callback) {
    // No Origin header (same-origin, curl, native app) — nothing to police.
    if (!origin) return callback(null, true);
    if (LOCAL_ORIGIN_RE.test(origin)) return callback(null, true);

    const allowed = process.env.FRONTEND_URL;
    if (allowed && (allowed === '*' || origin === allowed)) return callback(null, true);

    // Reject by simply not emitting the headers: throwing here turns an
    // ordinary cross-origin request into a 500 in the global error handler.
    callback(null, false);
  },
  credentials: !CORS_WILDCARD,
}));

// ── Telegram notifications ────────────────────────────────────────────────────
// Throttle map: serviceKey → last alert timestamp
// Prevents spam: same service won't alert more than once per 12 hours
const telegramThrottle = new Map();
const TELEGRAM_THROTTLE_MS = 12 * 60 * 60 * 1000;

async function sendTelegramAlert(serviceKey, message) {
  const token  = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return;

  const last = telegramThrottle.get(serviceKey) || 0;
  if (Date.now() - last < TELEGRAM_THROTTLE_MS) return;
  telegramThrottle.set(serviceKey, Date.now());

  const isError = serviceKey.includes('error') || serviceKey.includes('failed') || serviceKey.includes('nokey');
  const tags = `#subify ${isError ? '#subify_error' : '#subify_notify'}`;
  const text = `🚨 <b>Subify API Alert</b>\n${message}\n\n<i>${new Date().toISOString()}</i>\n${tags}`;
  try {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML' })
    });
  } catch (err) {
    console.error('[Telegram] Alert failed:', err.message);
  }
}

// Logo cache directory. Long-lived but size-bounded (see sweepLogoCache).
// LOGO_DIR is overridable so the cache can live on its own volume — and so the
// sweep can be exercised without touching the real cache.
const LOGO_DIR = process.env.LOGO_DIR
  ? path.resolve(process.env.LOGO_DIR)
  : path.join(__dirname, 'logo');
if (!fs.existsSync(LOGO_DIR)) {
  fs.mkdirSync(LOGO_DIR, { recursive: true });
}
// Migrate old logo-cache dir if it exists
const LOGO_CACHE_OLD = path.join(__dirname, 'logo-cache');
if (fs.existsSync(LOGO_CACHE_OLD)) {
  try {
    const files = fs.readdirSync(LOGO_CACHE_OLD);
    files.forEach(f => {
      const src = path.join(LOGO_CACHE_OLD, f);
      const dst = path.join(LOGO_DIR, f);
      if (!fs.existsSync(dst)) fs.renameSync(src, dst);
    });
    fs.rmdirSync(LOGO_CACHE_OLD);
    console.log('[Logo] Migrated logo-cache → logo');
  } catch(e) { console.warn('[Logo] Migration error:', e.message); }
}

// Rate limiting — separate counters per type
const analysisRateLimits = new Map();
const RATE_LIMITS = {
  text:  { limit: parseInt(process.env.TEXT_LIMIT  || '10', 10), hours: parseInt(process.env.TEXT_RESET_HOURS  || '4', 10) },
  audio: { limit: parseInt(process.env.AUDIO_LIMIT || '10', 10), hours: parseInt(process.env.AUDIO_RESET_HOURS || '4', 10) },
  photo: { limit: parseInt(process.env.PHOTO_LIMIT || '5',  10), hours: parseInt(process.env.PHOTO_RESET_HOURS || '4', 10) },
  url:   { limit: parseInt(process.env.URL_LIMIT   || '10', 10), hours: parseInt(process.env.URL_RESET_HOURS   || '24', 10) },
  share: { limit: parseInt(process.env.SHARE_LIMIT || '60', 10), hours: parseInt(process.env.SHARE_RESET_HOURS || '1',  10) },
};

function getRateLimit(clientId, type) {
  const cfg = RATE_LIMITS[type] || RATE_LIMITS.text;
  const key = type + ':' + clientId;
  const now = Date.now();
  const data = analysisRateLimits.get(key) || { count: 0, resetAt: now + cfg.hours * 3600000 };
  if (now > data.resetAt) { data.count = 0; data.resetAt = now + cfg.hours * 3600000; }
  return { data, key, limit: cfg.limit, hours: cfg.hours };
}

function checkRateLimit(res, clientId, type) {
  const { data, limit } = getRateLimit(clientId, type);
  if (data.count >= limit) {
    const h = Math.ceil((data.resetAt - Date.now()) / 3600000);
    res.status(429).json({ error: 'rate_limited', remaining: 0, resetIn: h, limit });
    return null;
  }
  return data;
}

function consumeRateLimit(clientId, type) {
  const { data, key, limit } = getRateLimit(clientId, type);
  data.count++;
  analysisRateLimits.set(key, data);
  return Math.max(0, limit - data.count);
}

// Simple counter for the endpoints that don't need the remaining/reset payload
// the AI ones return — logo misses and analytics ingest. Returns false once the
// caller is over budget for the window. Every map handed in here must also be
// listed in the eviction sweeper further down.
function hitCounter(map, key, limit, windowMs) {
  const now = Date.now();
  let rec = map.get(key);
  if (!rec || now > rec.resetAt) rec = { count: 0, resetAt: now + windowMs };
  rec.count++;
  map.set(key, rec);
  return rec.count <= limit;
}

// Rate-limit identity = the real client IP only. The client-supplied fingerprint
// used to be mixed into this key, which let a caller mint unlimited buckets (and
// unlimited paid-AI calls) simply by rotating the fingerprint each request.
function getClientId(req) {
  const ip = req.ip || req.headers['x-forwarded-for'] || 'unknown';
  return crypto.createHash('md5').update(String(ip)).digest('hex');
}

// ── Request metadata for analytics ────────────────────────────────────────────
// The raw IP is used for the country lookup and the daily visitor hash, then
// dropped — it is never written to the database.
const COUNTRY_HEADERS = ['cf-ipcountry', 'x-vercel-ip-country', 'x-geo-country', 'x-country-code'];

async function clientCountry(req) {
  for (const h of COUNTRY_HEADERS) {
    const v = req.headers[h];
    if (v && /^[A-Za-z]{2}$/.test(v) && v.toUpperCase() !== 'XX') return v.toUpperCase();
  }
  if (!geoip) return null;
  try {
    const ip = String(req.ip || '').replace(/^::ffff:/, '');
    const hit = await geoip.lookup(ip);
    return hit && hit.country ? hit.country : null;
  } catch (_) { return null; }
}

async function requestMeta(req) {
  const ua = req.headers['user-agent'] || '';
  return {
    ua,
    device:  detectDevice(ua),
    browser: detectBrowser(ua),
    os:      detectOS(ua),
    country: await clientCountry(req),
    vid:     dailyVisitorId(String(req.ip || ''), ua),
  };
}

// Maps an API path to the product feature it serves, so the server-side stats
// can answer "how often was voice / photo / text recognition used" without
// trusting anything the frontend reports.
function pathFeature(p) {
  if (p.startsWith('/api/transcribe'))    return 'voice';
  if (p.startsWith('/api/analyze-photo')) return 'photo';
  if (p.startsWith('/api/analyze-text'))  return 'text';
  if (p.startsWith('/api/categorize'))    return 'categorize';
  if (p.startsWith('/api/tips'))          return 'tips';
  if (p.startsWith('/api/shorten'))       return 'share_create';
  if (p.startsWith('/api/resolve'))       return 'share_open';
  if (p.startsWith('/api/rates'))         return 'rates';
  if (p.startsWith('/api/logo'))          return 'logo';
  return null;
}

const HTML_PAGE_RE = /(^\/$|^\/app\/?$|\.html$|^\/(de|es|fr|it|ja|ko|pl|pt|ru|tr|uk|zh)\/?$)/;

// Server-side access log — the second, client-independent data source. Skips
// static assets and the dashboard itself so the table stays meaningful.
app.use((req, res, next) => {
  const started = Date.now();
  const p = req.path;

  let kind = null;
  if (p.startsWith('/api/')) kind = 'api';
  else if (HTML_PAGE_RE.test(p)) kind = 'page';

  // Analytics traffic itself is not app traffic — skip it, and the dashboard's
  // own API calls too, so the server-side numbers stay about real usage.
  if (!kind || p.startsWith('/api/track') || p.startsWith('/api/admin/')) return next();

  res.on('finish', async () => {
    try {
      const m = await requestMeta(req);
      trackServerHit({
        ts: started,
        kind,
        path: p.slice(0, 120),
        method: req.method,
        status: res.statusCode,
        dur: Date.now() - started,
        country: m.country,
        device: m.device,
        browser: m.browser,
        os: m.os,
        vid: m.vid,
        bot: m.device === 'bot',
        feature: pathFeature(p),
      });
    } catch (_) { /* analytics must never break a response */ }
  });

  next();
});

// ── AI (Z.AI) ─────────────────────────────────────────────────────────────────
const ZAI_KEY_SETTING = 'zai_api_key';
const zai = createZai({ getStoredKey: () => getSetting(ZAI_KEY_SETTING) });
{
  const st = zai.status();
  console.log(`[AI] Z.AI ${st.model} / ${st.asrModel} — key ${st.configured ? 'from ' + st.source : 'NOT SET (AI import disabled)'}`);
}

// Answers the caller with a stable error code; true when the request was handled.
function rejectIfAiOff(res) {
  if (zai.isConfigured()) return false;
  res.status(503).json({ error: 'ai_not_configured' });
  return true;
}

function logAiFailure(reqType, context, model, err) {
  trackSrv('error', { context, provider: 'zai', model, msg: err.message });
  logAiRequest({ reqType, provider: 'zai', model, keyIndex: 0, status: 'error', errorCode: err.code || '', errorMsg: err.message.slice(0, 500) });
}

function logAiSuccess(reqType, result) {
  const cost = calcCost(result.model, result.inputTokens || 0, result.outputTokens || 0);
  trackSrv('api_call', { provider: 'zai', model: result.model, inputTokens: result.inputTokens || 0, outputTokens: result.outputTokens || 0, cost });
  logAiRequest({ reqType, provider: 'zai', model: result.model, keyIndex: 0, status: 'success' });
}

// Telegram alert for failures a retry cannot fix (bad key, no balance, rejected request).
function alertAiFailure(label, err) {
  if (err.retryable) return;
  sendTelegramAlert(`zai:${label}`,
    `🔴 <b>Z.AI — ${label}</b>\nОшибка: <code>${err.code || ''} ${err.message}</code>\nПроверь ключ и баланс Z.AI.`
  );
}

function parseJsonArray(content) {
  try {
    const m = (content || '').match(/\[[\s\S]*\]/);
    return m ? JSON.parse(m[0]) : [];
  } catch { return []; }
}

// /api/check-limit — check remaining AI analyses without consuming one
app.get('/api/check-limit', (req, res) => {
  const type = req.query.type || 'text';
  const clientId = getClientId(req);
  const { data, limit } = getRateLimit(clientId, type);
  const remaining = Math.max(0, limit - data.count);
  const resetIn = remaining === 0 ? Math.ceil((data.resetAt - Date.now()) / 3600000) : 0;
  res.json({ remaining, resetIn, limit });
});

// Reject an over-quota caller before the 25 MB body is read and parsed —
// otherwise the limit only protects the AI provider, not this process.
function gateAudioLimit(req, res, next) {
  if (!checkRateLimit(res, getClientId(req), 'audio')) return;
  next();
}

function gateAi(req, res, next) {
  if (rejectIfAiOff(res)) return;
  next();
}

// /api/transcribe — speech-to-text. The app sends 16 kHz mono WAV; the Z.AI ASR
// model only takes wav/mp3.
app.post('/api/transcribe', gateAi, gateAudioLimit, express.json({ limit: '25mb' }), async (req, res) => {
  const { audio, mimeType } = req.body;
  if (!audio || typeof audio !== 'string') return res.status(400).json({ error: 'Audio data required' });

  const clientId = getClientId(req);
  try {
    const result = await zai.transcribe(Buffer.from(audio, 'base64'), mimeType || 'audio/wav');
    logAiSuccess('audio', { model: result.model });
    trackSrv('audio_transcribe', { provider: 'zai', model: result.model, chars: result.text.length });
    const remaining = consumeRateLimit(clientId, 'audio');
    return res.json({ success: true, text: result.text, remaining });
  } catch (err) {
    logAiFailure('audio', 'audio_transcribe', zai.asrModel, err);
    console.error('[Audio] Z.AI failed —', err.message);
    alertAiFailure('transcribe', err);
    return res.status(503).json({ error: 'service_overloaded' });
  }
});

const SUBIFY_CATEGORIES = ['Streaming','Music','Gaming','AI','Productivity','Cloud','Security','Fitness','News','Learning','Developer Tools','Dating','Marketing','Communication','Creative','Food','Finance','Health','Other'];

function buildTextPrompts(userCurrency, userText) {
  const cur = (userCurrency || 'USD').toUpperCase();
  const catList = SUBIFY_CATEGORIES.join(', ');
  const system = `You are an expert at extracting subscriptions, services, and recurring expenses from text.

Extract EVERY item that has a name and a price/amount, including:
- Digital subscriptions: Netflix, Spotify, Adobe, ChatGPT, GitHub, etc.
- Personal recurring expenses: rent/квартира, mortgage/ипотека, gym/тренажёрка, utilities/коммуналка, phone, insurance, loan/кредит, alimony/алименты, etc.
- Any list or enumeration with prices: "Квартира ($400), кредит ($300), тренажёрка ($15)" → 3 separate items
- Tables or structured text where rows have a name + price
- Any service/product name followed by or near a price

For each item provide:
- name: Original name (preserve language)
- domain: Website domain for the service. Rules:
  * For any well-known digital service/app/platform — ALWAYS provide the domain (e.g. "netflix.com", "spotify.com", "telegram.org", "notion.so", "figma.com", "github.com")
  * For lesser-known or regional apps/services that have a website — try to infer the most likely domain from the name (e.g. "MyApp" → "myapp.com", "SomeCloud" → "somecloud.com")
  * Use "" ONLY for purely physical/offline expenses with no website: rent, gym membership, utilities, insurance, loan payments, taxes, alimony, etc.
  * When in doubt whether something has a website — include a best-guess domain rather than leaving it empty
- price: Monthly amount as a number. If yearly, divide by 12
- currency: Currency code. Priority: (1) explicit in text → (2) user's currency ${cur} → (3) infer from language (Russian/Ukrainian/Belarusian → RUB, Polish → PLN, German/French/Spanish/Italian → EUR, Turkish → TRY, Chinese → CNY, Korean → KRW, Japanese → JPY, Portuguese/Brazilian → BRL, English → USD) → (4) USD
- cycle: "Monthly" or "Yearly"
- confidence: "high", "medium", or "low"
- category: One of: ${catList}. Pick the best fit. Use "Other" if unsure

Be very inclusive — return everything with a name and a number that could be a price. Better too many than too few.
Return ONLY a valid JSON array, no explanation. Empty array [] only if truly nothing found.
Example: [{"name":"Netflix","domain":"netflix.com","price":15.99,"currency":"USD","cycle":"Monthly","confidence":"high","category":"Streaming"},{"name":"Аренда","domain":"","price":25000,"currency":"RUB","cycle":"Monthly","confidence":"high","category":"Other"}]`;

  const user = `Extract all subscriptions, services, and expenses with prices from this text. User's default currency: ${cur}.\n\n${userText}`;
  return { system, user };
}

// /api/analyze-text endpoint
app.post('/api/analyze-text', express.json({ limit: '50kb' }), async (req, res) => {
  const { text, currency } = req.body;
  if (!text || !text.trim()) {
    return res.status(400).json({ error: 'Text required' });
  }
  if (rejectIfAiOff(res)) return;

  const clientId = getClientId(req);

  const limitData = checkRateLimit(res, clientId, 'text');
  if (!limitData) return;

  const { system: systemPrompt, user: userPrompt } = buildTextPrompts(currency, text.trim());

  try {
    const result = await zai.chat({ system: systemPrompt, user: userPrompt });
    const subscriptions = parseJsonArray(result.content);
    logAiSuccess('text', result);
    trackSrv('text_analyze', { provider: 'zai', model: result.model, found: subscriptions.length });
    const remaining = consumeRateLimit(clientId, 'text');
    return res.json({ success: true, subscriptions, remaining });
  } catch (err) {
    logAiFailure('text', 'text_analyze', zai.model, err);
    console.error('[Text] Z.AI failed —', err.message);
    alertAiFailure('text', err);
    return res.status(503).json({ error: 'service_overloaded' });
  }
});


// ── /api/categorize — classify a subscription into a category ─────────────────
const categorizeRateLimits = new Map();
const CATEGORIZE_LIMIT = parseInt(process.env.CATEGORIZE_LIMIT || '50', 10);
const CATEGORIZE_RESET_HOURS = parseInt(process.env.CATEGORIZE_RESET_HOURS || '4', 10);

app.post('/api/categorize', express.json({ limit: '10kb' }), async (req, res) => {
  const { name, url } = req.body;
  if (!name || !name.trim()) return res.status(400).json({ error: 'name required' });
  if (!zai.isConfigured()) return res.json({ category: 'Other' });

  const clientId = getClientId(req);
  const key = 'cat:' + clientId;
  const now = Date.now();
  const rl = categorizeRateLimits.get(key) || { count: 0, resetAt: now + CATEGORIZE_RESET_HOURS * 3600000 };
  if (now > rl.resetAt) { rl.count = 0; rl.resetAt = now + CATEGORIZE_RESET_HOURS * 3600000; }
  if (rl.count >= CATEGORIZE_LIMIT) return res.status(429).json({ error: 'rate_limited', category: 'Other' });
  rl.count++;
  categorizeRateLimits.set(key, rl);

  const catList = SUBIFY_CATEGORIES.join(', ');
  const systemPrompt = `You are a subscription categorizer. Given a service name and optional URL, pick the single best category from this list: ${catList}. Reply with ONLY the category name, nothing else.`;
  const userPrompt = `Service name: "${name.trim()}"${url ? `\nURL/domain: "${url.trim()}"` : ''}`;

  try {
    const result = await zai.chat({ system: systemPrompt, user: userPrompt, maxTokens: 4000 });
    logAiSuccess('categorize', result);
    const raw = (result.content || '').trim().replace(/^["'`]+|["'`.]+$/g, '');
    const matched = SUBIFY_CATEGORIES.find(c => c.toLowerCase() === raw.toLowerCase()) || 'Other';
    return res.json({ category: matched });
  } catch (err) {
    logAiFailure('categorize', 'categorize', zai.model, err);
    console.warn('[Categorize] Z.AI failed —', err.message);
    return res.json({ category: 'Other' });
  }
});

// ── /api/tips — AI spending optimization tips ─────────────────────────────────
const tipsRateLimits = new Map();
const TIPS_LIMIT = parseInt(process.env.TIPS_LIMIT || '2', 10);
const TIPS_RESET_HOURS = parseInt(process.env.TIPS_RESET_HOURS || '24', 10);

app.post('/api/tips', express.json({ limit: '20kb' }), async (req, res) => {
  const { subscriptions, currency, language } = req.body;
  if (!subscriptions || !Array.isArray(subscriptions) || subscriptions.length < 1) {
    return res.status(400).json({ error: 'subscriptions array required' });
  }
  if (rejectIfAiOff(res)) return;

  const clientId = getClientId(req);
  const key = 'tips:' + clientId;
  const now = Date.now();
  const rl = tipsRateLimits.get(key) || { count: 0, resetAt: now + TIPS_RESET_HOURS * 3600000 };
  if (now > rl.resetAt) { rl.count = 0; rl.resetAt = now + TIPS_RESET_HOURS * 3600000; }
  if (rl.count >= TIPS_LIMIT) {
    const h = Math.ceil((rl.resetAt - now) / 3600000);
    return res.status(429).json({ error: 'rate_limited', resetIn: h });
  }
  rl.count++;
  tipsRateLimits.set(key, rl);

  const cur = (currency || 'USD').toUpperCase();
  const lang = language || 'en';
  const subList = subscriptions.slice(0, 30).map(s =>
    `- ${s.name} (${s.category || 'Other'}): ${s.price} ${s.currency}/${s.cycle}`
  ).join('\n');

  const langInstructions = {
    ru: 'Отвечай на русском языке.',
    uk: 'Відповідай українською мовою.',
    pl: 'Odpowiadaj po polsku.',
    de: 'Antworte auf Deutsch.',
    fr: 'Réponds en français.',
    es: 'Responde en español.',
    it: 'Rispondi in italiano.',
    tr: 'Türkçe yanıtla.',
    zh: '用中文回答。',
    ko: '한국어로 답해.',
    ja: '日本語で答えてください。',
    pt: 'Responda em português.'
  };
  const langInstruction = langInstructions[lang] || 'Reply in English.';

  const systemPrompt = `You are a smart personal finance analyzer. ${langInstruction}

Look at the user's subscriptions and return ONE of:
1. A specific actionable insight — something concrete and non-obvious (e.g. "Switching Netflix to annual saves ~$24/yr", "Apple One bundles 3 of your current subscriptions cheaper")
2. A friendly observation about their spending profile — short and warm (e.g. "You're a real music lover — 3 audio streaming services!", "Almost all your spending goes to productivity tools")
3. Return null if: there are fewer than 3 subscriptions, the list has no clear patterns, or you can't say anything specific and non-generic

Rules:
- ONE sentence maximum, under 140 characters
- Never say generic advice like "cancel unused subscriptions" or "review your budget"
- If you can't find something genuinely interesting or useful — return null
- Never invent prices or features you're unsure about

Return ONLY valid JSON: {"insight": "text here"} or {"insight": null}`;

  const userPrompt = `Subscriptions (currency: ${cur}):\n${subList}`;

  try {
    const result = await zai.chat({ system: systemPrompt, user: userPrompt, maxTokens: 6000 });
    logAiSuccess('tips', result);
    let insight = null;
    try {
      const m = result.content.match(/\{[\s\S]*\}/);
      if (m) {
        const parsed = JSON.parse(m[0]);
        insight = (typeof parsed.insight === 'string' && parsed.insight.trim()) ? parsed.insight.trim() : null;
      }
    } catch { insight = null; }
    trackSrv('tips_generated', { provider: 'zai', model: result.model, hasInsight: insight !== null });
    return res.json({ insight, generatedAt: Date.now() });
  } catch (err) {
    logAiFailure('tips', 'tips', zai.model, err);
    console.warn('[Tips] Z.AI failed —', err.message);
    return res.status(503).json({ error: 'service_overloaded' });
  }
});

// ── Dashboard auth ────────────────────────────────────────────────────────────
// DASHBOARD_PASSWORD_HASH holds `scrypt$<salt-hex>$<key-hex>`. Generate one with:
//   node -e "const c=require('crypto');const s=c.randomBytes(16);const k=c.scryptSync(process.argv[1],s,64);console.log('scrypt$'+s.toString('hex')+'$'+k.toString('hex'))" 'your-password'
const DASHBOARD_HASH = process.env.DASHBOARD_PASSWORD_HASH || '';
// The edge's passkey sign-in sends this secret on /dashboard and /api/admin/* once the owner
// is signed in, so the dashboard needs no password there. Short or unset: off.
const DASHBOARD_EDGE_TOKEN = process.env.DASHBOARD_EDGE_TOKEN || '';
const adminSessions  = new Map(); // token → expiresAt (ms)
const SESSION_TTL    = 24 * 60 * 60 * 1000;

if (DASHBOARD_HASH && !DASHBOARD_HASH.startsWith('scrypt$')) {
  console.warn('[Dashboard] DASHBOARD_PASSWORD_HASH is not a scrypt$<salt>$<key> value, so the dashboard rejects every login.');
}

// Constant-time compare that tolerates differing lengths.
function safeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function verifyDashboardPassword(password) {
  if (!password || !DASHBOARD_HASH) return false;

  if (DASHBOARD_HASH.startsWith('scrypt$')) {
    const [, saltHex, keyHex] = DASHBOARD_HASH.split('$');
    if (!saltHex || !keyHex) return false;
    let derived;
    try {
      derived = crypto.scryptSync(String(password), Buffer.from(saltHex, 'hex'), Buffer.from(keyHex, 'hex').length);
    } catch (_) {
      return false;
    }
    return safeEqual(derived.toString('hex'), keyHex);
  }

  return false;
}

function fromEdge(req) {
  return DASHBOARD_EDGE_TOKEN.length >= 32 && safeEqual(req.headers['x-nw-edge'] || '', DASHBOARD_EDGE_TOKEN);
}

function requireAdmin(req, res, next) {
  if (fromEdge(req)) return next();
  if (!DASHBOARD_HASH) {
    return res.status(503).json({ error: 'Dashboard not configured. Set DASHBOARD_PASSWORD_HASH in .env' });
  }
  const auth  = req.headers['authorization'] || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  const exp   = adminSessions.get(token);
  if (!token || !exp || Date.now() > exp) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  adminSessions.set(token, Date.now() + SESSION_TTL); // refresh TTL
  next();
}

// Favicon — return the main app icon or 204 if missing
app.get('/favicon.ico', (req, res) => {
  const ico = path.join(__dirname, '..', 'icons', 'favicon-32.png');
  if (fs.existsSync(ico)) return res.type('image/png').sendFile(ico);
  res.status(204).end();
});

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ── Frontend analytics tracking ───────────────────────────────────────────────
// Fire-and-forget: always returns 200, never blocks the app. Everything here
// arrives only while the user keeps "Share statistics" enabled in Settings.
const ALLOWED_TRACK_TYPES = new Set([
  'visit', 'session_start', 'feature', 'view', 'error',
  'save_image', 'export', 'import', 'share_create', 'share_resolve',
]);

// Whitelisted feature names — anything else is dropped, so a rogue client can't
// pollute the stats with arbitrary labels.
const ALLOWED_FEATURES = new Set([
  'voice', 'photo', 'text', 'manual', 'preset', 'edit', 'delete',
  'share', 'export', 'import', 'save_image', 'currency', 'language', 'theme',
  'reminder', 'tips', 'calendar', 'chart', 'table', 'install_pwa', 'paid_toggle',
]);

const ALLOWED_VIEWS = new Set(['treemap', 'beeswarm', 'circlepack', 'trends', 'calendar', 'table', 'list']);

// Ingest ceiling per IP. The per-anonId throttles below still do the real work
// (they keep an honest client from double-reporting), but the id is chosen by
// the client, so on its own it stops nobody from flooding the database.
const ingestRateLimits = new Map();
const INGEST_LIMIT = parseInt(process.env.INGEST_LIMIT || '240', 10);
const INGEST_WINDOW_MS = parseInt(process.env.INGEST_RESET_HOURS || '1', 10) * 3600000;

function ingestAllowed(req) {
  return hitCounter(ingestRateLimits, getClientId(req), INGEST_LIMIT, INGEST_WINDOW_MS);
}

const ANON_ID_RE = /^[a-z0-9]{8,40}$/i;

function cleanAnonId(v) {
  return typeof v === 'string' && ANON_ID_RE.test(v) ? v : null;
}

function cleanHour(v) {
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= 23 ? n : null;
}

function cleanDow(v) {
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= 6 ? n : null;
}

function cleanShort(v, max = 40) {
  return typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null;
}

app.post('/api/track', express.json({ limit: '2kb' }), async (req, res) => {
  res.sendStatus(200); // respond immediately, never block frontend
  try {
    if (!ingestAllowed(req)) return;
    const { type, meta = {} } = req.body || {};
    if (!ALLOWED_TRACK_TYPES.has(type)) return;

    const m       = await requestMeta(req);
    const anonId  = cleanAnonId(meta.anonId);
    const country = m.country;
    const cols    = {
      anonId, country, src: 'frontend',
      localHour: cleanHour(meta.hour),
      localDow:  cleanDow(meta.dow),
    };

    if (type === 'visit' || type === 'session_start') {
      const payload = {
        device: m.device,
        browser: m.browser,
        os: m.os,
        lang: cleanShort(meta.lang, 12),
        tz: cleanShort(meta.tz, 48),
        currency: cleanShort(meta.currency, 8),
        pwa: !!meta.pwa,
        ua: m.ua.slice(0, 150),
      };
      track(type, payload, cols);
      upsertVisitor({
        anonId,
        visitInc:   type === 'visit' ? 1 : 0,
        sessionInc: type === 'session_start' ? 1 : 0,
        country,
        tz: payload.tz,
        lang: payload.lang,
        device: m.device,
        browser: m.browser,
        os: m.os,
        currency: payload.currency,
        pwa: payload.pwa ? 1 : 0,
      });
      return;
    }

    if (type === 'feature') {
      const feature = typeof meta.feature === 'string' ? meta.feature : '';
      if (!ALLOWED_FEATURES.has(feature)) return;
      track('feature', { feature, device: m.device, ok: meta.ok !== false }, cols);
      return;
    }

    if (type === 'view') {
      const view = typeof meta.view === 'string' ? meta.view : '';
      if (!ALLOWED_VIEWS.has(view)) return;
      track('view', { view, device: m.device }, cols);
      return;
    }

    if (type === 'error') {
      track('error', {
        device: m.device,
        context: cleanShort(meta.context, 60) || 'app',
        msg: cleanShort(meta.msg, 200) || '',
      }, cols);
      return;
    }

    track(type, { device: m.device, source: cleanShort(meta.source, 24) }, cols);
  } catch (_) { /* silent */ }
});

// Aggregated subscription snapshot — service names, amounts and billing cycles.
// Sent at most once per hour per anonymous id, and only with sharing enabled.
const subsSnapshotThrottle = new Map(); // anonId → last accepted ts
const SUBS_SNAPSHOT_MIN_INTERVAL = 60 * 60 * 1000;

app.post('/api/track/subs', express.json({ limit: '64kb' }), async (req, res) => {
  res.sendStatus(200);
  try {
    if (!ingestAllowed(req)) return;
    const body   = req.body || {};
    const anonId = cleanAnonId(body.anonId);
    if (!anonId || !Array.isArray(body.items)) return;

    const last = subsSnapshotThrottle.get(anonId) || 0;
    if (Date.now() - last < SUBS_SNAPSHOT_MIN_INTERVAL) return;
    subsSnapshotThrottle.set(anonId, Date.now());

    saveSubsSnapshot({
      anonId,
      country:  await clientCountry(req),
      currency: cleanShort(body.currency, 8),
      items:    body.items,
    });
  } catch (_) { /* silent */ }
});

// Called when the user turns "Share statistics" off — erases everything that
// was ever collected for that anonymous id.
app.post('/api/track/forget', express.json({ limit: '1kb' }), (req, res) => {
  const anonId = cleanAnonId((req.body || {}).anonId);
  if (!anonId) return res.status(400).json({ error: 'bad_id' });
  subsSnapshotThrottle.delete(anonId);
  res.json(forgetVisitor(anonId));
});

// Currency exchange rates endpoint
// Primary:  open.er-api.com  (150+ currencies, free, no key)
// Fallback: frankfurter.app  (33 major currencies, ECB data, free, no key)
// Server-side cache: TTL 6 hours → max 4 external requests per day
const RATES_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
let ratesCache = null; // { rates, timestamp, provider }

async function fetchFromOpenEr() {
  const res = await fetch('https://open.er-api.com/v6/latest/USD', {
    headers: { 'Accept': 'application/json' }
  });
  if (!res.ok) throw new Error(`open.er-api.com: HTTP ${res.status}`);
  const data = await res.json();
  if (data.result !== 'success' || !data.rates) throw new Error('open.er-api.com: invalid response');
  return { rates: data.rates, provider: 'open.er-api.com' };
}

async function fetchFromFrankfurter() {
  const res = await fetch('https://api.frankfurter.app/latest?base=USD', {
    headers: { 'Accept': 'application/json' }
  });
  if (!res.ok) throw new Error(`frankfurter.app: HTTP ${res.status}`);
  const data = await res.json();
  if (!data.rates) throw new Error('frankfurter.app: invalid response');
  // frankfurter omits the base currency itself — add it manually
  return { rates: { USD: 1, ...data.rates }, provider: 'frankfurter.app' };
}

app.get('/api/rates', async (req, res) => {
  // Serve from cache if still fresh
  if (ratesCache && Date.now() - ratesCache.timestamp < RATES_CACHE_TTL_MS) {
    return res.json({
      success: true,
      base: 'USD',
      rates: ratesCache.rates,
      timestamp: Math.floor(ratesCache.timestamp / 1000),
      provider: ratesCache.provider,
      cached: true
    });
  }

  let result = null;
  let errors = [];

  // Try primary, then fallback
  for (const fetcher of [fetchFromOpenEr, fetchFromFrankfurter]) {
    try {
      result = await fetcher();
      break;
    } catch (err) {
      errors.push(err.message);
      console.warn('Exchange rate fetch failed:', err.message);
    }
  }

  if (result) {
    ratesCache = { rates: result.rates, timestamp: Date.now(), provider: result.provider };
    return res.json({
      success: true,
      base: 'USD',
      rates: result.rates,
      timestamp: Math.floor(Date.now() / 1000),
      provider: result.provider,
      cached: false
    });
  }

  // Both sources failed
  console.error('All exchange rate sources failed:', errors);
  sendTelegramAlert('rates:error',
    `⚠️ <b>Exchange Rate API — both sources are unavailable</b>\n• ${errors.join('\n• ')}\nThe app has switched to cached/hardcoded exchange rates.`
  );

  const fallbackRates = ratesCache ? ratesCache.rates : getHardcodedRates();
  res.json({
    success: true,
    base: 'USD',
    rates: fallbackRates,
    timestamp: Math.floor(Date.now() / 1000),
    provider: 'fallback',
    note: 'Using cached/hardcoded exchange rates — both live sources unavailable'
  });
});

// SSRF guard: the fallback below fetches https://<domain> directly, so only
// allow genuinely public hostnames. Blocks IPv4 literals (incl. cloud metadata
// 169.254.169.254 and RFC1918), bare single-label names, and local TLDs — none
// of which are real logo domains but all of which reach internal services.
function isPublicHostname(host) {
  if (!host || typeof host !== 'string') return false;
  host = host.toLowerCase();
  if (!host.includes('.')) return false;                  // single label → internal
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return false;  // IPv4 literal
  if (host === 'localhost' || host.endsWith('.localhost')) return false;
  if (host.endsWith('.local') || host.endsWith('.internal')) return false;
  return true;
}

// ── Logo fallback: manifest → HTML link tags → common paths ───────────────────
async function fetchFallbackLogo(domain, kind) {
  if (!isPublicHostname(domain)) throw new Error('non-public domain');
  const baseUrl = `https://${domain}`;
  const timeout = 6000;

  // Helper: fetch with timeout
  async function quickFetch(url) {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Subify/1.0)', Accept: '*/*' },
      redirect: 'follow',
      signal: AbortSignal.timeout(timeout)
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res;
  }

  // Helper: resolve relative URL
  function abs(href) {
    if (!href) return null;
    if (href.startsWith('//')) return 'https:' + href;
    if (href.startsWith('http')) return href;
    if (href.startsWith('/')) return baseUrl + href;
    return baseUrl + '/' + href;
  }

  // Helper: parse sizes attribute → max dimension
  function maxSize(sizes) {
    if (!sizes) return 0;
    return sizes.split(/\s+/).reduce((max, s) => {
      const m = s.match(/(\d+)x(\d+)/i);
      return m ? Math.max(max, parseInt(m[1])) : max;
    }, 0);
  }

  // Helper: download an image URL and validate it
  async function downloadIcon(url) {
    if (!url) return null;
    // The URL can come from the target site's own markup, so re-check the host:
    // a crafted <link href="http://192.168.1.1/..."> would otherwise make this
    // server fetch something on the internal network.
    try {
      if (!isPublicHostname(new URL(url).hostname)) return null;
    } catch (_) { return null; }
    try {
      const res = await quickFetch(url);
      const buf = await res.buffer();
      if (buf.length < 100) return null;
      const ct = res.headers.get('content-type') || '';
      return { buffer: buf, contentType: ct.includes('svg') ? 'image/svg+xml' : 'image/png' };
    } catch { return null; }
  }

  // kind === 'favicon' skips the app-icon tiers, so the picker can offer the
  // small site favicon and the large app icon as two distinct choices.
  const wantAppIcon = kind !== 'favicon';

  // 1. Try manifest.json (app icon)
  if (wantAppIcon) try {
    const mRes = await quickFetch(baseUrl + '/manifest.json');
    const manifest = await mRes.json();
    if (manifest.icons && manifest.icons.length) {
      // Sort by size descending, pick largest
      const sorted = manifest.icons.slice().sort((a, b) => maxSize(b.sizes) - maxSize(a.sizes));
      for (const icon of sorted.slice(0, 3)) {
        const result = await downloadIcon(abs(icon.src));
        if (result) return result;
      }
    }
  } catch { /* no manifest */ }

  // 2. Parse HTML for link tags
  try {
    const htmlRes = await quickFetch(baseUrl + '/');
    const html = await htmlRes.text();

    // Extract all <link> tags
    const linkRegex = /<link\s[^>]*>/gi;
    const links = [];
    let m;
    while ((m = linkRegex.exec(html)) !== null) {
      const tag = m[0];
      const rel = (tag.match(/rel=["']([^"']+)["']/i) || [])[1] || '';
      const href = (tag.match(/href=["']([^"']+)["']/i) || [])[1] || '';
      const sizes = (tag.match(/sizes=["']([^"']+)["']/i) || [])[1] || '';
      const type = (tag.match(/type=["']([^"']+)["']/i) || [])[1] || '';
      if (href) links.push({ rel: rel.toLowerCase(), href, sizes, type: type.toLowerCase() });
    }

    // Also check for manifest link
    const manifestLink = links.find(l => l.rel === 'manifest');
    if (manifestLink) {
      try {
        const mRes = await quickFetch(abs(manifestLink.href));
        const manifest = await mRes.json();
        if (manifest.icons && manifest.icons.length) {
          const sorted = manifest.icons.slice().sort((a, b) => maxSize(b.sizes) - maxSize(a.sizes));
          for (const icon of sorted.slice(0, 3)) {
            const result = await downloadIcon(abs(icon.src));
            if (result) return result;
          }
        }
      } catch { /* no manifest */ }
    }

    // Priority order: apple-touch-icon → svg icon → mask-icon → icon with sizes → icon without sizes
    const candidates = [];

    // Apple touch icons (largest first) — this is the "app icon" tier
    if (wantAppIcon) {
      const appleIcons = links.filter(l => l.rel.includes('apple-touch-icon'));
      appleIcons.sort((a, b) => maxSize(b.sizes) - maxSize(a.sizes));
      candidates.push(...appleIcons);
    }

    // SVG icons
    candidates.push(...links.filter(l => (l.rel === 'icon' || l.rel === 'shortcut icon') && l.type.includes('svg')));

    // mask-icon
    candidates.push(...links.filter(l => l.rel === 'mask-icon'));

    // Regular icons sorted by size
    const regularIcons = links.filter(l =>
      (l.rel === 'icon' || l.rel === 'shortcut icon') &&
      !l.type.includes('svg') &&
      !candidates.some(c => c.href === l.href)
    );
    regularIcons.sort((a, b) => maxSize(b.sizes) - maxSize(a.sizes));
    candidates.push(...regularIcons);

    // Try candidates in order
    for (const c of candidates.slice(0, 5)) {
      const result = await downloadIcon(abs(c.href));
      if (result) return result;
    }
  } catch { /* HTML fetch failed */ }

  // 3. Common favicon paths
  const commonPaths = wantAppIcon
    ? ['/apple-touch-icon.png', '/apple-touch-icon-precomposed.png',
       '/favicon-192x192.png', '/favicon-96x96.png', '/favicon-32x32.png', '/favicon.ico']
    : ['/favicon-32x32.png', '/favicon-96x96.png', '/favicon.ico'];
  for (const p of commonPaths) {
    const result = await downloadIcon(baseUrl + p);
    if (result) return result;
  }

  // 4. Public favicon mirrors — last resort, but the one that actually saves the
  //    long tail. Plenty of sites sit behind bot protection and hand this crawler
  //    nothing, while these services already hold their icon. Practically every
  //    domain resolves through at least one of them.
  const mirrors = [
    `https://icons.duckduckgo.com/ip3/${domain}.ico`,
    `https://www.google.com/s2/favicons?sz=128&domain=${encodeURIComponent(domain)}`,
    `https://favicone.com/${domain}?s=128`,
  ];
  for (const url of mirrors) {
    // Google returns a generic globe placeholder for unknown domains; it is tiny,
    // so the size floor inside downloadIcon filters most of those out.
    const result = await downloadIcon(url);
    if (result && result.buffer.length > 300) return result;
  }

  return null;
}

// Logo caching endpoint
const LOGO_API_TOKEN = process.env.LOGO_API_TOKEN;

// Cache misses are the expensive path: one upstream call plus a fallback cascade,
// and the result is stored on disk. A stream of made-up domains would fill the
// volume, so misses are metered per IP. Hits stay free.
//
// The ceiling has to clear the legitimate worst case — opening the preset browser
// asks for ~160 logos at once on a cold cache — otherwise the tail of the catalog
// renders as letters. 400/hour covers that with room to spare while still
// stopping a scripted flood.
const logoRateLimits = new Map();
const LOGO_MISS_LIMIT = parseInt(process.env.LOGO_MISS_LIMIT || '400', 10);
const LOGO_MISS_WINDOW_MS = parseInt(process.env.LOGO_MISS_RESET_HOURS || '1', 10) * 3600000;

// The cache is deliberately long-lived — a logo rarely changes and re-fetching
// costs an upstream call — but "forever" means the volume only ever grows. Keep
// it bounded and evict least-recently-served first: every cache hit touches the
// file's mtime, so popular logos stay and one-off lookups age out.
const LOGO_CACHE_MAX_MB = parseInt(process.env.LOGO_CACHE_MAX_MB || '512', 10);
const LOGO_SWEEP_INTERVAL_MS = 6 * 3600000;

function sweepLogoCache() {
  try {
    const files = fs.readdirSync(LOGO_DIR).map(name => {
      const full = path.join(LOGO_DIR, name);
      try {
        const st = fs.statSync(full);
        return st.isFile() ? { full, size: st.size, atime: st.mtimeMs } : null;
      } catch (_) { return null; }
    }).filter(Boolean);

    const total = files.reduce((n, f) => n + f.size, 0);
    const maxBytes = LOGO_CACHE_MAX_MB * 1024 * 1024;
    if (total <= maxBytes) return;

    // Drop to 80% of the ceiling so this doesn't run on every sweep.
    const target = maxBytes * 0.8;
    files.sort((a, b) => a.atime - b.atime); // oldest first

    let freed = 0;
    let removed = 0;
    for (const f of files) {
      if (total - freed <= target) break;
      try { fs.unlinkSync(f.full); freed += f.size; removed++; } catch (_) {}
    }
    console.log(`[Logo] Cache sweep: removed ${removed} files, freed ${Math.round(freed / 1048576)} MB of ${Math.round(total / 1048576)} MB`);
  } catch (err) {
    console.warn('[Logo] Cache sweep failed:', err.message);
  }
}

setInterval(sweepLogoCache, LOGO_SWEEP_INTERVAL_MS).unref();
setTimeout(sweepLogoCache, 60000).unref(); // once shortly after boot

app.get('/api/logo/:domain', async (req, res) => {
  const domain = req.params.domain.toLowerCase().replace(/[^a-z0-9.-]/g, '');
  // Clamp to an integer — size is used in the cache filename (path.join) and the
  // upstream URL, so an unsanitized value would allow path traversal / injection.
  const size = String(Math.min(512, Math.max(16, parseInt(req.query.size, 10) || 100)));

  if (!domain) {
    return res.status(400).json({ error: 'Domain required' });
  }

  // kind=app (default) resolves the best available brand/app icon; kind=favicon
  // deliberately fetches the small site favicon so the picker can offer both.
  const kind = req.query.kind === 'favicon' ? 'favicon' : 'app';
  const suffix = kind === 'favicon' ? '_favicon' : '';

  // logo.dev always returns PNG; the fallback crawler picks its own extension.
  const cachePath = path.join(LOGO_DIR, `${domain}_${size}${suffix}.png`);

  // Serve from persistent local cache (never expires)
  // A cached entry may be either a real PNG or an SVG picked up by the fallback
  // crawler. They are stored under their own extension so the content type on
  // the way out matches the bytes — writing an SVG into the .png slot used to
  // leave that domain permanently broken.
  for (const [ext, type] of [['png', 'image/png'], ['svg', 'image/svg+xml']]) {
    const p = path.join(LOGO_DIR, `${domain}_${size}${suffix}.${ext}`);
    if (fs.existsSync(p)) {
      // Touch it so the eviction sweep treats this as recently used.
      const now = new Date();
      fs.utimes(p, now, now, () => {});
      res.setHeader('Content-Type', type);
      res.setHeader('Cache-Control', 'public, max-age=2592000'); // 30 days browser cache
      return res.sendFile(p);
    }
  }

  if (!hitCounter(logoRateLimits, getClientId(req), LOGO_MISS_LIMIT, LOGO_MISS_WINDOW_MS)) {
    // Still answer with something renderable — a letter avatar costs nothing and
    // keeps the UI intact for a user who simply has many new logos at once.
    res.setHeader('Content-Type', 'image/svg+xml');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(429).send(generateFallbackAvatar(domain, parseInt(size)));
  }

  // Resolution order: logo.dev (brand asset, best quality) → the site's own
  // app icon / favicon → public favicon mirrors → letter avatar. Missing token
  // used to short-circuit straight to the letter, which meant a deployment
  // without a logo.dev key showed no logos at all even though almost every
  // domain publishes a perfectly good favicon.
  if (LOGO_API_TOKEN && kind === 'app') {
    try {
      const logoUrl = `https://img.logo.dev/${domain}?token=${LOGO_API_TOKEN}&size=${size}&retina=true&format=png`;
      const response = await fetch(logoUrl);
      if (!response.ok) throw new Error(`Logo API returned ${response.status}`);

      const buffer = await response.buffer();
      if (buffer.length < 100) throw new Error('Invalid logo response');

      fs.writeFileSync(cachePath, buffer);
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=604800');
      return res.send(buffer);
    } catch (error) {
      console.warn(`[Logo] logo.dev miss for ${domain}: ${error.message} — falling back`);
    }
  } else {
    sendTelegramAlert('logo:nokey',
      '⚠️ <b>Logo.dev API</b>\nThe key <code>LOGO_API_TOKEN</code> is not set in .env\nFalling back to site favicons.'
    );
  }

  // App icon / favicon: manifest → <link> tags → common paths → public mirrors
  try {
    const fallbackResult = await fetchFallbackLogo(domain, kind);
    if (fallbackResult) {
      const ext = fallbackResult.contentType === 'image/svg+xml' ? 'svg' : 'png';
      try { fs.writeFileSync(path.join(LOGO_DIR, `${domain}_${size}${suffix}.${ext}`), fallbackResult.buffer); } catch (_) {}
      res.setHeader('Content-Type', fallbackResult.contentType);
      res.setHeader('Cache-Control', 'public, max-age=604800');
      return res.send(fallbackResult.buffer);
    }
  } catch (fbErr) {
    console.warn(`[Logo] Fallback failed for ${domain}: ${fbErr.message}`);
  }

  // Nothing anywhere — the client draws its own initials over this, but an image
  // response keeps the markup simple.
  res.setHeader('Content-Type', 'image/svg+xml');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  return res.send(generateFallbackAvatar(domain, parseInt(size)));
});

// Generate fallback avatar SVG
function generateFallbackAvatar(domain, size = 100) {
  const letter = domain.charAt(0).toUpperCase();
  const colors = [
    ['#6366f1', '#4f46e5'], // indigo
    ['#8b5cf6', '#7c3aed'], // purple
    ['#ec4899', '#db2777'], // pink
    ['#f43f5e', '#e11d48'], // rose
    ['#f97316', '#ea580c'], // orange
    ['#eab308', '#ca8a04'], // yellow
    ['#22c55e', '#16a34a'], // green
    ['#14b8a6', '#0d9488'], // teal
    ['#06b6d4', '#0891b2'], // cyan
    ['#3b82f6', '#2563eb'], // blue
  ];

  // Pick color based on domain hash
  const hash = domain.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
  const [bg, text] = colors[hash % colors.length];

  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg">
    <rect width="${size}" height="${size}" rx="${size * 0.2}" fill="${bg}"/>
    <text x="50%" y="50%" dominant-baseline="central" text-anchor="middle"
          font-family="system-ui, -apple-system, sans-serif" font-weight="600"
          font-size="${size * 0.5}" fill="white">${letter}</text>
  </svg>`;
}

function buildVisionPrompts(userCurrency) {
  const cur = (userCurrency || 'USD').toUpperCase();
  const catList = SUBIFY_CATEGORIES.join(', ');
  const system = `You are an expert at extracting subscriptions, services, and recurring expenses from any image — screenshots, tables, receipts, spreadsheets, handwritten notes, etc.

CRITICAL RULE: If the image contains a table or list where one column/part has names/descriptions and another has prices or amounts — treat EVERY such row as a subscription or expense. Do not skip rows just because they look like regular expenses rather than digital subscriptions.

Extract ALL items including:
- Digital subscriptions: Netflix, Spotify, Adobe, YouTube Premium, ChatGPT, etc.
- Any personal recurring expense: rent/квартира, mortgage/ипотека, gym/тренажёрка, utilities/коммуналка, phone plan, insurance, loan/кредит, alimony/алименты, etc.
- Any table row with a name + price/amount in any column
- Any list or enumeration with prices: "Квартира ($400), кредит ($300), тренажёрка ($15)" → 3 items
- Any text where a service/product name appears near a price

For each item provide:
- name: Original name from the image (preserve language)
- domain: Website domain for the service. Rules:
  * For any well-known digital service/app/platform — ALWAYS provide the domain (e.g. "netflix.com", "spotify.com", "telegram.org", "notion.so", "figma.com", "github.com")
  * For lesser-known or regional apps/services that have a website — try to infer the most likely domain from the name
  * Use "" ONLY for purely physical/offline expenses with no website: rent, gym, utilities, insurance, loan, tax, etc.
  * When in doubt whether something has a website — include a best-guess domain rather than leaving it empty
- price: Monthly amount as a number. If yearly, divide by 12
- currency: Currency code. Priority: (1) symbol/code visible in image → (2) user's currency ${cur} → (3) infer from language (Russian/Ukrainian/Belarusian → RUB, Polish → PLN, German/French/Spanish/Italian → EUR, Turkish → TRY, Chinese → CNY, Korean → KRW, Japanese → JPY, Portuguese/Brazilian → BRL, English → USD) → (4) USD
- cycle: "Monthly" or "Yearly"
- confidence: "high" (clearly a price+name), "medium" (probable), "low" (uncertain)
- category: One of: ${catList}. Pick the best fit. Use "Other" if unsure

Be very inclusive — return everything that has a name and a number that could be a price. Better to return too many than miss items.
Return ONLY a valid JSON array, no explanation, no markdown. Empty array [] only if the image has absolutely no prices.
Example: [{"name":"Netflix","domain":"netflix.com","price":15.99,"currency":"USD","cycle":"Monthly","confidence":"high","category":"Streaming"},{"name":"Аренда","domain":"","price":25000,"currency":"RUB","cycle":"Monthly","confidence":"high","category":"Other"},{"name":"Gym","domain":"","price":30,"currency":"USD","cycle":"Monthly","confidence":"medium","category":"Fitness"}]`;

  const user = `Look at this image carefully. Extract every item that has a name and a price/amount. User's default currency: ${cur}. Return JSON array only.`;

  return { system, user };
}

// Same reasoning as /api/transcribe: reject an over-quota caller before the
// 10 MB body is read, so the limit protects this process and not just the
// upstream provider.
function gatePhotoLimit(req, res, next) {
  if (!checkRateLimit(res, getClientId(req), 'photo')) return;
  next();
}

// AI Photo Analysis endpoint
app.post('/api/analyze-photo', gateAi, gatePhotoLimit, express.json({ limit: '10mb' }), async (req, res) => {
  const { image, currency } = req.body;
  if (!image || typeof image !== 'string') {
    return res.status(400).json({ error: 'Image data required' });
  }

  const { system: systemPrompt, user: userPrompt } = buildVisionPrompts(currency);
  const clientId = getClientId(req);

  try {
    const result = await zai.chat({ system: systemPrompt, user: userPrompt, image });
    const subscriptions = parseJsonArray(result.content);
    logAiSuccess('photo', result);
    trackSrv('photo_analyze', { provider: 'zai', model: result.model, found: subscriptions.length });
    const remaining = consumeRateLimit(clientId, 'photo');
    return res.json({ success: true, subscriptions, remaining });
  } catch (err) {
    logAiFailure('photo', 'photo_analyze', zai.model, err);
    console.error('[Vision] Z.AI failed —', err.message);
    alertAiFailure('photo', err);
    return res.status(503).json({ error: 'service_overloaded' });
  }
});

// Hardcoded fallback rates (relative to USD = 1)
function getHardcodedRates() {
  return {
    USD: 1,
    EUR: 0.92,
    GBP: 0.79,
    JPY: 149.5,
    CNY: 7.24,
    KRW: 1320,
    INR: 83.12,
    CAD: 1.36,
    AUD: 1.53,
    CHF: 0.88,
    HKD: 7.82,
    SGD: 1.34,
    SEK: 10.42,
    NOK: 10.85,
    DKK: 6.87,
    NZD: 1.64,
    MXN: 17.15,
    BRL: 4.97,
    ZAR: 18.65,
    RUB: 92.5,
    TRY: 29.2,
    PLN: 3.98,
    THB: 35.2,
    IDR: 15650,
    MYR: 4.72,
    PHP: 55.8,
    VND: 24500,
    TWD: 31.5,
    AED: 3.67,
    SAR: 3.75,
    ILS: 3.68,
    CZK: 22.8,
    HUF: 356,
    RON: 4.57,
    BGN: 1.8,
    HRK: 6.93,
    CLP: 880,
    COP: 3950,
    ARS: 365,
    PEN: 3.72,
    EGP: 30.9,
    NGN: 785,
    KES: 153,
    PKR: 278,
    BDT: 110,
    UAH: 37.5
  };
}

// ── URL Shortener ─────────────────────────────────────────────────────────────
// SQLite DB with two indexes for O(log n) lookup at any scale:
//   PRIMARY KEY on id   → fast resolve (GET /_/:id)
//   UNIQUE on data_hash → fast dedup   (POST /api/shorten)

// Same override as analytics.js — keeps both databases together wherever they live.
const DB_DIR = process.env.SUBIFY_DB_DIR
  ? path.resolve(process.env.SUBIFY_DB_DIR)
  : path.join(__dirname, 'db');
if (!fs.existsSync(DB_DIR)) fs.mkdirSync(DB_DIR);

const db = new Database(path.join(DB_DIR, 'links.db'));
db.exec(`
  CREATE TABLE IF NOT EXISTS short_urls (
    id         TEXT PRIMARY KEY,
    data_hash  TEXT NOT NULL UNIQUE,
    long_url   TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_data_hash ON short_urls(data_hash);
`);

const BASE62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

// Convert a hex SHA-256 digest to a base62 string, then take first `length` chars.
// Deterministic: same hash always yields the same ID prefix.
function hexToBase62(hex) {
  let num = BigInt('0x' + hex);
  let result = '';
  while (num > 0n) {
    result = BASE62[Number(num % 62n)] + result;
    num /= 62n;
  }
  return result;
}

const stmtByHash = db.prepare('SELECT id FROM short_urls WHERE data_hash = ?');
const stmtById   = db.prepare('SELECT id FROM short_urls WHERE id = ?');
const stmtInsert = db.prepare(
  'INSERT INTO short_urls (id, data_hash, long_url, created_at) VALUES (?, ?, ?, ?)'
);
const stmtResolve = db.prepare('SELECT long_url FROM short_urls WHERE id = ?');

// Rebuild the share link from scratch instead of trusting what was posted.
// Checking for a "data=" substring was not enough: any 200 KB string containing
// it was stored verbatim, which turned the table into free storage and left the
// stored value pointing wherever the caller wanted. Here only the known params
// survive, the path is forced to /app/, and the result is stored relative — a
// resolved link can no longer reference another host.
const SHARE_VIEWS = new Set(['treemap', 'beeswarm', 'circlepack', 'trends', 'calendar', 'table']);
const MAX_SHARE_DATA = 100000; // LZ-string payload; ~hundreds of subscriptions

function normalizeShareUrl(raw) {
  if (typeof raw !== 'string' || raw.length > MAX_SHARE_DATA + 2000) return null;

  let u;
  try {
    // Base only matters for relative input; the origin is discarded either way.
    u = new URL(raw, 'https://share.invalid');
  } catch (_) {
    return null;
  }

  if (u.pathname !== '/app/' && u.pathname !== '/app') return null;

  const data = u.searchParams.get('data');
  if (!data || data.length > MAX_SHARE_DATA) return null;
  // LZ-string's URI-safe alphabet
  if (!/^[A-Za-z0-9+\-$_.!~*'()]+$/.test(data)) return null;

  const out = new URLSearchParams({ data });

  const currency = u.searchParams.get('currency');
  if (currency && /^[A-Z]{3}$/.test(currency)) out.set('currency', currency);

  const view = u.searchParams.get('view');
  if (view && SHARE_VIEWS.has(view)) out.set('view', view);

  if (u.searchParams.get('embed') === 'true') out.set('embed', 'true');

  return '/app/?' + out.toString();
}

app.post('/api/shorten', express.json({ limit: '256kb' }), (req, res) => {
  const { url: rawUrl } = req.body || {};
  if (!rawUrl || typeof rawUrl !== 'string') {
    return res.status(400).json({ error: 'url is required' });
  }

  const url = normalizeShareUrl(rawUrl);
  if (!url) return res.status(400).json({ error: 'invalid share url' });

  const dataHash = crypto.createHash('sha256').update(url).digest('hex');

  // Dedup: same data → same short URL, no new row (re-sharing costs nothing)
  const existing = stmtByHash.get(dataHash);
  if (existing) {
    return res.json({ id: existing.id, shortUrl: `/app/?s=${existing.id}` });
  }

  // Rate-limit only the creation of NEW links per IP, to prevent flooding.
  const clientId = getClientId(req);
  if (!checkRateLimit(res, clientId, 'share')) return;

  // Generate ID from hash, expanding length on the rare collision
  const base = hexToBase62(dataHash);
  let length = 8;
  let id = base.slice(0, length);

  while (stmtById.get(id)) {
    // A different URL already claimed this prefix — expand by 2 chars
    length += 2;
    id = base.slice(0, length);
  }

  stmtInsert.run(id, dataHash, url, new Date().toISOString());
  consumeRateLimit(clientId, 'share');
  trackSrv('share_create', { id });
  res.json({ id, shortUrl: `/app/?s=${id}` });
});

app.get('/api/resolve/:id', (req, res) => {
  const row = stmtResolve.get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Link not found' });
  trackSrv('share_resolve', { id: req.params.id });
  res.json({ url: row.long_url });
});

// ── Admin Dashboard ───────────────────────────────────────────────────────────
app.get('/dashboard', (req, res) => {
  const p = path.join(__dirname, 'dashboard.html');
  if (!fs.existsSync(p)) return res.status(404).send('Dashboard not found');
  res.sendFile(p);
});

// Dashboard bundle — served explicitly because the static guard hides api/*.js
app.get('/dashboard.js', (req, res) => {
  const p = path.join(__dirname, 'dashboard.js');
  if (!fs.existsSync(p)) return res.status(404).end();
  res.type('application/javascript').sendFile(p);
});

// Throttle admin login to stop online brute-forcing.
const loginAttempts = new Map(); // ip → { count, resetAt }
const LOGIN_MAX_ATTEMPTS = 8;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;

app.post('/api/admin/login', express.json({ limit: '1kb' }), (req, res) => {
  if (!DASHBOARD_HASH) return res.status(503).json({ error: 'Dashboard not configured' });

  const ip = req.ip || 'unknown';
  const now = Date.now();
  let rec = loginAttempts.get(ip);
  if (rec && now >= rec.resetAt) { rec = undefined; loginAttempts.delete(ip); }
  if (rec && rec.count >= LOGIN_MAX_ATTEMPTS) {
    return res.status(429).json({ error: 'Too many attempts, try again later' });
  }

  const { password } = req.body || {};
  const ok = verifyDashboardPassword(password);
  if (!ok) {
    const r = rec || { count: 0, resetAt: now + LOGIN_WINDOW_MS };
    r.count++;
    loginAttempts.set(ip, r);
    return res.status(401).json({ error: 'Invalid password' });
  }

  loginAttempts.delete(ip);
  const token = crypto.randomBytes(32).toString('hex');
  adminSessions.set(token, Date.now() + SESSION_TTL);
  res.json({ token });
});

// Periodically evict expired entries so these in-memory maps can't grow forever.
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of analysisRateLimits) if (v && now > v.resetAt) analysisRateLimits.delete(k);
  for (const [k, v] of categorizeRateLimits) if (v && now > v.resetAt) categorizeRateLimits.delete(k);
  for (const [k, v] of tipsRateLimits)     if (v && now > v.resetAt) tipsRateLimits.delete(k);
  for (const [k, v] of ingestRateLimits)   if (v && now > v.resetAt) ingestRateLimits.delete(k);
  for (const [k, v] of logoRateLimits)     if (v && now > v.resetAt) logoRateLimits.delete(k);
  for (const [k, v] of loginAttempts)      if (v && now >= v.resetAt) loginAttempts.delete(k);
  for (const [k, v] of adminSessions)      if (now > v) adminSessions.delete(k);
  for (const [k, v] of telegramThrottle)   if (now - v > TELEGRAM_THROTTLE_MS) telegramThrottle.delete(k);
  for (const [k, v] of subsSnapshotThrottle) if (now - v > SUBS_SNAPSHOT_MIN_INTERVAL) subsSnapshotThrottle.delete(k);
}, 30 * 60 * 1000).unref();

// Lets the dashboard skip its password form when the edge has signed the owner in.
app.get('/api/admin/session', (req, res) => {
  res.set('Cache-Control', 'no-store').json({ edge: fromEdge(req) });
});

app.post('/api/admin/logout', requireAdmin, (req, res) => {
  const token = (req.headers['authorization'] || '').slice(7);
  adminSessions.delete(token);
  res.json({ ok: true });
});

// Period → [start, end). Supports the preset ranges plus ?from=&to= (ms epoch).
const PERIOD_DAYS = { '1d': 1, '7d': 7, '30d': 30, '90d': 90, '180d': 180, '365d': 365 };

function parseRange(req) {
  const now = Date.now();
  const from = parseInt(req.query.from, 10);
  const to   = parseInt(req.query.to, 10);
  if (Number.isFinite(from) && Number.isFinite(to) && to > from) {
    return { startMs: from, endMs: Math.min(to, now + 86_400_000), period: 'custom' };
  }
  const period = String(req.query.period || '7d');
  if (period === 'all') return { startMs: 0, endMs: now, period };
  if (period === 'today') {
    const d = new Date(); d.setHours(0, 0, 0, 0);
    return { startMs: +d, endMs: now, period };
  }
  const days = PERIOD_DAYS[period] || 7;
  return { startMs: now - days * 86_400_000, endMs: now, period };
}

app.get('/api/admin/stats', requireAdmin, (req, res) => {
  const { startMs, endMs, period } = parseRange(req);
  res.json({ stats: getStats(startMs, endMs), timeSeries: getTimeSeries(startMs, endMs), period });
});

// Main dashboard payload — one call per source ("frontend" or "server").
app.get('/api/admin/analytics', requireAdmin, (req, res) => {
  const { startMs, endMs, period } = parseRange(req);
  const source = req.query.source === 'server' ? 'server' : 'frontend';
  const data = source === 'server'
    ? getServerAnalytics(startMs, endMs)
    : getFrontendAnalytics(startMs, endMs);
  res.json({ source, period, startMs, endMs, data });
});

// Subscription economics (always derived from frontend snapshots)
app.get('/api/admin/subs', requireAdmin, (req, res) => {
  const { startMs, endMs, period } = parseRange(req);
  res.json({ period, data: getSubsAnalytics(startMs, endMs) });
});

// Paginated anonymous visitor table
app.get('/api/admin/visitors', requireAdmin, (req, res) => {
  const page  = Math.max(1, parseInt(req.query.page) || 1);
  const limit = Math.min(200, Math.max(1, parseInt(req.query.limit) || 25));
  res.json(getVisitors({
    page, limit,
    sort:    req.query.sort    || 'last_seen',
    dir:     req.query.dir     || 'desc',
    country: req.query.country || 'all',
    device:  req.query.device  || 'all',
  }));
});

app.get('/api/admin/visitors/:anonId', requireAdmin, (req, res) => {
  const data = getVisitorDetail(req.params.anonId);
  if (!data) return res.status(404).json({ error: 'not_found' });
  res.json(data);
});

app.delete('/api/admin/visitors/:anonId', requireAdmin, (req, res) => {
  res.json(forgetVisitor(req.params.anonId));
});

// Raw server access log
app.get('/api/admin/hits', requireAdmin, (req, res) => {
  const page  = Math.max(1, parseInt(req.query.page) || 1);
  const limit = Math.min(500, Math.max(1, parseInt(req.query.limit) || 25));
  res.json(getServerHitLogs({
    page, limit,
    kind: req.query.kind || 'all',
    includeBots: req.query.bots === '1',
  }));
});

app.get('/api/admin/db-info', requireAdmin, (req, res) => {
  res.json(getDbInfo());
});

app.get('/api/admin/links', requireAdmin, (req, res) => {
  const limit = Math.min(parseInt(req.query.limit) || 100, 500);
  const links = db.prepare(
    'SELECT id, long_url, created_at FROM short_urls ORDER BY created_at DESC LIMIT ?'
  ).all(limit);
  res.json({ links });
});

app.delete('/api/admin/links/:id', requireAdmin, (req, res) => {
  db.prepare('DELETE FROM short_urls WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

app.get('/api/admin/errors', requireAdmin, (req, res) => {
  res.json({ errors: getRecentErrors(50) });
});

// Get AI request logs with pagination + filters
app.get('/api/admin/ai-logs', requireAdmin, (req, res) => {
  const page           = Math.max(1, parseInt(req.query.page)  || 1);
  const limit          = Math.min(500, Math.max(1, parseInt(req.query.limit) || 25));
  const filterStatus   = req.query.status   || 'all';
  const filterProvider = req.query.provider || 'all';
  const filterModel    = req.query.model    || 'all';
  const filterType     = req.query.type     || 'all';
  res.json(getAiRequestLogs({ page, limit, filterStatus, filterProvider, filterModel, filterType }));
});

// Clear logs
app.post('/api/admin/clear-logs', requireAdmin, express.json({ limit: '1kb' }), (req, res) => {
  const { what = 'all' } = req.body || {};
  if (!['analytics', 'ai_requests', 'server_hits', 'subs', 'visitors', 'all'].includes(what)) {
    return res.status(400).json({ error: 'what must be analytics|ai_requests|server_hits|subs|visitors|all' });
  }
  res.json(clearLogs(what));
});

// Get settings
app.get('/api/admin/settings', requireAdmin, (req, res) => {
  res.json({ retentionDays: getRetentionDays() });
});

// Save settings
app.post('/api/admin/settings', requireAdmin, express.json({ limit: '1kb' }), (req, res) => {
  const { retentionDays } = req.body || {};
  if (retentionDays !== undefined) {
    const days = Math.max(1, Math.min(365, parseInt(retentionDays) || 30));
    setRetentionDays(days);
  }
  res.json({ ok: true, retentionDays: getRetentionDays() });
});

// AI provider status. The key itself is write-only: only its last 4 characters
// ever leave the server.
app.get('/api/admin/ai', requireAdmin, (req, res) => {
  res.json(zai.status());
});

// Saves the Z.AI key from the dashboard (overrides ZAI_API_KEY); an empty value
// removes it and falls back to the env.
app.post('/api/admin/ai', requireAdmin, express.json({ limit: '2kb' }), (req, res) => {
  const raw = (req.body || {}).apiKey;
  if (typeof raw !== 'string') return res.status(400).json({ error: 'apiKey must be a string' });
  const key = raw.trim();
  if (key && !/^[\x21-\x7e]{8,256}$/.test(key)) return res.status(400).json({ error: 'That does not look like an API key' });
  try {
    setSetting(ZAI_KEY_SETTING, key);
  } catch (err) {
    return res.status(500).json({ error: 'Could not store the key: ' + err.message });
  }
  res.json(zai.status());
});

// One tiny real request, so the owner sees at once whether key, balance and model work.
app.post('/api/admin/ai/test', requireAdmin, async (req, res) => {
  if (!zai.isConfigured()) return res.json({ ok: false, error: 'No key set' });
  const started = Date.now();
  try {
    const r = await zai.chat({ system: 'Reply with the single word OK.', user: 'ping', maxTokens: 2000 });
    res.json({ ok: true, model: r.model, reply: (r.content || '').trim().slice(0, 40), ms: Date.now() - started });
  } catch (err) {
    res.json({ ok: false, error: `${err.code ? err.code + ': ' : ''}${err.message}`.slice(0, 300) });
  }
});

// ── Static site ───────────────────────────────────────────────────────────────
// Registered last, after every route, so a real endpoint always wins and
// anything reaching this point is genuinely a file request.
//
// The static root is the repo root (which contains this api/ folder) — and in
// the container it is the filesystem root — so everything that is not part of
// the published site has to be denied explicitly: backend source and config, the
// SQLite databases (they hold every stored short link), and the repository's own
// working files (notes, compose/Caddy config, build scripts).
const DENIED_STATIC_RE = new RegExp([
  '^/api(/|$)',                                   // backend folder in every form
  '^/(deploy|node_modules|_musor|_backups)(/|$)', // infra + scratch folders
  '\\.(md|ya?ml|jsonc|lock|db|db-wal|db-shm|env|sqlite3?|log)$',
  '^/(Dockerfile|LICENSE|build-landing\\.js)$',
].join('|'), 'i');

app.use((req, res, next) => {
  if (DENIED_STATIC_RE.test(req.path)) return res.status(404).end();
  next();
});

// dotfiles: 'deny' keeps /.git/*, /.env* and friends out of reach — the default
// ('ignore') already 404s them, but 'deny' is explicit and survives an upgrade.
app.use(express.static(path.join(__dirname, '..'), { dotfiles: 'deny' }));

// Global error handler — always return JSON, never HTML
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  const status = err.status || err.statusCode || 500;
  res.status(status).json({ error: err.message || 'Internal server error' });
});

scheduleReports();

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Subify API server running on 0.0.0.0:${PORT}`);
  console.log(`Health check: http://localhost:${PORT}/health`);
  console.log(`Rates endpoint: http://localhost:${PORT}/api/rates`);
});
