// Text & Voice import — AI subscription extraction from typed/pasted text or voice dictation

function getApiBaseText() {
  var h = window.location.hostname;
  if (h === 'localhost' || h === '127.0.0.1') return window.location.origin;
  if (/^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h)) return window.location.origin;
  return '';
}

async function analyzeTextInput(text) {
  const apiBase = getApiBaseText();
  const fingerprint = typeof getBrowserFingerprint === 'function' ? getBrowserFingerprint() : '';
  const response = await fetch(apiBase + '/api/analyze-text', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text,
      fingerprint,
      currency: typeof selectedCurrency !== 'undefined' ? selectedCurrency : null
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
    throw new Error(aiErrorMessage(code, data));
  }
  return data;
}

// Shared with photo-import.js.
function aiErrorMessage(code, data) {
  var tFn = window.t || function(k) { return k; };
  if (code === 'ai_not_configured') return tFn('aiNotConfigured');
  if (code === 'service_overloaded') return tFn('serviceOverloaded');
  return (data && data.message) || code || tFn('analysisError');
}

async function processTextInput(text) {
  if (!text || !text.trim()) return;
  var tFn = window.t || function(k) { return k; };
  if (typeof showToast === 'function') showToast(tFn('analyzing'), false);
  try {
    var result = await analyzeTextInput(text.trim());
    if (result.subscriptions && result.subscriptions.length > 0) {
      showPhotoImportResults(result.subscriptions, result.remaining);
    } else {
      if (typeof showToast === 'function') showToast(tFn('noSubscriptionsDetectedText'), true);
    }
  } catch (error) {
    if (typeof showToast === 'function') showToast(error.message || tFn('analysisError'), true);
  }
}

// ─── Voice state ───────────────────────────────────────────────────────────────

// Browser SpeechRecognition state (full fallback mode)
var _voiceRecognition = null;
var _isRecording      = false;
var _voiceFinalText   = '';

// AI MediaRecorder state
var _mediaRecorder  = null;
var _audioChunks    = [];
var _audioMimeType  = '';
var _isAIRecording  = false;

// Browser STT for visual feedback during AI recording
var _browserSTT     = null;
var _browserSTTText = '';

// Cancelled flag (modal closed without explicit stop)
var _voiceCancelled = false;

// Pre-acquired mic stream & AudioContext (created in user gesture context)
var _pendingStream   = null;
var _pendingAudioCtx = null;

// Audio visualizer
var _audioContext    = null;
var _audioAnalyser  = null;
var _visualizerRAF  = null;
var _prevBarHeights = null;

// Recording timer (59s max)
var _voiceTimerInterval = null;
var _voiceSecondsLeft   = 0;
var VOICE_MAX_SECONDS   = 59;

// Language maps
var _langMap = { en:'en', ru:'ru', pl:'pl', uk:'uk', tr:'tr', fr:'fr', de:'de', it:'it', es:'es', zh:'zh', ko:'ko', ja:'ja', pt:'pt' };
var _bcp47  = { en:'en-US', ru:'ru-RU', pl:'pl-PL', uk:'uk-UA', tr:'tr-TR', fr:'fr-FR', de:'de-DE', it:'it-IT', es:'es-ES', zh:'zh-CN', ko:'ko-KR', ja:'ja-JP', pt:'pt-BR' };

// ── Recording timer ──────────────────────────────────────────────────────────

function _startVoiceTimer() {
  _voiceSecondsLeft = VOICE_MAX_SECONDS;
  _updateTimerDisplay();
  _voiceTimerInterval = setInterval(function() {
    _voiceSecondsLeft--;
    _updateTimerDisplay();
    if (_voiceSecondsLeft <= 0) {
      stopVoiceRecording();
    }
  }, 1000);
}

function _stopVoiceTimer() {
  if (_voiceTimerInterval) { clearInterval(_voiceTimerInterval); _voiceTimerInterval = null; }
  var el = document.getElementById('voice-timer');
  if (el) el.style.display = 'none';
}

function _updateTimerDisplay() {
  var el = document.getElementById('voice-timer');
  if (!el) return;
  el.style.display = 'inline';
  var s = _voiceSecondsLeft;
  el.textContent = '0:' + (s < 10 ? '0' : '') + s;
  if (s <= 10) { el.style.color = '#ef4444'; } else { el.style.color = ''; }
}

// ── Audio visualizer ─────────────────────────────────────────────────────────

// iOS Safari fallback: ScriptProcessorNode computes RMS when AnalyserNode returns zeros
var _iosVolume = 0;
var _scriptProcessor = null;

