import {
  ASSISTANT_DISMISS_TOOL_NAME,
  ASSISTANT_SYSTEM_INSTRUCTION_PRESET,
  GEMINI_LIVE_FALLBACK_MODELS,
  GEMINI_LIVE_VOICE_NAME,
  LIVE_CONTEXT_MAX_AUDIO_SEC,
  LIVE_CONTEXT_MAX_TOKENS,
  LIVE_CONTEXT_MAX_TURNS,
  LIVE_CONTEXT_ROLLOVER_RATIO,
  buildGeminiLiveClientTurnMessage,
  buildGeminiLiveSetupMessage,
  buildGeminiLiveWsUrl,
  compressConversationHistory,
  isAssistantDismissVoiceCommand,
  sanitizeGeminiApiKey,
  shouldRolloverLiveContext,
} from '../config/assistantPreset.js';

const INPUT_TARGET_SAMPLE_RATE = 16000;
const OUTPUT_DEFAULT_SAMPLE_RATE = 24000;

const CAPTURE_WORKLET_CODE = `
class GeminiPcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._targetRate = 16000;
    this._chunkSamples = 1600; // 100 мс при 16 кГц
    this._outBuf = new Int16Array(this._chunkSamples);
    this._outIdx = 0;
    this._sumSq = 0;
    this._readPos = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0] || input[0].length === 0) return true;
    const ch = input[0];
    const inLen = ch.length;
    const ratio = sampleRate / this._targetRate;

    if (Math.abs(ratio - 1) < 0.001) {
      for (let i = 0; i < inLen; i++) {
        const s = Math.max(-1, Math.min(1, ch[i]));
        this._sumSq += s * s;
        this._outBuf[this._outIdx++] = s < 0 ? s * 0x8000 : s * 0x7fff;
        if (this._outIdx >= this._chunkSamples) this._flush();
      }
    } else {
      let pos = this._readPos;
      while (pos < inLen) {
        const idx0 = Math.floor(pos);
        const idx1 = Math.min(inLen - 1, idx0 + 1);
        const frac = pos - idx0;
        const sample = ch[idx0] + (ch[idx1] - ch[idx0]) * frac;
        const s = Math.max(-1, Math.min(1, sample));
        this._sumSq += s * s;
        this._outBuf[this._outIdx++] = s < 0 ? s * 0x8000 : s * 0x7fff;
        if (this._outIdx >= this._chunkSamples) this._flush();
        pos += ratio;
      }
      this._readPos = pos - inLen;
    }
    return true;
  }

  _flush() {
    const rms = Math.sqrt(this._sumSq / this._chunkSamples);
    const sendSlice = new Int16Array(this._outBuf);
    this.port.postMessage({ pcm: sendSlice.buffer, rms }, [sendSlice.buffer]);
    this._outIdx = 0;
    this._sumSq = 0;
  }
}
registerProcessor('gemini-pcm-capture-processor', GeminiPcmCaptureProcessor);
`;

export function uint8ToBase64(bytes) {
  if (typeof Buffer !== 'undefined' && typeof window === 'undefined') {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  }
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    const sub = bytes.subarray(i, Math.min(i + step, bytes.length));
    binary += String.fromCharCode.apply(null, sub);
  }
  return btoa(binary);
}

