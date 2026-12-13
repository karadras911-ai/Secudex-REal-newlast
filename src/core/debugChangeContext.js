import crypto from 'crypto';
import { execFile } from 'child_process';
import fs from 'fs/promises';
import path from 'path';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  '.aistudio',
  '.kilo',
  'dist',
  'build',
  'coverage',
]);

const TRACKED_EXTENSIONS = new Set([
  '.js',
  '.mjs',
  '.cjs',
  '.ts',
  '.tsx',
  '.jsx',
  '.html',
  '.css',
  '.json',
  '.md',
]);

const MAX_SNAPSHOT_FILE_BYTES = 512 * 1024;
const GIT_TIMEOUT_MS = 2000;
const MAX_SUMMARY_FILES = 12;
const MAX_DETAIL_FILES = 25;
const MAX_HUNKS_PER_FILE = 4;

export function isDebugPerfQuery(query) {
  if (!query || typeof query !== 'object') return false;
  if (typeof query.get === 'function' && typeof query.has === 'function') {
    return query.get('debug') === 'perf' || query.has('debug-perf');
  }
  const debugVal = query.debug;
  const hasDebugPerf = Array.isArray(debugVal)
    ? debugVal.includes('perf')
    : debugVal === 'perf';
  return hasDebugPerf || Object.prototype.hasOwnProperty.call(query, 'debug-perf');
}

function shouldTrackFile(fileName) {
  if (fileName === 'package-lock.json') return false;
  if (fileName.startsWith('debug.log') || fileName.endsWith('.log')) return false;
  const ext = path.extname(fileName).toLowerCase();
  return TRACKED_EXTENSIONS.has(ext);
}

export async function collectProjectFileSnapshot(projectDir) {
  const snapshot = {};

  async function walk(currentDir) {
    let entries;
    try {
      entries = await fs.readdir(currentDir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (!IGNORED_DIRS.has(entry.name)) {
          await walk(path.join(currentDir, entry.name));
        }
        continue;
      }
      if (!entry.isFile() || !shouldTrackFile(entry.name)) continue;

      const absPath = path.join(currentDir, entry.name);
      try {
        const stat = await fs.stat(absPath);
        if (stat.size > MAX_SNAPSHOT_FILE_BYTES) continue;
        const buf = await fs.readFile(absPath);
        const hash = crypto.createHash('sha1').update(buf).digest('hex').slice(0, 12);
        const relPath = path.relative(projectDir, absPath).split(path.sep).join('/');
        snapshot[relPath] = {
          hash,
          mtimeMs: Math.round(stat.mtimeMs),
          size: stat.size,
        };
      } catch {
        // skip unreadable/transient files
      }
    }
  }

  await walk(projectDir);
  return snapshot;
}

export function diffFileSnapshots(prevFiles = {}, currFiles = {}) {
  const added = [];
  const modified = [];
  const deleted = [];

  for (const [relPath, curr] of Object.entries(currFiles)) {
    const prev = prevFiles[relPath];
    if (!prev) {
      added.push(relPath);
    } else if (prev.hash !== curr.hash) {
      modified.push(relPath);
    }
  }
  for (const relPath of Object.keys(prevFiles)) {
    if (!Object.prototype.hasOwnProperty.call(currFiles, relPath)) {
      deleted.push(relPath);
    }
  }

  const byRecentMtime = (a, b) => (currFiles[b]?.mtimeMs || 0) - (currFiles[a]?.mtimeMs || 0) || a.localeCompare(b);
  added.sort(byRecentMtime);
  modified.sort(byRecentMtime);
  deleted.sort((a, b) => a.localeCompare(b));

  return { added, modified, deleted };
}

export function parseNumstat(stdout) {
  const result = {};
  if (!stdout) return result;
  for (const rawLine of stdout.split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;
    const parts = line.split('\t');
    if (parts.length < 3) continue;
    const added = parts[0] === '-' ? null : Number(parts[0]);
    const deleted = parts[1] === '-' ? null : Number(parts[1]);
    const filePath = parts.slice(2).join('\t').trim();
    if (!filePath) continue;
    result[filePath] = {
      added: Number.isFinite(added) ? added : null,
      deleted: Number.isFinite(deleted) ? deleted : null,
    };
  }
  return result;
}