function _setupAudioVisualizer(stream, existingAudioCtx) {
  var canvas = document.getElementById('voice-visualizer');
  if (!canvas) { _showCSSVisualizerFallback(); return; }
  canvas.style.display = 'block';

  // Retry setup until canvas has layout dimensions (modal animation may delay layout)
  function trySetup(attempt) {
    var dpr = window.devicePixelRatio || 1;
    var rect = canvas.getBoundingClientRect();
    if ((!rect.width || !rect.height) && attempt < 8) {
      setTimeout(function() { trySetup(attempt + 1); }, 150);
      return;
    }
    if (!rect.width || !rect.height) { _showCSSVisualizerFallback(); return; }

    // iOS Safari: limit canvas pixel size to avoid silent failures
    var maxDim = 4096;
    var cw = Math.min(rect.width * dpr, maxDim);
    var ch = Math.min(rect.height * dpr, maxDim);
    canvas.width = cw;
    canvas.height = ch;
    var ctx = canvas.getContext('2d');
    if (!ctx) { _showCSSVisualizerFallback(); return; }
    var scaleX = cw / rect.width;
    var scaleY = ch / rect.height;
    ctx.scale(scaleX, scaleY);

    try {
      // Reuse pre-created AudioContext (created in user gesture context for iOS)
      _audioContext = existingAudioCtx || new (window.AudioContext || window.webkitAudioContext)();

      function startVisualization() {
        try {
          var source = _audioContext.createMediaStreamSource(stream);

          _audioAnalyser = _audioContext.createAnalyser();
          _audioAnalyser.fftSize = 256;
          _audioAnalyser.smoothingTimeConstant = 0.82;
          source.connect(_audioAnalyser);

          // iOS fix: ScriptProcessorNode keeps audio graph alive + computes RMS directly
          try {
            _scriptProcessor = _audioContext.createScriptProcessor(2048, 1, 1);
            _iosVolume = 0;
            _scriptProcessor.onaudioprocess = function(e) {
              var input = e.inputBuffer.getChannelData(0);
              var sum = 0;
              for (var j = 0; j < input.length; j++) sum += input[j] * input[j];
              _iosVolume = Math.sqrt(sum / input.length);
            };
            source.connect(_scriptProcessor);
            _scriptProcessor.connect(_audioContext.destination);
          } catch (spErr) {
            console.warn('[Voice] ScriptProcessor failed:', spErr);
          }

          var barCount = 28;
          _prevBarHeights = new Array(barCount).fill(0);
          _drawVisualizer(ctx, rect.width, rect.height, barCount);
        } catch (visErr) {
          console.warn('[Voice] startVisualization error:', visErr);
          _showCSSVisualizerFallback();
        }
      }

      // Ensure AudioContext is resumed before connecting nodes (required on iOS)
      if (_audioContext.state === 'suspended') {
        _audioContext.resume().then(startVisualization).catch(function() {
          startVisualization();
        });
      } else {
        startVisualization();
      }
    } catch (e) {
      console.warn('[Voice] Visualizer setup error:', e);
      _showCSSVisualizerFallback();
    }
  }

  setTimeout(function() { trySetup(0); }, 200);
}

// CSS-based fallback visualizer for when canvas/AudioContext fails (e.g. iOS)
function _showCSSVisualizerFallback() {
  var canvas = document.getElementById('voice-visualizer');
  if (canvas) canvas.style.display = 'none';
  var existing = document.getElementById('voice-css-visualizer');
  if (existing) { existing.style.display = 'flex'; return; }
  var contentArea = document.getElementById('voice-content-area');
  if (!contentArea) return;
  var el = document.createElement('div');
  el.id = 'voice-css-visualizer';
  el.className = 'voice-css-visualizer';
  for (var i = 0; i < 20; i++) {
    var bar = document.createElement('div');
    bar.style.animationDelay = (i * 0.07) + 's';
    el.appendChild(bar);
  }
  contentArea.insertBefore(el, contentArea.firstChild);
}

function _hideCSSVisualizerFallback() {
  var el = document.getElementById('voice-css-visualizer');
  if (el) el.style.display = 'none';
}

