import {
  GEMINI_API_KEY_STORAGE_KEY,
  sanitizeGeminiApiKey,
} from '../config/assistantPreset.js';

function maskApiKey(key) {
  if (!key) return '';
  if (key.length <= 8) return '••••••••';
  return `${key.slice(0, 4)}…${key.slice(-4)}`;
}

/**
 * Контроллер компактной кнопки 🔑 в левом верхнем углу экрана
 * для вставки и локального сохранения API-ключа Google AI Studio.
 */
export function createApiKeyController({ onKeySaved = null } = {}) {
  const widgetEl = document.getElementById('api-key-widget');
  const btnEl = document.getElementById('api-key-btn');
  const closeBtnEl = document.getElementById('api-key-close-btn');
  const inputEl = document.getElementById('api-key-input');
  const visBtnEl = document.getElementById('api-key-vis-btn');
  const pasteBtnEl = document.getElementById('api-key-paste-btn');
  const clearBtnEl = document.getElementById('api-key-clear-btn');
  const saveBtnEl = document.getElementById('api-key-save-btn');
  const statusEl = document.getElementById('api-key-status');

  let storedKey = '';
  try {
    storedKey = sanitizeGeminiApiKey(window.localStorage.getItem(GEMINI_API_KEY_STORAGE_KEY) || '');
  } catch {
    storedKey = '';
  }

  let isOpen = false;
  let onKeySavedOnceCb = null;

  function updateStatusView(customMessage = '', tone = '') {
    const hasKey = Boolean(storedKey);
    widgetEl?.classList.toggle('has-key', hasKey);
    if (tone !== 'err') {
      widgetEl?.classList.remove('has-error');
    } else {
      widgetEl?.classList.add('has-error');
    }

    if (btnEl) {
      btnEl.title = hasKey
        ? `API-ключ Google AI Studio сохранён (${maskApiKey(storedKey)})`
        : 'Вставить API-ключ Google AI Studio';
    }

    if (!statusEl) return;
    statusEl.classList.remove('ok', 'err');
    if (tone === 'ok') statusEl.classList.add('ok');
    else if (tone === 'err') statusEl.classList.add('err');

    if (customMessage) {
      statusEl.textContent = customMessage;
    } else if (hasKey) {
      statusEl.classList.add('ok');
      statusEl.textContent = `Ключ активен (${maskApiKey(storedKey)})`;
    } else {
      statusEl.textContent = 'Ключ не задан • вставьте ключ AI Studio';
    }
  }

  function setOpen(nextOpen, focusInput = false) {
    isOpen = Boolean(nextOpen);
    widgetEl?.classList.toggle('open', isOpen);
    btnEl?.setAttribute('aria-expanded', String(isOpen));
    if (isOpen && inputEl) {
      inputEl.value = storedKey;
      if (focusInput) {
        window.setTimeout(() => {
          inputEl.focus();
          inputEl.select();
        }, 20);
      }
    }
    if (!isOpen) {
      onKeySavedOnceCb = null;
    }
  }

  function saveCurrentInput() {
    const cleaned = sanitizeGeminiApiKey(inputEl?.value || '');
    if (!cleaned) {
      updateStatusView('Поле пустое — вставьте API-ключ AI Studio', 'err');
      inputEl?.focus();
      return false;
    }
    storedKey = cleaned;
    try {
      window.localStorage.setItem(GEMINI_API_KEY_STORAGE_KEY, storedKey);
    } catch {
      // Игнорируем ограничения приватного режима: ключ остаётся в памяти сессии
    }
    if (inputEl) inputEl.value = storedKey;
    updateStatusView(`Ключ сохранён (${maskApiKey(storedKey)})`, 'ok');

    const pendingCb = onKeySavedOnceCb;
    onKeySavedOnceCb = null;
    setOpen(false);
    onKeySaved?.(storedKey);
    pendingCb?.(storedKey);
    return true;
  }

  function clearKey() {
    storedKey = '';
    try {
      window.localStorage.removeItem(GEMINI_API_KEY_STORAGE_KEY);
    } catch {
      // noop
    }
    if (inputEl) {
      inputEl.value = '';
      inputEl.focus();
    }
    updateStatusView('API-ключ удалён', '');
    onKeySaved?.('');
  }

  btnEl?.addEventListener('click', (ev) => {
    ev.stopPropagation();
    setOpen(!isOpen, !isOpen);
  });

  closeBtnEl?.addEventListener('click', (ev) => {
    ev.stopPropagation();
    setOpen(false);
  });

  visBtnEl?.addEventListener('click', (ev) => {
    ev.stopPropagation();
    if (!inputEl) return;
    inputEl.type = inputEl.type === 'password' ? 'text' : 'password';
    inputEl.focus();
  });

  pasteBtnEl?.addEventListener('click', async (ev) => {
    ev.stopPropagation();
    if (!inputEl) return;
    if (navigator.clipboard?.readText) {
      try {
        const clip = sanitizeGeminiApiKey(await navigator.clipboard.readText());
        if (clip) {
          inputEl.value = clip;
          saveCurrentInput();
          return;
        }
      } catch {
        // Браузер запросил ручную вставку Ctrl+V
      }
    }
    inputEl.focus();
    updateStatusView('Нажмите Ctrl+V (или долгий тап) в поле ввода', '');
  });

  clearBtnEl?.addEventListener('click', (ev) => {
    ev.stopPropagation();
    clearKey();
  });

  saveBtnEl?.addEventListener('click', (ev) => {
    ev.stopPropagation();
    saveCurrentInput();
  });

  inputEl?.addEventListener('keydown', (ev) => {
    ev.stopPropagation();
    if (ev.key === 'Enter') {
      ev.preventDefault();
      saveCurrentInput();
    } else if (ev.key === 'Escape') {
      ev.preventDefault();
      setOpen(false);
    }
  });

  // Закрытие окна по клику вне виджета
  window.addEventListener('pointerdown', (ev) => {
    if (!isOpen || !widgetEl) return;
    if (!widgetEl.contains(ev.target)) {
      setOpen(false);
    }
  }, { passive: true });

  updateStatusView();

  return {
    getApiKey: () => storedKey,
    hasApiKey: () => Boolean(storedKey),
    openPrompt(reasonText = '', onSavedOnce = null) {
      onKeySavedOnceCb = typeof onSavedOnce === 'function' ? onSavedOnce : null;
      if (reasonText) {
        updateStatusView(reasonText, 'err');
      }
      setOpen(true, true);
    },
    setLiveStatus({ status, error } = {}) {
      const active = status === 'connecting' || status === 'listening' || status === 'speaking';
      widgetEl?.classList.toggle('live-active', active);
      if (status === 'error' && error) {
        updateStatusView(error, 'err');
      } else if (active) {
        const label = status === 'connecting'
          ? 'Подключение к Gemini Live API...'
          : (status === 'speaking' ? 'Gemini Live отвечает голосом' : 'Gemini Live слушает микрофон');
        updateStatusView(label, 'ok');
      } else {
        updateStatusView();
      }
    },
  };
}
