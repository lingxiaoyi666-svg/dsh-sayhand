/**
 * dsh-sayhand —— 在 DSH 设置页里管理本机 sayhand（语音控电脑）。
 *
 * 宿主侧只做三件事：
 *   1. 读写 sayhand 目录下的 settings.toml（provider）与 .env（API Key，不回传明文）
 *   2. 启动 / 停止 sayhand.exe（默认演练，--execute 才真正操作鼠标键盘）
 *   3. 把子进程的 stdout/stderr 缓存在内存里，供面板轮询显示，并把面板里的文字写进 stdin
 *
 * 所有路由只挂在官方 webServer 上，并做同源校验。
 */
import { spawn, execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const name = 'dsh-sayhand';
export const inject = [];

const VERSION = '1.5.0';
const USD_CNY = 7.2;
const PLUGIN_DIR = path.dirname(fileURLToPath(import.meta.url));
const STATE_DIR = path.join(process.env.DSH_HOME || path.join(os.homedir(), '.dsh'), 'sayhand-plugin');
const RUNTIME_FILE = path.join(STATE_DIR, 'runtime.json');
const RUN_LOG_FILE = path.join(STATE_DIR, 'run-log.txt');
const MAX_BODY = 64 * 1024;
const MAX_LOG_LINES = 400;
const PROVIDERS = ['openai', 'deepseek'];
const DEFAULT_HOTKEYS = { toggle: 'ctrl+alt+shift+f9', confirm: 'ctrl+alt+shift+enter', talk: 'f8' };
const HOTKEY_KEYS = ['toggle', 'confirm', 'talk'];

function isSayhandDir(d) {
  try {
    return !!d && fs.existsSync(path.join(d, 'sayhand.exe'));
  } catch {
    return false;
  }
}

function cnyRateFor(provider, model) {
  const m = String(model || '').toLowerCase();
  if (provider === 'deepseek' || m.includes('deepseek')) return m.includes('pro') ? 150 / 22 : 20 / 3;
  return USD_CNY;
}

function beijingDateKey(date = new Date()) {
  return new Date(date.getTime() + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

function cny(text, rate = USD_CNY) {
  return String(text).replace(/\$(\d+(?:\.\d+)?)/g, (_, n) => '¥' + (Number(n) * rate).toFixed(4));
}

function searchSayhandDir(dir, depth, seen) {
  if (depth < 0) return '';
  const abs = path.resolve(dir);
  if (seen.has(abs)) return '';
  seen.add(abs);
  if (isSayhandDir(abs)) return abs;
  if (depth === 0) return '';
  let entries = [];
  try {
    entries = fs.readdirSync(abs, { withFileTypes: true });
  } catch {
    return '';
  }
  for (const e of entries) {
    if (!e.isDirectory() || e.name === 'node_modules' || e.name.startsWith('.')) continue;
    const hit = searchSayhandDir(path.join(abs, e.name), depth - 1, seen);
    if (hit) return hit;
  }
  return '';
}

/** 在常见位置找 sayhand.exe：用户目录、下载、桌面、D:/C: 的 Tools/Projects/Apps 等。找不到返回空串。 */
function findSayhandDir() {
  const home = os.homedir();
  const local = process.env.LOCALAPPDATA || '';
  const roots = [
    home,
    path.join(home, 'Downloads'),
    path.join(home, 'Desktop'),
    'D:/',
    'D:/Downloads',
    'D:/Tools',
    'D:/Projects',
    'D:/Apps',
    'C:/',
    'C:/Tools',
    'C:/Projects',
    'C:/Apps',
  ];
  if (local) roots.unshift(local, path.join(local, 'Programs'));
  const seen = new Set();
  for (const root of roots) {
    if (!root) continue;
    if (isSayhandDir(root)) return path.resolve(root);
    let entries = [];
    try {
      entries = fs.readdirSync(root, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      if (!e.isDirectory() || !/^sayhand/i.test(e.name)) continue;
      const hit = searchSayhandDir(path.join(root, e.name), 3, seen);
      if (hit) return hit;
    }
  }
  return '';
}

// 与 sayhand 的 src/keys.rs 对齐：它认识的按键名、别名，以及可以单独作为说话键的「空闲键」。
const KEY_ALIASES = {
  control: 'ctrl',
  option: 'alt',
  windows: 'win', super: 'win', meta: 'win', cmd: 'win',
  return: 'enter',
  escape: 'esc',
  spacebar: 'space',
  del: 'delete',
  ins: 'insert',
  page_up: 'pageup', pgup: 'pageup',
  page_down: 'pagedown', pgdn: 'pagedown',
  arrowleft: 'left', arrowup: 'up', arrowright: 'right', arrowdown: 'down',
  prtsc: 'printscreen',
  menu: 'apps', contextmenu: 'apps',
  break: 'pause',
  scroll_lock: 'scrolllock',
  '=': 'plus',
  '-': 'minus',
};
const MODIFIER_KEYS = new Set(['ctrl', 'alt', 'shift', 'win']);
const NAMED_KEYS = new Set([
  'enter', 'esc', 'tab', 'space', 'backspace', 'delete', 'insert', 'home', 'end',
  'pageup', 'pagedown', 'left', 'up', 'right', 'down', 'printscreen', 'apps', 'pause',
  'scrolllock', 'plus', 'minus', ',', '.', '/', ';', '`', '[', '\\', ']', "'",
]);
const SPARE_KEYS = new Set([
  'pageup', 'pagedown', 'home', 'end', 'printscreen', 'insert', 'apps', 'pause', 'scrolllock',
  ...Array.from({ length: 24 }, (_, i) => 'f' + (i + 1)),
]);

function canonicalKey(part) {
  const p = String(part).trim().toLowerCase();
  if (KEY_ALIASES[p]) return KEY_ALIASES[p];
  if (MODIFIER_KEYS.has(p) || NAMED_KEYS.has(p)) return p;
  if (/^[a-z0-9]$/.test(p)) return p;
  if (/^f([1-9]|1[0-9]|2[0-4])$/.test(p)) return p;
  return null;
}

/** 把用户写的快捷键拆成规范按键列表，例如 "Ctrl + Alt + F10" → [ctrl, alt, f10]。 */
function parseCombo(raw) {
  let s = String(raw == null ? '' : raw).trim().toLowerCase().replace(/\s+/g, '');
  if (!s) throw new Error('快捷键不能为空');
  if (s === '+') s = 'plus';
  else if (s.endsWith('++')) s = s.slice(0, -2) + '+plus';
  const keys = [];
  for (const part of s.split('+')) {
    if (!part) throw new Error('快捷键格式不对，例如 ctrl+alt+f10');
    const k = canonicalKey(part);
    if (!k) throw new Error('未知按键 "' + part + '"');
    if (!keys.includes(k)) keys.push(k);
  }
  return keys;
}

/** 校验并规范化一个快捷键；kind 是 toggle / confirm / talk。 */
function normalizeHotkey(kind, raw) {
  const keys = parseCombo(raw);
  const mods = keys.filter((k) => MODIFIER_KEYS.has(k));
  const mains = keys.filter((k) => !MODIFIER_KEYS.has(k));
  if (mains.length !== 1) throw new Error('快捷键需要一个主键（Ctrl/Alt/Shift/Win 之外），例如 ctrl+alt+f10');
  const ordered = ['ctrl', 'alt', 'shift', 'win'].filter((m) => mods.includes(m));
  ordered.push(mains[0]);
  return ordered.join('+');
}

/** 三个快捷键一起校验（含冲突检查），返回规范化后的对象。 */
function normalizeHotkeys(input, current) {
  const base = current || DEFAULT_HOTKEYS;
  const out = {
    toggle: normalizeHotkey('toggle', input && input.toggle !== undefined ? input.toggle : base.toggle),
    confirm: normalizeHotkey('confirm', input && input.confirm !== undefined ? input.confirm : base.confirm),
    talk: normalizeHotkey('talk', input && input.talk !== undefined ? input.talk : base.talk),
  };
  if (out.toggle === out.confirm) throw new Error('「开始/结束会话」和「确认」不能是同一个快捷键');
  if (out.talk === out.toggle || out.talk === out.confirm) {
    throw new Error('按住说话键不能和开始/结束或确认键完全相同（主键相同但修饰键不同是可以的）');
  }
  return out;
}

/** 读 settings.toml 的 [hotkeys] 段。 */
function readHotkeys(settingsPath) {
  const out = { ...DEFAULT_HOTKEYS };
  let inSection = false;
  for (const line of readText(settingsPath).split(/\r?\n/)) {
    const h = line.match(/^\s*\[([^\]]+)\]\s*(?:#.*)?$/);
    if (h) {
      inSection = h[1].trim() === 'hotkeys';
      continue;
    }
    if (!inSection) continue;
    const m = line.match(/^\s*(toggle|confirm|talk)\s*=\s*"([^"]*)"/);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

/** 改 [hotkeys] 段的三个值，其余行（含注释）原样保留；缺的键补进该段。 */
function writeHotkeys(settingsPath, next) {
  const text = fs.readFileSync(settingsPath, 'utf8');
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  let start = -1;
  let end = lines.length;
  for (let i = 0; i < lines.length; i++) {
    const h = lines[i].match(/^\s*\[([^\]]+)\]\s*(?:#.*)?$/);
    if (!h) continue;
    if (start >= 0) {
      end = i;
      break;
    }
    if (h[1].trim() === 'hotkeys') start = i;
  }
  if (start < 0) {
    if (lines.length && lines[lines.length - 1] === '') lines.pop();
    lines.push('', '[hotkeys]');
    for (const k of HOTKEY_KEYS) lines.push(k + ' = "' + next[k] + '"');
    lines.push('');
    fs.writeFileSync(settingsPath, lines.join(eol), 'utf8');
    return;
  }
  const missing = [];
  for (const k of HOTKEY_KEYS) {
    const re = new RegExp('^(\\s*' + k + '\\s*=\\s*)("(?:[^"\\\\]|\\\\.)*")(.*)$');
    let found = false;
    for (let i = start + 1; i < end; i++) {
      const m = lines[i].match(re);
      if (m) {
        lines[i] = m[1] + JSON.stringify(next[k]) + m[3];
        found = true;
        break;
      }
    }
    if (!found) missing.push(k + ' = "' + next[k] + '"');
  }
  if (missing.length) lines.splice(end, 0, ...missing);
  fs.writeFileSync(settingsPath, lines.join(eol), 'utf8');
}

// ---------------------------------------------------------------- HTTP 工具
function sendJson(response, status, payload) {
  response.writeHead(status, {
    'cache-control': 'no-store',
    'content-type': 'application/json; charset=utf-8',
  });
  response.end(JSON.stringify(payload));
}

function headerOf(request, name) {
  const v = request.headers ? request.headers[name] : undefined;
  return Array.isArray(v) ? v[0] : v || '';
}

/** 拒绝跨站。返回 false 表示已回写响应。 */
function allowSameOrigin(request, response) {
  const site = headerOf(request, 'sec-fetch-site').toLowerCase();
  if (site === 'cross-site') {
    sendJson(response, 403, { ok: false, error: '拒绝跨站请求' });
    return false;
  }
  const origin = headerOf(request, 'origin').trim();
  if (origin === 'null') {
    sendJson(response, 403, { ok: false, error: '拒绝空来源请求' });
    return false;
  }
  if (!origin) return true;
  let originHost = '';
  try {
    originHost = new URL(origin).host;
  } catch {
    sendJson(response, 403, { ok: false, error: 'Origin 非法' });
    return false;
  }
  const host = headerOf(request, 'host').trim();
  if (!host || originHost.toLowerCase() !== host.toLowerCase()) {
    sendJson(response, 403, { ok: false, error: '拒绝跨源请求' });
    return false;
  }
  return true;
}

function readBody(request, limit = MAX_BODY) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    request.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(new Error('请求体过大'));
        try {
          request.destroy();
        } catch {
          /* 忽略 */
        }
        return;
      }
      chunks.push(c);
    });
    request.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    request.on('error', reject);
  });
}

// ---------------------------------------------------------------- 文件工具
function readText(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
}

/** 去掉终端 ANSI 转义，日志里只留纯文本。 */
function stripAnsi(s) {
  return String(s)
    .replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, '')
    .replace(/\u001b\][^\u0007]*(?:\u0007|\u001b\\)/g, '');
}