function _drawVisualizer(ctx, w, h, barCount) {
  if (!_audioAnalyser) return;
  var dataArray = new Uint8Array(_audioAnalyser.frequencyBinCount);
  var barW = w / barCount * 0.7;
  var gap = w / barCount * 0.3;
  var totalW = barCount * barW + (barCount - 1) * gap;
  var startX = (w - totalW) / 2;
  var isDark = document.documentElement.classList.contains('dark');
  var _useIOSFallback = false;
  var _iosCheckDone = false;
  var _frameCount = 0;

  (function draw() {
    _visualizerRAF = requestAnimationFrame(draw);
    _audioAnalyser.getByteFrequencyData(dataArray);

    // Detect iOS zero-data bug: check after ~45 frames (~0.75s)
    _frameCount++;
    if (!_iosCheckDone && _frameCount > 45) {
      var hasData = false;
      for (var k = 0; k < dataArray.length; k++) { if (dataArray[k] > 0) { hasData = true; break; } }
      if (!hasData) _useIOSFallback = true;
      _iosCheckDone = true;
    }

    ctx.clearRect(0, 0, w, h);
    for (var i = 0; i < barCount; i++) {
      var val;
      if (_useIOSFallback) {
        var vol = Math.max(Math.min(_iosVolume * 5, 1), 0.08);
        var seed = Math.sin((i + 1) * 9.1 + Date.now() * 0.003) * 0.5 + 0.5;
        val = vol * (0.4 + seed * 0.6);
      } else {
        val = dataArray[i] / 255;
      }
      var target = Math.max(val * h * 0.9, 2);
      _prevBarHeights[i] += (target - _prevBarHeights[i]) * 0.25;
      var bh = _prevBarHeights[i];
      var x = startX + i * (barW + gap);
      var a = 0.3 + val * 0.7;
      ctx.fillStyle = isDark
        ? 'rgba(129,140,248,' + a + ')'
        : 'rgba(99,102,241,' + a + ')';
      var r = Math.min(barW / 2, 3);
      ctx.beginPath();
      ctx.moveTo(x + r, h - bh);
      ctx.lineTo(x + barW - r, h - bh);
      ctx.quadraticCurveTo(x + barW, h - bh, x + barW, h - bh + r);
      ctx.lineTo(x + barW, h);
      ctx.lineTo(x, h);
      ctx.lineTo(x, h - bh + r);
      ctx.quadraticCurveTo(x, h - bh, x + r, h - bh);
      ctx.fill();
    }
  })();
}

function _stopAudioVisualizer() {
  if (_visualizerRAF) { cancelAnimationFrame(_visualizerRAF); _visualizerRAF = null; }
  if (_scriptProcessor) { try { _scriptProcessor.disconnect(); } catch(e) {} _scriptProcessor = null; }
  if (_audioContext) { try { _audioContext.close(); } catch(e) {} _audioContext = null; }
  _audioAnalyser = null;
  _prevBarHeights = null;
  _iosVolume = 0;
  var c = document.getElementById('voice-visualizer');
  if (c) c.style.display = 'none';
  _hideCSSVisualizerFallback();
}

// ── Browser STT for visual feedback during AI recording ──────────────────────

function _startBrowserSTTFeedback() {
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return;

  _browserSTTText = _voiceFinalText || '';
  var rec = new SR();
  var langKey = typeof currentLang !== 'undefined' ? currentLang : '';
  rec.lang = _bcp47[langKey] || navigator.language || 'en-US';
  rec.interimResults = true;
  rec.maxAlternatives = 1;
  rec.continuous = true;

  rec.onresult = function(ev) {
    var interim = '';
    for (var i = ev.resultIndex; i < ev.results.length; i++) {
      var chunk = ev.results[i][0].transcript;
      if (ev.results[i].isFinal) _browserSTTText += chunk + ' ';
      else interim += chunk;
    }
    var ta = document.getElementById('text-import-textarea');
    if (ta) { ta.value = _browserSTTText + interim; ta.scrollTop = ta.scrollHeight; }
  };

  rec.onerror = function() {}; // Silent — visual feedback only
  rec.onend = function() {
    if (_isAIRecording && _browserSTT === rec) {
      try { rec.start(); } catch(e) {}
    }
  };

  _browserSTT = rec;
  try { rec.start(); } catch(e) {}
}

function _stopBrowserSTTFeedback() {
  if (_browserSTT) { try { _browserSTT.stop(); } catch(e) {} _browserSTT = null; }
}

// ── Entry point ──────────────────────────────────────────────────────────────

async function _checkAILimit(type) {
  try {
    var apiBase = getApiBaseText();
    var fingerprint = typeof getBrowserFingerprint === 'function' ? getBrowserFingerprint() : '';
    var resp = await fetch(apiBase + '/api/check-limit?fingerprint=' + encodeURIComponent(fingerprint) + '&type=' + (type || 'text'));
    if (resp.ok) return await resp.json(); // { remaining, resetIn, limit }
  } catch (e) {}
  return null; // couldn't check — proceed anyway
}

