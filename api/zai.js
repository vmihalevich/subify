// Z.AI (Zhipu GLM) client — the only AI provider. One multimodal chat model
// handles text and images; speech goes to the separate ASR model, because the
// chat model takes no audio. Docs: https://docs.z.ai/api-reference/introduction

const DEFAULT_BASE_URL  = 'https://api.z.ai/api/paas/v4';
const DEFAULT_MODEL     = 'glm-5.3-flash';
const DEFAULT_ASR_MODEL = 'glm-asr-2512';
const CHAT_TIMEOUT_MS   = 120000; // thinking cannot be disabled on glm-5.3-flash; an image can take a minute
const ASR_TIMEOUT_MS    = 30000;
const ASR_CHUNK_SECONDS = 25;     // glm-asr-2512 rejects clips longer than 30 s

class ZaiError extends Error {
  constructor(message, { status = 0, code = '', retryable = false } = {}) {
    super(message);
    this.status = status;
    this.code = String(code || status || '');
    this.retryable = retryable;
  }
}

// `getStoredKey` returns the key saved from the dashboard, which wins over ZAI_API_KEY.
function createZai({ getStoredKey = () => '' } = {}) {
  const env = process.env;
  const baseUrl  = (env.ZAI_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, '');
  const model    = env.ZAI_MODEL || DEFAULT_MODEL;
  const asrModel = env.ZAI_ASR_MODEL || DEFAULT_ASR_MODEL;
  // Empty string omits the field, for models that do not accept it.
  const effort   = env.ZAI_REASONING_EFFORT !== undefined ? env.ZAI_REASONING_EFFORT.trim() : 'low';

  function keyInfo() {
    let stored = '';
    try { stored = (getStoredKey() || '').trim(); } catch (_) { stored = ''; }
    if (stored) return { key: stored, source: 'dashboard' };
    const fromEnv = (env.ZAI_API_KEY || '').trim();
    if (fromEnv) return { key: fromEnv, source: 'env' };
    return { key: '', source: 'none' };
  }

  function requireKey() {
    const { key } = keyInfo();
    if (!key) throw new ZaiError('Z.AI API key is not set', { code: 'not_configured' });
    return key;
  }

  async function post(path, init, timeoutMs) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    let res;
    try {
      res = await fetch(baseUrl + path, { ...init, signal: ctrl.signal });
    } catch (err) {
      const msg = err.name === 'AbortError' ? 'Z.AI request timed out' : `Z.AI unreachable: ${err.message}`;
      throw new ZaiError(msg, { code: err.name === 'AbortError' ? 'timeout' : 'network', retryable: true });
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      const e = body.error || body;
      const code = e.code || res.status;
      // 1113 = insufficient balance; retrying cannot fix it.
      const retryable = (res.status === 429 || res.status >= 500) && String(code) !== '1113';
      throw new ZaiError(e.message || `Z.AI error ${res.status}`, { status: res.status, code, retryable });
    }
    return res.json();
  }

  async function withRetry(fn) {
    const delays = [0, 2000, 6000];
    let lastErr;
    for (const d of delays) {
      if (d) await new Promise(r => setTimeout(r, d));
      try { return await fn(); } catch (err) {
        lastErr = err;
        if (!err.retryable) break;
      }
    }
    throw lastErr;
  }

  // `image` is a data URL or bare base64 (jpg/png, under 5 MB per the docs).
  async function chat({ system, user, image, maxTokens = 16000 }) {
    const key = requireKey();
    const userContent = image
      ? [
          { type: 'image_url', image_url: { url: image.startsWith('data:') ? image : `data:image/jpeg;base64,${image}` } },
          { type: 'text', text: user },
        ]
      : user;
    const body = {
      model,
      max_tokens: maxTokens, // reasoning tokens count against this too
      temperature: 0.1,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: userContent },
      ],
    };
    if (effort) body.reasoning_effort = effort;

    const data = await withRetry(() => post('/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }, CHAT_TIMEOUT_MS));

    return {
      model,
      content: data.choices?.[0]?.message?.content || '',
      inputTokens: data.usage?.prompt_tokens || 0,
      outputTokens: data.usage?.completion_tokens || 0,
    };
  }

  // Accepts 16-bit PCM WAV (what the app sends) and splits it into clips the
  // ASR model accepts; anything else is passed through as a single file.
  async function transcribe(audioBuffer, mimeType = 'audio/wav') {
    const key = requireKey();
    const isWav = /wav/i.test(mimeType);
    const clips = isWav ? splitWav(audioBuffer, ASR_CHUNK_SECONDS) : [audioBuffer];
    const ext = isWav ? 'wav' : 'mp3';
    const parts = [];
    for (const clip of clips) {
      const form = new FormData();
      form.append('model', asrModel);
      form.append('file', new Blob([clip], { type: isWav ? 'audio/wav' : mimeType }), `audio.${ext}`);
      if (parts.length) form.append('prompt', parts.join(' ').slice(-4000));
      const data = await withRetry(() => post('/audio/transcriptions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}` },
        body: form,
      }, ASR_TIMEOUT_MS));
      if (data.text) parts.push(data.text.trim());
    }
    return { model: asrModel, text: parts.join(' ').trim() };
  }

  function status() {
    const { key, source } = keyInfo();
    return {
      configured: !!key,
      source,
      keyHint: key ? '…' + key.slice(-4) : '',
      model,
      asrModel,
      baseUrl,
      reasoningEffort: effort || null,
    };
  }

  return { chat, transcribe, status, isConfigured: () => !!keyInfo().key, model, asrModel };
}

// Splits a canonical PCM WAV into WAVs of at most `seconds` each.
function splitWav(buf, seconds) {
  if (buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') return [buf];
  let off = 12, fmt = null, dataOff = -1, dataLen = 0;
  while (off + 8 <= buf.length) {
    const id = buf.toString('ascii', off, off + 4);
    const size = buf.readUInt32LE(off + 4);
    if (id === 'fmt ') fmt = { channels: buf.readUInt16LE(off + 10), rate: buf.readUInt32LE(off + 12), bits: buf.readUInt16LE(off + 22) };
    if (id === 'data') { dataOff = off + 8; dataLen = Math.min(size, buf.length - dataOff); break; }
    off += 8 + size + (size % 2);
  }
  if (!fmt || dataOff < 0) return [buf];
  const blockAlign = fmt.channels * (fmt.bits / 8);
  const chunkBytes = Math.floor(fmt.rate * seconds) * blockAlign;
  if (dataLen <= chunkBytes) return [buf];
  const out = [];
  for (let p = 0; p < dataLen; p += chunkBytes) {
    const pcm = buf.subarray(dataOff + p, dataOff + Math.min(p + chunkBytes, dataLen));
    out.push(Buffer.concat([wavHeader(pcm.length, fmt), pcm]));
  }
  return out;
}

function wavHeader(dataLen, { channels, rate, bits }) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + dataLen, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20);
  h.writeUInt16LE(channels, 22); h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * channels * bits / 8, 28); h.writeUInt16LE(channels * bits / 8, 32);
  h.writeUInt16LE(bits, 34); h.write('data', 36); h.writeUInt32LE(dataLen, 40);
  return h;
}

module.exports = { createZai, ZaiError, splitWav };