export function base64ToUint8(base64) {
  if (typeof Buffer !== 'undefined' && typeof window === 'undefined') {
    const buf = Buffer.from(base64, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Конвертирует Float32-сэмплы [-1..1] в Base64 PCM16 little-endian.
 */
export function float32ToPcm16Base64(float32Array) {
  const int16 = new Int16Array(float32Array.length);
  for (let i = 0; i < float32Array.length; i++) {
    const s = Math.max(-1, Math.min(1, float32Array[i]));
    int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return uint8ToBase64(new Uint8Array(int16.buffer));
}

/**
 * Декодирует Base64 PCM16 little-endian от Gemini Live API в Float32Array [-1..1].
 */
export function pcm16Base64ToFloat32(base64Audio) {
  if (!base64Audio || typeof base64Audio !== 'string') return new Float32Array(0);
  const bytes = base64ToUint8(base64Audio);
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const view = new DataView(bytes.buffer, bytes.byteOffset, sampleCount * 2);
  const out = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    out[i] = view.getInt16(i * 2, true) / 32768;
  }
  return out;
}

/**
 * Извлекает частоту дискретизации из mimeType вида "audio/pcm;rate=24000".
 */
export function parsePcmSampleRate(mimeType, fallbackRate = OUTPUT_DEFAULT_SAMPLE_RATE) {
  if (typeof mimeType !== 'string') return fallbackRate;
  const match = /rate\s*=\s*(\d+)/i.exec(mimeType);
  if (!match) return fallbackRate;
  const rate = Number(match[1]);
  return Number.isFinite(rate) && rate >= 8000 && rate <= 96000 ? rate : fallbackRate;
}

/**
 * Разбирает входящее сообщение сервера BidiGenerateContentServerMessage
 * (включая транскрипции входа/выхода, расход токенов контекста, goAway и вызовы инструментов).
 */
export function parseGeminiLiveServerMessage(data) {
  const result = {
    setupComplete: false,
    audioChunks: [],
    interrupted: false,
    turnComplete: false,
    inputTranscript: '',
    outputTranscript: '',
    modelText: '',
    totalTokens: 0,
    goAway: false,
    toolCalls: [],
    errorMessage: '',
  };
  if (!data || typeof data !== 'object') return result;

  if (data.error) {
    result.errorMessage = String(data.error.message || data.error.status || 'Ошибка Gemini Live API');
    return result;
  }

  if (data.setupComplete !== undefined) {
    result.setupComplete = true;
  }

  if (data.goAway !== undefined) {
    result.goAway = true;
  }

  if (data.usageMetadata && typeof data.usageMetadata === 'object') {
    const total = Number(data.usageMetadata.totalTokenCount);
    if (Number.isFinite(total) && total > 0) {
      result.totalTokens = total;
    }
  }

  if (data.toolCall && Array.isArray(data.toolCall.functionCalls)) {
    for (let i = 0; i < data.toolCall.functionCalls.length; i++) {
      const fc = data.toolCall.functionCalls[i];
      if (fc && fc.name) {
        result.toolCalls.push({
          id: fc.id || '',
          name: String(fc.name),
          args: fc.args || {},
        });
      }
    }
  }

  const sc = data.serverContent;
  if (sc && typeof sc === 'object') {
    const parts = sc.modelTurn?.parts;
    if (Array.isArray(parts)) {
      const textParts = [];
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        if (typeof p?.text === 'string' && p.text.trim()) {
          textParts.push(p.text);
        }
        const inline = p?.inlineData;
        if (inline?.data) {
          const mime = inline.mimeType || '';
          if (!mime || mime.startsWith('audio/')) {
            result.audioChunks.push({
              base64: inline.data,
              sampleRate: parsePcmSampleRate(mime, OUTPUT_DEFAULT_SAMPLE_RATE),
            });
          }
        }
      }
      if (textParts.length > 0) {
        result.modelText = textParts.join(' ');
      }
    }
    if (sc.interrupted) result.interrupted = true;
    if (sc.turnComplete) result.turnComplete = true;
    if (sc.inputTranscription?.text) result.inputTranscript = sc.inputTranscription.text;
    if (sc.outputTranscription?.text) result.outputTranscript = sc.outputTranscription.text;
  }

  return result;
}

function isAuthCloseReason(code, reason) {
  const r = String(reason || '').toLowerCase();
  return (
    r.includes('api_key_invalid') ||
    r.includes('api key not valid') ||
    r.includes('invalid api key') ||
    r.includes('permission_denied') ||
    r.includes('unauthenticated') ||
    code === 4001 ||
    code === 4003
  );
}

/**
 * Клиент двусторонней голосовой связи с Google AI Studio Live API (WebSocket)
 * с поддержкой:
 * - автоматического пересоздания сессии при заполнении контекстного окна со сжатым контекстом;
 * - сохранения сжатой истории при временном уходе / возврате к продолжению диалога;
 * - голосовых команд «уходи / выключись / не говори» (отключение микрофона + короткая фраза перед уходом).
 */
export function createGeminiLiveClient({
  getApiKey,
  getSystemInstruction,
  getMuted = () => false,
  voiceName = GEMINI_LIVE_VOICE_NAME,
  models = GEMINI_LIVE_FALLBACK_MODELS,
  contextMaxTokens = LIVE_CONTEXT_MAX_TOKENS,
  contextRolloverRatio = LIVE_CONTEXT_ROLLOVER_RATIO,
  contextMaxTurns = LIVE_CONTEXT_MAX_TURNS,
  contextMaxAudioSec = LIVE_CONTEXT_MAX_AUDIO_SEC,
  onStatusChange = null,
  onSetupComplete = null,
  onVoiceDismiss = null,
  onContextRollover = null,
  onError = null,
} = {}) {
  let status = 'idle'; // 'idle' | 'connecting' | 'listening' | 'speaking' | 'error'
  let lastError = '';
  let sessionToken = 0;
  let micGenToken = 0;

  let ws = null;
  let setupCompleted = false;
  let micAttached = false;
  let micConnecting = false;
  let micInputEnabled = true;
  let sessionOptionalMic = false;
  let initialTurnServerCompleted = false;
  let awaitingInitialAudioChunk = false;
  let initialTurnGuardTimer = null;
  let pendingSetupPrompt = '';
  let activeModelIndex = 0;
  let activeExtendedSetup = true;

  // Память диалога и счётчики заполнения контекстного окна
  let compressedSummary = '';
  let historyEntries = [];
  let curInputTranscript = '';
  let curOutputTranscript = '';
  let sessionTotalTokens = 0;
  let sessionTurnCount = 0;
  let sessionAudioSec = 0;
  let sessionGoAway = false;
  let rolloverInProgress = false;

  // Состояние мягкого ухода по голосовой команде («уходи / выключись / не говори»)
  let pendingVoiceDismiss = false;
  let voiceDismissTurnCompleted = false;
  let voiceDismissAudioReceived = false;
  let voiceDismissSafetyTimer = null;

  // Захват микрофона -> PCM 16 кГц
  let mediaStream = null;
  let captureCtx = null;
  let captureSource = null;
  let captureNode = null;
  let scriptProcessorNode = null;
  let silentZeroGain = null;
  let workletBlobUrl = null;
  let speechRec = null;
  let inputLevel = 0;

  // Воспроизведение ответа Gemini -> PCM 24 кГц
  let playbackCtx = null;
  let outputGain = null;
  let outputAnalyser = null;
  let outputTimeDomainBuf = null;
  const activeSources = new Set();
  let nextPlayTime = 0;
  let outputLevel = 0;

  function clearInitialTurnGuard() {
    awaitingInitialAudioChunk = false;
    if (initialTurnGuardTimer !== null) {
      clearTimeout(initialTurnGuardTimer);
      initialTurnGuardTimer = null;
    }
  }

  function clearVoiceDismissTimer() {
    if (voiceDismissSafetyTimer !== null) {
      clearTimeout(voiceDismissSafetyTimer);
      voiceDismissSafetyTimer = null;
    }
  }

  function resetVoiceDismissFlags() {
    pendingVoiceDismiss = false;
    voiceDismissTurnCompleted = false;
    voiceDismissAudioReceived = false;
    clearVoiceDismissTimer();
  }

  function flushCurrentTurnTranscripts() {
    const userTxt = curInputTranscript.replace(/\s+/g, ' ').trim();
    const modelTxt = curOutputTranscript.replace(/\s+/g, ' ').trim();
    if (userTxt) {
      historyEntries.push({ role: 'user', text: userTxt });
    }
    if (modelTxt) {
      historyEntries.push({ role: 'assistant', text: modelTxt });
    }
    curInputTranscript = '';
    curOutputTranscript = '';
  }

  function snapshotCompressedContext() {
    flushCurrentTurnTranscripts();
    if (historyEntries.length > 0) {
      compressedSummary = compressConversationHistory(historyEntries, compressedSummary);
      historyEntries = [];
    }
    return compressedSummary;
  }

  function resolveSystemInstructionWithContext() {
    const summary = compressedSummary.trim();
    const raw = (typeof getSystemInstruction === 'function'
      ? getSystemInstruction(summary)
      : ASSISTANT_SYSTEM_INSTRUCTION_PRESET) || ASSISTANT_SYSTEM_INSTRUCTION_PRESET;
    if (!summary) return raw;
    if (raw.includes(summary) || raw.includes('СЖАТЫЙ КОНТЕКСТ ПРЕДЫДУЩЕГО ДИАЛОГА')) {
      return raw;
    }
    return `${raw}\n\n[СЖАТЫЙ КОНТЕКСТ ПРЕДЫДУЩЕГО ДИАЛОГА С ЭТИМ ГОСТЕМ (НЕ ЗДОРОВАЙСЯ ЗАНОВО, ПРОДОЛЖАЙ РАЗГОВОР БЕСШОВНО):\n${summary}]`;
  }

  function setStatus(nextStatus, errText = '') {
    const changed = status !== nextStatus || lastError !== errText;
    status = nextStatus;
    lastError = errText;
    if (changed) {
      onStatusChange?.({
        status,
        error: lastError,
        isConnected: setupCompleted && Boolean(ws && ws.readyState === WebSocket.OPEN),
        isSpeaking: activeSources.size > 0,
        micEnabled: micInputEnabled && micAttached,
      });
    }
  }

  function ensurePlaybackGraph() {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!playbackCtx || playbackCtx.state === 'closed') {
      playbackCtx = new AudioCtx();
      outputGain = playbackCtx.createGain();
      outputGain.gain.value = getMuted?.() ? 0 : 0.96;
      outputAnalyser = playbackCtx.createAnalyser();
      outputAnalyser.fftSize = 256;
      outputTimeDomainBuf = new Uint8Array(outputAnalyser.fftSize);
      outputGain.connect(outputAnalyser);
      outputAnalyser.connect(playbackCtx.destination);
    }
    if (playbackCtx.state === 'suspended') {
      playbackCtx.resume().catch(() => {});
    }
    if (outputGain) {
      outputGain.gain.value = getMuted?.() ? 0 : 0.96;
    }
    return playbackCtx;
  }

  function interruptPlayback() {
    activeSources.forEach((src) => {
      try {
        src.onended = null;
        src.stop();
        src.disconnect();
      } catch {
        // noop
      }
    });
    activeSources.clear();
    nextPlayTime = 0;
    outputLevel = 0;
    if (status === 'speaking' && setupCompleted && ws && ws.readyState === WebSocket.OPEN) {
      setStatus('listening');
    }
  }

  function stopPassiveSpeechRecognition() {
    if (!speechRec) return;
    const rec = speechRec;
    speechRec = null;
    try {
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      rec.stop();
    } catch {
      // noop
    }
  }

  /**
   * Немедленно выключает поток входящего звука от микрофона пользователя
   * (при голосовой команде «уходи / выключись / не говори» или кнопке отлёта).
   */
  function disableMicrophoneInput() {
    micInputEnabled = false;
    if (ws && ws.readyState === WebSocket.OPEN && setupCompleted) {
      try {
        ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
      } catch {
        // noop
      }
    }
    cleanupAudioInput();
  }

  function finalizeVoiceDismiss() {
    if (!pendingVoiceDismiss) return;
    resetVoiceDismissFlags();
    const savedSummary = snapshotCompressedContext();
    sessionToken++;
    sessionOptionalMic = false;
    initialTurnServerCompleted = false;
    closeWebSocket(false);
    cleanupAudioInput();
    interruptPlayback();
    setStatus('idle');
    onVoiceDismiss?.({ compressedSummary: savedSummary });
  }

  function armVoiceDismissAfterShortPhrase() {
    if (pendingVoiceDismiss) return;
    pendingVoiceDismiss = true;
    // Немедленно выключаем входящий поток от микрофона пользователя
    disableMicrophoneInput();
    clearVoiceDismissTimer();
    // Даём короткой прощальной реплике помощника (1–2 с) договорить до конца, но страхуем таймером
    voiceDismissSafetyTimer = setTimeout(() => {
      finalizeVoiceDismiss();
    }, 4500);
    if (voiceDismissTurnCompleted && activeSources.size === 0) {
      finalizeVoiceDismiss();
    }
  }

  function isContextRolloverNeeded() {
    return shouldRolloverLiveContext({
      totalTokens: sessionTotalTokens,
      turnCount: sessionTurnCount,
      audioSeconds: sessionAudioSec,
      goAway: sessionGoAway,
      maxTokens: contextMaxTokens,
      rolloverRatio: contextRolloverRatio,
      maxTurns: contextMaxTurns,
      maxAudioSec: contextMaxAudioSec,
    });
  }

  /**
   * Пересоздаёт сессию Live API при заполнении контекстного окна,
   * сохраняя открытый поток микрофона и передавая сжатый контекст предыдущего диалога.
   */
  function recreateSessionWithCompressedContext(followupPrompt = '') {
    if (rolloverInProgress || pendingVoiceDismiss) return false;
    const apiKey = sanitizeGeminiApiKey(getApiKey?.() || '');
    if (!apiKey) return false;

    rolloverInProgress = true;
    const summary = snapshotCompressedContext();
    sessionTotalTokens = 0;
    sessionTurnCount = 0;
    sessionAudioSec = 0;
    sessionGoAway = false;

    const token = ++sessionToken;
    closeWebSocket(true);

    const nextSystemInstruction = resolveSystemInstructionWithContext();
    pendingSetupPrompt = typeof followupPrompt === 'string' ? followupPrompt.trim() : '';

    connectModelAttempt({
      apiKey,
      systemInstruction: nextSystemInstruction,
      initialPrompt: pendingSetupPrompt,
      modelIndex: activeModelIndex,
      useExtendedSetup: activeExtendedSetup,
      token,
    });
    rolloverInProgress = false;
    onContextRollover?.({ compressedSummary: summary });
    return true;
  }

  function handlePlaybackDrained() {
    outputLevel = 0;
    if (pendingVoiceDismiss && voiceDismissTurnCompleted) {
      finalizeVoiceDismiss();
      return;
    }
    if (setupCompleted && ws && ws.readyState === WebSocket.OPEN) {
      if (isContextRolloverNeeded()) {
        recreateSessionWithCompressedContext();
        return;
      }
      // Если стартовое голосовое приветствие произнесено без микрофона, корректно переходим в ожидание
      if (sessionOptionalMic && initialTurnServerCompleted && !micAttached && !micConnecting) {
        suspend({ preserveHistory: true });
      } else {
        setStatus('listening');
      }
    }
  }

  function enqueuePcmAudioChunk(base64Audio, sampleRate = OUTPUT_DEFAULT_SAMPLE_RATE) {
    const float32 = pcm16Base64ToFloat32(base64Audio);
    if (float32.length === 0) return;
    sessionAudioSec += float32.length / Math.max(8000, sampleRate);
    if (pendingVoiceDismiss) {
      voiceDismissAudioReceived = true;
    }

    const ctx = ensurePlaybackGraph();
    if (!ctx || !outputGain) return;

    const audioBuffer = ctx.createBuffer(1, float32.length, sampleRate);
    audioBuffer.copyToChannel(float32, 0);

    const src = ctx.createBufferSource();
    src.buffer = audioBuffer;
    src.connect(outputGain);

    const now = ctx.currentTime;
    if (nextPlayTime < now + 0.01) {
      nextPlayTime = now + 0.04;
    }
    const startAt = nextPlayTime;
    nextPlayTime += audioBuffer.duration;

    activeSources.add(src);
    if (status !== 'speaking') {
      setStatus('speaking');
    }

    src.onended = () => {
      activeSources.delete(src);
      try {
        src.disconnect();
      } catch {
        // noop
      }
      if (activeSources.size === 0) {
        handlePlaybackDrained();
      }
    };

    try {
      src.start(startAt);
    } catch {
      activeSources.delete(src);
    }
  }

  function sendPcm16Buffer(arrayBuffer) {
    if (
      !micInputEnabled ||
      pendingVoiceDismiss ||
      !ws ||
      ws.readyState !== WebSocket.OPEN ||
      !setupCompleted ||
      awaitingInitialAudioChunk
    ) {
      return;
    }
    const sampleCount = Math.floor(arrayBuffer.byteLength / 2);
    sessionAudioSec += sampleCount / INPUT_TARGET_SAMPLE_RATE;
    const base64 = uint8ToBase64(new Uint8Array(arrayBuffer));
    ws.send(JSON.stringify({
      realtimeInput: {
        audio: {
          mimeType: `audio/pcm;rate=${INPUT_TARGET_SAMPLE_RATE}`,
          data: base64,
        },
      },
    }));
  }

  function sendTextTurn(promptText, { interrupt = true } = {}) {
    const cleanText = typeof promptText === 'string' ? promptText.trim() : '';
    if (!cleanText) return false;
    if (interrupt && activeSources.size > 0) {
      interruptPlayback();
    }
    if (ws && ws.readyState === WebSocket.CONNECTING && !setupCompleted) {
      pendingSetupPrompt = cleanText;
      return true;
    }
    if (!ws || ws.readyState !== WebSocket.OPEN || !setupCompleted) return false;

    flushCurrentTurnTranscripts();
    historyEntries.push({ role: 'user', text: cleanText });
    initialTurnServerCompleted = false;

    const turnMsg = buildGeminiLiveClientTurnMessage(cleanText);
    if (!turnMsg) return false;
    ws.send(JSON.stringify(turnMsg));
    return true;
  }

  /**
   * Тихо передаёт обновление лога действий пользователя в открытую Live-сессию
   * (turnComplete: false — модель НЕ начинает говорить сама, а просто обновляет контекст).
   */
  function sendSilentContextUpdate(contextText) {
    const cleanText = typeof contextText === 'string' ? contextText.trim() : '';
    if (!cleanText) return false;
    if (!ws || ws.readyState !== WebSocket.OPEN || !setupCompleted) return false;
    const msg = buildGeminiLiveClientTurnMessage(cleanText, { turnComplete: false });
    if (!msg) return false;
    try {
      ws.send(JSON.stringify(msg));
      return true;
    } catch {
      return false;
    }
  }

  function startPassiveSpeechRecognition(micToken) {
    if (typeof window === 'undefined') return;
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec || speechRec) return;
    try {
      const rec = new SpeechRec();
      rec.lang = 'ru-RU';
      rec.continuous = true;
      rec.interimResults = true;
      rec.onresult = (ev) => {
        if (speechRec !== rec || micToken !== micGenToken || !micInputEnabled || pendingVoiceDismiss) return;
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const res = ev.results[i];
          const txt = res?.[0]?.transcript || '';
          if (txt && isAssistantDismissVoiceCommand(txt)) {
            if (!curInputTranscript) curInputTranscript = txt;
            armVoiceDismissAfterShortPhrase();
            return;
          }
          if (res?.isFinal && txt && !curInputTranscript) {
            historyEntries.push({ role: 'user', text: txt });
          }
        }
      };
      rec.onerror = () => {};
      rec.onend = () => {
        if (speechRec === rec && micToken === micGenToken && micAttached && micInputEnabled && !pendingVoiceDismiss) {
          try {
            rec.start();
          } catch {
            speechRec = null;
          }
        }
      };
      rec.start();
      speechRec = rec;
    } catch {
      speechRec = null;
    }
  }

  async function initMicrophoneCapture(stream, micToken) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) throw new Error('Web Audio API недоступен в этом браузере');

    captureCtx = new AudioCtx();
    if (captureCtx.state === 'suspended') {
      await captureCtx.resume().catch(() => {});
    }
    if (micToken !== micGenToken) return;

    captureSource = captureCtx.createMediaStreamSource(stream);
    silentZeroGain = captureCtx.createGain();
    silentZeroGain.gain.value = 0;
    silentZeroGain.connect(captureCtx.destination);

    let workletReady = false;
    if (captureCtx.audioWorklet && typeof AudioWorkletNode === 'function') {
      try {
        workletBlobUrl = URL.createObjectURL(
          new Blob([CAPTURE_WORKLET_CODE], { type: 'application/javascript' })
        );
        await captureCtx.audioWorklet.addModule(workletBlobUrl);
        if (micToken !== micGenToken) return;
        captureNode = new AudioWorkletNode(captureCtx, 'gemini-pcm-capture-processor');
        captureNode.port.onmessage = (ev) => {
          if (micToken !== micGenToken || !micInputEnabled) return;
          const { pcm, rms } = ev.data || {};
          if (typeof rms === 'number') {
            inputLevel = Math.min(1, rms * 5.4);
          }
          if (pcm) {
            sendPcm16Buffer(pcm);
          }
        };
        captureSource.connect(captureNode);
        captureNode.connect(silentZeroGain);
        workletReady = true;
      } catch {
        workletReady = false;
      }
    }

    // Резервный контур захвата для сред без поддержки Blob AudioWorklet
    if (!workletReady && micToken === micGenToken && captureCtx) {
      const ratio = captureCtx.sampleRate / INPUT_TARGET_SAMPLE_RATE;
      scriptProcessorNode = captureCtx.createScriptProcessor(4096, 1, 1);
      let readPos = 0;
      scriptProcessorNode.onaudioprocess = (ev) => {
        if (micToken !== micGenToken || !micInputEnabled) return;
        const ch = ev.inputBuffer.getChannelData(0);
        const inLen = ch.length;
        const estLen = Math.ceil((inLen - readPos) / ratio);
        if (estLen <= 0) return;
        const out = new Int16Array(estLen);
        let outIdx = 0;
        let sumSq = 0;
        let pos = readPos;
        while (pos < inLen && outIdx < estLen) {
          const i0 = Math.floor(pos);
          const i1 = Math.min(inLen - 1, i0 + 1);
          const frac = pos - i0;
          const s = Math.max(-1, Math.min(1, ch[i0] + (ch[i1] - ch[i0]) * frac));
          sumSq += s * s;
          out[outIdx++] = s < 0 ? s * 0x8000 : s * 0x7fff;
          pos += ratio;
        }
        readPos = pos - inLen;
        if (outIdx > 0) {
          const rms = Math.sqrt(sumSq / outIdx);
          inputLevel = Math.min(1, rms * 5.4);
          const view = outIdx === out.length ? out : out.subarray(0, outIdx);
          sendPcm16Buffer(view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength));
        }
      };
      captureSource.connect(scriptProcessorNode);
      scriptProcessorNode.connect(silentZeroGain);
    }

    startPassiveSpeechRecognition(micToken);
  }

  function cleanupAudioInput() {
    micGenToken++;
    stopPassiveSpeechRecognition();
    inputLevel = 0;
    micAttached = false;
    micConnecting = false;
    if (captureNode) {
      try {
        captureNode.port.onmessage = null;
        captureNode.disconnect();
      } catch {
        // noop
      }
      captureNode = null;
    }
    if (scriptProcessorNode) {
      try {
        scriptProcessorNode.onaudioprocess = null;
        scriptProcessorNode.disconnect();
      } catch {
        // noop
      }
      scriptProcessorNode = null;
    }
    if (captureSource) {
      try {
        captureSource.disconnect();
      } catch {
        // noop
      }
      captureSource = null;
    }
    if (silentZeroGain) {
      try {
        silentZeroGain.disconnect();
      } catch {
        // noop
      }
      silentZeroGain = null;
    }
    if (workletBlobUrl) {
      URL.revokeObjectURL(workletBlobUrl);
      workletBlobUrl = null;
    }
    if (captureCtx) {
      try {
        captureCtx.close().catch(() => {});
      } catch {
        // noop
      }
      captureCtx = null;
    }
    if (mediaStream) {
      try {
        mediaStream.getTracks().forEach((tr) => tr.stop());
      } catch {
        // noop
      }
      mediaStream = null;
    }
  }

  function closeWebSocket(sendStreamEnd = false) {
    setupCompleted = false;
    clearInitialTurnGuard();
    if (!ws) return;
    const sock = ws;
    ws = null;
    try {
      sock.onopen = null;
      sock.onmessage = null;
      sock.onerror = null;
      sock.onclose = null;
      if (sendStreamEnd && sock.readyState === WebSocket.OPEN) {
        sock.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
      }
      if (sock.readyState === WebSocket.OPEN || sock.readyState === WebSocket.CONNECTING) {
        sock.close(1000, 'client_stop');
      }
    } catch {
      // noop
    }
  }

  function connectModelAttempt({
    apiKey,
    systemInstruction,
    initialPrompt = '',
    modelIndex,
    useExtendedSetup = true,
    token,
  }) {
    const modelList = Array.isArray(models) && models.length > 0 ? models : GEMINI_LIVE_FALLBACK_MODELS;
    const clampedIdx = Math.min(modelIndex, modelList.length - 1);
    const chosenModel = modelList[clampedIdx];
    const wsUrl = buildGeminiLiveWsUrl(apiKey);

    activeModelIndex = clampedIdx;
    activeExtendedSetup = Boolean(useExtendedSetup);
    pendingSetupPrompt = initialPrompt;
    setupCompleted = false;
    initialTurnServerCompleted = false;
    clearInitialTurnGuard();
    const sock = new WebSocket(wsUrl);
    ws = sock;

    sock.onopen = () => {
      if (token !== sessionToken || ws !== sock) return;
      const setupMsg = buildGeminiLiveSetupMessage({
        model: chosenModel,
        systemInstruction,
        voiceName,
        enableAudioTranscription: Boolean(useExtendedSetup),
        enableDismissTool: Boolean(useExtendedSetup),
      });
      sock.send(JSON.stringify(setupMsg));
    };

    sock.onmessage = async (event) => {
      if (token !== sessionToken || ws !== sock) return;
      let rawText = '';
      try {
        if (typeof event.data === 'string') {
          rawText = event.data;
        } else if (typeof Blob !== 'undefined' && event.data instanceof Blob) {
          rawText = await event.data.text();
        } else if (event.data instanceof ArrayBuffer) {
          rawText = new TextDecoder().decode(event.data);
        }
        if (token !== sessionToken || ws !== sock || !rawText) return;
        const parsedJson = JSON.parse(rawText);
        const msg = parseGeminiLiveServerMessage(parsedJson);

        if (msg.errorMessage) {
          stop({ preserveError: msg.errorMessage, preserveHistory: true });
          onError?.({ code: 'api_error', message: msg.errorMessage });
          return;
        }

        if (msg.totalTokens > 0) {
          sessionTotalTokens = Math.max(sessionTotalTokens, msg.totalTokens);
        }
        if (msg.goAway) {
          sessionGoAway = true;
        }

        if (msg.setupComplete && !setupCompleted) {
          setupCompleted = true;
          onSetupComplete?.();

          const promptToFire = pendingSetupPrompt;
          pendingSetupPrompt = '';
          const phantomTurn = buildGeminiLiveClientTurnMessage(promptToFire);
          if (phantomTurn && sock.readyState === WebSocket.OPEN) {
            historyEntries.push({ role: 'user', text: promptToFire });
            awaitingInitialAudioChunk = true;
            initialTurnGuardTimer = setTimeout(() => {
              awaitingInitialAudioChunk = false;
              initialTurnGuardTimer = null;
            }, 1800);
            sock.send(JSON.stringify(phantomTurn));
          }

          setStatus(activeSources.size > 0 ? 'speaking' : 'listening');
        }

        if (msg.inputTranscript) {
          curInputTranscript += ` ${msg.inputTranscript}`;
          if (!pendingVoiceDismiss && isAssistantDismissVoiceCommand(curInputTranscript)) {
            armVoiceDismissAfterShortPhrase();
          }
        }

        if (msg.outputTranscript) {
          curOutputTranscript += ` ${msg.outputTranscript}`;
        } else if (msg.modelText) {
          curOutputTranscript += ` ${msg.modelText}`;
        }

        if (msg.toolCalls.length > 0) {
          for (let i = 0; i < msg.toolCalls.length; i++) {
            const tc = msg.toolCalls[i];
            if (tc.name === ASSISTANT_DISMISS_TOOL_NAME) {
              voiceDismissTurnCompleted = true;
              armVoiceDismissAfterShortPhrase();
              if (!voiceDismissAudioReceived && activeSources.size === 0) {
                finalizeVoiceDismiss();
                return;
              }
            }
          }
        }

        if (msg.interrupted) {
          clearInitialTurnGuard();
          flushCurrentTurnTranscripts();
          if (!pendingVoiceDismiss) {
            interruptPlayback();
          }
        }

        if (msg.audioChunks.length > 0) {
          clearInitialTurnGuard();
          for (let i = 0; i < msg.audioChunks.length; i++) {
            const chunk = msg.audioChunks[i];
            enqueuePcmAudioChunk(chunk.base64, chunk.sampleRate);
          }
        }

        if (msg.turnComplete) {
          clearInitialTurnGuard();
          initialTurnServerCompleted = true;
          sessionTurnCount++;
          flushCurrentTurnTranscripts();

          if (pendingVoiceDismiss) {
            voiceDismissTurnCompleted = true;
            if (activeSources.size === 0) {
              finalizeVoiceDismiss();
              return;
            }
          } else if (activeSources.size === 0) {
            if (isContextRolloverNeeded()) {
              recreateSessionWithCompressedContext();
              return;
            }
            if (sessionOptionalMic && !micAttached && !micConnecting) {
              suspend({ preserveHistory: true });
            }
          }
        } else if (msg.goAway && activeSources.size === 0 && !pendingVoiceDismiss) {
          recreateSessionWithCompressedContext();
        }
      } catch (err) {
        console.warn('SECUDEX Live API message parse warning:', err);
      }
    };

    sock.onerror = () => {
      // Детальная причина обрабатывается в onclose (в том числе fallback модели)
    };

    sock.onclose = (ev) => {
      if (token !== sessionToken || ws !== sock) return;
      ws = null;
      clearInitialTurnGuard();
      const code = ev?.code || 0;
      const reason = String(ev?.reason || '').trim();

      if (isAuthCloseReason(code, reason)) {
        const msg = 'Неверный API-ключ Google AI Studio';
        cleanupAudioInput();
        interruptPlayback();
        setStatus('error', msg);
        onError?.({ code: 'invalid_key', message: msg });
        return;
      }

      // Если расширенный setup (транскрипции/tools) не принят конкретной preview-моделью,
      // сначала пробуем ту же модель с базовым setup, затем следующую модель
      if (!setupCompleted) {
        if (useExtendedSetup) {
          connectModelAttempt({
            apiKey,
            systemInstruction,
            initialPrompt: pendingSetupPrompt || initialPrompt,
            modelIndex: clampedIdx,
            useExtendedSetup: false,
            token,
          });
          return;
        }
        if (clampedIdx + 1 < modelList.length) {
          connectModelAttempt({
            apiKey,
            systemInstruction,
            initialPrompt: pendingSetupPrompt || initialPrompt,
            modelIndex: clampedIdx + 1,
            useExtendedSetup: true,
            token,
          });
          return;
        }
      }

      // Если сервер сам закрыл активную долгую сессию по лимиту контекста/времени — пересоздаём со сжатым контекстом
      if (setupCompleted && !pendingVoiceDismiss && code !== 1000 && (sessionTurnCount >= 2 || sessionGoAway)) {
        if (recreateSessionWithCompressedContext()) {
          return;
        }
      }

      snapshotCompressedContext();
      cleanupAudioInput();
      interruptPlayback();
      if (code === 1000) {
        setStatus('idle');
      } else {
        const msg = reason
          ? `Соединение Live API закрыто: ${reason}`
          : 'Не удалось подключиться к Google AI Studio Live API';
        setStatus('error', msg);
        onError?.({ code: 'connection_closed', message: msg });
      }
    };
  }

  async function attachMicrophoneInParallel(micToken, optionalMic) {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      if (!optionalMic && micToken === micGenToken) {
        const msg = 'Доступ к микрофону не поддерживается браузером';
        stop({ preserveError: msg, preserveHistory: true });
        onError?.({ code: 'no_mic_support', message: msg });
      }
      return false;
    }

    micConnecting = true;
    let stream = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
    } catch {
      micConnecting = false;
      if (micToken !== micGenToken) return false;
      if (!optionalMic) {
        const msg = 'Нет доступа к микрофону — разрешите запись в браузере';
        stop({ preserveError: msg, preserveHistory: true });
        onError?.({ code: 'mic_denied', message: msg });
      } else if (initialTurnServerCompleted && activeSources.size === 0) {
        suspend({ preserveHistory: true });
      }
      return false;
    }

    if (micToken !== micGenToken || !micInputEnabled) {
      micConnecting = false;
      stream.getTracks().forEach((tr) => tr.stop());
      return false;
    }
    mediaStream = stream;

    try {
      await initMicrophoneCapture(stream, micToken);
      if (micToken !== micGenToken) return false;
      micAttached = true;
      micConnecting = false;
      return true;
    } catch (err) {
      micConnecting = false;
      if (micToken !== micGenToken) return false;
      cleanupAudioInput();
      if (!optionalMic) {
        const msg = err?.message || 'Ошибка инициализации аудиопотока';
        stop({ preserveError: msg, preserveHistory: true });
        onError?.({ code: 'audio_init_failed', message: msg });
      } else if (initialTurnServerCompleted && activeSources.size === 0) {
        suspend({ preserveHistory: true });
      }
      return false;
    }
  }

  async function start({ initialPrompt = '', optionalMic = false, preserveHistory = true } = {}) {
    const apiKey = sanitizeGeminiApiKey(getApiKey?.() || '');
    if (!apiKey) {
      const msg = 'Вставьте API-ключ Google AI Studio (кнопка 🔑)';
      setStatus('error', msg);
      onError?.({ code: 'missing_key', message: msg });
      return false;
    }

    if (!optionalMic && (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia)) {
      const msg = 'Доступ к микрофону не поддерживается браузером';
      setStatus('error', msg);
      onError?.({ code: 'no_mic_support', message: msg });
      return false;
    }

    stop({ preserveHistory });
    const token = ++sessionToken;
    const micToken = ++micGenToken;
    sessionOptionalMic = Boolean(optionalMic);
    micInputEnabled = true;
    sessionTotalTokens = 0;
    sessionTurnCount = 0;
    sessionAudioSec = 0;
    sessionGoAway = false;
    setStatus('connecting');

    // Разблокируем аудиовыход сразу
    ensurePlaybackGraph();

    const systemInstruction = resolveSystemInstructionWithContext();

    // Открываем WebSocket Live API немедленно, не блокируя приветствие ожиданием диалога микрофона
    connectModelAttempt({
      apiKey,
      systemInstruction,
      initialPrompt,
      modelIndex: 0,
      useExtendedSetup: true,
      token,
    });

    // Параллельно подключаем захват микрофона для двустороннего живого общения
    const micPromise = attachMicrophoneInParallel(micToken, Boolean(optionalMic));
    if (!optionalMic) {
      return micPromise;
    }
    return true;
  }

  function suspend({ preserveHistory = true } = {}) {
    stop({ preserveHistory });
  }

  function stop({ preserveError = '', preserveHistory = false } = {}) {
    resetVoiceDismissFlags();
    if (preserveHistory) {
      snapshotCompressedContext();
    } else {
      compressedSummary = '';
      historyEntries = [];
      curInputTranscript = '';
      curOutputTranscript = '';
    }
    sessionToken++;
    sessionOptionalMic = false;
    initialTurnServerCompleted = false;
    closeWebSocket(true);
    cleanupAudioInput();
    interruptPlayback();
    if (preserveError) {
      setStatus('error', preserveError);
    } else {
      setStatus('idle');
    }
  }

  function resetHistory() {
    compressedSummary = '';
    historyEntries = [];
    curInputTranscript = '';
    curOutputTranscript = '';
  }

  function unlockAudio() {
    ensurePlaybackGraph();
  }

  function setMuted(muted) {
    if (outputGain && playbackCtx) {
      outputGain.gain.value = muted ? 0 : 0.96;
    }
  }

  function sampleLevels() {
    if (activeSources.size > 0 && outputAnalyser && outputTimeDomainBuf) {
      outputAnalyser.getByteTimeDomainData(outputTimeDomainBuf);
      let sumSq = 0;
      for (let i = 0; i < outputTimeDomainBuf.length; i++) {
        const v = (outputTimeDomainBuf[i] - 128) / 128;
        sumSq += v * v;
      }
      const rms = Math.sqrt(sumSq / outputTimeDomainBuf.length);
      outputLevel += (Math.min(1, rms * 4.8) - outputLevel) * 0.38;
    } else {
      outputLevel *= 0.82;
    }
    if ((status !== 'listening' && status !== 'speaking') || !micInputEnabled) {
      inputLevel *= 0.82;
    }
    return {
      inputLevel,
      outputLevel,
    };
  }

  return {
    start,
    stop,
    suspend,
    resetHistory,
    disableMicrophoneInput,
    recreateSessionWithCompressedContext,
    unlockAudio,
    sendTextTurn,
    sendSilentContextUpdate,
    interruptPlayback,
    setMuted,
    sampleLevels,
    getCompressedSummary: () => snapshotCompressedContext(),
    hasConversationHistory: () => Boolean(compressedSummary.trim() || historyEntries.length > 0),
    getStatus: () => status,
    getLastError: () => lastError,
    isMicEnabled: () => micInputEnabled && micAttached,
    isActive: () => status === 'connecting' || status === 'listening' || status === 'speaking',
    isSpeaking: () => activeSources.size > 0 || status === 'speaking',
    isListening: () => (status === 'connecting' || status === 'listening' || status === 'speaking') && micInputEnabled,
  };
}