function startVoiceImport() {
  if (_isRecording || _isAIRecording) { stopVoiceRecording(); return; }

  // Microphone requires secure context (HTTPS or localhost)
  if (!window.isSecureContext) {
    var tFn = window.t || function(k) { return k; };
    if (typeof showToast === 'function') showToast(tFn('micRequiresHttps'), true);
    return;
  }

  // CRITICAL: acquire mic + AudioContext IMMEDIATELY in user gesture context,
  // before any async/setTimeout/requestAnimationFrame — otherwise Android Chrome
  // and iOS Safari will deny permission with "not-allowed".
  _pendingStream = null;
  _pendingAudioCtx = null;
  if (window.MediaRecorder && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
    try {
      _pendingAudioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (_pendingAudioCtx.state === 'suspended') _pendingAudioCtx.resume();
    } catch (e) { _pendingAudioCtx = null; }
    _pendingStream = navigator.mediaDevices.getUserMedia({ audio: true });
    // Suppress unhandled rejection warning — actual error handled in _startAIRecordingInModal
    _pendingStream.catch(function() {});
  }

  // Open modal — recording will start when modal animation finishes
  openTextImport(null, true);

  // Rate limit check runs in parallel — if exceeded, modal closes with an error toast
  _checkAILimit('audio').then(function(audioLimit) {
    return _checkAILimit('text').then(function(textLimit) {
      if (audioLimit && audioLimit.remaining <= 0 && textLimit && textLimit.remaining <= 0) {
        var tFn = window.t || function(k) { return k; };
        if (typeof showToast === 'function') {
          showToast(tFn('rateLimitExceeded', { limit: audioLimit.limit || 10, hours: audioLimit.resetIn || '?' }), true);
        }
        stopVoiceRecording();
        closeTextImport();
      }
    });
  }).catch(function() { /* limit check failed — proceed anyway */ });
}

function stopVoiceRecording() {
  if (_isAIRecording) {
    // Immediately show analyzing UI
    _stopVoiceTimer();
    _stopBrowserSTTFeedback();
    _stopAudioVisualizer();
    _setVoiceModalState('analyzing');
    _updateVoiceBtns(false);
    if (_mediaRecorder && _mediaRecorder.state !== 'inactive') {
      try { _mediaRecorder.stop(); } catch (e) {}
    }
    return;
  }

  // Browser SpeechRecognition stop (fallback mode)
  _stopVoiceTimer();
  if (_voiceRecognition) { try { _voiceRecognition.stop(); } catch (e) {} }
  _isRecording = false;
  _voiceRecognition = null;
  _setVoiceModalState(false);
  _updateVoiceBtns(false);
  var ta = document.getElementById('text-import-textarea');
  if (ta && _voiceFinalText.trim()) ta.value = _voiceFinalText.trim();
}

function resumeVoiceRecording() {
  // Always use AI recording (browser STT runs in parallel for visual feedback)
  if (window.MediaRecorder && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
    _startAIRecordingInModal();
  } else {
    _startBrowserRecordingInModal(true);
  }
}

function _startVoiceInModal() {
  if (window.MediaRecorder && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
    _startAIRecordingInModal();
  } else {
    _startBrowserRecordingInModal(false);
  }
}

// ── AI path: MediaRecorder → /api/transcribe → /api/analyze-text ─────────────