export function parseDiffHunkContexts(stdout) {
  const contexts = {};
  if (!stdout) return contexts;
  let currentFile = null;
  for (const line of stdout.split('\n')) {
    if (line.startsWith('+++ b/')) {
      currentFile = line.slice(6).trim();
      continue;
    }
    if (line.startsWith('+++ /dev/null')) {
      currentFile = null;
      continue;
    }
    if (currentFile && line.startsWith('@@ ')) {
      const endIdx = line.indexOf(' @@', 3);
      if (endIdx !== -1) {
        const ctx = line.slice(endIdx + 3).trim().replace(/\s+/g, ' ');
        if (ctx) {
          if (!contexts[currentFile]) contexts[currentFile] = [];
          const list = contexts[currentFile];
          const shortCtx = ctx.length > 80 ? `${ctx.slice(0, 77)}...` : ctx;
          if (list.length < MAX_HUNKS_PER_FILE && !list.includes(shortCtx)) {
            list.push(shortCtx);
          }
        }
      }
    }
  }
  return contexts;
}

async function runGit(projectDir, args) {
  try {
    const { stdout } = await execFileAsync('git', args, {
      cwd: projectDir,
      timeout: GIT_TIMEOUT_MS,
      maxBuffer: 2 * 1024 * 1024,
    });
    return stdout;
  } catch {
    return null;
  }
}

async function collectGitInfo(projectDir, prevHead) {
  const headRaw = await runGit(projectDir, ['log', '-1', '--pretty=format:%h|%cI|%s']);
  if (!headRaw) return null;

  const [hash = '', date = '', ...subjectParts] = headRaw.trim().split('|');
  const head = { hash, date, subject: subjectParts.join('|').trim() };

  const [wtNumstatRaw, wtHunksRaw, untrackedRaw] = await Promise.all([
    runGit(projectDir, ['diff', '--relative', '--numstat', 'HEAD']),
    runGit(projectDir, ['diff', '--relative', '-U0', 'HEAD']),
    runGit(projectDir, ['ls-files', '--others', '--exclude-standard']),
  ]);

  const wtNumstat = parseNumstat(wtNumstatRaw);
  const wtHunks = parseDiffHunkContexts(wtHunksRaw);
  const untracked = (untrackedRaw || '')
    .split('\n')
    .map((s) => s.trim())
    .filter((s) => s && shouldTrackFile(path.basename(s)));

  let commitsSincePrevHead = [];
  let rangeNumstat = {};
  let rangeHunks = {};
  if (prevHead && head.hash && prevHead !== head.hash) {
    const [logRaw, rNumRaw, rHunkRaw] = await Promise.all([
      runGit(projectDir, ['log', '--oneline', `${prevHead}..HEAD`, '-n', '10']),
      runGit(projectDir, ['diff', '--relative', '--numstat', `${prevHead}..HEAD`]),
      runGit(projectDir, ['diff', '--relative', '-U0', `${prevHead}..HEAD`]),
    ]);
    commitsSincePrevHead = (logRaw || '').split('\n').map((s) => s.trim()).filter(Boolean);
    rangeNumstat = parseNumstat(rNumRaw);
    rangeHunks = parseDiffHunkContexts(rHunkRaw);
  }

  let headNumstat = {};
  let headHunks = {};
  const hasWorkingTreeDiff = Object.keys(wtNumstat).length > 0 || untracked.length > 0;
  if (!hasWorkingTreeDiff && !prevHead) {
    const [hNumRaw, hHunkRaw] = await Promise.all([
      runGit(projectDir, ['show', '--numstat', '--relative', '--format=', 'HEAD']),
      runGit(projectDir, ['show', '-U0', '--relative', '--format=', 'HEAD']),
    ]);
    headNumstat = parseNumstat(hNumRaw);
    headHunks = parseDiffHunkContexts(hHunkRaw);
  }

  return {
    head,
    wtNumstat,
    wtHunks,
    untracked,
    commitsSincePrevHead,
    rangeNumstat,
    rangeHunks,
    headNumstat,
    headHunks,
  };
}

