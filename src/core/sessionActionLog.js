// Кольцевой журнал действий пользователя в текущей сессии презентации SECUDEX.
// Чистый ES-модуль без Three.js и DOM — используется в браузере и unit-тестах.

export const DEFAULT_SESSION_LOG_MAX_ENTRIES = 24;

export function formatSessionActionEntry(entry) {
  if (!entry || typeof entry !== 'object') return '';
  const sec = Number.isFinite(entry.elapsedSec) ? Math.max(0, Math.round(entry.elapsedSec)) : 0;
  const mm = String(Math.floor(sec / 60)).padStart(2, '0');
  const ss = String(sec % 60).padStart(2, '0');
  const label = typeof entry.label === 'string' ? entry.label.trim() : '';
  const action = typeof entry.action === 'string' ? entry.action.trim() : '';
  const details = typeof entry.details === 'string' ? entry.details.trim() : '';
  const head = label || action;
  if (!head) return '';
  return details ? `[+${mm}:${ss}] ${head} (${details})` : `[+${mm}:${ss}] ${head}`;
}

export function formatSessionActionLog(entries = [], maxItems = 12, maxChars = 1400) {
  if (!Array.isArray(entries) || entries.length === 0) return '';
  const limit = Math.max(1, Math.min(40, Number.isFinite(maxItems) ? maxItems : 12));
  const slice = entries.slice(-limit);
  const lines = [];
  for (let i = 0; i < slice.length; i++) {
    const line = formatSessionActionEntry(slice[i]);
    if (line) lines.push(`- ${line}`);
  }
  const joined = lines.join('\n');
  if (joined.length <= maxChars) return joined;
  return joined.slice(joined.length - maxChars).replace(/^[^\n]*\n/, '');
}

export function createSessionActionLog({
  maxEntries = DEFAULT_SESSION_LOG_MAX_ENTRIES,
  now = () => Date.now(),
  onRecord = null,
} = {}) {
  const cap = Math.max(4, Math.min(100, Number.isFinite(maxEntries) ? maxEntries : DEFAULT_SESSION_LOG_MAX_ENTRIES));
  const startedAtMs = Number(now()) || 0;
  const entries = [];
  let seq = 0;

  function record(action, label = '', details = '') {
    const cleanAction = typeof action === 'string' ? action.trim() : '';
    const cleanLabel = typeof label === 'string' ? label.trim() : '';
    const cleanDetails = typeof details === 'string' ? details.trim() : '';
    if (!cleanAction && !cleanLabel) return null;

    const tsMs = Number(now()) || startedAtMs;
    const elapsedSec = Math.max(0, (tsMs - startedAtMs) / 1000);
    const entry = {
      seq: ++seq,
      tsMs,
      elapsedSec,
      action: cleanAction || 'user_action',
      label: cleanLabel || cleanAction,
      details: cleanDetails,
    };
    entries.push(entry);
    while (entries.length > cap) {
      entries.shift();
    }
    const formatted = formatSessionActionEntry(entry);
    if (typeof onRecord === 'function') {
      onRecord(entry, formatted);
    }
    return entry;
  }

  function getEntries() {
    return entries.slice();
  }

  function getSummary(maxItems = 12, maxChars = 1400) {
    return formatSessionActionLog(entries, maxItems, maxChars);
  }

  function clear() {
    entries.length = 0;
  }

  return {
    record,
    getEntries,
    getSummary,
    clear,
    size: () => entries.length,
  };
}