async function _startAIRecordingInModal() {
  // Use pre-acquired stream & AudioContext from startVoiceImport() (user gesture context),
  // or acquire fresh ones as fallback (e.g. when called from resumeVoiceRecording)
  var preAudioCtx = _pendingAudioCtx; _pendingAudioCtx = null;
  var streamPromise = _pendingStream;  _pendingStream = null;

  if (!preAudioCtx) {
    try {
      preAudioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (preAudioCtx.state === 'suspended') preAudioCtx.resume();
    } catch (e) { /* will fall back to creating inside visualizer */ }
  }

  try {
    var stream = streamPromise
      ? await streamPromise
      : await navigator.mediaDevices.getUserMedia({ audio: true });

    var candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4', ''];
    var chosenMime = candidates.find(function(m) { return !m || MediaRecorder.isTypeSupported(m); }) || '';
    _audioMimeType = chosenMime;
    _audioChunks = [];

    _mediaRecorder = new MediaRecorder(stream, chosenMime ? { mimeType: chosenMime } : {});
    _isAIRecording = true;
    _updateVoiceBtns(true);
    _setVoiceModalState('recording');

    // Audio visualizer (pass pre-created AudioContext for iOS)
    _setupAudioVisualizer(stream, preAudioCtx);

    // Browser STT for visual feedback (text appears in textarea while recording)
    _startBrowserSTTFeedback();

    _mediaRecorder.ondataavailable = function(e) {
      if (e.data && e.data.size > 0) _audioChunks.push(e.data);
    };

    _mediaRecorder.onstop = async function() {
      stream.getTracks().forEach(function(t) { t.stop(); });
      _isAIRecording = false;

      // If modal was closed (not via stop button), skip analysis
      if (_voiceCancelled) {
        _mediaRecorder = null;
        _audioChunks = [];
        _voiceCancelled = false;
        return;
      }

      var mimeType = _audioMimeType || 'audio/webm';
      var blob = new Blob(_audioChunks, { type: mimeType });
      _mediaRecorder = null;
      _audioChunks = [];

      // UI already set to 'analyzing' in stopVoiceRecording
      var tFn = window.t || function(k) { return k; };

      // Step 1: Transcribe audio via AI (fallback to browser STT text)
      var text = '';
      try {
        text = await _transcribeAudioBlob(blob);
      } catch (err) {
        console.warn('[Voice] AI transcription failed, using browser STT fallback:', err.message);
        // Use browser STT text as fallback
        text = _browserSTTText ? _browserSTTText.trim() : '';
      }

      if (!text || !text.trim()) {
        _setVoiceModalState(false);
        if (typeof showToast === 'function') showToast(tFn('noSubscriptionsDetectedVoice'), true);
        return;
      }

      // Append to existing text (for resume scenarios)
      _voiceFinalText = _voiceFinalText
        ? _voiceFinalText + ' ' + text.trim()
        : text.trim();
      var ta = document.getElementById('text-import-textarea');
      if (ta) ta.value = _voiceFinalText;

      // Step 2: Analyze text for subscriptions
      try {
        var result = await analyzeTextInput(_voiceFinalText);

        // Step 3: Show results
        closeTextImport();
        if (result.subscriptions && result.subscriptions.length > 0) {
          showPhotoImportResults(result.subscriptions, result.remaining);
        } else {
          if (typeof showToast === 'function') showToast(tFn('noSubscriptionsDetectedVoice'), true);
        }
      } catch (err) {
        _setVoiceModalState(false);
        if (typeof showToast === 'function') showToast(err.message || tFn('analysisError'), true);
      }
    };

    _mediaRecorder.start(500);
    _startVoiceTimer();

  } catch (err) {
    if (preAudioCtx) { try { preAudioCtx.close(); } catch(e) {} }
    _isAIRecording = false;
    _voiceFinalText = '';
    var tFn = window.t || function(k) { return k; };

    // If mic permission was denied or not available, show a clear message
    // (don't fall back to SpeechRecognition — it also requires mic and will fail the same way)
    if (err && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError')) {
      if (typeof showToast === 'function') showToast(tFn('micPermissionDenied') || tFn('voiceNotSupported'), true);
    } else if (err && err.name === 'NotFoundError') {
      if (typeof showToast === 'function') showToast(tFn('micNotFound') || tFn('voiceNotSupported'), true);
    } else {
      // Other error — try browser SpeechRecognition as last resort
      if (window.SpeechRecognition || window.webkitSpeechRecognition) {
        _startBrowserRecordingInModal(false);
      } else {
        if (typeof showToast === 'function') showToast(tFn('voiceNotSupported'), true);
      }
    }
  }
}

async function _transcribeAudioBlob(blob) {
  var tFn = window.t || function(k) { return k; };
  var apiBase = getApiBaseText();
  var fingerprint = typeof getBrowserFingerprint === 'function' ? getBrowserFingerprint() : '';
  var lang = _langMap[typeof currentLang !== 'undefined' ? currentLang : ''] || navigator.language.split('-')[0] || 'en';

  console.log('[Voice] Blob size:', blob.size, 'type:', blob.type, 'apiBase:', apiBase);

  if (!blob.size) {
    throw new Error(tFn('analysisError'));
  }

  var wav = await _toWav16k(blob);

  // Blob → base64
  var arrayBuffer = await wav.arrayBuffer();
  var uint8 = new Uint8Array(arrayBuffer);
  var binary = '';
  var CHUNK = 32768;
  for (var i = 0; i < uint8.length; i += CHUNK) {
    binary += String.fromCharCode.apply(null, uint8.subarray(i, i + CHUNK));
  }
  var base64 = btoa(binary);

  console.log('[Voice] Sending', Math.round(base64.length / 1024), 'KB to', apiBase + '/api/transcribe');

  var response;
  try {
    response = await fetch(apiBase + '/api/transcribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ audio: base64, mimeType: wav.type, lang: lang, fingerprint: fingerprint })
    });
  } catch (fetchErr) {
    console.error('[Voice] Fetch failed:', fetchErr.name, fetchErr.message);
    throw new Error(tFn('analysisError'));
  }

  var data;
  try { data = await response.json(); } catch (e) { data = {}; }
  if (typeof trackFeature === 'function') trackFeature('voice', response.ok);
  if (!response.ok) {
    var code = data.error || '';
    if (code === 'rate_limited' || code === 'Rate limit exceeded') {
      throw new Error(tFn('rateLimitExceeded', { limit: data.limit || 5, hours: data.resetIn || '?' }));
    }
    throw new Error(aiErrorMessage(code, data));
  }
  return data.text || '';
}