function formatStatSuffix(stat) {
  if (!stat) return '';
  if (stat.added === null && stat.deleted === null) return ' (bin)';
  return ` (+${stat.added ?? 0}/-${stat.deleted ?? 0})`;
}

function formatFileSummaryItem(filePath, tag, stat) {
  const tagPart = tag && tag !== 'mod' ? `[${tag}] ` : '';
  return `${tagPart}${filePath}${formatStatSuffix(stat)}`;
}

async function readPrevState(stateFilePath) {
  if (!stateFilePath) return null;
  try {
    const raw = await fs.readFile(stateFilePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && parsed.files && typeof parsed.files === 'object') {
      return parsed;
    }
  } catch {
    // first run or corrupted state file
  }
  return null;
}

async function saveState(stateFilePath, state) {
  if (!stateFilePath) return;
  try {
    await fs.writeFile(stateFilePath, JSON.stringify(state));
  } catch {
    // non-fatal
  }
}

export async function buildChangeContextEntry({
  projectDir,
  stateFilePath = null,
  trigger = 'page-open',
  requestUrl = '',
  nowIso = new Date().toISOString(),
}) {
  const prevState = await readPrevState(stateFilePath);
  const [currFiles, git] = await Promise.all([
    collectProjectFileSnapshot(projectDir),
    collectGitInfo(projectDir, prevState?.head || null),
  ]);

  const headLabel = git?.head?.hash
    ? `HEAD: ${git.head.hash} "${git.head.subject}"`
    : 'git: недоступен';

  const items = []; // { filePath, tag, stat, hunks }
  let scopeHeader = '';
  const detailLines = [];

  if (prevState) {
    const delta = diffFileSnapshots(prevState.files, currFiles);
    const headChanged = Boolean(prevState.head && git?.head?.hash && prevState.head !== git.head.hash);

    for (const filePath of delta.modified) {
      items.push({
        filePath,
        tag: 'mod',
        stat: git?.wtNumstat?.[filePath] || git?.rangeNumstat?.[filePath] || null,
        hunks: git?.wtHunks?.[filePath] || git?.rangeHunks?.[filePath] || [],
      });
    }
    for (const filePath of delta.added) {
      items.push({
        filePath,
        tag: 'add',
        stat: git?.wtNumstat?.[filePath] || git?.rangeNumstat?.[filePath] || null,
        hunks: git?.wtHunks?.[filePath] || git?.rangeHunks?.[filePath] || [],
      });
    }
    for (const filePath of delta.deleted) {
      items.push({
        filePath,
        tag: 'del',
        stat: git?.wtNumstat?.[filePath] || git?.rangeNumstat?.[filePath] || null,
        hunks: [],
      });
    }

    if (items.length > 0 || headChanged) {
      scopeHeader = `Контекст изменений перед проверкой (с прошлой проверки ${prevState.checkedAt})`;
      if (git?.commitsSincePrevHead?.length) {
        detailLines.push(`Новые коммиты: ${git.commitsSincePrevHead.join(' | ')}`);
      }
    } else {
      scopeHeader = `Контекст изменений перед проверкой: с прошлой проверки (${prevState.checkedAt}) новых правок нет`;
      const wtKeys = Object.keys(git?.wtNumstat || {});
      if (wtKeys.length > 0 || (git?.untracked?.length || 0) > 0) {
        const allDirty = [...wtKeys, ...(git?.untracked || [])];
        detailLines.push(`Текущие незакоммиченные файлы (${allDirty.length}): ${allDirty.slice(0, MAX_DETAIL_FILES).join(', ')}`);
      }
    }
  } else {
    const wtKeys = Object.keys(git?.wtNumstat || {});
    const untracked = git?.untracked || [];
    if (wtKeys.length > 0 || untracked.length > 0) {
      scopeHeader = 'Контекст изменений перед проверкой (незакоммиченные правки в рабочей копии)';
      const sortedTracked = [...wtKeys].sort(
        (a, b) => (currFiles[b]?.mtimeMs || 0) - (currFiles[a]?.mtimeMs || 0) || a.localeCompare(b)
      );
      for (const filePath of sortedTracked) {
        items.push({
          filePath,
          tag: 'mod',
          stat: git.wtNumstat[filePath],
          hunks: git.wtHunks[filePath] || [],
        });
      }
      for (const filePath of untracked) {
        if (!wtKeys.includes(filePath)) {
          items.push({ filePath, tag: 'new', stat: null, hunks: [] });
        }
      }
    } else if (git?.head?.hash) {
      scopeHeader = `Контекст изменений перед проверкой (рабочая копия чистая, последний коммит ${git.head.hash} "${git.head.subject}")`;
      const headFiles = Object.keys(git.headNumstat || {}).sort(
        (a, b) => (currFiles[b]?.mtimeMs || 0) - (currFiles[a]?.mtimeMs || 0) || a.localeCompare(b)
      );
      for (const filePath of headFiles) {
        items.push({
          filePath,
          tag: 'commit',
          stat: git.headNumstat[filePath],
          hunks: git.headHunks[filePath] || [],
        });
      }
    } else {
      scopeHeader = 'Контекст изменений перед проверкой (последние обновлённые файлы)';
      const recent = Object.keys(currFiles)
        .sort((a, b) => (currFiles[b]?.mtimeMs || 0) - (currFiles[a]?.mtimeMs || 0))
        .slice(0, 8);
      for (const filePath of recent) {
        items.push({ filePath, tag: 'mod', stat: null, hunks: [] });
      }
    }
  }

  let filesSummary = '';
  if (items.length > 0) {
    const shown = items.slice(0, MAX_SUMMARY_FILES).map((it) => formatFileSummaryItem(it.filePath, it.tag, it.stat));
    const extra = items.length > MAX_SUMMARY_FILES ? ` и ещё ${items.length - MAX_SUMMARY_FILES}` : '';
    filesSummary = ` | файлы (${items.length}): ${shown.join(', ')}${extra}`;
  }

  for (const it of items.slice(0, MAX_DETAIL_FILES)) {
    const hunksPart = it.hunks.length > 0 ? ` :: ${it.hunks.join(' | ')}` : '';
    detailLines.push(`[${it.tag}] ${it.filePath}${formatStatSuffix(it.stat)}${hunksPart}`);
  }
  if (items.length > MAX_DETAIL_FILES) {
    detailLines.push(`... ещё файлов: ${items.length - MAX_DETAIL_FILES}`);
  }

  const urlPart = requestUrl ? ` | url: ${requestUrl}` : '';
  const message = `${scopeHeader}${filesSummary} | ${headLabel}${urlPart}`;
  const stack = detailLines.join('\n');

  await saveState(stateFilePath, {
    checkedAt: nowIso,
    head: git?.head?.hash || null,
    files: currFiles,
  });

  return {
    timestamp: nowIso,
    type: 'change-context',
    stage: trigger === 'session-start' ? 'session' : 'server',
    fps: null,
    frameTimeMs: null,
    message,
    stack,
  };
}

export function trimDebugLogLines(lines, maxLines = 200) {
  if (lines.length <= maxLines) return lines;

  let lastContextIdx = -1;
  let lastSessionIdx = -1;
  for (let i = lines.length - 1; i >= 0; i--) {
    if (lastSessionIdx === -1 && lines[i].includes('"type":"session-start"')) {
      lastSessionIdx = i;
    }
    if (lastContextIdx === -1 && lines[i].includes('"type":"change-context"')) {
      lastContextIdx = i;
    }
    if (lastSessionIdx !== -1 && lastContextIdx !== -1) break;
  }

  const pinnedIndices = [lastContextIdx, lastSessionIdx]
    .filter((idx) => idx !== -1)
    .sort((a, b) => a - b);
  const pinnedLines = pinnedIndices.map((idx) => lines[idx]);

  const tail = lines.slice(-maxLines);
  const missingPinned = pinnedLines.filter((p) => !tail.includes(p));
  if (missingPinned.length === 0) return tail;

  const keepTailCount = Math.max(0, maxLines - missingPinned.length);
  return [...missingPinned, ...lines.slice(-keepTailCount)];
}