function parseEnv(text) {
  const map = new Map();
  for (const line of String(text).split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    let v = m[2].trim();
    if (v.length >= 2 && ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'")))) {
      v = v.slice(1, -1);
    }
    map.set(m[1], v);
  }
  return map;
}

/** 读 settings.toml 里 [model] 的 provider。 */
function readProvider(settingsPath) {
  const text = readText(settingsPath);
  let inModel = false;
  for (const line of text.split(/\r?\n/)) {
    const h = line.match(/^\s*\[([^\]]+)\]\s*(?:#.*)?$/);
    if (h) {
      inModel = h[1].trim() === 'model';
      continue;
    }
    if (!inModel) continue;
    const m = line.match(/^\s*provider\s*=\s*"([^"]+)"/);
    if (m) return m[1];
  }
  return 'openai';
}

/** 改 settings.toml 里 [model] 的 provider，其余行原样保留。 */
function writeProvider(settingsPath, provider) {
  const text = fs.readFileSync(settingsPath, 'utf8');
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  let inModel = false;
  let done = false;
  for (let i = 0; i < lines.length; i++) {
    const h = lines[i].match(/^\s*\[([^\]]+)\]\s*(?:#.*)?$/);
    if (h) {
      inModel = h[1].trim() === 'model';
      continue;
    }
    if (!inModel) continue;
    const m = lines[i].match(/^(\s*provider\s*=\s*)("(?:[^"\\]|\\.)*")(.*)$/);
    if (m) {
      lines[i] = m[1] + JSON.stringify(provider) + m[3];
      done = true;
      break;
    }
  }
  if (!done) throw new Error('settings.toml 的 [model] 段里找不到 provider 配置');
  fs.writeFileSync(settingsPath, lines.join(eol), 'utf8');
}

/** 读某个 [section] 里 key 的原始值文本（去掉行尾注释）。只用于简单标量。 */
function readSectionRaw(settingsPath, section, key) {
  let inSection = false;
  const keyRe = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp('^\\s*' + keyRe + '\\s*=\\s*("(?:[^"\\\\]|\\\\.)*"|[^#\\r\\n]*?)\\s*(?:#.*)?$');
  for (const line of readText(settingsPath).split(/\r?\n/)) {
    const h = line.match(/^\s*\[([^\]]+)\]\s*(?:#.*)?$/);
    if (h) {
      inSection = h[1].trim() === section;
      continue;
    }
    if (!inSection) continue;
    const m = line.match(re);
    if (m) return m[1].trim();
  }
  return undefined;
}

function readSectionString(settingsPath, section, key) {
  const raw = readSectionRaw(settingsPath, section, key);
  if (raw === undefined) return undefined;
  try {
    const v = JSON.parse(raw);
    return typeof v === 'string' ? v : undefined;
  } catch {
    return undefined;
  }
}

function readSectionNumber(settingsPath, section, key, fallback) {
  const raw = readSectionRaw(settingsPath, section, key);
  if (raw === undefined) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

function readSectionBool(settingsPath, section, key, fallback) {
  const raw = readSectionRaw(settingsPath, section, key);
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  return fallback;
}

/**
 * 改一个 [section] 里的若干标量，保留其它行与行尾注释；缺的键补进该段。
 * entries: [{ key, literal }]，literal 已是 TOML 写法（字符串带引号、数字、true/false）。
 */
function writeSectionEntries(settingsPath, section, entries) {
  const text = fs.readFileSync(settingsPath, 'utf8');
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  let start = -1;
  let end = lines.length;
  for (let i = 0; i < lines.length; i++) {
    const h = lines[i].match(/^\s*\[([^\]]+)\]\s*(?:#.*)?$/);
    if (!h) continue;
    if (start >= 0) {
      end = i;
      break;
    }
    if (h[1].trim() === section) start = i;
  }
  if (start < 0) {
    if (lines.length && lines[lines.length - 1] === '') lines.pop();
    lines.push('', '[' + section + ']');
    for (const e of entries) lines.push(e.key + ' = ' + e.literal);
    lines.push('');
    fs.writeFileSync(settingsPath, lines.join(eol), 'utf8');
    return;
  }
  const missing = [];
  for (const e of entries) {
    const keyRe = e.key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp('^(\\s*' + keyRe + '\\s*=\\s*)("(?:[^"\\\\]|\\\\.)*"|[^#\\r\\n]*?)(\\s*(?:#.*)?)$');
    let found = false;
    for (let i = start + 1; i < end; i++) {
      const m = lines[i].match(re);
      if (m) {
        lines[i] = m[1] + e.literal + m[3];
        found = true;
        break;
      }
    }
    if (!found) missing.push(e.key + ' = ' + e.literal);
  }
  if (missing.length) lines.splice(end, 0, ...missing);
  fs.writeFileSync(settingsPath, lines.join(eol), 'utf8');
}

/** 当前生效服务商的模型、思考程度与上下文选项（带默认值）。 */
  function readOptions(settingsPath, provider) {
    const sec = 'provider.' + provider;
    const deepseek = (readSectionString(settingsPath, sec, 'api') || provider) === 'deepseek';
  const base = deepseek
    ? { model: 'deepseek-flash', keepTokens: 18000, effort: 'low' }
    : { model: 'gpt-6.1-terra', keepTokens: 32000, effort: 'none' };
  const model = readSectionString(settingsPath, sec, 'model') || base.model;
  return {
    model,
    effort: readSectionString(settingsPath, sec, 'effort') || base.effort,
    keepTokens: Math.round(readSectionNumber(settingsPath, sec, 'keep_tokens', base.keepTokens)),
    session: readSectionBool(settingsPath, 'model', 'session', true),
    logText: readSectionBool(settingsPath, 'log', 'text', true),
    persist: readSectionBool(settingsPath, 'context', 'persist', true),
    autoCompact: readSectionBool(settingsPath, 'context', 'auto_compact', true),
    compactPercent: Math.round(readSectionNumber(settingsPath, 'context', 'compact_percent', 70)),
    contextDisplay: readSectionString(settingsPath, 'context', 'display') || 'percent',
    replyColor: readSectionString(settingsPath, 'appearance', 'reply_color') || '#ffffff',
    replySize: Math.round(readSectionNumber(settingsPath, 'appearance', 'reply_size', 0)),
    replyX: Math.round(readSectionNumber(settingsPath, 'appearance', 'reply_x', -1)),
    replyY: Math.round(readSectionNumber(settingsPath, 'appearance', 'reply_y', -1)),
  };
}

/** 当前保存的上下文用量（只读文件头，避免每次轮询都解析整份历史）。 */
function readContextUsage(dir, limit) {
  let tokens = 0;
  let persisted = false;
  try {
    if (dir) {
      const file = path.join(dir, 'context.json');
      const size = fs.statSync(file).size;
      if (size > 0) {
        const fd = fs.openSync(file, 'r');
        let head = '';
        try {
          const buf = Buffer.alloc(Math.min(size, 8192));
          fs.readSync(fd, buf, 0, buf.length, 0);
          head = buf.toString('utf8');
        } finally {
          fs.closeSync(fd);
        }
        const m = head.match(/"tokens":(\d+)/);
        if (m) tokens = Number(m[1]) || 0;
        persisted = /"id":"[^"]+"/.test(head) && /"items":\[/.test(head);
      }
    }
  } catch {
    /* 还没有保存过上下文 */
  }
  const lim = Math.max(1, Math.round(Number(limit) || 1));
  return { tokens, limit: lim, percent: Math.min(999, Math.round((tokens / lim) * 100)), persisted };
}

/** 找某个 provider 的 key_env，例如 openai → OPENAI_API_KEY。 */
function keyEnvFor(settingsPath, provider) {
  const text = readText(settingsPath);
  let inSection = false;
  for (const line of text.split(/\r?\n/)) {
    const h = line.match(/^\s*\[([^\]]+)\]\s*(?:#.*)?$/);
    if (h) {
      inSection = h[1].trim() === 'provider.' + provider;
      continue;
    }
    if (!inSection) continue;
    const m = line.match(/^\s*key_env\s*=\s*"([^"]+)"/);
    if (m) return m[1];
  }
  return provider === 'deepseek' ? 'DEEPSEEK_API_KEY' : 'OPENAI_API_KEY';
}

/** 把 key 写进 .env 的指定变量，保留其它行。没有 .env 时以 .env.example 为底。 */
function writeEnvKey(envPath, keyName, value) {
  let text = '';
  if (fs.existsSync(envPath)) {
    text = fs.readFileSync(envPath, 'utf8');
  } else {
    const example = path.join(path.dirname(envPath), '.env.example');
    text = fs.existsSync(example)
      ? fs.readFileSync(example, 'utf8')
      : '# sayhand API keys\nOPENAI_API_KEY=\nDEEPSEEK_API_KEY=\n';
  }
  const lines = text.split(/\r?\n/);
  let found = false;
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^(\s*)([A-Za-z_][A-Za-z0-9_]*)(\s*)=(.*)$/);
    if (m && m[2] === keyName) {
      lines[i] = keyName + '=' + value;
      found = true;
      break;
    }
  }
  if (!found) {
    if (lines.length && lines[lines.length - 1] === '') lines.pop();
    lines.push(keyName + '=' + value);
    lines.push('');
  }
  fs.writeFileSync(envPath, lines.join('\n'), 'utf8');
}

// ---------------------------------------------------------------- 插件主体
function installRoutes(ctx, config) {
  const runtimeFile = config && config.runtimeFile ? path.resolve(String(config.runtimeFile)) : RUNTIME_FILE;
  const prefsFile = path.join(path.dirname(runtimeFile), '.sayhand-prefs.json');

  function readPrefs() {
    try {
      const j = JSON.parse(fs.readFileSync(prefsFile, 'utf8'));
      return j && typeof j === 'object' ? j : {};
    } catch {
      return {};
    }
  }

  function savePrefs(patch) {
    try {
      fs.writeFileSync(prefsFile, JSON.stringify(Object.assign({}, readPrefs(), patch)), 'utf8');
    } catch {
      /* 偏好写不进去不影响使用 */
    }
  }

  const prefs0 = readPrefs();
  let dir = '';
  const configuredDir = config && config.sayhandDir
    ? path.resolve(String(config.sayhandDir))
    : process.env.SAYHAND_DIR
      ? path.resolve(process.env.SAYHAND_DIR)
      : '';
  if (configuredDir && isSayhandDir(configuredDir)) dir = configuredDir;
  else if (prefs0.sayhandDir && isSayhandDir(prefs0.sayhandDir)) dir = path.resolve(String(prefs0.sayhandDir));
  else dir = findSayhandDir();
  if (dir && prefs0.sayhandDir !== dir) savePrefs({ sayhandDir: dir });
  let exePath = dir ? path.join(dir, 'sayhand.exe') : '';
  let settingsPath = dir ? path.join(dir, 'settings.toml') : '';
  let envPath = dir ? path.join(dir, '.env') : '';

  // 记住上次用的模式（实操 / 演练），DSH 重启后快捷按钮仍按上次的模式启动。
  const recoveredRuntime = (() => {
    try {
      const j = JSON.parse(fs.readFileSync(runtimeFile, 'utf8'));
      return j && typeof j === 'object' ? j : null;
    } catch {
      return null;
    }
  })();
  if (recoveredRuntime && recoveredRuntime.execute === true && readPrefs().execute !== true) {
    savePrefs({ execute: true });
  }

  /** @type {import('node:child_process').ChildProcess | null} */
  let child = null;
  let mode = prefs0.execute === true || !!(recoveredRuntime && recoveredRuntime.execute === true); // 最近一次启动是否带 --execute
  let startedAt = 0;
  let exitInfo = null;
  let overlayChild = null;
  /** @type {string[]} */
  let logs = [];

  function pushLog(line) {
    for (const raw of String(line).split(/\r?\n/)) {
      const rate = cnyRateFor(readProvider(settingsPath), readOptions(settingsPath, readProvider(settingsPath)).model);
      const s = cny(stripAnsi(raw).trimEnd(), rate);
      if (!s) continue;
      logs.push(s);
      if (logs.length > MAX_LOG_LINES) logs.splice(0, logs.length - MAX_LOG_LINES);
      try {
        fs.mkdirSync(STATE_DIR, { recursive: true });
        fs.appendFileSync(RUN_LOG_FILE, s + '\n', 'utf8');
        if (fs.statSync(RUN_LOG_FILE).size > 1024 * 1024) {
          fs.writeFileSync(RUN_LOG_FILE, logs.join('\n') + '\n', 'utf8');
        }
      } catch {
        /* 持久化运行日志失败不影响当前显示 */
      }
    }
  }

  function readRuntime() {
    try {
      const j = JSON.parse(fs.readFileSync(runtimeFile, 'utf8'));
      return j && Number.isInteger(j.pid) && j.pid > 0 ? j : null;
    } catch {
      return null;
    }
  }

  function saveRuntime(pid, execute) {
    try {
      fs.writeFileSync(
        runtimeFile,
        JSON.stringify({ pid, execute: !!execute, startedAt: Date.now(), version: VERSION }),
        'utf8'
      );
    } catch {
      /* 记录失败不影响运行 */
    }
  }

  function clearRuntime(pid) {
    try {
      const j = readRuntime();
      if (!j || pid === undefined || j.pid === pid) fs.unlinkSync(runtimeFile);
    } catch {
      /* 忽略 */
    }
  }

  function alive(pid) {
    if (!Number.isInteger(pid) || pid <= 0) return false;
    try {
      process.kill(pid, 0);
      return true;
    } catch (e) {
      return !!(e && e.code === 'EPERM');
    }
  }

  /** 当前活着的 sayhand 进程：优先本插件起的，其次上次 DSH 会话留下的。 */
  function livePid() {
    if (child && child.pid && alive(child.pid)) return child.pid;
    const j = readRuntime();
    if (j && alive(j.pid)) return j.pid;
    return null;
  }

  function runningMode(pid) {
    if (child && pid === child.pid) return mode;
    const j = readRuntime();
    if (j && pid === j.pid) return !!j.execute;
    return mode;
  }

  function buildStatus() {
    const installed = fs.existsSync(exePath);
    const provider = readProvider(settingsPath);
    const envMap = parseEnv(readText(envPath));
    const keyEnv = keyEnvFor(settingsPath, provider);
    const keys = {};
    for (const id of providerIds()) {
      const env = keyEnvFor(settingsPath, id);
      keys[id] = !!(process.env[env] || envMap.get(env));
    }
    const pid = livePid();
    const running = !!pid;
    const options = readOptions(settingsPath, provider);
    const logDirName = readSectionString(settingsPath, 'log', 'dir') || 'logs';
    const contextDir = path.isAbsolute(logDirName) ? logDirName : path.join(dir, logDirName);
    const runStats = readRunStats();
    const contextUsage = readContextUsage(contextDir, options.keepTokens);
    if (!contextUsage.tokens && contextUsage.persisted && runStats.tokens) {
      contextUsage.tokens = runStats.tokens;
      contextUsage.percent = Math.min(999, Math.round((runStats.tokens / contextUsage.limit) * 100));
    }
    return {
      ok: true,
      version: VERSION,
      installed,
      exePath,
      dir,
      provider,
      keyEnv,
      hasKey: !!(process.env[keyEnv] || envMap.get(keyEnv)),
      keys,
      customProviders: customProviderList(),
      providerApi: readSectionString(settingsPath, 'provider.' + provider, 'api') || provider,
      hotkeys: readHotkeys(settingsPath),
      defaultHotkeys: { ...DEFAULT_HOTKEYS },
      options,
      contextUsage,
      showTextInput: readPrefs().showTextInput !== false,
      runStats,
      running,
      pid: pid || null,
      execute: running ? runningMode(pid) : mode,
      startedAt: running && child && pid === child.pid ? startedAt : (running ? (readRuntime()?.startedAt || 0) : 0),
      logs: logs.slice(-MAX_LOG_LINES),
      exit: exitInfo,
      recovered: running && !(child && child.pid === pid),
    };
  }

  function stopOverlay() {
    if (overlayChild && overlayChild.pid) {
      try {
        execFile('taskkill', ['/PID', String(overlayChild.pid), '/T', '/F'], { windowsHide: true }, () => {});
      } catch {
        /* 忽略 */
      }
    }
    overlayChild = null;
  }

  function startOverlay(origin) {
    stopOverlay();
    if (readPrefs().showTextInput === false) return;
    const script = path.join(PLUGIN_DIR, 'overlay-input.ps1');
    if (!origin || !fs.existsSync(script)) return;
    const shells = [process.env.DSH_PWSH, 'D:\\PowerShell\\7\\pwsh.exe', 'pwsh.exe', 'powershell.exe'].filter(Boolean);
    const shell = shells.find((x) => (x.includes('\\') ? fs.existsSync(x) : true));
    try {
      overlayChild = spawn(shell, ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', script, '-BaseUrl', origin], {
        windowsHide: true,
        stdio: 'ignore',
      });
      overlayChild.on('error', () => {
        overlayChild = null;
      });
      overlayChild.on('exit', () => {
        overlayChild = null;
      });
    } catch {
      overlayChild = null;
    }
  }

  function start(execute, origin) {
    if (!dir || !isSayhandDir(dir)) throw new Error('还没找到 sayhand.exe：请先安装 sayhand，并在面板「运行状态」里填写它的程序目录');
    if (!fs.existsSync(exePath)) throw new Error('找不到 sayhand.exe：' + exePath);
    if (livePid()) throw new Error('sayhand 已经在运行，先停止再启动');
    try {
      writeSectionEntries(settingsPath, 'log', [{ key: 'text', literal: 'true' }]);
      const o = readOptions(settingsPath, readProvider(settingsPath));
      writeSectionEntries(settingsPath, 'context', [
        { key: 'persist', literal: 'true' },
        { key: 'auto_compact', literal: o.autoCompact ? 'true' : 'false' },
        { key: 'compact_percent', literal: String(o.compactPercent) },
        { key: 'display', literal: JSON.stringify(o.contextDisplay) },
      ]);
      writeSectionEntries(settingsPath, 'appearance', [
        { key: 'reply_color', literal: JSON.stringify(o.replyColor || '#ffffff') },
        { key: 'reply_size', literal: String(o.replySize) },
        { key: 'reply_x', literal: '-1' },
        { key: 'reply_y', literal: '-1' },
      ]);
    } catch {
      /* 日志文本写不进去不影响启动 */
    }
    exitInfo = null;
    mode = execute === true;
    savePrefs({ execute: mode });
    startedAt = Date.now();

    const args = mode ? ['run', '--execute', '--start'] : ['run', '--start'];
    const proc = spawn(exePath, args, {
      cwd: dir,
      env: { ...process.env },
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    child = proc;
    pushLog(mode ? '启动：sayhand run --execute --start（实操模式，立即就绪）' : '启动：sayhand run --start（演练模式，立即就绪）');

    const sink = (prefix) => {
      let buf = '';
      return (chunk) => {
        buf += chunk;
        const parts = buf.split(/\r?\n|\r/);
        buf = parts.pop();
        for (const p of parts) {
          const s = stripAnsi(p).trimEnd();
          if (s) pushLog(prefix + s);
        }
      };
    };
    if (proc.stdout) proc.stdout.setEncoding('utf8');
    if (proc.stderr) proc.stderr.setEncoding('utf8');
    proc.stdout?.on('data', sink(''));
    proc.stderr?.on('data', sink('[err] '));
    proc.stdin?.on('error', () => {
      /* 进程退出时写 stdin 会 EPIPE，忽略 */
    });

    proc.on('error', (e) => {
      pushLog('[启动失败] ' + (e && e.message ? e.message : String(e)));
      exitInfo = { code: null, signal: null, at: Date.now(), error: String(e && e.message ? e.message : e) };
      if (child === proc) child = null;
      clearRuntime(proc.pid);
      stopOverlay();
    });

    proc.on('exit', (code, signal) => {
      pushLog(`[进程已退出 code=${code == null ? '-' : code} signal=${signal || '-'}]`);
      exitInfo = { code: code == null ? null : code, signal: signal || null, at: Date.now() };
      if (child === proc) child = null;
      clearRuntime(proc.pid);
      stopOverlay();
    });

    if (proc.pid) saveRuntime(proc.pid, mode);
    startOverlay(origin);
  }

  function killTree(pid) {
    return new Promise((resolve) => {
      execFile('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true }, (err, stdout, stderr) => {
        resolve({ ok: !err, detail: String(stdout || stderr || (err && err.message) || '').trim() });
      });
    });
  }

  async function stop() {
    stopOverlay();
    const pid = livePid();
    if (!pid) return { stopped: false };
    pushLog('停止：taskkill /PID ' + pid + ' /T /F');
    const r = await killTree(pid);
    if (!r.ok && alive(pid)) throw new Error('停止失败：' + (r.detail || '未知错误'));
    clearRuntime(pid);
    return { stopped: true };
  }

  function sendInput(text, files) {
    const t = String(text == null ? '' : text).replace(/[\r\n]+/g, ' ').trim();
    const list = Array.isArray(files) ? files.map((x) => String(x)).filter(Boolean) : [];
    if (!t && !list.length) throw new Error('内容为空');
    if (!child || !child.stdin || child.stdin.destroyed || !child.stdin.writable) {
      throw new Error('当前 sayhand 不是由本插件启动的，无法输入文字。请先点「停止」，再从面板点「开始」。');
    }
    if (list.length) {
      child.stdin.write('/send ' + JSON.stringify({ text: t, files: list }) + '\n');
      pushLog('> [附件 ' + list.length + '] ' + t);
    } else {
      child.stdin.write(t + '\n');
      pushLog('> ' + t);
    }
    return true;
  }

  function providerIds() {
    const ids = ['openai', 'deepseek'];
    for (const line of readText(settingsPath).split(/\r?\n/)) {
      const m = line.match(/^\s*\[provider\.([^\]]+)\]\s*(?:#.*)?$/);
      if (m) {
        const id = m[1].trim();
        if (id && !ids.some((x) => x.toLowerCase() === id.toLowerCase())) ids.push(id);
      }
    }
    return ids;
  }

  function customProviderList() {
    return providerIds().filter((id) => !PROVIDERS.includes(id.toLowerCase())).map((id) => {
      const sec = 'provider.' + id;
      const keyEnv = keyEnvFor(settingsPath, id);
      const envMap = parseEnv(readText(envPath));
      return {
        id,
        api: readSectionString(settingsPath, sec, 'api') || 'openai',
        url: readSectionString(settingsPath, sec, 'url') || '',
        model: readSectionString(settingsPath, sec, 'model') || '',
        hasKey: !!(envMap.get(keyEnv) || process.env[keyEnv]),
      };
    });
  }

  function writeCustomProvider(body) {
    if (!dir || !isSayhandDir(dir)) throw new Error('还没找到 sayhand.exe：请先安装 sayhand');
    if (livePid()) throw new Error('sayhand 正在运行，先停止再修改服务商');
    const id = String((body && body.id) || '').trim();
    if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,31}$/.test(id)) throw new Error('Provider ID 只能使用字母、数字、下划线和短横线，且以字母或数字开头（最多 32 个字符）');
    if (PROVIDERS.includes(id.toLowerCase())) throw new Error('Provider ID 不能用 openai 或 deepseek，直接选内置的即可');
    const api = String((body && body.api) || 'openai').toLowerCase();
    if (!['openai', 'deepseek'].includes(api)) throw new Error('API 协议只支持 openai 或 deepseek');
    let url = String((body && body.url) || '').trim().replace(/\/+$/, '');
    if (!/^https?:\/\/[^\s"']+$/i.test(url)) throw new Error('API 地址需要是 http:// 或 https:// 开头的 URL');
    const model = String((body && body.model) || '').trim();
    if (!model) throw new Error('模型 ID 不能为空');
    if (/[\r\n"]/.test(model) || model.length > 200) throw new Error('模型 ID 不合法');
    const sec = 'provider.' + id;
    const keyEnv = readSectionString(settingsPath, sec, 'key_env') || (id.toUpperCase().replace(/[^A-Z0-9]/g, '_') + '_API_KEY');
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(keyEnv)) throw new Error('API Key 的环境变量名不合法');
    const rawKey = body && body.key != null ? String(body.key).trim() : '';
    if (rawKey && (/[\s\r\n]/.test(rawKey) || rawKey.length > 512)) throw new Error('API Key 不能包含空白或换行，也不能超过 512 个字符');
    const text = readText(settingsPath);
    const eol = text.includes('\r\n') ? '\r\n' : '\n';
    const lines = text.split(/\r?\n/);
    const secLines = [
      '[provider.' + id + ']',
      'api = "' + api + '"',
      'url = "' + url + '"',
      'key_env = "' + keyEnv + '"',
      'model = "' + model + '"',
      'live = ""',
      'transcribe = "' + (api === 'deepseek' ? 'deepseek' : 'openai') + '"',
    ];
    const out = [];
    let skipping = false;
    let replaced = false;
    for (const line of lines) {
      const h = line.match(/^\s*\[([^\]]+)\]\s*(?:#.*)?$/);
      if (h) {
        if (h[1].trim() === sec) {
          skipping = true;
          replaced = true;
          continue;
        }
        if (skipping) {
          out.push(...secLines, '');
          skipping = false;
        }
      }
      if (!skipping) out.push(line);
    }
    if (skipping) out.push(...secLines, '');
    if (!replaced) {
      while (out.length && out[out.length - 1] === '') out.pop();
      out.push('', ...secLines, '');
    }
    fs.writeFileSync(settingsPath, out.join(eol), 'utf8');
    if (rawKey) writeEnvKey(envPath, keyEnv, rawKey);
    writeProvider(settingsPath, id);
    return id;
  }

  function saveConfig(body) {
    if (!dir || !isSayhandDir(dir)) throw new Error('还没找到 sayhand.exe：请先安装 sayhand，并在面板「运行状态」里填写它的程序目录');
    if (body.provider !== undefined) {
      const p = String(body.provider);
      if (!providerIds().some((x) => x.toLowerCase() === p.toLowerCase())) throw new Error('未知服务商：' + p);
      if (p !== readProvider(settingsPath)) writeProvider(settingsPath, p);
    }
    const provider = readProvider(settingsPath);
    const rawKey = body.key;
    if (rawKey !== undefined && rawKey !== null && String(rawKey).trim() !== '') {
      const k = String(rawKey).trim();
      if (/[\s\r\n]/.test(k)) throw new Error('API Key 不能包含空白或换行');
      if (k.length > 512) throw new Error('API Key 太长');
      const keyName = keyEnvFor(settingsPath, provider);
      writeEnvKey(envPath, keyName, k);
    }
    return provider;
  }

  function saveHotkeys(body) {
    if (!dir || !isSayhandDir(dir)) throw new Error('还没找到 sayhand.exe：请先安装 sayhand，并在面板「运行状态」里填写它的程序目录');
    if (livePid()) throw new Error('sayhand 正在运行，先停止再修改快捷键');
    const patch = body && body.hotkeys && typeof body.hotkeys === 'object' ? body.hotkeys : body;
    const current = readHotkeys(settingsPath);
    const next = normalizeHotkeys(patch, current);
    writeHotkeys(settingsPath, next);
    return next;
  }

  function saveOptions(body) {
    if (!dir || !isSayhandDir(dir)) throw new Error('还没找到 sayhand.exe：请先安装 sayhand，并在面板「运行状态」里填写它的程序目录');
    if (livePid()) throw new Error('sayhand 正在运行，先停止再修改模型设置');
    const provider = readProvider(settingsPath);
    const next = readOptions(settingsPath, provider);
    if (body.model !== undefined) {
      const m = String(body.model).trim();
      if (!m) throw new Error('模型名不能为空');
      if (/[\r\n"]/.test(m) || m.length > 200) throw new Error('模型名不合法');
      next.model = m;
    }
    if (body.keepTokens !== undefined) {
      const n = Number(body.keepTokens);
      if (!Number.isInteger(n) || n < 1000 || n > 10000000) {
        throw new Error('上下文大小 keep_tokens 需为 1000–10000000 的整数');
      }
      next.keepTokens = n;
    }
    if (body.effort !== undefined) {
      const e = String(body.effort).trim().toLowerCase();
      const apiName = readSectionString(settingsPath, 'provider.' + provider, 'api') || provider;
      const allowed = apiName === 'deepseek' ? ['none', 'low', 'high', 'max'] : ['none', 'low', 'medium', 'high'];
      if (!allowed.includes(e)) throw new Error('思考程度 effort 只支持：' + allowed.join(' / '));
      next.effort = e;
    }
    // 这些选项不再单独暴露：多轮记忆、跨重启持久化、日志文本始终开启，导出和恢复才能可靠工作。
    next.session = true;
    next.logText = true;
    next.persist = true;
    if (body.autoCompact !== undefined) next.autoCompact = body.autoCompact === true || body.autoCompact === 'true';
    if (body.compactPercent !== undefined) {
      const n = Number(body.compactPercent);
      if (!Number.isFinite(n) || n < 5 || n > 100) throw new Error('自动压缩阈值需为 5–100 的百分比');
      next.compactPercent = Math.round(n);
    }
    if (body.contextDisplay !== undefined) {
      const d = String(body.contextDisplay);
      if (!['off', 'percent', 'tokens', 'both'].includes(d)) throw new Error('上下文显示只支持 off / percent / tokens / both');
      next.contextDisplay = d;
    }
    if (body.replyColor !== undefined) {
      const c = String(body.replyColor || '').trim();
      if (c && !/^#[0-9a-fA-F]{6}$/.test(c)) throw new Error('回复文字颜色需为 #RRGGBB');
      next.replyColor = c || '#ffffff';
    }
    if (body.replySize !== undefined) {
      const n = Number(body.replySize);
      if (!Number.isFinite(n) || (n !== 0 && (n < 8 || n > 72))) throw new Error('回复字体大小需为 0（原版）或 8–72 像素');
      next.replySize = Math.round(n);
    }
    if (body.replyX !== undefined || body.replyY !== undefined) {
      const x = Math.round(Number(body.replyX !== undefined ? body.replyX : next.replyX));
      const y = Math.round(Number(body.replyY !== undefined ? body.replyY : next.replyY));
      if (!Number.isFinite(x) || !Number.isFinite(y) || x < -1 || y < -1 || x > 20000 || y > 20000) throw new Error('回复位置需为 -1（自动）或 0–20000 的像素坐标');
      if (x < 0 || y < 0) {
        next.replyX = -1;
        next.replyY = -1;
      } else {
        next.replyX = x;
        next.replyY = y;
      }
    }
    // 位置不再暴露在设置里：始终自动，用户拖动后的位置由运行中的 sayhand 记住。
    next.replyX = -1;
    next.replyY = -1;
    const sec = 'provider.' + provider;
    const entries = [
      { key: 'model', literal: JSON.stringify(next.model) },
      { key: 'keep_tokens', literal: String(next.keepTokens) },
      { key: 'effort', literal: JSON.stringify(next.effort) },
    ];
    writeSectionEntries(settingsPath, sec, entries);
    writeSectionEntries(settingsPath, 'model', [{ key: 'session', literal: next.session ? 'true' : 'false' }]);
    writeSectionEntries(settingsPath, 'log', [{ key: 'text', literal: next.logText ? 'true' : 'false' }]);
    writeSectionEntries(settingsPath, 'context', [
      { key: 'persist', literal: next.persist ? 'true' : 'false' },
      { key: 'auto_compact', literal: next.autoCompact ? 'true' : 'false' },
      { key: 'compact_percent', literal: String(next.compactPercent) },
      { key: 'display', literal: JSON.stringify(next.contextDisplay) },
    ]);
    writeSectionEntries(settingsPath, 'appearance', [
      { key: 'reply_color', literal: JSON.stringify(next.replyColor) },
      { key: 'reply_size', literal: String(next.replySize) },
      { key: 'reply_x', literal: String(next.replyX) },
      { key: 'reply_y', literal: String(next.replyY) },
    ]);
    return readOptions(settingsPath, provider);
  }

  /** 用当前服务商的 API Key 向 /models 要模型列表。Key 只在本机请求头里用，不回传。 */
  async function listModels(body) {
    if (!dir || !isSayhandDir(dir)) throw new Error('还没找到 sayhand.exe：请先安装 sayhand，并在面板「运行状态」里填写它的程序目录');
    const wanted = String((body && body.provider) || '');
    const provider = providerIds().find((x) => x.toLowerCase() === wanted.toLowerCase()) || readProvider(settingsPath);
    const envMap = parseEnv(readText(envPath));
    const keyEnv = keyEnvFor(settingsPath, provider);
    const key = process.env[keyEnv] || envMap.get(keyEnv);
    if (!key) throw new Error('还没有配置 ' + keyEnv + '，先在「模型与 API Key」里保存 Key');
    const base = readSectionString(settingsPath, 'provider.' + provider, 'url') ||
      (provider === 'deepseek' ? 'https://api.deepseek.com' : 'https://api.openai.com/v1');
    const url = base.replace(/\/+$/, '') + '/models';
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    try {
      const res = await fetch(url, {
        headers: { authorization: 'Bearer ' + key, accept: 'application/json' },
        signal: ctrl.signal,
      });
      if (!res.ok) {
        const t = await res.text().catch(() => '');
        throw new Error('获取模型列表失败：HTTP ' + res.status + (t ? ' · ' + t.replace(/\s+/g, ' ').slice(0, 200) : ''));
      }
      const j = await res.json();
      const arr = Array.isArray(j.data) ? j.data : Array.isArray(j.models) ? j.models : [];
      const models = [...new Set(arr
        .map((x) => (typeof x === 'string' ? x : x && (x.id || x.name || x.model)))
        .filter((x) => typeof x === 'string' && x))]
        .sort();
      if (!models.length) throw new Error('服务商返回的模型列表是空的');
      return { ok: true, provider, models, fetchedAt: Date.now() };
    } catch (e) {
      if (e && e.name === 'AbortError') throw new Error('获取模型列表超时（15 秒）');
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }

  /** 某一天的运行日志：从 sayhand 的 run-*.jsonl 还原，日期按文件名（本机时间）归属。 */
  function readLogLines(dayArg) {
    const day = /^\d{4}-\d{2}-\d{2}$/.test(String(dayArg || '')) ? String(dayArg) : beijingDateKey();
    const out = [];
    try {
      if (!dir) return { ok: true, date: day, lines: [] };
      const logDirName = readSectionString(settingsPath, 'log', 'dir') || 'logs';
      const logDir = path.isAbsolute(logDirName) ? logDirName : path.join(dir, logDirName);
      const files = fs.readdirSync(logDir)
        .map((name) => {
          const m = name.match(/^run-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})-\d+(?:\.\d+)?\.jsonl$/);
          if (!m) return null;
          return {
            name,
            full: path.join(logDir, name),
            date: m[1] + '-' + m[2] + '-' + m[3],
            startWall: Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6])),
          };
        })
        .filter((f) => f && f.date === day)
        .sort((a, b) => a.name.localeCompare(b.name));
      if (!files.length) return { ok: true, date: day, lines: [] };
      const prefs = readPrefs();
      const clearedAt = Number(prefs.logsClearedAt || 0);
      const clearFile = String(prefs.logsClearFile || '');
      const clearT = Number(prefs.logsClearT || 0);
      const clearedWall = clearedAt ? clearedAt + 8 * 3600 * 1000 : 0;
      const clearDate = clearedAt ? beijingDateKey(new Date(clearedAt)) : '';
      const textOf = (v) => {
        if (typeof v === 'string') return v;
        if (v && typeof v.chars === 'number') return '（未记录文本，' + v.chars + ' 字）';
        return '（无文本）';
      };
      for (const file of files) {
        // 清空日志只清“清空当天”的日志；更早日期的历史仍可通过日期选择查看。
        if (clearedWall && file.date === clearDate && file.startWall < clearedWall - 2000 && file.name !== clearFile) continue;
        const size = fs.statSync(file.full).size;
        const start = Math.max(0, size - 2 * 1024 * 1024);
        const fd = fs.openSync(file.full, 'r');
        let chunk = '';
        try {
          const buf = Buffer.alloc(size - start);
          fs.readSync(fd, buf, 0, buf.length, start);
          chunk = buf.toString('utf8');
        } finally {
          fs.closeSync(fd);
        }
        const lines = chunk.split(/\r?\n/);
        if (start > 0) lines.shift();
        for (const line of lines) {
          if (!line.trim()) continue;
          let j;
          try {
            j = JSON.parse(line);
          } catch {
            continue;
          }
          if (file.name === clearFile && typeof j.t === 'number' && j.t <= clearT) continue;
          const ev = j.ev;
          let text = null;
          if (ev === 'heard' || ev === 'said') text = '你：' + textOf(j.text);
          else if (ev === 'live_said') text = '你（Live）：' + textOf(j.text);
          else if (ev === 'call') {
            if (typeof j.action === 'string') text = '动作：' + j.action;
            else if (j.action && typeof j.action === 'object') text = '动作：' + (j.action.name || '?') + '（内容未记录，' + (j.action.chars || 0) + ' 字）';
          } else if (ev === 'ask') text = '→ 请求模型' + (j.quick ? '（快速文本）' : '（' + (j.images || 0) + ' 张图）');
          else if (ev === 'answered') text = '← 模型已返回' + (j.ms !== undefined ? '（' + j.ms + ' ms）' : '');
          else if (ev === 'ask_failed') text = '✗ 请求失败：' + (j.error || '');
          else if (ev === 'task_end') {
            if (j.why !== '清空会话') text = '任务结束：' + (j.why || '');
          } else if (ev === 'session_open') text = '会话开始';
          else if (ev === 'session_closed') text = '会话结束：' + (j.why || '');
          else if (ev === 'start') text = '启动：' + (j.model || '') + (j.provider ? ' @ ' + j.provider : '');
          else if (ev === 'exit') text = '退出';
          else if (ev === 'compact') text = '上下文已压缩（' + (j.why || '') + '）';
          else if (ev === 'anew' && j.why !== 'clear') text = '上下文已重置：' + (j.why || '');
          else if (ev === 'session_clear') continue;
          else if (ev === 'confirm_asked') text = '等待确认：' + textOf(j.what);
          else if (ev === 'confirm_answer') text = '确认：' + (j.yes ? '同意' : '拒绝');
          if (text !== null) {
            const ts = file.startWall + (Number(j.t) || 0);
            const hms = new Date(ts).toISOString().slice(11, 19);
            out.push('[' + hms + '] ' + text);
          }
        }
      }
    } catch {
      /* 读取失败就返回已有的日志 */
    }
    return { ok: true, date: day, lines: out.slice(-400) };
  }

  /** 用自定义 API 的草稿地址和 Key 拉取模型列表，不要求先保存。 */
  async function fetchCustomModels(body) {
    let url = String((body && body.url) || '').trim().replace(/\/+$/, '');
    if (!/^https?:\/\/[^\s"']+$/i.test(url)) throw new Error('请先填写 http:// 或 https:// 开头的 API 地址');
    let key = String((body && body.key) || '').trim();
    if (!key) {
      const id = String((body && body.id) || '').trim();
      if (id) {
        const envName = keyEnvFor(settingsPath, id);
        const envMap = parseEnv(readText(envPath));
        key = process.env[envName] || envMap.get(envName) || '';
      }
    }
    if (!key) throw new Error('请先填写 API 密钥，再获取可用模型');
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    try {
      const res = await fetch(url + '/models', {
        headers: { authorization: 'Bearer ' + key, accept: 'application/json' },
        signal: ctrl.signal,
      });
      const text = await res.text().catch(() => '');
      if (!res.ok) throw new Error('获取模型列表失败：HTTP ' + res.status + (text ? ' · ' + text.replace(/\s+/g, ' ').slice(0, 200) : ''));
      let j;
      try {
        j = JSON.parse(text);
      } catch {
        throw new Error('获取模型列表失败：返回的不是 JSON');
      }
      const arr = Array.isArray(j.data) ? j.data : Array.isArray(j.models) ? j.models : [];
      const visionFrom = (x) => {
        if (!x || typeof x !== 'object') return null;
        if (x.vision === true || x.supports_vision === true || (x.capabilities && x.capabilities.vision === true)) return true;
        if (x.vision === false || x.supports_vision === false || (x.capabilities && x.capabilities.vision === false)) return false;
        const lists = [x.input_modalities, x.inputModalities, x.architecture && x.architecture.input_modalities, x.architecture && x.architecture.inputModalities, x.modalities && x.modalities.input];
        for (const l of lists) {
          if (Array.isArray(l)) return l.map((s) => String(s).toLowerCase()).some((s) => s === 'image' || s === 'images' || s === 'vision');
        }
        const modality = String((x.architecture && x.architecture.modality) || '');
        if (modality) return /image/i.test(modality);
        return null;
      };
      const seen = new Map();
      for (const x of arr) {
        const id = typeof x === 'string' ? x : x && (x.id || x.name || x.model);
        if (typeof id !== 'string' || !id.trim()) continue;
        const vision = typeof x === 'string' ? null : visionFrom(x);
        if (!seen.has(id)) seen.set(id, { id, vision });
      }
      const models = [...seen.values()].sort((a, b) => a.id.localeCompare(b.id));
      if (!models.length) throw new Error('服务商返回的模型列表是空的');
      return { ok: true, models, fetchedAt: Date.now() };
    } catch (e) {
      if (e && e.name === 'AbortError') throw new Error('获取模型列表超时（15 秒）');
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }

  /** 读最近一次运行的 JSONL 日志，整理成「你说的话 / 模型动作 / 请求与返回」的会话记录。 */
  function readTranscript(all) {
    if (!dir) {
      return { ok: true, file: null, textEnabled: false, entries: [], note: '还没有找到 sayhand 目录，先在「运行状态」里填写 sayhand.exe 所在的目录' };
    }
    const logDirName = readSectionString(settingsPath, 'log', 'dir') || 'logs';
    const logDir = path.isAbsolute(logDirName) ? logDirName : path.join(dir, logDirName);
    const textEnabled = readOptions(settingsPath, readProvider(settingsPath)).logText;
    let files = [];
    try {
      files = fs.readdirSync(logDir)
        .filter((n) => /^run-\d{8}-\d{6}-\d+(?:\.\d+)?\.jsonl$/.test(n))
        .map((n) => ({ name: n, full: path.join(logDir, n), mtime: fs.statSync(path.join(logDir, n)).mtimeMs }))
        .sort((a, b) => b.mtime - a.mtime);
    } catch {
      /* 目录不存在 = 还没运行过 */
    }
    if (!files.length) return { ok: true, file: null, textEnabled, entries: [], note: '还没有运行日志' };
    const chosen = all ? files.slice(0, 30).reverse() : [files[0]];
    const prefs = readPrefs();
    const clearedAt = Number(prefs.logsClearedAt || 0);
    const clearFile = String(prefs.logsClearFile || '');
    const clearT = Number(prefs.logsClearT || 0);
    const textOf = (v) => {
      if (typeof v === 'string') return v;
      if (v && typeof v.chars === 'number') return '（未记录文本，' + v.chars + ' 字）';
      return '（无文本）';
    };
    const entries = [];
    const raw = [];
    const clearedWall = clearedAt ? clearedAt + 8 * 3600 * 1000 : 0;
    for (const file of chosen) {
      if (clearedWall) {
        const fm = file.name.match(/^run-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})-/);
        if (fm) {
          const startWall = Date.UTC(Number(fm[1]), Number(fm[2]) - 1, Number(fm[3]), Number(fm[4]), Number(fm[5]), Number(fm[6]));
          if (startWall < clearedWall - 2000 && file.name !== clearFile) continue;
        } else if (file.mtimeMs < clearedAt - 2000) continue;
      }
      const size = fs.statSync(file.full).size;
      const start = Math.max(0, size - (all ? 2 * 1024 * 1024 : 256 * 1024));
      const fd = fs.openSync(file.full, 'r');
      let chunk = '';
      try {
        const buf = Buffer.alloc(size - start);
        fs.readSync(fd, buf, 0, buf.length, start);
        chunk = buf.toString('utf8');
      } finally {
        fs.closeSync(fd);
      }
      const lines = chunk.split(/\r?\n/);
      if (start > 0) lines.shift();
      for (const line of lines) {
        if (!line.trim()) continue;
        let j;
        try {
          j = JSON.parse(line);
        } catch {
          continue;
        }
        if (file.name === clearFile && typeof j.t === 'number' && j.t <= clearT) continue;
        raw.push(j);
        const ev = j.ev;
        let text = null;
        if (ev === 'heard' || ev === 'said') text = '你：' + textOf(j.text);
        else if (ev === 'live_said') text = '你（Live）：' + textOf(j.text);
        else if (ev === 'call') {
          if (typeof j.action === 'string') text = '动作：' + j.action;
          else if (j.action && typeof j.action === 'object') {
            text = '动作：' + (j.action.name || '?') + '（内容未记录，' + (j.action.chars || 0) + ' 字）';
          }
        } else if (ev === 'ask') {
          text = '→ 请求模型' + (j.quick ? '（快速文本）' : '（' + (j.images || 0) + ' 张图）');
        } else if (ev === 'answered') {
          text = '← 模型已返回' + (j.ms !== undefined ? '（' + j.ms + ' ms）' : '');
        } else if (ev === 'ask_failed') text = '✗ 请求失败：' + (j.error || '');
        else if (ev === 'task_end') {
          if (j.why !== '清空会话') text = '任务结束：' + (j.why || '');
        }
        else if (ev === 'session_open') text = '会话开始';
        else if (ev === 'session_closed') text = '会话结束：' + (j.why || '');
        else if (ev === 'start') text = '启动：' + (j.model || '') + ' @ ' + (j.provider || '');
        else if (ev === 'exit') text = '退出';
        else if (ev === 'confirm_asked') text = '等待确认：' + textOf(j.what);
        else if (ev === 'confirm_answer') text = '确认：' + (j.yes ? '同意' : '拒绝');
        if (text !== null) entries.push({ t: j.t, ev, text });
      }
    }
    const contextCalls = [];
    try {
      const saved = JSON.parse(fs.readFileSync(path.join(logDir, 'context.json'), 'utf8'));
      let pending = [];
      for (const s of saved.items || []) {
        let o;
        try {
          o = typeof s === 'string' ? JSON.parse(s) : s;
        } catch {
          continue;
        }
        if (o.type === 'reasoning') {
          const txt = (o.content || []).filter((c) => c && (c.type === 'reasoning_text' || typeof c.text === 'string')).map((c) => c.text || '').join('\n').trim();
          if (txt) pending.push(txt);
        } else if (o.type === 'function_call') {
          let args = o.arguments;
          try {
            args = typeof args === 'string' ? JSON.parse(args) : args;
          } catch {
            /* 保留原始字符串 */
          }
          contextCalls.push({ name: o.name || 'action', args, reasoning: pending.join('\n\n'), output: '' });
          pending = [];
        } else if (o.type === 'function_call_output') {
          const last = [...contextCalls].reverse().find((c) => !c.output);
          if (last) last.output = String(o.output == null ? '' : o.output);
        } else if (o.role === 'user') {
          pending = [];
        }
      }
    } catch {
      /* 没有 context.json 时只用日志里的动作文本 */
    }
    // Match the saved context to the newest calls first, so older runs never steal the latest reasoning.
    const callLog = [];
    for (const j of raw) {
      if (j.ev !== 'call') continue;
      const rawAction = typeof j.action === 'string' ? j.action : JSON.stringify(j.action || '');
      const m = rawAction.match(/^([a-z_]+)/);
      let replyText = '';
      if (m && m[1] === 'reply') {
        const s = rawAction.match(/^reply\(("(?:[^"\\]|\\.)*")/);
        if (s) {
          try {
            replyText = JSON.parse(s[1]);
          } catch {
            replyText = s[1];
          }
        }
      }
      callLog.push({ j, rawAction, name: m ? m[1] : '', replyText });
    }
    const assigned = new Map();
    let hi = contextCalls.length - 1;
    for (let li = callLog.length - 1; li >= 0; li--) {
      const item = callLog[li];
      if (!item.name || item.rawAction === 'wait(User)') continue;
      for (let k = hi; k >= 0; k--) {
        const c = contextCalls[k];
        if (c.name !== item.name) continue;
        if (item.name === 'reply') {
          const savedText = c.args && typeof c.args === 'object' ? String(c.args.text || '') : '';
          if (!savedText || (savedText !== item.replyText && !savedText.startsWith(item.replyText))) continue;
        }
        assigned.set(li, c);
        hi = k - 1;
        break;
      }
    }
    const messages = [];
    let callIndex = 0;
    for (const j of raw) {
      const ev = j.ev;
      if (ev === 'said' || ev === 'live_said') {
        messages.push({ role: 'user', text: textOf(j.text) });
      } else if (ev === 'call') {
        const li = callIndex++;
        const item = callLog[li];
        const rawAction = item ? item.rawAction : '';
        if (rawAction === 'wait(User)') continue;
        const lname = item ? item.name : '';
        const call = assigned.get(li) || null;
        const name = call ? call.name : lname || 'action';
        const args = call ? call.args : null;
        const reasoning = call ? call.reasoning : '';
        if (name === 'reply') {
          let text = args && typeof args === 'object' ? String(args.text || '') : '';
          if (!text) {
            text = item ? item.replyText : '';
          }
          messages.push({ role: 'assistant', kind: 'reply', text: text || rawAction, reasoning });
        } else {
          messages.push({ role: 'assistant', kind: 'action', name, args: args != null ? args : rawAction, reasoning, output: call ? call.output : '' });
        }
      } else if (ev === 'task_end') {
        if (j.why !== '清空会话') messages.push({ role: 'system', text: '任务结束：' + (j.why || '') });
      } else if (ev === 'session_open') {
        messages.push({ role: 'system', text: '会话开始' });
      } else if (ev === 'session_closed') {
        messages.push({ role: 'system', text: '会话结束：' + (j.why || '') });
      } else if (ev === 'compact' || ev === 'anew' || ev === 'session_clear') {
        if (ev === 'session_clear' || (ev === 'anew' && j.why === 'clear')) continue;
        messages.push({ role: 'system', text: ev === 'compact' ? '上下文已压缩' : ev === 'anew' ? '上下文已重置' : '会话已清空' });
      }
    }
    return {
      ok: true,
      file: all ? chosen.map((f) => f.name).join(', ') : files[0].name,
      textEnabled,
      entries: all ? entries.slice(-5000) : entries.slice(-200),
      messages: messages.slice(-500),
      truncated: entries.length > (all ? 5000 : 200),
    };
  }

  /** 当前运行的累计花费（人民币）与缓存命中率，来自 sayhand 的 JSONL 日志。 */
  function readRunStats(dayArg) {
    const empty = { date: '', usd: 0, cny: 0, cachePercent: 0, answers: 0, tokens: 0 };
    try {
      if (!dir) return empty;
      const logDirName = readSectionString(settingsPath, 'log', 'dir') || 'logs';
      const logDir = path.isAbsolute(logDirName) ? logDirName : path.join(dir, logDirName);
      const files = fs.readdirSync(logDir)
        .filter((n) => /^run-\d{8}-\d{6}-\d+(?:\.\d+)?\.jsonl$/.test(n))
        .map((n) => ({ name: n, full: path.join(logDir, n), mtimeMs: fs.statSync(path.join(logDir, n)).mtimeMs }))
        .sort((a, b) => b.mtimeMs - a.mtimeMs);
      if (!files.length) return empty;
      const rm = files[0].name.match(/^run-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})-/);
      if (!rm) return empty;
      // 文件名和 costs.jsonl 的 at 都使用本机（北京时间）墙钟；按 UTC 字段保存即可直接比较和判断星期/小时。
      const startMs = Date.UTC(Number(rm[1]), Number(rm[2]) - 1, Number(rm[3]), Number(rm[4]), Number(rm[5]), Number(rm[6]));
      const wallMs = (s) => {
        const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/);
        return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6])) : NaN;
      };
      const costFile = path.join(logDir, 'costs.jsonl');
      if (!fs.existsSync(costFile)) return empty;
      let usd = 0;
      let cny = 0;
      let input = 0;
      let cached = 0;
      let answers = 0;
      let tokens = 0;
      const today = /^\d{4}-\d{2}-\d{2}$/.test(String(dayArg || '')) ? String(dayArg) : beijingDateKey();
      const cacheResetAt = Number(readPrefs().cacheResetAt || 0);
      const cacheResetDate = cacheResetAt ? beijingDateKey(new Date(cacheResetAt)) : '';
      const cacheResetWall = cacheResetAt ? cacheResetAt + 8 * 3600 * 1000 : 0;
      for (const line of fs.readFileSync(costFile, 'utf8').split(/\r?\n/)) {
        if (!line.trim()) continue;
        let j;
        try {
          j = JSON.parse(line);
        } catch {
          continue;
        }
        const atMs = wallMs(j.at);
        if (!Number.isFinite(atMs) || String(j.at || '').slice(0, 10) !== today) continue;
        usd += Number(j.usd) || 0;
        const info = j.info || {};
        const model = String(info.model || '').toLowerCase();
        const isModel = j.kind === 'model';
        if (isModel) {
          answers += 1;
          const u = info.usage || {};
          const inTokens = Number(u.in) || 0;
          const cachedTokens = Number(u.cached) || 0;
          if (!(today === cacheResetDate && cacheResetWall && atMs < cacheResetWall)) {
            input += inTokens;
            cached += cachedTokens;
          }
          if (atMs >= startMs) tokens = inTokens + (Number(u.out) || 0);
        }
        let cost;
        if (isModel && model.includes('deepseek')) {
          // 官方中文价目表（元 / 百万 tokens）：空闲时段。高峰（北京时间工作日 9-12、14-18）翻倍。
          const pro = model.includes('pro');
          let hit = pro ? 0.15 : 0.02;
          let miss = pro ? 4.5 : 1;
          let out = pro ? 13.5 : 4;
          const d = new Date(atMs);
          const wd = d.getUTCDay();
          const hr = d.getUTCHours();
          const peak = wd >= 1 && wd <= 5 && ((hr >= 9 && hr < 12) || (hr >= 14 && hr < 18));
          if (peak) {
            hit *= 2;
            miss *= 2;
            out *= 2;
          }
          const tier = info.tier === 'fast' || info.tier === 'priority' ? 2 : 1;
          const u = info.usage || {};
          const cachedTokens = Number(u.cached) || 0;
          const write = Number(u.written) || 0;
          const plain = Math.max(0, (Number(u.in) || 0) - cachedTokens - write);
          cost = ((plain * miss + cachedTokens * hit + write * miss + (Number(u.out) || 0) * out) / 1e6) * tier;
        } else if (j.kind === 'transcribe' && model.includes('deepseek')) {
          // 官方中文价目表：DeepSeek ASR 限时 5 折 0.39 元/小时。
          cost = 0.39 * ((Number(info.seconds) || 0) / 3600);
        } else {
          cost = (Number(j.usd) || 0) * USD_CNY;
        }
        cny += cost;
      }
      return { date: today, usd, cny, cachePercent: input > 0 ? Math.round((cached / input) * 100) : 0, answers, tokens, cacheResetAt: today === cacheResetDate ? cacheResetAt : 0 };
    } catch {
      return empty;
    }
  }

  function setLocation(input) {
    if (livePid()) throw new Error('sayhand 正在运行，先停止再修改目录');
    let d = String(input == null ? '' : input).trim().replace(/^"|"$/g, '');
    if (!d) throw new Error('目录不能为空');
    if (/sayhand\.exe$/i.test(d)) d = path.dirname(d);
    const abs = path.resolve(d);
    let stat = null;
    try {
      stat = fs.statSync(abs);
    } catch {
      /* 下面统一报错 */
    }
    if (!stat || !stat.isDirectory()) throw new Error('目录不存在：' + abs);
    if (!isSayhandDir(abs)) throw new Error('这个目录里没有 sayhand.exe：' + abs);
    dir = abs;
    exePath = path.join(dir, 'sayhand.exe');
    settingsPath = path.join(dir, 'settings.toml');
    envPath = path.join(dir, '.env');
    logs = [];
    exitInfo = null;
    savePrefs({ sayhandDir: dir });
    return dir;
  }

  function chooseSavePath(defaultName) {
    return new Promise((resolve, reject) => {
      const script = path.join(PLUGIN_DIR, 'save-dialog.ps1');
      const shells = [process.env.DSH_PWSH, 'D:\\PowerShell\\7\\pwsh.exe', 'pwsh.exe', 'powershell.exe'].filter(Boolean);
      const shell = shells.find((x) => (x.includes('\\') ? fs.existsSync(x) : true));
      if (!shell || !fs.existsSync(script)) return reject(new Error('找不到保存对话框脚本'));
      execFile(shell, ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', script, '-DefaultName', defaultName], { windowsHide: true, encoding: 'utf8' }, (err, stdout, stderr) => {
        if (err) {
          if (err.code === 2) return resolve('');
          return reject(new Error(String(stderr || err.message || err).trim()));
        }
        resolve(String(stdout || '').trim());
      });
    });
  }

  const routes = [
    {
      path: '/dsh-sayhand/status',
      method: 'GET',
      run: () => buildStatus(),
    },
    {
      path: '/dsh-sayhand/config',
      method: 'POST',
      run: (body) => {
        if (livePid()) throw new Error('sayhand 正在运行，先停止再修改设置');
        saveConfig(body);
        return buildStatus();
      },
    },
    {
      path: '/dsh-sayhand/custom-provider',
      method: 'POST',
      run: (body) => {
        writeCustomProvider(body);
        return buildStatus();
      },
    },
    {
      path: '/dsh-sayhand/custom-models',
      method: 'POST',
      run: (body) => fetchCustomModels(body),
    },
    {
      path: '/dsh-sayhand/options',
      method: 'POST',
      run: (body) => {
        saveOptions(body);
        return buildStatus();
      },
    },
    {
      path: '/dsh-sayhand/location',
      method: 'POST',
      run: (body) => {
        setLocation(body.dir);
        return buildStatus();
      },
    },
    {
      path: '/dsh-sayhand/models',
      method: 'POST',
      run: (body) => listModels(body),
    },
    {
      path: '/dsh-sayhand/transcript',
      method: 'GET',
      run: () => readTranscript(true),
    },
    {
      path: '/dsh-sayhand/stats',
      method: 'GET',
      run: (_body, request) => {
        let day = '';
        try {
          day = new URL((request && request.url) || '/', 'http://127.0.0.1').searchParams.get('date') || '';
        } catch {
          /* 没带日期就返回今天 */
        }
        return readRunStats(day);
      },
    },
    {
      path: '/dsh-sayhand/logs',
      method: 'GET',
      run: (_body, request) => {
        let day = '';
        try {
          day = new URL((request && request.url) || '/', 'http://127.0.0.1').searchParams.get('date') || '';
        } catch {
          /* 没带日期就返回今天 */
        }
        return readLogLines(day);
      },
    },
    {
      path: '/dsh-sayhand/start',
      method: 'POST',
      run: (body, request) => {
        const host = request && request.headers && (request.headers.host || request.headers['x-forwarded-host']);
        start(body.execute === true, host ? 'http://' + host : '');
        return buildStatus();
      },
    },
    {
      path: '/dsh-sayhand/hotkeys',
      method: 'POST',
      run: (body) => {
        saveHotkeys(body);
        return buildStatus();
      },
    },
    {
      path: '/dsh-sayhand/stop',
      method: 'POST',
      run: async () => {
        await stop();
        return buildStatus();
      },
    },
    {
      path: '/dsh-sayhand/input',
      method: 'POST',
      run: (body) => {
        sendInput(body.text, body.files);
        return buildStatus();
      },
    },
    {
      path: '/dsh-sayhand/compact',
      method: 'POST',
      run: () => {
        if (!livePid()) throw new Error('sayhand 还没有运行');
        sendInput('/compact');
        return { ok: true };
      },
    },
    {
      path: '/dsh-sayhand/input-box',
      method: 'POST',
      run: (body, request) => {
        const show = body.show !== false;
        savePrefs({ showTextInput: show });
        if (!show) stopOverlay();
        else if (livePid()) {
          const headers = (request && request.headers) || {};
          const host = headers.host || headers['x-forwarded-host'] || '127.0.0.1:37850';
          startOverlay('http://' + host);
        }
        return { ok: true, showTextInput: show };
      },
    },
    {
      path: '/dsh-sayhand/clear-logs',
      method: 'POST',
      run: () => {
        let clearFile = '';
        let clearT = 0;
        try {
          const logDirName = readSectionString(settingsPath, 'log', 'dir') || 'logs';
          const logDir = path.isAbsolute(logDirName) ? logDirName : path.join(dir, logDirName);
          const files = fs.readdirSync(logDir)
            .filter((n) => /^run-\d{8}-\d{6}-\d+(?:\.\d+)?\.jsonl$/.test(n))
            .map((n) => ({ name: n, full: path.join(logDir, n), mtimeMs: fs.statSync(path.join(logDir, n)).mtimeMs }))
            .sort((a, b) => b.mtimeMs - a.mtimeMs);
          if (files.length) {
            clearFile = files[0].name;
            const lines = fs.readFileSync(files[0].full, 'utf8').split(/\r?\n/).reverse();
            for (const line of lines) {
              try {
                const j = JSON.parse(line);
                if (typeof j.t === 'number') {
                  clearT = j.t;
                  break;
                }
              } catch {
                /* 继续往前找 */
              }
            }
          }
        } catch {
          /* 没有日志时只按时间过滤 */
        }
        logs = [];
        try {
          fs.mkdirSync(STATE_DIR, { recursive: true });
          fs.writeFileSync(RUN_LOG_FILE, '', 'utf8');
        } catch {
          /* 清空不了时至少清空内存显示 */
        }
        const now = Date.now();
        savePrefs({ logsClearedAt: now, logsClearFile: clearFile, logsClearT: clearT, cacheResetAt: now, statsResetAt: 0 });
        return buildStatus();
      },
    },
    {
      path: '/dsh-sayhand/clear',
      method: 'POST',
      run: () => {
        // 清 AI 上下文和会话记录；运行日志保留，要清运行日志用“清空日志”。
        let clearFile = '';
        let clearT = 0;
        try {
          const logDirName = readSectionString(settingsPath, 'log', 'dir') || 'logs';
          const logDir = path.isAbsolute(logDirName) ? logDirName : path.join(dir, logDirName);
          const files = fs.readdirSync(logDir)
            .filter((n) => /^run-\d{8}-\d{6}-\d+(?:\.\d+)?\.jsonl$/.test(n))
            .map((n) => ({ name: n, full: path.join(logDir, n), mtimeMs: fs.statSync(path.join(logDir, n)).mtimeMs }))
            .sort((a, b) => b.mtimeMs - a.mtimeMs);
          if (files.length) {
            clearFile = files[0].name;
            const lines = fs.readFileSync(files[0].full, 'utf8').split(/\r?\n/).reverse();
            for (const line of lines) {
              try {
                const j = JSON.parse(line);
                if (typeof j.t === 'number') {
                  clearT = j.t;
                  break;
                }
              } catch {
                /* 继续往前找 */
              }
            }
          }
        } catch {
          /* 没有日志时只按时间过滤 */
        }
        if (livePid()) sendInput('/clear');
        else if (dir) {
          try {
            const logDirName = readSectionString(settingsPath, 'log', 'dir') || 'logs';
            const logDir = path.isAbsolute(logDirName) ? logDirName : path.join(dir, logDirName);
            fs.unlinkSync(path.join(logDir, 'context.json'));
          } catch {
            /* 本来就没有 */
          }
        }
        const now = Date.now();
        savePrefs({ logsClearedAt: now, logsClearFile: clearFile, logsClearT: clearT, cacheResetAt: now, statsResetAt: 0 });
        return { ok: true };
      },
    },
    {
      path: '/dsh-sayhand/export',
      method: 'POST',
      run: async () => {
        const tr = readTranscript(true);
        const stamp = new Date();
        const pad = (n) => String(n).padStart(2, '0');
        const name = 'sayhand-session-' + stamp.getFullYear() + pad(stamp.getMonth() + 1) + pad(stamp.getDate()) + '-' + pad(stamp.getHours()) + pad(stamp.getMinutes()) + pad(stamp.getSeconds()) + '.md';
        const lines = ['# sayhand 会话导出', '', '- 导出时间：' + stamp.toLocaleString('zh-CN'), '- sayhand 目录：' + (dir || '未知'), '- 日志文件：' + (tr.file || '无'), ''];
        if (!tr.entries.length) lines.push('（暂无会话记录）');
        for (const e of tr.entries) lines.push('- ' + (e.t ? e.t + ' ' : '') + e.text);
        lines.push('');
        const outPath = await chooseSavePath(name);
        if (!outPath) return { ok: true, canceled: true, count: tr.entries.length };
        fs.mkdirSync(path.dirname(outPath), { recursive: true });
        fs.writeFileSync(outPath, lines.join('\n'), 'utf8');
        try {
          spawn('explorer.exe', ['/select,' + outPath], { detached: true, stdio: 'ignore' }).unref();
        } catch {
          /* 打开文件夹失败不影响导出结果 */
        }
        return { ok: true, path: outPath, count: tr.entries.length };
      },
    },
  ];

  // 运行日志落盘：已有存档就直接读；第一次升级时从 sayhand 的历史 JSONL 补齐，之后不再重复补。
  try {
    fs.mkdirSync(STATE_DIR, { recursive: true });
    if (fs.existsSync(RUN_LOG_FILE)) {
      logs = fs.readFileSync(RUN_LOG_FILE, 'utf8').split(/\r?\n/).filter(Boolean).slice(-MAX_LOG_LINES);
    } else {
      if (dir) {
        const tr = readTranscript(true);
        logs = tr.entries.slice(-MAX_LOG_LINES).map((e) => e.text);
      }
      fs.writeFileSync(RUN_LOG_FILE, logs.length ? logs.join('\n') + '\n' : '', 'utf8');
    }
  } catch {
    /* 第一次运行或日志目录不可读时保持空日志 */
  }

  ctx.inject(['webServer'], (host) => {
    host.effect(() => {
      for (const spec of routes) {
        host.webServer.register(
          {
            kind: 'exact',
            path: spec.path,
            handler: async (request, response) => {
              if (!allowSameOrigin(request, response)) return;
              if (request.method !== spec.method) {
                sendJson(response, 405, { ok: false, error: '只支持 ' + spec.method });
                return;
              }
              try {
                let body = {};
                if (spec.method === 'POST') {
                  const raw = await readBody(request);
                  if (raw) body = JSON.parse(raw);
                  if (!body || typeof body !== 'object' || Array.isArray(body)) body = {};
                }
                const result = await spec.run(body, request);
                sendJson(response, 200, result);
              } catch (e) {
                const msg = e && e.message ? e.message : String(e);
                const isJsonError = e instanceof SyntaxError;
                sendJson(response, isJsonError ? 400 : 500, {
                  ok: false,
                  error: isJsonError ? '请求体不是合法 JSON：' + msg : msg,
                });
              }
            },
          },
          'dsh-sayhand: ' + spec.path
        );
      }
      // 插件卸载 / DSH 退出时收掉自己起的子进程，避免无人看管的语音会话继续操作电脑。
      return () => {
        const pid = child && child.pid ? child.pid : null;
        stopOverlay();
        savePrefs({ execute: mode });
        if (!pid) return;
        try {
          execFile('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true }, () => {});
        } catch {
          /* 忽略 */
        }
        clearRuntime(pid);
      };
    }, 'dsh-sayhand: routes');
  });
}

export function apply(ctx, config = {}) {
  try {
    if (config && config.enabled === false) return;
    installRoutes(ctx, config);
    ctx.logger?.info?.('[dsh-sayhand] 已挂载；设置页面板接口 /dsh-sayhand/*');
  } catch (e) {
    ctx.logger?.warn?.('[dsh-sayhand] 注册失败：' + (e && e.message ? e.message : e));
  }
}

export default { name, inject, apply };