// The speech model accepts only wav/mp3, while MediaRecorder gives webm/ogg/mp4.
// Decode with the browser and re-encode as 16 kHz mono 16-bit PCM WAV.
async function _toWav16k(blob) {
  var Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  var Live = window.AudioContext || window.webkitAudioContext;
  var decoder = new Live();
  var decoded;
  try {
    decoded = await decoder.decodeAudioData(await blob.arrayBuffer());
  } finally {
    try { decoder.close(); } catch (e) {}
  }
  var rate = 16000;
  var offline = new Ctx(1, Math.max(1, Math.ceil(decoded.duration * rate)), rate);
  var src = offline.createBufferSource();
  src.buffer = decoded;
  src.connect(offline.destination);
  src.start(0);
  var pcm = (await offline.startRendering()).getChannelData(0);

  var buf = new ArrayBuffer(44 + pcm.length * 2);
  var v = new DataView(buf);
  function str(o, s) { for (var i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); }
  str(0, 'RIFF'); v.setUint32(4, 36 + pcm.length * 2, true); str(8, 'WAVE');
  str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, pcm.length * 2, true);
  for (var i = 0, o = 44; i < pcm.length; i++, o += 2) {
    var x = Math.max(-1, Math.min(1, pcm[i]));
    v.setInt16(o, x < 0 ? x * 0x8000 : x * 0x7fff, true);
  }
  return new Blob([buf], { type: 'audio/wav' });
}

// ── Browser SpeechRecognition fallback ────────────────────────────────────────

function _startBrowserRecordingInModal(resume) {
  var SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  var tFn = window.t || function(k) { return k; };
  if (!SpeechRecognition) {
    if (typeof showToast === 'function') showToast(tFn('voiceNotSupported'), true);
    return;
  }

  if (!resume) _voiceFinalText = '';

  var rec = new SpeechRecognition();
  var langKey = typeof currentLang !== 'undefined' ? currentLang : '';
  rec.lang = _bcp47[langKey] || navigator.language || 'en-US';
  rec.interimResults = true;
  rec.maxAlternatives = 1;
  rec.continuous = true;

  _isRecording      = true;
  _voiceRecognition = rec;
  _updateVoiceBtns(true);
  _setVoiceModalState('recording');
  if (!resume) _startVoiceTimer();

  rec.onresult = function(event) {
    var interim = '';
    for (var i = event.resultIndex; i < event.results.length; i++) {
      var chunk = event.results[i][0].transcript;
      if (event.results[i].isFinal) { _voiceFinalText += chunk + ' '; }
      else { interim += chunk; }
    }
    var ta = document.getElementById('text-import-textarea');
    if (ta) { ta.value = _voiceFinalText + interim; ta.scrollTop = ta.scrollHeight; }
  };

  rec.onerror = function(event) {
    if (event.error === 'aborted') return;
    if (event.error !== 'no-speech') {
      _isRecording = false;
      _voiceRecognition = null;
      _setVoiceModalState(false);
      _updateVoiceBtns(false);
      if (typeof showToast === 'function') showToast('Voice error: ' + event.error, true);
    }
  };

  rec.onend = function() {
    if (_isRecording) {
      try { rec.start(); return; } catch (e) {}
    }
    _isRecording = false;
    _voiceRecognition = null;
    _setVoiceModalState(false);
    _updateVoiceBtns(false);
    var ta = document.getElementById('text-import-textarea');
    if (ta && _voiceFinalText.trim()) ta.value = _voiceFinalText.trim();
  };

  rec.start();
}

// ── UI helpers ────────────────────────────────────────────────────────────────

// state: 'recording' | 'analyzing' | false
function _setVoiceModalState(state) {
  var bar         = document.getElementById('voice-rec-bar');
  var titleEl     = document.getElementById('voice-modal-title');
  var stopBtn     = document.getElementById('voice-stop-btn');
  var resumeBtn   = document.getElementById('voice-resume-btn');
  var analyzeBtn  = document.getElementById('voice-transcribe-btn');
  var submitBtn   = document.querySelector('#text-import-panel .text-import-submit');
  var helpBtn     = document.getElementById('voice-help-btn');
  var helpPop     = document.getElementById('voice-help-popover');
  var contentArea = document.getElementById('voice-content-area');
  var loaderArea  = document.getElementById('voice-loader-area');
  var panel       = document.getElementById('text-import-panel');
  var isVoice     = panel && panel.dataset.voiceMode === '1';
  var ta          = document.getElementById('text-import-textarea');
  var timerEl     = document.getElementById('voice-timer');

  var recording = state === 'recording';
  var analyzing = state === 'analyzing';
  var active    = recording || analyzing;

  // Header: rec bar vs title
  if (bar)        bar.style.display        = recording ? 'flex' : 'none';
  if (titleEl)    titleEl.style.display    = recording ? 'none' : '';

  // Voice content area (visualizer + realtime input) vs loader
  if (contentArea) contentArea.style.display = analyzing ? 'none' : '';
  if (loaderArea)  loaderArea.style.display  = analyzing ? 'flex' : 'none';

  // Buttons
  if (stopBtn)    stopBtn.style.display    = recording ? 'flex' : 'none';
  if (analyzeBtn) analyzeBtn.style.display = analyzing ? 'flex' : 'none';
  if (resumeBtn)  resumeBtn.style.display  = (!active && isVoice) ? 'flex' : 'none';
  if (submitBtn)  submitBtn.style.display  = active ? 'none' : '';
  if (helpBtn)    helpBtn.style.display    = (isVoice && !active) ? '' : 'none';
  if (helpPop && active) helpPop.style.display = 'none';
  if (timerEl)    timerEl.style.display    = recording ? 'inline' : 'none';

  // Input/textarea state
  if (ta) {
    ta.readOnly = active;
    if (!analyzing && !recording && !isVoice) {
      ta.focus();
      ta.setSelectionRange(ta.value.length, ta.value.length);
    }
  }
}

