/* Subify API smoke tests.
 *
 * Boots the real server against a throwaway database and logo cache, then walks
 * the paths that are easy to break and expensive to get wrong: the static guard,
 * CORS, share-link normalization, rate limits, dashboard auth, and the Z.AI
 * integration against a local mock of its API.
 *
 * Run with:  npm test        (from api/)
 * No dependencies — node:test and node:assert only.
 */

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PORT = process.env.SMOKE_PORT || 3199;
const BASE = `http://127.0.0.1:${PORT}`;
const PASSWORD = 'smoke-test-password';
const EDGE_TOKEN = 'e'.repeat(48);

let child;
let tmpDir;
let mock;
const MOCK_PORT = Number(PORT) + 1;
const mockCalls = [];

// Stands in for https://api.z.ai/api/paas/v4: records each call, answers like Z.AI.
function startMockZai() {
  mock = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks);
      const call = { path: req.url, auth: req.headers.authorization, type: req.headers['content-type'], raw };
      mockCalls.push(call);
      res.setHeader('Content-Type', 'application/json');
      if (req.url === '/chat/completions') {
        const body = JSON.parse(raw.toString());
        call.body = body;
        const user = body.messages[1].content;
        const hasImage = Array.isArray(user) && user.some(p => p.type === 'image_url');
        const content = body.messages[0].content.startsWith('You are a subscription categorizer')
          ? 'Streaming'
          : JSON.stringify([{ name: hasImage ? 'Spotify' : 'Netflix', domain: 'netflix.com', price: 15.99, currency: 'USD', cycle: 'Monthly', confidence: 'high', category: 'Streaming' }]);
        res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content } }], usage: { prompt_tokens: 100, completion_tokens: 20 } }));
      } else if (req.url === '/audio/transcriptions') {
        res.end(JSON.stringify({ text: 'Netflix fifteen dollars' }));
      } else {
        res.statusCode = 404;
        res.end(JSON.stringify({ error: { code: '404', message: 'not found' } }));
      }
    });
  });
  return new Promise(r => mock.listen(MOCK_PORT, '127.0.0.1', r));
}

// 16 kHz mono 16-bit PCM silence.
function wav(seconds) {
  const data = seconds * 16000 * 2;
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(16000, 24); h.writeUInt32LE(32000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(data, 40);
  return Buffer.concat([h, Buffer.alloc(data)]);
}

function scryptHash(password) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${key.toString('hex')}`;
}

async function waitForServer(timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${BASE}/health`);
      if (res.ok) return;
    } catch (_) { /* not up yet */ }
    await new Promise(r => setTimeout(r, 250));
  }
  throw new Error('server did not start in time');
}

const get  = (p, opts) => fetch(BASE + p, opts);
const post = (p, body, opts = {}) => fetch(BASE + p, {
  ...opts,
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
  body: JSON.stringify(body),
});

before(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'subify-smoke-'));
  await startMockZai();

  child = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    env: {
      ...process.env,
      PORT: String(PORT),
      SUBIFY_DB_DIR: path.join(tmpDir, 'db'),
      LOGO_DIR: path.join(tmpDir, 'logo'),
      DASHBOARD_PASSWORD_HASH: scryptHash(PASSWORD),
      DASHBOARD_EDGE_TOKEN: EDGE_TOKEN,
      LOGO_MISS_LIMIT: '2',
      FRONTEND_URL: 'https://subify.example',
      // Everything below is blanked so the suite never touches the network.
      // dotenv does not overwrite variables that are already set, so these win
      // over api/.env — without them the logo test would spend a minute in the
      // upstream fallback crawler.
      LOGO_API_TOKEN: '',
      ZAI_API_KEY: '',
      ZAI_BASE_URL: `http://127.0.0.1:${MOCK_PORT}`,
      ZAI_MODEL: '', ZAI_ASR_MODEL: '', ZAI_REASONING_EFFORT: 'low',
      TELEGRAM_BOT_TOKEN: '', TELEGRAM_CHAT_ID: '',
      TELEGRAM_REPORTS_BOT_TOKEN: '', TELEGRAM_REPORTS_CHAT_ID: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', () => {});
  child.stderr.on('data', () => {});

  await waitForServer();
});

after(() => {
  if (child) child.kill();
  if (mock) mock.close();
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
});

// ── Basics ───────────────────────────────────────────────────────────────────

test('health check responds', async () => {
  const res = await get('/health');
  assert.equal(res.status, 200);
  assert.equal((await res.json()).status, 'ok');
});

test('app and landing are served', async () => {
  for (const p of ['/app/', '/index.html', '/app/tailwind.css', '/app/lang/en.json']) {
    assert.equal((await get(p)).status, 200, `${p} should be served`);
  }
});

// ── Static guard ─────────────────────────────────────────────────────────────

test('repository internals are not reachable', async () => {
  const forbidden = [
    '/.git/config',
    '/CLAUDE.md',
    '/audit.md',
    '/compose.stack.yaml',
    '/deploy/Caddyfile',
    '/api/server.js',
    '/api/.env',
    '/api/db/links.db',
    '/build-landing.js',
    '/Dockerfile',
  ];
  for (const p of forbidden) {
    assert.equal((await get(p)).status, 404, `${p} must not be served`);
  }
});

