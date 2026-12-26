/**
 * dsh-sayhand —— 客户端 UI
 *
 * 位置：DSH「设置」里的一个独立分区（settings.section 槽位，与「完美破甲」同款）。
 * 面板负责：看运行状态、选服务商、存 API Key、切换演练/实操、开始/停止、打字下指令、看日志。
 * 真正干活的是宿主侧 index.js 注册的 /dsh-sayhand/* 路由。
 */
window.__ModuleLoader__.load({
  id: 'dsh-sayhand',
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });

    let react = require('react');
    const h = react.createElement;
    const { useState, useCallback, useRef, useEffect } = react;

    const name = 'dsh-sayhand';
    const inject = ['slots'];
    const BASE = '/dsh-sayhand';

    async function api(path, init) {
      const r = await fetch(new URL(path, window.location.origin).toString(), Object.assign({
        cache: 'no-store',
        credentials: 'same-origin',
      }, init || {}));
      let j = {};
      try {
        j = await r.json();
      } catch (_) {
        /* 非 JSON */
      }
      if (!r.ok || j.ok === false) throw new Error(j.error || ('HTTP ' + r.status));
      return j;
    }

    function msg(e) {
      return e && e.message ? e.message : String(e);
    }

    const HOTKEY_PRETTY = {
      ctrl: 'Ctrl', alt: 'Alt', shift: 'Shift', win: 'Win',
      enter: 'Enter', esc: 'Esc', tab: 'Tab', space: 'Space', backspace: 'Backspace',
      delete: 'Delete', insert: 'Insert', home: 'Home', end: 'End',
      pageup: 'PageUp', pagedown: 'PageDown', left: 'Left', up: 'Up', right: 'Right', down: 'Down',
      printscreen: 'PrintScreen', apps: 'Apps', pause: 'Pause', scrolllock: 'ScrollLock',
      plus: 'Plus', minus: 'Minus',
    };

    function prettyHotkey(combo) {
      return String(combo == null ? '' : combo)
        .split('+')
        .filter((p) => p !== '')
        .map((p) => HOTKEY_PRETTY[p] || p.toUpperCase())
        .join('+');
    }

    const SPARE_MAIN = new Set([
      'pageup', 'pagedown', 'home', 'end', 'printscreen', 'insert', 'apps', 'pause', 'scrolllock',
      'f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7', 'f8', 'f9', 'f10', 'f11', 'f12',
      'f13', 'f14', 'f15', 'f16', 'f17', 'f18', 'f19', 'f20', 'f21', 'f22', 'f23', 'f24',
    ]);

    /** 把一次 keydown 事件转成 sayhand 认识的快捷键写法；只按了修饰键时返回 null 继续等。 */
    function comboFromEvent(e, kind) {
      const code = e.code || '';
      let main = null;
      if (/^Key[A-Z]$/.test(code)) main = code.slice(3).toLowerCase();
      else if (/^Digit[0-9]$/.test(code)) main = code.slice(5);
      else if (/^F([1-9]|1[0-9]|2[0-4])$/.test(code)) main = code.toLowerCase();
      else {
        const map = {
          Enter: 'enter', Escape: 'esc', Tab: 'tab', Space: 'space', Backspace: 'backspace',
          Delete: 'delete', Insert: 'insert', Home: 'home', End: 'end',
          PageUp: 'pageup', PageDown: 'pagedown', ArrowLeft: 'left', ArrowUp: 'up',
          ArrowRight: 'right', ArrowDown: 'down', PrintScreen: 'printscreen',
          ContextMenu: 'apps', Pause: 'pause', ScrollLock: 'scrolllock',
          Minus: 'minus', Equal: 'plus', Comma: ',', Period: '.', Slash: '/', Semicolon: ';',
          Backquote: '`', BracketLeft: '[', Backslash: '\\', BracketRight: ']', Quote: "'",
        };
        main = map[code] || null;
      }
      if (!main) return null;
      const mods = [];
      if (e.ctrlKey) mods.push('ctrl');
      if (e.altKey) mods.push('alt');
      if (e.shiftKey) mods.push('shift');
      if (e.metaKey) mods.push('win');
      if (kind === 'talk') {
        if (mods.length) return { error: '按住说话键不能带修饰键，请松开修饰键只按一个空闲键（F1–F24、Insert、Pause 等）' };
        if (!SPARE_MAIN.has(main)) return { error: '这个键会影响打字，不能作为按住说话键；请用 F1–F24、Insert、Home、End、PageUp、PageDown、PrintScreen、Pause、ScrollLock 或 Apps' };
        return { value: main };
      }
      if (mods.length === 0 && !SPARE_MAIN.has(main)) {
        return { error: '字母/数字键必须搭配 Ctrl、Alt、Shift 或 Win；单个键只能用 F1–F24、Insert、Pause 等空闲键' };
      }
      return { value: mods.concat([main]).join('+') };
    }

    // 全部取自 DSH 自己的主题变量（--dsw-alias-*），深色/浅色主题自动跟随。
    const C = {
      accent: 'var(--dsw-alias-button-primary-fill, #4d6bfe)',
      ok: 'var(--dsw-alias-label-success, #3fb950)',
      danger: 'var(--dsw-alias-label-error, #e5534b)',
      grey: 'var(--dsw-alias-label-tertiary, rgba(127,127,127,0.9))',
      text: 'var(--dsw-alias-label-primary, currentColor)',
      border: 'var(--dsw-alias-border-l2, rgba(127,127,127,0.28))',
      card: 'var(--dsw-alias-settings-card-fill, var(--dsw-alias-bg-layer-2, rgba(127,127,127,0.06)))',
      cardBorder: 'var(--dsw-alias-settings-card-stroke, var(--dsw-alias-border-l2, rgba(127,127,127,0.28)))',
      field: 'var(--dsw-alias-bg-layer-2, rgba(127,127,127,0.08))',
    };
    const OPTION_STYLE = {
      backgroundColor: 'var(--dsw-alias-bg-layer-2, light-dark(#ffffff, #2a2a2b))',
      color: 'var(--dsw-alias-label-primary, currentColor)',
    };

    const S = {
      page: { maxWidth: '760px', padding: '4px 4px 40px', fontSize: '13.5px', lineHeight: 1.65, color: 'inherit' },
      header: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '16px', marginBottom: '16px' },
      h1: { margin: 0, fontSize: '21px', fontWeight: 650, letterSpacing: '-0.2px' },
      sub: { margin: '4px 0 0', fontSize: '12.5px', opacity: 0.62 },
      card: {
        border: '1px solid ' + C.cardBorder,
        borderRadius: '12px',
        padding: '14px 16px',
        marginBottom: '12px',
        background: C.card,
      },
      sectionTitle: { fontSize: '13px', fontWeight: 600, margin: '0 0 10px' },
      row: { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' },
      label: { fontSize: '12.5px', opacity: 0.7, minWidth: '52px' },
      input: {
        flex: 1,
        minWidth: '220px',
        height: '32px',
        padding: '0 10px',
        borderRadius: '8px',
        border: '1px solid ' + C.border,
        background: C.field,
        color: C.text,
        font: 'inherit',
        fontSize: '13px',
        outline: 'none',
        boxSizing: 'border-box',
      },
      select: {
        height: '32px',
        padding: '0 8px',
        borderRadius: '8px',
        border: '1px solid ' + C.border,
        background: C.field,
        color: C.text,
        font: 'inherit',
        fontSize: '13px',
        boxSizing: 'border-box',
      },
      btn: {
        height: '32px',
        padding: '0 14px',
        borderRadius: '8px',
        border: '1px solid ' + C.border,
        background: 'transparent',
        color: C.text,
        font: 'inherit',
        fontSize: '13px',
        cursor: 'pointer',
        whiteSpace: 'nowrap',
      },
      primary: {
        borderColor: 'transparent',
        background: C.accent,
        color: 'var(--dsw-alias-label-primary-foreground, #fff)',
        fontWeight: 600,
      },
      stopBtn: { borderColor: C.danger, color: C.danger, fontWeight: 600 },
      disabled: { opacity: 0.42, cursor: 'not-allowed' },
      hint: { margin: '8px 0 0', fontSize: '12px', opacity: 0.6, wordBreak: 'break-word' },
      badge: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        padding: '4px 10px',
        borderRadius: '999px',
        fontSize: '12px',
        border: '1px solid ' + C.border,
        whiteSpace: 'nowrap',
      },
      dot: { width: '7px', height: '7px', borderRadius: '50%', display: 'inline-block', background: C.grey },
      log: {
        margin: 0,
        padding: '10px 12px',
        borderRadius: '8px',
        background: C.field,
        fontFamily: 'ui-monospace, Consolas, "Microsoft YaHei UI", monospace',
        fontSize: '12px',
        lineHeight: 1.55,
        maxHeight: '260px',
        overflow: 'auto',
        whiteSpace: 'pre-wrap',
        wordBreak: 'break-word',
      },
      recording: { borderColor: C.accent, color: C.accent, fontWeight: 600 },
      hkRow: { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', marginTop: '8px' },
      hkName: { fontSize: '12.5px', opacity: 0.78, minWidth: '96px' },
      hkPretty: { fontSize: '12px', opacity: 0.6, minWidth: '120px' },
      msgErr: {
        margin: '0 0 12px',
        padding: '8px 12px',
        borderRadius: '8px',
        background: 'rgba(229,72,77,0.12)',
        color: C.danger,
        fontSize: '12.5px',
        wordBreak: 'break-word',
      },
      msgOk: {
        margin: '0 0 12px',
        padding: '8px 12px',
        borderRadius: '8px',
        background: 'rgba(48,164,108,0.12)',
        color: C.ok,
        fontSize: '12.5px',
        wordBreak: 'break-word',
      },
      foot: { marginTop: '14px', fontSize: '11.5px', opacity: 0.5, wordBreak: 'break-all' },
    };

    function SayhandSettings() {
      const [status, setStatus] = useState(null);
      const [actionErr, setActionErr] = useState('');
      const [connErr, setConnErr] = useState('');
      const [notice, setNotice] = useState('');
      const [busy, setBusy] = useState('');
      const [provider, setProvider] = useState('openai');
      const [keyInput, setKeyInput] = useState('');
      const [execute, setExecute] = useState(false);
      const [text, setText] = useState('');
      const [hkDraft, setHkDraft] = useState(null);
      const [recording, setRecording] = useState(null);
      const [optDraft, setOptDraft] = useState(null);
      const [models, setModels] = useState([]);
      const [modelsBusy, setModelsBusy] = useState(false);
      const [modelCustom, setModelCustom] = useState(false);
      const [transcript, setTranscript] = useState(null);
      const [transcriptBusy, setTranscriptBusy] = useState(false);
      const [dirInput, setDirInput] = useState('');
      const [dirBusy, setDirBusy] = useState(false);
      const loadedRef = useRef(false);
      const logRef = useRef(null);

      const refresh = useCallback(async () => {
        try {
          const r = await api(BASE + '/status');
          setStatus(r);
          setConnErr('');
          if (!loadedRef.current) {
            loadedRef.current = true;
            setProvider(r.provider || 'openai');
            setExecute(!!r.execute);
            setHkDraft(r.hotkeys ? { ...r.hotkeys } : null);
            setOptDraft(r.options ? { ...r.options } : null);
            setDirInput(r.dir || '');
          }
          return r;
        } catch (e) {
          setConnErr('连不上插件后台：' + msg(e) + '（插件可能需要重启 DSH 后才生效）');
          return null;
        }
      }, []);

      const refreshTranscript = useCallback(async () => {
        setTranscriptBusy(true);
        try {
          const t = await api(BASE + '/transcript');
          setTranscript(t);
        } catch (e) {
          setActionErr('读取会话记录失败：' + msg(e));
        } finally {
          setTranscriptBusy(false);
        }
      }, []);

      useEffect(() => {
        refreshTranscript();
      }, [refreshTranscript]);

      useEffect(() => {
        let alive = true;
        const tick = () => {
          if (alive) refresh();
        };
        tick();
        const timer = setInterval(tick, 2000);
        return () => {
          alive = false;
          clearInterval(timer);
        };
      }, [refresh]);

      const running = !!(status && status.running);
      const installed = !!(status && status.installed);
      const logs = status && Array.isArray(status.logs) ? status.logs : [];
      const logsKey = logs.join('\n');

      useEffect(() => {
        const el = logRef.current;
        if (el) el.scrollTop = el.scrollHeight;
      }, [logsKey]);

      // 录制快捷键：捕获阶段拦住按键，不让它触发 DSH 自己的快捷键。
      useEffect(() => {
        if (!recording) return undefined;
        const onKeyDown = (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (e.repeat) return;
          if (e.code === 'Escape' && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) {
            setRecording(null);
            return;
          }
          const r = comboFromEvent(e, recording);
          if (r === null) return;
          if (r.error) {
            setActionErr(r.error);
            return;
          }
          setActionErr('');
          setHkDraft((d) => Object.assign({}, d || {}, { [recording]: r.value }));
          setRecording(null);
          setNotice('已录入 ' + prettyHotkey(r.value) + '，点「保存快捷键」后生效');
        };
        const onKeyUp = (e) => {
          e.preventDefault();
          e.stopPropagation();
        };
        window.addEventListener('keydown', onKeyDown, true);
        window.addEventListener('keyup', onKeyUp, true);
        return () => {
          window.removeEventListener('keydown', onKeyDown, true);
          window.removeEventListener('keyup', onKeyUp, true);
        };
      }, [recording]);

      const beginAction = () => {
        setBusy('__pending__');
        setActionErr('');
        setNotice('');
      };

      const save = useCallback(async () => {
        if (busy) return;
        beginAction();
        setBusy('save');
        try {
          const body = { provider };
          if (keyInput.trim()) body.key = keyInput.trim();
          const r = await api(BASE + '/config', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body),
          });
          setStatus(r);
          setProvider(r.provider || provider);
          setKeyInput('');
          setOptDraft(r.options ? { ...r.options } : null);
          setModels([]);
          setModelCustom(false);
          setNotice(keyInput.trim() ? '已保存，下次启动 sayhand 时生效' : '已保存服务商设置');
        } catch (e) {
          setActionErr(msg(e));
        } finally {
          setBusy('');
        }
      }, [busy, provider, keyInput]);

      const start = useCallback(async () => {
        if (busy) return;
        beginAction();
        setBusy('start');
        try {
          const r = await api(BASE + '/start', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ execute: execute === true }),
          });
          setStatus(r);
          setExecute(!!r.execute);
          refreshTranscript();
          setNotice(r.execute ? '已启动：实操模式（模型会真正操作鼠标键盘）' : '已启动：演练模式（只输出动作，不操作鼠标键盘）');
        } catch (e) {
          setActionErr(msg(e));
        } finally {
          setBusy('');
        }
      }, [busy, execute, refreshTranscript]);

      const stop = useCallback(async () => {
        if (busy) return;
        beginAction();
        setBusy('stop');
        try {
          const r = await api(BASE + '/stop', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
          setStatus(r);
          refreshTranscript();
          setNotice('已停止');
        } catch (e) {
          setActionErr(msg(e));
        } finally {
          setBusy('');
        }
      }, [busy, refreshTranscript]);

      const send = useCallback(async () => {
        const t = text;
        if (!t.trim() || busy) return;
        setActionErr('');
        setNotice('');
        try {
          const r = await api(BASE + '/input', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ text: t }),
          });
          setStatus(r);
          setText('');
        } catch (e) {
          setActionErr(msg(e));
        }
      }, [text, busy]);

      const saveHotkeys = useCallback(async () => {
        if (busy || !hkDraft) return;
        beginAction();
        setBusy('hotkeys');
        try {
          const r = await api(BASE + '/hotkeys', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ hotkeys: hkDraft }),
          });
          setStatus(r);
          setHkDraft(r.hotkeys ? { ...r.hotkeys } : hkDraft);
          setNotice('快捷键已保存，重新开始 sayhand 后生效');
        } catch (e) {
          setActionErr(msg(e));
        } finally {
          setBusy('');
        }
      }, [busy, hkDraft]);

      const resetHotkeys = useCallback(() => {
        const d = status && status.defaultHotkeys ? status.defaultHotkeys : null;
        if (!d) return;
        setHkDraft({ ...d });
        setRecording(null);
        setActionErr('');
        setNotice('已填入默认快捷键，点「保存快捷键」后生效');
      }, [status]);

      const saveOptions = useCallback(async () => {
        if (busy || !optDraft) return;
        beginAction();
        setBusy('options');
        try {
          const r = await api(BASE + '/options', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(optDraft),
          });
          setStatus(r);
          setOptDraft(r.options ? { ...r.options } : optDraft);
          setModelCustom(false);
          setNotice('模型、上下文与图片设置已保存，重新开始 sayhand 后生效');
          refreshTranscript();
        } catch (e) {
          setActionErr(msg(e));
        } finally {
          setBusy('');
        }
      }, [busy, optDraft, refreshTranscript]);

      const refreshModels = useCallback(async () => {
        if (modelsBusy || busy || !status) return;
        setModelsBusy(true);
        setActionErr('');
        setNotice('');
        try {
          const r = await api(BASE + '/models', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ provider: status.provider }),
          });
          const list = Array.isArray(r.models) ? r.models : [];
          setModels(list);
          setNotice('已刷新：' + (r.provider || status.provider) + ' 返回 ' + list.length + ' 个模型');
        } catch (e) {
          setActionErr(msg(e));
        } finally {
          setModelsBusy(false);
        }
      }, [modelsBusy, busy, status]);

      const saveLocation = useCallback(async () => {
        if (dirBusy || busy) return;
        setDirBusy(true);
        setActionErr('');
        setNotice('');
        try {
          const r = await api(BASE + '/location', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ dir: dirInput.trim() }),
          });
          setStatus(r);
          setDirInput(r.dir || '');
          setProvider(r.provider || 'openai');
          setHkDraft(r.hotkeys ? { ...r.hotkeys } : null);
          setOptDraft(r.options ? { ...r.options } : null);
          setModels([]);
          setModelCustom(false);
          loadedRef.current = true;
          setNotice('已找到 sayhand：' + r.dir);
          refreshTranscript();
        } catch (e) {
          setActionErr(msg(e));
        } finally {
          setDirBusy(false);
        }
      }, [dirBusy, busy, dirInput, refreshTranscript]);

      // ---- 状态徽标
      let badgeText = '读取中…';
      let badgeColor = C.grey;
      if (status) {
        if (!installed) {
          badgeText = '未安装';
          badgeColor = C.danger;
        } else if (running) {
          badgeText = status.execute ? '运行中 · 实操模式' : '运行中 · 演练模式';
          badgeColor = C.ok;
        } else {
          badgeText = '未运行';
          badgeColor = C.grey;
        }
      }

      let statusDetail = '正在读取状态…';
      if (status) {
        if (!installed) statusDetail = '找不到 sayhand.exe';
        else if (running) {
          statusDetail = 'PID ' + status.pid + (status.recovered ? ' · 接管自上次会话（文字输入不可用）' : '');
        } else if (status.exit) {
          statusDetail = '上次进程已退出' + (status.exit.code != null ? '（code=' + status.exit.code + '）' : '');
        } else {
          statusDetail = '未启动';
        }
      }

      const currentHasKey = !!(status && status.keys && status.keys[provider]);
      const providerLabel = provider === 'deepseek' ? 'DeepSeek' : 'OpenAI';
      const busyAny = !!busy;
      const hkShown = hkDraft || (status && status.hotkeys) || { toggle: '', confirm: '', talk: '' };

      const header = h(
        'div',
        { style: S.header },
        h(
          'div',
          null,
          h('h1', { style: S.h1 }, '语音控电脑'),
          h('p', { style: S.sub }, 'sayhand · 你说要做什么，视觉模型看屏幕截图并操作鼠标键盘')
        ),
        h(
          'span',
          { style: Object.assign({}, S.badge, { borderColor: badgeColor }) },
          h('span', { style: Object.assign({}, S.dot, { background: badgeColor }) }),
          badgeText
        )
      );

      const statusCard = h(
        'div',
        { style: S.card },
        h(
          'div',
          { style: Object.assign({}, S.row, { justifyContent: 'space-between' }) },
          h(
            'div',
            null,
            h('div', { style: { fontWeight: 600, fontSize: '14px' } }, '运行状态'),
            h('div', { style: { fontSize: '12.5px', opacity: 0.65, marginTop: '2px' } }, statusDetail)
          ),
          h(
            'div',
            { style: { display: 'flex', gap: '8px' } },
            h('button', { type: 'button', style: S.btn, onClick: () => refresh() }, '刷新')
          )
        ),
        h(
          'div',
          { style: Object.assign({}, S.row, { marginTop: '12px' }) },
          h('span', { style: S.label }, '程序目录'),
          h('input', {
            type: 'text',
            style: S.input,
            value: dirInput,
            disabled: running || busyAny || dirBusy,
            spellCheck: false,
            placeholder: 'sayhand.exe 所在文件夹，例如 D:\\Tools\\sayhand',
            onChange: (e) => setDirInput(e.target.value),
            onKeyDown: (e) => {
              if (e.key === 'Enter') saveLocation();
            },
          }),
          h(
            'button',
            {
              type: 'button',
              style: Object.assign({}, S.btn, running || busyAny || dirBusy ? S.disabled : null),
              disabled: running || busyAny || dirBusy,
              onClick: saveLocation,
            },
            dirBusy ? '查找中…' : '保存目录'
          )
        ),
        h(
          'div',
          { style: S.hint },
          status && !installed
            ? '还没找到 sayhand.exe：先安装 sayhand，再把 sayhand.exe 所在的文件夹填到上面。首次启动会自动在用户目录、Downloads、D:/Tools、D:/Projects 等常见位置查找。'
            : '上面是 sayhand.exe 所在的文件夹（不是 exe 文件本身）。换了安装位置可以在这里改。'
        )
      );

      const configCard = h(
        'div',
        { style: S.card },
        h('div', { style: S.sectionTitle }, '模型与 API Key'),
        h(
          'div',
          { style: S.row },
          h('span', { style: S.label }, '服务商'),
          h(
            'select',
            {
              style: S.select,
              value: provider,
              disabled: running || busyAny,
              onChange: (e) => {
                setProvider(e.target.value);
                setNotice('');
                setActionErr('');
              },
            },
            h('option', { value: 'openai', style: OPTION_STYLE }, 'OpenAI（支持 Live 语音）'),
            h('option', { value: 'deepseek', style: OPTION_STYLE }, 'DeepSeek（按键说话 / 打字）')
          )
        ),
        h(
          'div',
          { style: Object.assign({}, S.row, { marginTop: '10px' }) },
          h('span', { style: S.label }, 'API Key'),
          h('input', {
            type: 'password',
            autoComplete: 'off',
            spellCheck: false,
            placeholder: currentHasKey ? '已配置（留空不改）' : '粘贴 ' + providerLabel + ' API Key',
            value: keyInput,
            disabled: running || busyAny,
            onChange: (e) => setKeyInput(e.target.value),
            onKeyDown: (e) => {
              if (e.key === 'Enter') save();
            },
            style: S.input,
          }),
          h(
            'button',
            {
              type: 'button',
              style: Object.assign({}, S.btn, busy === 'save' ? S.disabled : null),
              disabled: running || busyAny || !status || !installed,
              onClick: save,
            },
            busy === 'save' ? '保存中…' : '保存设置'
          )
        ),
        h(
          'div',
          { style: S.hint },
          'Key 写进程序目录的 .env（' + (status ? status.keyEnv : 'OPENAI_API_KEY') + '），不会回传显示。' +
            'OpenAI Key：' + (status && status.keys.openai ? '已配置' : '未配置') +
            '；DeepSeek Key：' + (status && status.keys.deepseek ? '已配置' : '未配置') +
            '。修改在下次启动 sayhand 时生效。'
        )
      );

      const opt = optDraft || (status && status.options) || null;
      const providerPending = !!(status && provider !== status.provider);
      const optDisabled = running || busyAny || !opt || providerPending || !installed;
      const setOpt = (patch) => setOptDraft(Object.assign({}, opt || {}, patch));
      const modelOptions = opt ? Array.from(new Set([opt.model, ...models].filter(Boolean))) : [];
      const keepPresets = [8000, 16000, 32000, 64000, 128000, 256000];
      const keepOptions = opt ? Array.from(new Set(keepPresets.concat([opt.keepTokens]))).sort((a, b) => a - b) : keepPresets;
      const heightPresets = [0, 300, 450, 600, 720, 900, 1080];
      const heightOptions = opt ? Array.from(new Set(heightPresets.concat([opt.smallHeight]))).sort((a, b) => a - b) : heightPresets;
      const heightLabel = (v) => (v === 0 ? '0 · 最高（默认最大）' : String(v));

      const optionsCard = opt
        ? h(
            'div',
            { style: S.card },
            h('div', { style: S.sectionTitle }, '模型、上下文与图片'),
            providerPending
              ? h('div', { style: { fontSize: '12.5px', color: C.danger, marginBottom: '8px' } }, '服务商已改动但还没保存：先点上方「保存设置」，再设置这里的模型和上下文。')
              : null,
            h(
              'div',
              { style: S.row },
              h('span', { style: S.label }, '模型'),
              h(
                'select',
                {
                  style: Object.assign({}, S.select, { minWidth: '220px', flex: '1 1 220px' }),
                  value: modelCustom ? '__custom__' : opt.model,
                  disabled: optDisabled,
                  onChange: (e) => {
                    const v = e.target.value;
                    if (v === '__custom__') setModelCustom(true);
                    else {
                      setModelCustom(false);
                      setOpt({ model: v });
                    }
                    setNotice('');
                    setActionErr('');
                  },
                },
                ...modelOptions.map((m) => h('option', { key: m, value: m, style: OPTION_STYLE }, m)),
                h('option', { value: '__custom__', style: OPTION_STYLE }, '自定义模型…')
              ),
              h(
                'button',
                {
                  type: 'button',
                  style: Object.assign({}, S.btn, modelsBusy || running || busyAny || providerPending || !installed ? S.disabled : null),
                  disabled: modelsBusy || running || busyAny || providerPending || !installed,
                  onClick: refreshModels,
                },
                modelsBusy ? '刷新中…' : '刷新模型列表'
              )
            ),
            modelCustom
              ? h(
                  'div',
                  { style: Object.assign({}, S.row, { marginTop: '8px' }) },
                  h('span', { style: S.label }, '模型名'),
                  h('input', {
                    type: 'text',
                    style: S.input,
                    value: opt.model,
                    disabled: optDisabled,
                    placeholder: '手动填写模型 ID，例如 deepseek-flash',
                    onChange: (e) => setOpt({ model: e.target.value }),
                  })
                )
              : null,
            h(
              'div',
              { style: S.hint },
              '点「刷新模型列表」会带着当前服务商的 Key 请求它的 /models 接口（列表来自服务商，不是写死的）；选好模型后点下方「保存模型设置」。' +
                '模型必须支持图片输入，否则 sayhand 看不了屏幕。'
            ),
            h(
              'div',
              { style: Object.assign({}, S.row, { marginTop: '12px' }) },
              h('span', { style: S.label }, '上下文大小'),
              h(
                'select',
                {
                  style: S.select,
                  value: String(opt.keepTokens),
                  disabled: optDisabled,
                  onChange: (e) => setOpt({ keepTokens: Number(e.target.value) }),
                },
                ...keepOptions.map((n) => h('option', { key: n, value: String(n), style: OPTION_STYLE }, n.toLocaleString() + ' tokens'))
              )
            ),
            h(
              'div',
              { style: S.hint },
              '对应 keep_tokens：历史对话与截图超过这个 token 数时，sayhand 会做状态摘要并重新开始。它不是模型的最大上下文窗口。'
            ),
            h(
              'label',
              {
                style: {
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontSize: '13px',
                  marginTop: '12px',
                  cursor: optDisabled ? 'default' : 'pointer',
                },
              },
              h('input', {
                type: 'checkbox',
                checked: !!opt.session,
                disabled: optDisabled,
                onChange: (e) => setOpt({ session: e.target.checked }),
              }),
              '保留会话上下文（session：多轮记忆 / 上下文缓存）'
            ),
            h(
              'div',
              { style: S.hint },
              '开启 = 同一会话里持续记住前面的对话（OpenAI 用 previous_response_id 续接且 store:false；DeepSeek 每次带完整对话）；' +
                '关闭 = 每次请求独立。服务商自带的提示词缓存（DeepSeek 上下文硬盘缓存、OpenAI prompt caching）自动生效，sayhand 里没有开关。'
            ),
            h(
              'div',
              { style: Object.assign({}, S.row, { marginTop: '12px' }) },
              h('span', { style: S.label }, '截图清晰度'),
              h(
                'select',
                {
                  style: S.select,
                  value: String(opt.smallHeight),
                  disabled: optDisabled,
                  onChange: (e) => setOpt({ smallHeight: Number(e.target.value) }),
                },
                ...heightOptions.map((n) => h('option', { key: n, value: String(n), style: OPTION_STYLE }, heightLabel(n)))
              )
            ),
            h(
              'div',
              { style: S.hint },
              '对应 small_height：发给模型的整屏截图高度（0 或 300–1080）。越小越省 token、越快，但小字更难看清；模型可以再要求更清晰的图。'
            ),
            provider === 'deepseek'
              ? h(
                  'div',
                  { style: { marginTop: '10px' } },
                  h(
                    'label',
                    {
                      style: {
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        fontSize: '13px',
                        cursor: optDisabled ? 'default' : 'pointer',
                      },
                    },
                    h('input', {
                      type: 'checkbox',
                      checked: !!opt.showPress,
                      disabled: optDisabled,
                      onChange: (e) => setOpt({ showPress: e.target.checked }),
                    }),
                    '点击无变化时附加局部放大图（show_press）'
                  ),
                  h(
                    'label',
                    {
                      style: {
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        fontSize: '13px',
                        marginTop: '6px',
                        cursor: optDisabled ? 'default' : 'pointer',
                      },
                    },
                    h('input', {
                      type: 'checkbox',
                      checked: !!opt.halves,
                      disabled: optDisabled,
                      onChange: (e) => setOpt({ halves: e.target.checked }),
                    }),
                    '每张截图附加左右半屏放大图（halves，费 token）'
                  )
                )
              : null,
            h(
              'div',
              { style: S.hint },
              'sayhand 靠屏幕截图才能看和操作，没有「关闭图片」的配置项；能调的是截图大小和上面这些 DeepSeek 附加放大图。'
            ),
            h(
              'label',
              {
                style: {
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontSize: '13px',
                  marginTop: '12px',
                  cursor: optDisabled ? 'default' : 'pointer',
                },
              },
              h('input', {
                type: 'checkbox',
                checked: !!opt.logText,
                disabled: optDisabled,
                onChange: (e) => setOpt({ logText: e.target.checked }),
              }),
              '记录对话文本到日志（log.text，默认关闭）'
            ),
            h(
              'div',
              { style: Object.assign({}, S.row, { marginTop: '12px' }) },
              h(
                'button',
                {
                  type: 'button',
                  style: Object.assign({}, S.btn, S.primary, optDisabled ? S.disabled : null),
                  disabled: optDisabled,
                  onClick: saveOptions,
                },
                busy === 'options' ? '保存中…' : '保存模型设置'
              )
            )
          )
        : null;

      const modeCard = h(
        'div',
        { style: S.card },
        h('div', { style: S.sectionTitle }, '运行模式'),
        h(
          'label',
          { style: { display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', cursor: running ? 'default' : 'pointer' } },
          h('input', {
            type: 'checkbox',
            checked: execute,
            disabled: running || busyAny,
            onChange: (e) => setExecute(e.target.checked),
          }),
          '允许实际操作电脑（--execute）'
        ),
        h(
          'div',
          { style: S.hint },
          '不勾选 = 演练模式：只输出将要执行的动作，不动鼠标键盘。勾选后模型会真正操作电脑。' +
            '当前快捷键：' + prettyHotkey(hkShown.toggle) + ' 开始/结束会话，按住 ' + prettyHotkey(hkShown.talk) +
            ' 说话，' + prettyHotkey(hkShown.confirm) + ' 确认不可撤销操作；连按两次 Esc 停止当前任务。'
        )
      );

      const hkDefs = [
        { key: 'toggle', name: '开始/结束会话', tip: '例如 ctrl+alt+shift+f9' },
        { key: 'confirm', name: '确认不可撤销操作', tip: '例如 ctrl+alt+shift+enter' },
        { key: 'talk', name: '按住说话', tip: '单个空闲键，例如 f8' },
      ];
      const hotkeyRows = hkDefs.map((def) => {
        const rec = recording === def.key;
        return h(
          'div',
          { key: def.key, style: S.hkRow },
          h('span', { style: S.hkName }, def.name),
          h('input', {
            type: 'text',
            value: hkShown[def.key] || '',
            placeholder: rec ? '请按下新快捷键…（Esc 取消）' : def.tip,
            disabled: running || busyAny || !!recording,
            spellCheck: false,
            onChange: (e) => {
              if (recording) return;
              setHkDraft(Object.assign({}, hkShown, { [def.key]: e.target.value }));
              setNotice('');
              setActionErr('');
            },
            style: Object.assign({}, S.input, { minWidth: '180px', flex: '1 1 180px' }),
          }),
          h('span', { style: S.hkPretty }, hkShown[def.key] ? prettyHotkey(hkShown[def.key]) : '未设置'),
          h(
            'button',
            {
              type: 'button',
              style: Object.assign({}, S.btn, rec ? S.recording : null, running || busyAny ? S.disabled : null),
              disabled: running || busyAny,
              onClick: () => {
                setRecording(rec ? null : def.key);
                setActionErr('');
                setNotice('');
              },
            },
            rec ? '按下按键…（点此取消）' : '录制'
          )
        );
      });

      const hotkeyCard = h(
        'div',
        { style: S.card },
        h('div', { style: S.sectionTitle }, '快捷键'),
        running
          ? h('div', { style: { fontSize: '12.5px', color: C.danger, marginBottom: '4px' } }, 'sayhand 正在运行：先点下方「停止」，才能修改快捷键。')
          : null,
        ...hotkeyRows,
        h(
          'div',
          { style: Object.assign({}, S.row, { marginTop: '12px' }) },
          h(
            'button',
            {
              type: 'button',
              style: Object.assign({}, S.btn, S.primary, running || busyAny || !hkDraft ? S.disabled : null),
              disabled: running || busyAny || !hkDraft,
              onClick: saveHotkeys,
            },
            busy === 'hotkeys' ? '保存中…' : '保存快捷键'
          ),
          h(
            'button',
            {
              type: 'button',
              style: Object.assign({}, S.btn, running || busyAny ? S.disabled : null),
              disabled: running || busyAny,
              onClick: resetHotkeys,
            },
            '填入默认值'
          )
        ),
        h(
          'div',
          { style: S.hint },
          '保存在 settings.toml 的 [hotkeys] 段；修改前要先停止 sayhand，保存后重新「开始」生效。' +
            '点「录制」后按下想用的组合键即可，也可以直接在输入框里手动写（如 ctrl+alt+f10）。' +
            '「开始/结束」和「确认」需要搭配 Ctrl / Alt / Shift / Win，或使用单个空闲键；' +
            '「按住说话」只能是不带修饰键的单个空闲键（F1–F24、Insert、Home、End、PageUp、PageDown、PrintScreen、Pause、ScrollLock、Apps）。' +
            '连按两次 Esc 停止任务由 sayhand 写死，不能自定义。'
        )
      );

      const controlCard = h(
        'div',
        { style: S.card },
        h('div', { style: S.sectionTitle }, '控制'),
        h(
          'div',
          { style: S.row },
          h(
            'button',
            {
              type: 'button',
              style: Object.assign(
                {},
                S.btn,
                S.primary,
                running || busyAny || !installed ? S.disabled : null
              ),
              disabled: running || busyAny || !installed,
              onClick: start,
            },
            busy === 'start' ? '启动中…' : execute ? '开始（实操）' : '开始（演练）'
          ),
          h(
            'button',
            {
              type: 'button',
              style: Object.assign({}, S.btn, S.stopBtn, !running || busyAny ? S.disabled : null),
              disabled: !running || busyAny,
              onClick: stop,
            },
            busy === 'stop' ? '停止中…' : '停止'
          ),
          h(
            'span',
            { style: { fontSize: '12px', opacity: 0.6 } },
            running ? '运行中：' + (status.execute ? '实操模式' : '演练模式') : '当前未运行'
          )
        )
      );

      const inputCard = h(
        'div',
        { style: S.card },
        h('div', { style: S.sectionTitle }, '打字给 sayhand'),
        h(
          'div',
          { style: S.row },
          h('input', {
            type: 'text',
            style: S.input,
            placeholder: running ? '例如：打开记事本' : '先启动 sayhand 再输入文字',
            value: text,
            disabled: !running || busyAny,
            onChange: (e) => setText(e.target.value),
            onKeyDown: (e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                send();
              }
            },
          }),
          h(
            'button',
            {
              type: 'button',
              style: Object.assign({}, S.btn, !running || !text.trim() || busyAny ? S.disabled : null),
              disabled: !running || !text.trim() || busyAny,
              onClick: send,
            },
            '发送'
          )
        ),
        h('div', { style: S.hint }, '相当于在终端里打字，未使用 Live 语音时可用它下指令。')
      );

      const logCard = h(
        'div',
        { style: S.card },
        h('div', { style: S.sectionTitle }, '运行日志'),
        h('pre', { ref: logRef, style: S.log }, logs.length ? logs.join('\n') : '（暂无输出）')
      );

      const transcriptEntries = transcript && Array.isArray(transcript.entries) ? transcript.entries : [];
      const transcriptCard = h(
        'div',
        { style: S.card },
        h(
          'div',
          { style: Object.assign({}, S.row, { justifyContent: 'space-between', marginBottom: '10px' }) },
          h('div', { style: Object.assign({}, S.sectionTitle, { margin: 0 }) }, '会话记录（来自 sayhand 日志）'),
          h(
            'button',
            { type: 'button', style: S.btn, disabled: transcriptBusy, onClick: refreshTranscript },
            transcriptBusy ? '读取中…' : '刷新记录'
          )
        ),
        transcript && !transcript.textEnabled
          ? h(
              'div',
              { style: Object.assign({}, S.hint, { marginTop: 0, marginBottom: '8px', opacity: 0.8 }) },
              '当前 log.text = false：语音和输入文字只记录长度，看不到原话。到上面勾选「记录对话文本到日志」、保存并重新开始 sayhand 后，新会话就能看到文字。'
            )
          : null,
        h(
          'pre',
          { style: S.log },
          transcriptEntries.length
            ? transcriptEntries.map((e) => e.text).join('\n')
            : transcript && transcript.note
              ? transcript.note
              : '（暂无会话记录）'
        ),
        h(
          'div',
          { style: S.hint },
          '这是最近一次运行日志里的活动记录：你说的话、模型发出的动作、请求与返回。' +
            '不是完整的模型上下文（历史截图和系统提示词只保存在 sayhand 进程内存里，不落盘、也没有对外接口）。' +
            (transcript && transcript.file ? ' 当前文件：' + transcript.file : '')
        )
      );

      const messages = [];
      if (connErr) messages.push(h('div', { key: 'conn', style: S.msgErr }, connErr));
      if (actionErr) messages.push(h('div', { key: 'err', style: S.msgErr }, actionErr));
      if (notice) messages.push(h('div', { key: 'ok', style: S.msgOk }, notice));

      return h(
        'div',
        { style: S.page },
        header,
        ...messages,
        statusCard,
        configCard,
        optionsCard,
        modeCard,
        hotkeyCard,
        controlCard,
        inputCard,
        logCard,
        transcriptCard,
        status
          ? h('div', { style: S.foot }, 'sayhand 目录：' + status.dir + ' · 插件 v' + status.version)
          : null
      );
    }

    const T = {
      btn: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: '5px',
        height: '24px',
        padding: '0 9px',
        margin: '0 2px',
        border: '1px solid ' + C.border,
        borderRadius: '12px',
        background: 'transparent',
        color: C.text,
        font: 'inherit',
        fontSize: '12px',
        lineHeight: 1,
        cursor: 'pointer',
        whiteSpace: 'nowrap',
        opacity: 0.82,
      },
      on: {
        borderColor: 'color-mix(in srgb, ' + C.ok + ' 60%, transparent)',
        background: 'color-mix(in srgb, ' + C.ok + ' 16%, transparent)',
        color: C.ok,
        opacity: 1,
        fontWeight: 600,
      },
      busy: { opacity: 0.55, cursor: 'default' },
      dot: { width: '7px', height: '7px', borderRadius: '50%', background: C.grey, display: 'inline-block', flexShrink: 0 },
      dotOn: { background: C.ok, boxShadow: '0 0 0 3px color-mix(in srgb, ' + C.ok + ' 22%, transparent)' },
    };

    function MicIcon(props) {
      const size = (props && props.size) || 13;
      return h(
        'svg',
        { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
        h('rect', { x: 5.8, y: 1.5, width: 4.4, height: 7.2, rx: 2.2, stroke: 'currentColor', strokeWidth: 1.2 }),
        h('path', {
          d: 'M3.2 7.2a4.8 4.8 0 0 0 9.6 0M8 12v2.4M5.4 14.4h5.2',
          stroke: 'currentColor',
          strokeWidth: 1.2,
          strokeLinecap: 'round',
        })
      );
    }

    /** 输入框工具栏里的一键开关：未运行 → 点一下启动；运行中 → 绿色常亮，点一下停止。 */
    function SayhandToggle() {
      const [status, setStatus] = useState(null);
      const [busy, setBusy] = useState(false);
      const [err, setErr] = useState('');
      const aliveRef = useRef(true);

      const refresh = useCallback(async () => {
        try {
          const r = await api(BASE + '/status');
          if (aliveRef.current) {
            setStatus(r);
            setErr('');
          }
        } catch (e) {
          if (aliveRef.current) setErr(msg(e));
        }
      }, []);

      useEffect(() => {
        aliveRef.current = true;
        refresh();
        const timer = setInterval(refresh, 2500);
        return () => {
          aliveRef.current = false;
          clearInterval(timer);
        };
      }, [refresh]);

      const known = !!status;
      const running = !!(status && status.running);
      const label = busy ? (running ? '关闭中…' : '开启中…') : running ? '语音控电脑 · 已开启' : '语音控电脑';

      const toggle = async () => {
        if (busy || !known) return;
        setBusy(true);
        setErr('');
        try {
          const r = await api(BASE + (running ? '/stop' : '/start'), {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(running ? {} : { execute: status.execute === true }),
          });
          setStatus(r);
        } catch (e) {
          setErr(msg(e));
        } finally {
          setBusy(false);
        }
      };

      const title = err
        ? '出错：' + err
        : !known
          ? '正在读取 sayhand 状态…'
          : running
            ? 'sayhand 运行中（' + (status.execute ? '实操模式' : '演练模式') + '，PID ' + status.pid + '）。点一下关闭。'
            : 'sayhand 未运行。点一下自动打开（' + (status.execute ? '实操模式' : '演练模式') + '，沿用上次模式；可在 设置 → 语音控电脑 里改）。';

      return h(
        'button',
        {
          type: 'button',
          title,
          disabled: !known || busy,
          onClick: toggle,
          'aria-pressed': running,
          style: Object.assign({}, T.btn, running ? T.on : null, !known || busy ? T.busy : null),
        },
        h('span', { style: Object.assign({}, T.dot, running ? T.dotOn : null) }),
        h(MicIcon, { size: 13 }),
        h('span', null, label)
      );
    }

    function apply(ctx) {
      ctx.slots.inject('settings.section', () =>
        ctx.slots.register(
          {
            name: 'settings.section',
            id: 'sayhand',
            order: 55,
            label: () => '语音控电脑',
          },
          SayhandSettings
        )
      );
      ctx.slots.inject('conversation.input.right', () =>
        ctx.slots.register(
          {
            name: 'conversation.input.right',
            id: 'dsh-sayhand-toggle',
            order: 55,
          },
          SayhandToggle
        )
      );
    }

    exports.name = name;
    exports.inject = inject;
    exports.apply = apply;
    return module.exports;
  },
});