function _updateVoiceBtns(recording) {
  document.querySelectorAll('.voice-import-btn').forEach(function(btn) {
    var icon = btn.querySelector('.iconify');
    if (recording) {
      btn.classList.add('voice-recording');
      if (icon) icon.setAttribute('data-icon', 'ph:stop-circle-bold');
    } else {
      btn.classList.remove('voice-recording');
      if (icon) icon.setAttribute('data-icon', 'ph:microphone-bold');
    }
  });
}

function toggleVoiceHelp() {
  var p = document.getElementById('voice-help-popover');
  if (p) p.style.display = p.style.display === 'none' ? 'block' : 'none';
}

// ─── Text Modal ───────────────────────────────────────────────────────────────

function openTextImport(prefillText, voiceMode) {
  var existing = document.getElementById('text-import-modal');
  if (existing) { existing.remove(); }

  // Reset voice state for fresh session
  if (voiceMode) _voiceFinalText = '';

  var tFn = window.t || function(k) { return k; };

  var modal = document.createElement('div');
  modal.id = 'text-import-modal';
  modal.className = 'text-import-overlay';

  var panel = document.createElement('div');
  panel.id = 'text-import-panel';
  panel.className = 'text-import-panel';
  panel.dataset.voiceMode = voiceMode ? '1' : '';

  var bodyHTML;
  if (voiceMode) {
    bodyHTML =
      '<div id="voice-content-area" style="min-height:98px">' +
        '<canvas id="voice-visualizer" class="voice-visualizer"></canvas>' +
        '<input id="text-import-textarea" class="voice-realtime-input" readonly />' +
      '</div>' +
      '<div id="voice-loader-area" class="voice-loader-area" style="display:none;">' +
        '<span class="iconify h-6 w-6" data-icon="ph:circle-notch-bold" style="animation:spin 1s linear infinite;color:#6366f1;"></span>' +
      '</div>' +
      '<div id="voice-help-popover" class="voice-help-popover" style="display:none;"></div>';
  } else {
    bodyHTML =
      '<textarea id="text-import-textarea" class="text-import-textarea" rows="5"></textarea>';
  }

  panel.innerHTML =
    '<div class="text-import-header">' +
      '<div class="bottom-sheet-handle" aria-hidden="true"></div>' +
      '<div class="text-import-header-row">' +
      '<div id="voice-rec-bar" style="display:none;align-items:center;gap:8px;">' +
        '<span class="voice-rec-dot"></span>' +
        '<span class="text-sm font-bold" style="color:#ef4444;">' + tFn('voiceListening') + '</span>' +
        '<span id="voice-timer" class="text-sm font-bold tabular-nums" style="display:none;color:#94a3b8;margin-left:auto;"></span>' +
      '</div>' +
      '<span id="voice-modal-title" class="text-lg font-bold text-slate-900">' +
        (voiceMode ? tFn('importFromVoice') : tFn('importFromText')) +
      '</span>' +
      '<button type="button" onclick="closeTextImport()" class="ti-close-btn">' +
        '<span class="iconify h-4 w-4" data-icon="ph:x-bold"></span>' +
      '</button>' +
      '</div>' +
    '</div>' +
    bodyHTML +
    '<div class="text-import-actions">' +
      '<button id="voice-help-btn" type="button" onclick="toggleVoiceHelp()" ' +
        'style="' + (voiceMode ? '' : 'display:none;') + '" class="voice-help-btn">' +
        '<span class="iconify h-[16px] w-[16px]" data-icon="ph:question-bold"></span>' +
      '</button>' +
      '<button id="voice-resume-btn" type="button" onclick="resumeVoiceRecording()" ' +
        'style="display:none;" class="voice-resume-btn" title="' + tFn('voiceResume') + '">' +
        '<span class="iconify h-[18px] w-[18px]" data-icon="ph:microphone-bold"></span>' +
      '</button>' +
      '<button id="voice-stop-btn" type="button" onclick="stopVoiceRecording()" ' +
        'style="display:none;" class="voice-stop-btn">' +
        '<span class="iconify h-4 w-4" data-icon="ph:stop-circle-bold"></span>' +
        tFn('voiceStop') +
      '</button>' +
      '<button id="voice-transcribe-btn" type="button" disabled ' +
        'style="display:none;" class="voice-transcribe-btn">' +
        '<span class="iconify h-4 w-4" data-icon="ph:spinner" style="animation:spin 1s linear infinite;"></span>' +
        tFn('analyzing') +
      '</button>' +
      '<button type="button" onclick="submitTextImport()" class="text-import-submit"' +
        (voiceMode ? ' style="display:none;"' : '') + '>' +
        '<span class="iconify h-4 w-4" data-icon="ph:sparkle-bold"></span>' +
        tFn('analyze') +
      '</button>' +
    '</div>';

  modal.appendChild(panel);
  document.body.appendChild(modal);

  // Set placeholder (text mode only)
  var ta = document.getElementById('text-import-textarea');
  if (ta && !voiceMode) {
    ta.placeholder = tFn('textImportPlaceholder') + '\n\n' + tFn('textImportHint');
  }

  // Set help popover content (voice mode)
  var helpPop = document.getElementById('voice-help-popover');
  if (helpPop && voiceMode) {
    helpPop.textContent = tFn('voicePlaceholder');
  }

  modal.addEventListener('click', function(e) {
    if (e.target === modal) closeTextImport();
  });

  if (typeof _setModalThemeColor === 'function') _setModalThemeColor(true);

  // Drag-to-dismiss
  if (typeof initSheetDrag === 'function') {
    initSheetDrag(panel, closeTextImport, modal);
  }

  requestAnimationFrame(function() {
    modal.classList.add('open');
    panel.classList.add('open');

    if (voiceMode) {
      setTimeout(function() { _startVoiceInModal(); }, 150);
    } else {
      var ta = document.getElementById('text-import-textarea');
      if (ta) {
        if (prefillText) ta.value = prefillText;
        ta.focus();
        ta.setSelectionRange(ta.value.length, ta.value.length);
      }
    }
  });

  panel.addEventListener('keydown', function(e) {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') submitTextImport();
    if (e.key === 'Escape') closeTextImport();
  });
}