// ── CORS ─────────────────────────────────────────────────────────────────────

test('CORS headers reach every endpoint, including the AI ones', async () => {
  const origin = 'https://subify.example';
  for (const p of ['/api/rates', '/api/check-limit?type=text']) {
    const res = await get(p, { headers: { Origin: origin } });
    assert.equal(res.headers.get('access-control-allow-origin'), origin, `${p} must echo the origin`);
  }
  // Endpoints declared before the CORS middleware used to omit the header
  const res = await post('/api/analyze-text', { text: '' }, { headers: { Origin: origin } });
  assert.equal(res.headers.get('access-control-allow-origin'), origin);
});

test('an unknown origin gets no CORS grant', async () => {
  const res = await get('/api/rates', { headers: { Origin: 'https://evil.example' } });
  assert.equal(res.headers.get('access-control-allow-origin'), null);
});

// ── Share links ──────────────────────────────────────────────────────────────

test('share links: hostile input is rejected', async () => {
  const bad = [
    'https://evil.example.com/?data=abc',      // foreign host
    'https://subify.example/evil?data=abc',    // wrong path
    'data= not really a url',                  // not a URL
    'https://subify.example/app/?data=<script>', // illegal charset
    'https://subify.example/app/',             // no data param
  ];
  for (const url of bad) {
    const res = await post('/api/shorten', { url });
    assert.equal(res.status, 400, `should reject: ${url}`);
  }
});

test('share links: a valid link is normalized and resolves back', async () => {
  const res = await post('/api/shorten', {
    url: 'https://subify.example/app/?data=NobwRAxg9gJgpmAXKAR&currency=EUR&view=treemap&tracking=junk',
  });
  assert.equal(res.status, 200);
  const { id, shortUrl } = await res.json();
  assert.match(id, /^[A-Za-z0-9]+$/);
  assert.equal(shortUrl, `/app/?s=${id}`);

  const resolved = await (await get(`/api/resolve/${id}`)).json();
  assert.ok(resolved.url.startsWith('/app/?'), 'stored link must be relative');
  assert.ok(resolved.url.includes('currency=EUR'), 'known params survive');
  assert.ok(resolved.url.includes('view=treemap'));
  assert.ok(!resolved.url.includes('tracking'), 'unknown params are dropped');
  assert.ok(!resolved.url.includes('subify.example'), 'host is dropped');
});

test('share links: unknown id is a 404', async () => {
  assert.equal((await get('/api/resolve/definitelyNotAnId')).status, 404);
});

// ── Rate limits ──────────────────────────────────────────────────────────────

