import { AUDIO_TRACKS, STAGES, STAGE_DURATIONS } from '../config/stages.js';
import { LOGO_PRELUDE_AUDIO_URL, ASSISTANT_GREET_AUDIO_URL, ASSISTANT_GREET_TEXT } from '../config/constants.js';

export function createVoicePlayer(state, sfx) {
  const logoPreludePlayer = new Audio();
  logoPreludePlayer.preload = 'auto';
  logoPreludePlayer.src = LOGO_PRELUDE_AUDIO_URL;
  logoPreludePlayer.volume = 0.92;
  try {
    logoPreludePlayer.load();
  } catch {
    // Игнорируем в средах без медиа-кодеков
  }

  // Отдельный плеер под MP3-приветствие ИИ-помощника («Обратитесь ко мне»).
  // preload = 'none' исключает 404-запрос при старте сцены, пока файл /assistant_greet.mp3 ещё не положен.
  const assistantGreetPlayer = new Audio();
  assistantGreetPlayer.preload = 'none';
  assistantGreetPlayer.volume = 0.95;

  const audioState = {
    muted: false,
    activeKey: 'intro',
    player: new Audio(),
    logoPreludePlayer,
    assistantGreetPlayer,
    urls: {
      intro: AUDIO_TRACKS.intro.url,
      scan: AUDIO_TRACKS.scan.url,
      transfer: AUDIO_TRACKS.transfer.url,
      finale: AUDIO_TRACKS.finale.url,
      assistant_greet: AUDIO_TRACKS.assistant_greet?.url || ASSISTANT_GREET_AUDIO_URL,
    },
  };
  audioState.player.preload = 'auto';

  let assistantSpeaking = false;
  let assistantRunToken = 0;
  let assistantFallbackTimer = null;
  let assistantOnEnd = null;

  function stopAssistantGreeting() {
    assistantRunToken++;
    if (assistantFallbackTimer) {
      window.clearTimeout(assistantFallbackTimer);
      assistantFallbackTimer = null;
    }
    try {
      assistantGreetPlayer.onended = null;
      assistantGreetPlayer.onerror = null;
      assistantGreetPlayer.pause();
      assistantGreetPlayer.currentTime = 0;
    } catch {
      // noop
    }
    try {
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // noop
    }
    const wasSpeaking = assistantSpeaking;
    const cb = assistantOnEnd;
    assistantSpeaking = false;
    assistantOnEnd = null;
    if (wasSpeaking && cb) cb();
  }

  /**
   * Воспроизводит приветствие ИИ-помощника («Обратитесь ко мне»):
   * 1) Пробует проиграть MP3 из слота audioState.urls.assistant_greet (по умолчанию /assistant_greet.mp3).
   * 2) Если MP3-файл ещё не загружен/отсутствует, мягко переключается на Web Speech API («Обратитесь ко мне»)
   *    + фирменный сигнал sfx, сохраняя синхронизацию объёмного микшера звуковых волн.
   */
  function playAssistantGreeting({ onStart = null, onEnd = null } = {}) {
    stopAssistantGreeting();
    const token = ++assistantRunToken;
    assistantSpeaking = true;
    assistantOnEnd = onEnd;
    onStart?.();

    const finish = () => {
      if (token !== assistantRunToken) return;
      if (assistantFallbackTimer) {
        window.clearTimeout(assistantFallbackTimer);
        assistantFallbackTimer = null;
      }
      assistantSpeaking = false;
      const cb = assistantOnEnd;
      assistantOnEnd = null;
      cb?.();
    };

    if (audioState.muted) {
      assistantFallbackTimer = window.setTimeout(finish, 2200);
      return;
    }

    const runSpeechFallback = () => {
      if (token !== assistantRunToken) return;
      sfx?.playDataTransferSound?.(false);
      let usedSpeech = false;
      try {
        if (typeof window !== 'undefined' && 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function') {
          const utter = new window.SpeechSynthesisUtterance(ASSISTANT_GREET_TEXT);
          utter.lang = 'ru-RU';
          utter.rate = 0.96;
          utter.pitch = 1.04;
          utter.onend = () => finish();
          utter.onerror = () => finish();
          window.speechSynthesis.cancel();
          window.speechSynthesis.speak(utter);
          usedSpeech = true;
        }
      } catch {
        usedSpeech = false;
      }
      // Страховочный таймер: микшер гарантированно завершит фазу речи даже без системных голосов TTS
      assistantFallbackTimer = window.setTimeout(finish, usedSpeech ? 4200 : 2400);
    };

    const src = audioState.urls.assistant_greet || ASSISTANT_GREET_AUDIO_URL;
    if (!src) {
      runSpeechFallback();
      return;
    }

    try {
      assistantGreetPlayer.onended = () => finish();
      assistantGreetPlayer.onerror = () => {
        assistantGreetPlayer.onended = null;
        assistantGreetPlayer.onerror = null;
        runSpeechFallback();
      };
      if (assistantGreetPlayer.getAttribute('data-loaded-src') !== src) {
        assistantGreetPlayer.src = src;
        assistantGreetPlayer.setAttribute('data-loaded-src', src);
      }
      assistantGreetPlayer.currentTime = 0;
      const playPromise = assistantGreetPlayer.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          assistantGreetPlayer.onended = null;
          assistantGreetPlayer.onerror = null;
          runSpeechFallback();
        });
      }
    } catch {
      runSpeechFallback();
    }
  }

  let pendingIntroTrackRetry = false;
  let pendingLogoPreludeRetry = false;

  function playLogoPreludeAudio() {
    pendingLogoPreludeRetry = false;
    if (audioState.muted) return;
    try {
      logoPreludePlayer.currentTime = 0;
      const p = logoPreludePlayer.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          pendingLogoPreludeRetry = true;
        });
      }
    } catch {
      pendingLogoPreludeRetry = true;
    }
  }

  function stopLogoPreludeAudio() {
    pendingLogoPreludeRetry = false;
    try {
      logoPreludePlayer.pause();
      logoPreludePlayer.currentTime = 0;
    } catch {
      // noop
    }
  }

  function playVoiceTrack(trackKey) {
    audioState.activeKey = trackKey;
    document.body.setAttribute('data-audio-track', trackKey);
    const meta = AUDIO_TRACKS[trackKey] || AUDIO_TRACKS.intro;
    const labelEl = document.getElementById('audio-active-label');
    if (labelEl) labelEl.textContent = `Активная дорожка: ${meta.label}`;
    document.querySelectorAll('.audio-slot').forEach(el => {
      el.classList.toggle('playing', el.getAttribute('data-track-slot') === trackKey);
    });

    audioState.player.pause();
    audioState.player.currentTime = 0;

    const src = audioState.urls[trackKey];
    if (src && !audioState.muted) {
      audioState.player.src = src;
      audioState.player.play().catch(() => {
        if (trackKey === 'intro') pendingIntroTrackRetry = true;
      });
    }
  }

  let logoAudioUnlocked = false;
  function retryPendingIntroAudio() {
    sfx?.unlockAudio?.();
    if (audioState.muted) return;
    if (pendingLogoPreludeRetry && (state.stage === STAGES.LOGO_PRELUDE || (state.stage === STAGES.INTRO && state.stageTimer < 1.2))) {
      pendingLogoPreludeRetry = false;
      logoAudioUnlocked = true;
      if (logoPreludePlayer.paused) {
        logoPreludePlayer.play().catch(() => {});
      }
    } else if (!logoAudioUnlocked && state.stage === STAGES.LOGO_PRELUDE && logoPreludePlayer.paused) {
      // Разблокировка медиа-элемента жестом на iOS/Safari до наступления тайминга финальных 3 секунд
      logoAudioUnlocked = true;
      const prevVol = logoPreludePlayer.volume;
      logoPreludePlayer.volume = 0;
      const p = logoPreludePlayer.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          if (state.stage === STAGES.LOGO_PRELUDE && state.stageTimer < STAGE_DURATIONS.logo_prelude - 3.05) {
            logoPreludePlayer.pause();
            logoPreludePlayer.currentTime = 0;
          }
          logoPreludePlayer.volume = prevVol;
        }).catch(() => {
          logoPreludePlayer.volume = prevVol;
        });
      } else {
        logoPreludePlayer.volume = prevVol;
      }
    }
    if (!pendingIntroTrackRetry) return;
    pendingIntroTrackRetry = false;
    if ((state.stage === STAGES.INTRO || state.stage === STAGES.LOGO_PRELUDE) && audioState.urls.intro && audioState.player.paused) {
      audioState.player.play().catch(() => {});
    }
  }
  window.addEventListener('pointerdown', retryPendingIntroAudio, { passive: true });
  window.addEventListener('keydown', retryPendingIntroAudio, { passive: true });

  document.querySelectorAll('[data-track-upload]').forEach(input => {
    input.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      const key = e.target.getAttribute('data-track-upload');
      if (!file || !key) return;
      if (audioState.urls[key]?.startsWith('blob:')) URL.revokeObjectURL(audioState.urls[key]);
      audioState.urls[key] = URL.createObjectURL(file);
      const nameEl = document.getElementById(`track-name-${key}`);
      if (nameEl) nameEl.textContent = file.name;
      if (key === 'assistant_greet') {
        assistantGreetPlayer.removeAttribute('data-loaded-src');
      } else if (audioState.activeKey === key) {
        playVoiceTrack(key);
      }
    });
  });

  function toggleMute() {
    audioState.muted = !audioState.muted;
    if (audioState.muted) {
      audioState.player.pause();
      logoPreludePlayer.pause();
      stopAssistantGreeting();
    }
    return audioState.muted;
  }

  return {
    audioState,
    playVoiceTrack,
    playLogoPreludeAudio,
    stopLogoPreludeAudio,
    playAssistantGreeting,
    stopAssistantGreeting,
    isAssistantSpeaking: () => assistantSpeaking,
    toggleMute,
  };
}