function closeTextImport() {
  // Clean up any pending (not yet consumed) mic stream
  if (_pendingStream) {
    _pendingStream.then(function(s) { s.getTracks().forEach(function(t) { t.stop(); }); }).catch(function() {});
    _pendingStream = null;
  }
  if (_pendingAudioCtx) { try { _pendingAudioCtx.close(); } catch(e) {} _pendingAudioCtx = null; }

  _stopVoiceTimer();
  _stopBrowserSTTFeedback();
  _stopAudioVisualizer();

  // Stop AI recording (cancelled — do not analyze)
  if (_isAIRecording) {
    _voiceCancelled = true;
    _isAIRecording = false;
    if (_mediaRecorder && _mediaRecorder.state !== 'inactive') {
      try { _mediaRecorder.stop(); } catch (e) {}
    } else {
      _mediaRecorder = null;
      _audioChunks   = [];
      _voiceCancelled = false;
    }
    _updateVoiceBtns(false);
  }

  // Stop browser SpeechRecognition (fallback mode)
  if (_isRecording) {
    _isRecording = false;
    if (_voiceRecognition) {
      try { _voiceRecognition.stop(); } catch (e) {}
      _voiceRecognition = null;
    }
    _updateVoiceBtns(false);
  }

  if (typeof _setModalThemeColor === 'function') _setModalThemeColor(false);

  var modal = document.getElementById('text-import-modal');
  var panel = document.getElementById('text-import-panel');
  if (!modal) return;
  if (panel) panel.classList.remove('open');
  modal.classList.remove('open');
  setTimeout(function() { if (modal.parentNode) modal.remove(); }, 280);
}

function submitTextImport() {
  var ta = document.getElementById('text-import-textarea');
  if (!ta || !ta.value.trim()) return;
  var text = ta.value.trim();
  closeTextImport();
  if (typeof trackFeature === 'function') trackFeature('text');
  processTextInput(text);
}

window.startVoiceImport     = startVoiceImport;
window.stopVoiceRecording   = stopVoiceRecording;
window.resumeVoiceRecording = resumeVoiceRecording;
window.openTextImport       = openTextImport;
window.closeTextImport      = closeTextImport;
window.submitTextImport     = submitTextImport;
window.toggleVoiceHelp      = toggleVoiceHelp;