test('logo cache misses are rate limited and still return an avatar', async () => {
  const results = [];
  for (let i = 0; i < 3; i++) {
    const res = await get(`/api/logo/smoke-test-${i}.invalid`);
    results.push(res.status);
    assert.match(res.headers.get('content-type') || '', /image\//, 'always returns an image');
  }
  assert.equal(results[2], 429, `third miss should be limited, got ${results.join(',')}`);
});

test('check-limit reports a quota', async () => {
  const d = await (await get('/api/check-limit?type=photo')).json();
  assert.equal(typeof d.remaining, 'number');
  assert.equal(typeof d.limit, 'number');
});

// ── AI (Z.AI, mocked) ────────────────────────────────────────────────────────

async function adminToken() {
  const res = await post('/api/admin/login', { password: PASSWORD });
  return (await res.json()).token;
}

test('without a key, AI endpoints answer ai_not_configured', async () => {
  const empty = await post('/api/analyze-text', { text: '' });
  assert.equal(empty.status, 400, 'empty input is a 400, not a 500');

  for (const [p, body] of [
    ['/api/analyze-text', { text: 'Netflix 15.99' }],
    ['/api/analyze-photo', { image: 'data:image/png;base64,AAAA' }],
    ['/api/transcribe', { audio: 'AAAA', mimeType: 'audio/wav' }],
    ['/api/tips', { subscriptions: [{ name: 'Netflix', price: 1, currency: 'USD', cycle: 'Monthly' }] }],
  ]) {
    const res = await post(p, body);
    assert.equal(res.status, 503, `${p} should be 503`);
    assert.equal((await res.json()).error, 'ai_not_configured', p);
  }
  const cat = await (await post('/api/categorize', { name: 'Netflix' })).json();
  assert.equal(cat.category, 'Other', 'categorize degrades silently');
  assert.equal(mockCalls.length, 0, 'nothing reached Z.AI');
});

test('the key is set from the dashboard and never echoed back', async () => {
  const token = await adminToken();
  const auth = { headers: { Authorization: `Bearer ${token}` } };
  assert.equal((await post('/api/admin/ai', { apiKey: 'sk-test-abcdef123456' })).status, 401, 'requires auth'); // gitleaks:allow

  const bad = await post('/api/admin/ai', { apiKey: 'short' }, auth);
  assert.equal(bad.status, 400);

  const saved = await post('/api/admin/ai', { apiKey: 'sk-test-abcdef123456' }, auth); // gitleaks:allow
  const st = await saved.json();
  assert.equal(st.configured, true);
  assert.equal(st.source, 'dashboard');
  assert.equal(st.model, 'glm-5.3-flash');
  assert.equal(st.keyHint, '…3456');
  const status = await (await get('/api/admin/ai', auth)).text();
  assert.ok(!status.includes('abcdef'), 'status must not contain the key');

  const ping = await (await post('/api/admin/ai/test', {}, auth)).json();
  assert.equal(ping.ok, true);
});

test('text, photo, categorize and voice go to Z.AI with the right payload', async () => {
  mockCalls.length = 0;

  const text = await (await post('/api/analyze-text', { text: 'Netflix 15.99', currency: 'EUR' })).json();
  assert.equal(text.success, true);
  assert.equal(text.subscriptions[0].name, 'Netflix');
  const tCall = mockCalls.find(c => c.path === '/chat/completions');
  assert.equal(tCall.auth, 'Bearer sk-test-abcdef123456'); // gitleaks:allow
  assert.equal(tCall.body.model, 'glm-5.3-flash');
  assert.equal(tCall.body.reasoning_effort, 'low');

  const photo = await (await post('/api/analyze-photo', { image: 'data:image/png;base64,iVBORw0KGgo=' })).json();
  assert.equal(photo.subscriptions[0].name, 'Spotify');
  const pCall = mockCalls.filter(c => c.path === '/chat/completions').pop();
  const img = pCall.body.messages[1].content.find(p => p.type === 'image_url');
  assert.equal(img.image_url.url, 'data:image/png;base64,iVBORw0KGgo=');
  assert.equal(pCall.body.model, 'glm-5.3-flash', 'one model for text and images');

  const cat = await (await post('/api/categorize', { name: 'Netflix', url: 'netflix.com' })).json();
  assert.equal(cat.category, 'Streaming');

  const before = mockCalls.length;
  const voice = await (await post('/api/transcribe', { audio: wav(59).toString('base64'), mimeType: 'audio/wav' })).json();
  assert.equal(voice.success, true);
  const asr = mockCalls.slice(before).filter(c => c.path === '/audio/transcriptions');
  assert.equal(asr.length, 3, '59 s of audio is split into clips under 30 s');
  assert.ok(asr[0].type.startsWith('multipart/form-data'));
  assert.ok(asr[0].raw.includes('glm-asr-2512'));
  assert.ok(asr[0].raw.length < 30 * 32000 + 2000, 'each clip stays under the ASR limit');
});

// ── Analytics ingest ─────────────────────────────────────────────────────────

test('tracking accepts known types and ignores junk', async () => {
  const ok = await post('/api/track', { type: 'visit', meta: { anonId: 'smoketest123', hour: 5, dow: 2 } });
  assert.equal(ok.status, 200);
  // Unknown types are dropped server-side but still answered 200 (fire-and-forget)
  const junk = await post('/api/track', { type: 'not-a-real-type', meta: {} });
  assert.equal(junk.status, 200);
});

test('forget requires a well-formed id', async () => {
  assert.equal((await post('/api/track/forget', { anonId: '!!' })).status, 400);
  assert.equal((await post('/api/track/forget', { anonId: 'smoketest123' })).status, 200);
});

// ── Dashboard auth ───────────────────────────────────────────────────────────

test('dashboard rejects a wrong password and accepts the right one', async () => {
  assert.equal((await post('/api/admin/login', { password: 'nope' })).status, 401);

  const res = await post('/api/admin/login', { password: PASSWORD });
  assert.equal(res.status, 200);
  const { token } = await res.json();
  assert.match(token, /^[a-f0-9]{64}$/);

  const stats = await get('/api/admin/stats', { headers: { Authorization: `Bearer ${token}` } });
  assert.equal(stats.status, 200);
});

test('admin endpoints are closed without a token', async () => {
  for (const p of ['/api/admin/stats', '/api/admin/analytics', '/api/admin/visitors', '/api/admin/db-info']) {
    assert.equal((await get(p)).status, 401, `${p} must require auth`);
  }
});

test('the edge secret opens the admin API without a password, and only the exact secret', async () => {
  assert.equal((await get('/api/admin/stats', { headers: { 'X-NW-Edge': EDGE_TOKEN } })).status, 200);
  assert.equal((await get('/api/admin/stats', { headers: { 'X-NW-Edge': EDGE_TOKEN.slice(1) } })).status, 401);
  assert.equal((await get('/api/admin/stats', { headers: { 'X-NW-Edge': '' } })).status, 401);
  assert.deepEqual(await (await get('/api/admin/session', { headers: { 'X-NW-Edge': EDGE_TOKEN } })).json(), { edge: true });
  assert.deepEqual(await (await get('/api/admin/session')).json(), { edge: false });
});

test('a bogus token is rejected', async () => {
  const res = await get('/api/admin/stats', { headers: { Authorization: 'Bearer ' + 'a'.repeat(64) } });
  assert.equal(res.status, 401);
});
