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

const VERSION = '1.0.0';
const PLUGIN_DIR = path.dirname(fileURLToPath(import.meta.url));
const STATE_DIR = path.join(process.env.DSH_HOME || path.join(os.homedir(), '.dsh'), 'sayhand-plugin');
const RUNTIME_FILE = path.join(STATE_DIR, 'runtime.json');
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
  if (kind === 'talk') {
    if (keys.length !== 1 || mods.length || !SPARE_KEYS.has(mains[0])) {
      throw new Error('按住说话键只能是不带修饰键的单个键，且不能影响打字：F1–F24、Insert、Home、End、PageUp、PageDown、PrintScreen、Pause、ScrollLock、Apps 之一');
    }
    return mains[0];
  }
  if (mains.length !== 1) throw new Error('快捷键需要一个主键（Ctrl/Alt/Shift/Win 之外），例如 ctrl+alt+f10');
  if (mods.length === 0 && !SPARE_KEYS.has(mains[0])) {
    throw new Error('不带修饰键的快捷键只能用 F1–F24、Insert、Pause 这类不影响打字的键；字母/数字请搭配 Ctrl、Alt、Shift 或 Win');
  }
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
  const talkKey = out.talk;
  const mainOf = (combo) => combo.split('+').filter((k) => !MODIFIER_KEYS.has(k))[0];
  if (mainOf(out.toggle) === talkKey || mainOf(out.confirm) === talkKey) {
    throw new Error('按住说话键不能和开始/结束或确认键共用同一个主键（例如 toggle 用 ctrl+f8 时 talk 不能用 f8）');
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
  const re = new RegExp('^\\s*' + keyRe + '\\s*=\\s*(.+?)\\s*(?:#.*)?$');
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

/** 当前生效服务商的模型、上下文与图片相关选项（带默认值）。 */
function readOptions(settingsPath, provider) {
  const deepseek = provider === 'deepseek';
  const sec = 'provider.' + provider;
  const base = deepseek
    ? { model: 'deepseek-flash', keepTokens: 18000, smallHeight: 0, showPress: true, halves: false }
    : { model: 'gpt-6.1-terra', keepTokens: 32000, smallHeight: 600, showPress: false, halves: false };
  const model = readSectionString(settingsPath, sec, 'model') || base.model;
  return {
    model,
    keepTokens: Math.round(readSectionNumber(settingsPath, sec, 'keep_tokens', base.keepTokens)),
    smallHeight: Math.round(readSectionNumber(settingsPath, sec, 'small_height', base.smallHeight)),
    showPress: deepseek ? readSectionBool(settingsPath, sec, 'show_press', base.showPress) : false,
    halves: deepseek ? readSectionBool(settingsPath, sec, 'halves', base.halves) : false,
    session: readSectionBool(settingsPath, 'model', 'session', true),
    logText: readSectionBool(settingsPath, 'log', 'text', false),
  };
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
  /** @type {string[]} */
  let logs = [];

  function pushLog(line) {
    for (const raw of String(line).split(/\r?\n/)) {
      const s = stripAnsi(raw).trimEnd();
      if (!s) continue;
      logs.push(s);
      if (logs.length > MAX_LOG_LINES) logs.splice(0, logs.length - MAX_LOG_LINES);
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
    const keys = {
      openai: !!(process.env.OPENAI_API_KEY || envMap.get('OPENAI_API_KEY')),
      deepseek: !!(process.env.DEEPSEEK_API_KEY || envMap.get('DEEPSEEK_API_KEY')),
    };
    const pid = livePid();
    const running = !!pid;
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
      hotkeys: readHotkeys(settingsPath),
      defaultHotkeys: { ...DEFAULT_HOTKEYS },
      options: readOptions(settingsPath, provider),
      running,
      pid: pid || null,
      execute: running ? runningMode(pid) : mode,
      startedAt: running && child && pid === child.pid ? startedAt : (running ? (readRuntime()?.startedAt || 0) : 0),
      logs: logs.slice(-160),
      exit: exitInfo,
      recovered: running && !(child && child.pid === pid),
    };
  }

  function start(execute) {
    if (!dir || !isSayhandDir(dir)) throw new Error('还没找到 sayhand.exe：请先安装 sayhand，并在面板「运行状态」里填写它的程序目录');
    if (!fs.existsSync(exePath)) throw new Error('找不到 sayhand.exe：' + exePath);
    if (livePid()) throw new Error('sayhand 已经在运行，先停止再启动');
    logs = [];
    exitInfo = null;
    mode = execute === true;
    savePrefs({ execute: mode });
    startedAt = Date.now();

    const args = mode ? ['run', '--execute'] : ['run'];
    const proc = spawn(exePath, args, {
      cwd: dir,
      env: { ...process.env },
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    child = proc;
    pushLog(mode ? '启动：sayhand run --execute（实操模式）' : '启动：sayhand run（演练模式）');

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
    });

    proc.on('exit', (code, signal) => {
      pushLog(`[进程已退出 code=${code == null ? '-' : code} signal=${signal || '-'}]`);
      exitInfo = { code: code == null ? null : code, signal: signal || null, at: Date.now() };
      if (child === proc) child = null;
      clearRuntime(proc.pid);
    });

    if (proc.pid) saveRuntime(proc.pid, mode);
  }

  function killTree(pid) {
    return new Promise((resolve) => {
      execFile('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true }, (err, stdout, stderr) => {
        resolve({ ok: !err, detail: String(stdout || stderr || (err && err.message) || '').trim() });
      });
    });
  }

  async function stop() {
    const pid = livePid();
    if (!pid) return { stopped: false };
    pushLog('停止：taskkill /PID ' + pid + ' /T /F');
    const r = await killTree(pid);
    if (!r.ok && alive(pid)) throw new Error('停止失败：' + (r.detail || '未知错误'));
    clearRuntime(pid);
    return { stopped: true };
  }

  function sendInput(text) {
    const t = String(text == null ? '' : text).replace(/[\r\n]+/g, ' ').trim();
    if (!t) throw new Error('内容为空');
    if (!child || !child.stdin || child.stdin.destroyed || !child.stdin.writable) {
      throw new Error('当前 sayhand 不是由本插件启动的，无法输入文字。请先点「停止」，再从面板点「开始」。');
    }
    child.stdin.write(t + '\n');
    pushLog('> ' + t);
    return true;
  }

  function saveConfig(body) {
    if (!dir || !isSayhandDir(dir)) throw new Error('还没找到 sayhand.exe：请先安装 sayhand，并在面板「运行状态」里填写它的程序目录');
    if (body.provider !== undefined) {
      const p = String(body.provider);
      if (!PROVIDERS.includes(p)) throw new Error('只支持 openai 或 deepseek');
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
      if (!Number.isInteger(n) || n < 1000 || n > 1000000) {
        throw new Error('上下文大小 keep_tokens 需为 1000–1000000 的整数');
      }
      next.keepTokens = n;
    }
    if (body.smallHeight !== undefined) {
      const n = Number(body.smallHeight);
      if (!Number.isInteger(n) || !(n === 0 || (n >= 300 && n <= 1080))) {
        throw new Error('截图清晰度 small_height 需为 0 或 300–1080');
      }
      next.smallHeight = n;
    }
    if (body.session !== undefined) next.session = body.session === true || body.session === 'true';
    if (body.logText !== undefined) next.logText = body.logText === true || body.logText === 'true';
    if (provider === 'deepseek') {
      if (body.showPress !== undefined) next.showPress = body.showPress === true || body.showPress === 'true';
      if (body.halves !== undefined) next.halves = body.halves === true || body.halves === 'true';
    }
    const sec = 'provider.' + provider;
    const entries = [
      { key: 'model', literal: JSON.stringify(next.model) },
      { key: 'keep_tokens', literal: String(next.keepTokens) },
      { key: 'small_height', literal: String(next.smallHeight) },
    ];
    if (provider === 'deepseek') {
      entries.push({ key: 'show_press', literal: next.showPress ? 'true' : 'false' });
      entries.push({ key: 'halves', literal: next.halves ? 'true' : 'false' });
    }
    writeSectionEntries(settingsPath, sec, entries);
    writeSectionEntries(settingsPath, 'model', [{ key: 'session', literal: next.session ? 'true' : 'false' }]);
    writeSectionEntries(settingsPath, 'log', [{ key: 'text', literal: next.logText ? 'true' : 'false' }]);
    return readOptions(settingsPath, provider);
  }

  /** 用当前服务商的 API Key 向 /models 要模型列表。Key 只在本机请求头里用，不回传。 */
  async function listModels(body) {
    if (!dir || !isSayhandDir(dir)) throw new Error('还没找到 sayhand.exe：请先安装 sayhand，并在面板「运行状态」里填写它的程序目录');
    const provider = PROVIDERS.includes(String(body && body.provider)) ? String(body.provider) : readProvider(settingsPath);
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

  /** 读最近一次运行的 JSONL 日志，整理成「你说的话 / 模型动作 / 请求与返回」的会话记录。 */
  function readTranscript() {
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
    const file = files[0];
    const size = fs.statSync(file.full).size;
    const start = Math.max(0, size - 256 * 1024);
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
    const textOf = (v) => {
      if (typeof v === 'string') return v;
      if (v && typeof v.chars === 'number') return '（未记录文本，' + v.chars + ' 字）';
      return '（无文本）';
    };
    const entries = [];
    for (const line of lines) {
      if (!line.trim()) continue;
      let j;
      try {
        j = JSON.parse(line);
      } catch {
        continue;
      }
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
      else if (ev === 'task_end') text = '任务结束：' + (j.why || '');
      else if (ev === 'session_open') text = '会话开始';
      else if (ev === 'session_closed') text = '会话结束：' + (j.why || '');
      else if (ev === 'start') text = '启动：' + (j.model || '') + ' @ ' + (j.provider || '');
      else if (ev === 'exit') text = '退出';
      else if (ev === 'confirm_asked') text = '等待确认：' + textOf(j.what);
      else if (ev === 'confirm_answer') text = '确认：' + (j.yes ? '同意' : '拒绝');
      if (text !== null) entries.push({ t: j.t, ev, text });
    }
    return {
      ok: true,
      file: file.name,
      textEnabled,
      entries: entries.slice(-200),
      truncated: entries.length > 200,
    };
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
      run: () => readTranscript(),
    },
    {
      path: '/dsh-sayhand/start',
      method: 'POST',
      run: (body) => {
        start(body.execute === true);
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
        sendInput(body.text);
        return buildStatus();
      },
    },
  ];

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
                const result = await spec.run(body);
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
