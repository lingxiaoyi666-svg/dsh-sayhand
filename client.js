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

    function beijingDayKey(offsetDays) {
      const d = new Date(Date.now() + 8 * 3600 * 1000 - (offsetDays || 0) * 86400000);
      return d.toISOString().slice(0, 10);
    }

    function recentDayOptions() {
      const out = [];
      for (let i = 0; i < 7; i++) {
        const key = beijingDayKey(i);
        const d = new Date(key + 'T00:00:00Z');
        const label = i === 0 ? '今天' : i === 1 ? '昨天' : (d.getUTCMonth() + 1) + '月' + d.getUTCDate() + '日';
        out.push({ key, label });
      }
      return out;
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
        margin: 0,
        padding: '8px 12px',
        borderRadius: '8px',
        background: 'rgba(229,72,77,0.12)',
        color: C.danger,
        fontSize: '12.5px',
        wordBreak: 'break-word',
      },
      msgOk: {
        margin: 0,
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
      const [keepCustom, setKeepCustom] = useState(false);
      const [transcript, setTranscript] = useState(null);
      const [transcriptBusy, setTranscriptBusy] = useState(false);
      const [usageHover, setUsageHover] = useState(false);
      const [showTextInput, setShowTextInput] = useState(true);
      const [statsDate, setStatsDate] = useState(beijingDayKey(0));
      const [pastStats, setPastStats] = useState(null);
      const [customId, setCustomId] = useState('');
      const [customApi, setCustomApi] = useState('openai');
      const [customUrl, setCustomUrl] = useState('');
      const [customModel, setCustomModel] = useState('');
      const [customKey, setCustomKey] = useState('');
      const [showCustomModal, setShowCustomModal] = useState(false);
      const [customModels, setCustomModels] = useState([]);
      const [customModelsBusy, setCustomModelsBusy] = useState(false);
      const [dateLogs, setDateLogs] = useState([]);

      useEffect(() => {
        let alive = true;
        const load = async () => {
          try {
            const r = await api(BASE + '/logs?date=' + encodeURIComponent(statsDate));
            if (alive) setDateLogs(Array.isArray(r.lines) ? r.lines : []);
          } catch {
            if (alive) setDateLogs([]);
          }
        };
        load();
        const timer = setInterval(load, 2000);
        return () => {
          alive = false;
          clearInterval(timer);
        };
      }, [statsDate]);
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
            setShowTextInput(r.showTextInput !== false);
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
      const logsKey = dateLogs.join('\n');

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

      const fetchCustomModels = useCallback(async () => {
        if (busy || customModelsBusy) return;
        setActionErr('');
        setNotice('');
        if (!/^https?:\/\//i.test(customUrl.trim())) {
          setActionErr('请先填写 http:// 或 https:// 开头的 API 地址');
          return;
        }
        setCustomModelsBusy(true);
        try {
          const r = await api(BASE + '/custom-models', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ url: customUrl.trim(), key: customKey.trim(), id: customId.trim() }),
          });
          const list = Array.isArray(r.models) ? r.models : [];
          setCustomModels(list);
          if (!list.length) setActionErr('服务商返回的模型列表是空的');
        } catch (e) {
          setCustomModels([]);
          setActionErr(msg(e));
        } finally {
          setCustomModelsBusy(false);
        }
      }, [busy, customModelsBusy, customUrl, customKey, customId]);

      const addCustomProvider = useCallback(async () => {
        if (busy) return;
        beginAction();
        setBusy('custom');
        try {
          const newId = customId.trim();
          let r = await api(BASE + '/custom-provider', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              id: newId,
              api: customApi,
              url: customUrl.trim(),
              model: customModel.trim(),
              key: customKey.trim(),
            }),
          });
          if ((r.provider || '') !== newId) {
            r = await api(BASE + '/config', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ provider: newId }),
            });
          }
          setStatus(r);
          setProvider(newId);
          setOptDraft(r.options ? { ...r.options } : null);
          setModels([]);
          setModelCustom(false);
          setCustomKey('');
          setCustomModels([]);
          setShowCustomModal(false);
          setNotice('已添加并切换到自定义服务商：' + newId + '，下次启动 sayhand 生效');
        } catch (e) {
          setActionErr(msg(e));
        } finally {
          setBusy('');
        }
      }, [busy, customId, customApi, customUrl, customModel, customKey]);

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
          setNotice('设置已保存，重新开始 sayhand 后生效');
          refreshTranscript();
        } catch (e) {
          setActionErr(msg(e));
        } finally {
          setBusy('');
        }
      }, [busy, optDraft, refreshTranscript]);

      const toggleTextInput = useCallback(async (checked) => {
        setActionErr('');
        setNotice('');
        setShowTextInput(checked);
        try {
          const r = await api(BASE + '/input-box', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ show: checked }),
          });
          setShowTextInput(r.showTextInput !== false);
          setNotice(checked ? '发送框已打开' : '发送框已关闭，默认使用语音');
        } catch (e) {
          setShowTextInput(!checked);
          setActionErr(msg(e));
        }
      }, []);

      const changeStatsDate = useCallback(async (date) => {
        setStatsDate(date);
        if (date === beijingDayKey(0)) {
          setPastStats(null);
          return;
        }
        setActionErr('');
        try {
          const r = await api(BASE + '/stats?date=' + encodeURIComponent(date));
          setPastStats(r);
        } catch (e) {
          setActionErr(msg(e));
        }
      }, []);

      const compactNow = useCallback(async () => {
        if (busy) return;
        beginAction();
        setBusy('compact');
        try {
          await api(BASE + '/compact', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
          setNotice('已发送压缩上下文指令，屏幕顶部会提示结果');
        } catch (e) {
          setActionErr(msg(e));
        } finally {
          setBusy('');
        }
      }, [busy]);

      const clearNow = useCallback(async () => {
        if (busy) return;
        beginAction();
        setBusy('clear');
        try {
          await api(BASE + '/clear', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
          setText('');
          setNotice('上下文和会话记录已清空，运行日志保留');
          refreshTranscript();
        } catch (e) {
          setActionErr(msg(e));
        } finally {
          setBusy('');
        }
      }, [busy, refreshTranscript]);

      const clearLogsNow = useCallback(async () => {
        if (busy) return;
        beginAction();
        setBusy('clearLogs');
        try {
          const r = await api(BASE + '/clear-logs', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
          if (r && r.ok) setStatus(r);
          refreshTranscript();
          setNotice('运行日志和会话记录已清空');
        } catch (e) {
          setActionErr(msg(e));
        } finally {
          setBusy('');
        }
      }, [busy, refreshTranscript]);

      const exportNow = useCallback(async () => {
        if (busy) return;
        beginAction();
        setBusy('export');
        try {
          const r = await api(BASE + '/export', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
          if (r.canceled) setNotice('已取消导出');
          else setNotice('会话已导出：' + r.path + '（' + r.count + ' 条）');
        } catch (e) {
          setActionErr(msg(e));
        } finally {
          setBusy('');
        }
      }, [busy]);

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
      const customProviders = status && Array.isArray(status.customProviders) ? status.customProviders : [];
      const providerApi = provider === 'deepseek' ? 'deepseek' : provider === 'openai' ? 'openai' : ((customProviders.find((c) => c.id === provider) || {}).api || 'openai');
      const providerLabel = provider === 'deepseek' ? 'DeepSeek' : provider === 'openai' ? 'OpenAI' : provider;
      const busyAny = !!busy;
      const hkShown = hkDraft || (status && status.hotkeys) || { toggle: '', confirm: '', talk: '' };

      const header = h(
        'div',
        { style: S.header },
        h(
          'div',
          null,
          h('h1', { style: S.h1 }, '语音控电脑')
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
            h('div', { style: { fontWeight: 600, fontSize: '14px' } }, '运行状态')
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
            h('option', { value: 'deepseek', style: OPTION_STYLE }, 'DeepSeek（按键说话 / 打字）'),
            ...customProviders.map((c) => h('option', { key: c.id, value: c.id, style: OPTION_STYLE }, c.id + '（自定义 API）'))
          ),
          h(
            'button',
            {
              type: 'button',
              style: Object.assign({}, S.btn, running || busyAny ? S.disabled : null),
              disabled: running || busyAny,
              onClick: () => {
                setActionErr('');
                setNotice('');
                setShowCustomModal(true);
              },
            },
            '自定义 API…'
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
        )
      );

      const customModal = showCustomModal
        ? h(
        'div',
        { style: { position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px' }, onClick: (e) => { if (e.target === e.currentTarget) setShowCustomModal(false); } },
        h(
        'div',
        { style: Object.assign({}, S.card, { width: 'min(580px, 100%)', maxWidth: '580px', maxHeight: '90vh', overflowY: 'auto', margin: 0, boxShadow: '0 24px 64px rgba(0,0,0,0.55)' }), onClick: (e) => e.stopPropagation() },
        h(
          'div',
          { style: Object.assign({}, S.sectionTitle, { display: 'flex', justifyContent: 'space-between', alignItems: 'center' }) },
          h('span', null, '添加自定义 API'),
          h('button', { type: 'button', 'aria-label': '关闭', style: { background: 'transparent', border: 'none', color: 'inherit', fontSize: '22px', cursor: 'pointer', lineHeight: 1, opacity: 0.7, padding: '0 4px' }, onClick: () => setShowCustomModal(false) }, '×')
        ),
        actionErr ? h('div', { style: Object.assign({}, S.msgErr, { marginBottom: '10px' }) }, actionErr) : null,
        h(
          'div',
          { style: S.row },
          h('span', { style: S.label }, 'Provider ID'),
          h('input', {
            type: 'text',
            style: S.input,
            value: customId,
            disabled: running || busyAny,
            spellCheck: false,
            placeholder: '例如 my-gateway',
            onChange: (e) => setCustomId(e.target.value),
          })
        ),
        h(
          'div',
          { style: Object.assign({}, S.row, { marginTop: '10px' }) },
          h('span', { style: S.label }, 'API 协议'),
          h(
            'select',
            {
              style: S.select,
              value: customApi,
              disabled: running || busyAny,
              onChange: (e) => setCustomApi(e.target.value),
            },
            h('option', { value: 'openai', style: OPTION_STYLE }, 'OpenAI 兼容（Responses API）'),
            h('option', { value: 'deepseek', style: OPTION_STYLE }, 'DeepSeek 兼容（每次发送完整上下文）')
          )
        ),
        h(
          'div',
          { style: Object.assign({}, S.row, { marginTop: '10px' }) },
          h('span', { style: S.label }, 'API 地址'),
          h('input', {
            type: 'text',
            style: S.input,
            value: customUrl,
            disabled: running || busyAny,
            spellCheck: false,
            placeholder: 'https://gateway.example/v1',
            onChange: (e) => {
              setCustomUrl(e.target.value);
              setCustomModels([]);
            },
          })
        ),
        h(
          'div',
          { style: Object.assign({}, S.row, { marginTop: '10px' }) },
          h('span', { style: S.label }, '模型 ID'),
          h('input', {
            type: 'text',
            style: S.input,
            value: customModel,
            disabled: running || busyAny,
            spellCheck: false,
            placeholder: '例如 deepseek-flash',
            onChange: (e) => setCustomModel(e.target.value),
          }),
          h(
            'button',
            {
              type: 'button',
              style: Object.assign({}, S.btn, running || busyAny || customModelsBusy ? S.disabled : null),
              disabled: running || busyAny || customModelsBusy,
              onClick: fetchCustomModels,
            },
            customModelsBusy ? '获取中…' : '获取可用模型'
          )
        ),
        customModels.length
          ? h(
              'div',
              { style: Object.assign({}, S.row, { marginTop: '8px' }) },
              h('span', { style: S.label }, '可用模型'),
              h(
                'select',
                {
                  style: Object.assign({}, S.select, { flex: '1 1 260px' }),
                  value: customModels.some((m) => m.id === customModel) ? customModel : '',
                  disabled: running || busyAny,
                  onChange: (e) => {
                    if (e.target.value) setCustomModel(e.target.value);
                  },
                },
                h('option', { value: '', style: OPTION_STYLE }, '选择一个模型…'),
                ...customModels.map((m) => h('option', { key: m.id, value: m.id, style: OPTION_STYLE }, m.id + (m.vision === true ? ' · 支持图片' : m.vision === false ? ' · 不支持图片' : '')))
              )
            )
          : null,
        customModels.length
          ? h(
              'div',
              { style: { marginTop: '8px', fontSize: '12px', opacity: 0.7, lineHeight: 1.55 } },
              '已获取 ' + customModels.length + ' 个模型，其中 ' + customModels.filter((m) => m.vision === true).length + ' 个明确支持图片输入。sayhand 需要看屏幕截图，纯文字模型不能正常使用；列表里没标注的请查看网关说明。'
            )
          : null,
        h(
          'div',
          { style: Object.assign({}, S.row, { marginTop: '10px' }) },
          h('span', { style: S.label }, 'API 密钥'),
          h('input', {
            type: 'password',
            autoComplete: 'off',
            spellCheck: false,
            style: S.input,
            value: customKey,
            disabled: running || busyAny,
            placeholder: '粘贴自定义服务的 API Key',
            onChange: (e) => setCustomKey(e.target.value),
          }),
          h(
            'button',
            {
              type: 'button',
              style: Object.assign({}, S.btn, S.primary, running || busyAny || !installed ? S.disabled : null),
              disabled: running || busyAny || !installed,
              onClick: addCustomProvider,
            },
            busy === 'custom' ? '添加中…' : '添加并使用'
          )
        ),
        h('div', { style: { marginTop: '8px', fontSize: '12px', opacity: 0.6 } }, '需要兼容 OpenAI Responses API；只支持 Chat Completions 的网关不能直接使用。')
      )
    ) : null;

      const opt = optDraft || (status && status.options) || null;
      const providerPending = !!(status && provider !== status.provider);
      const optDisabled = running || busyAny || !opt || providerPending || !installed;
      const setOpt = (patch) => setOptDraft(Object.assign({}, opt || {}, patch));
      const modelOptions = opt ? Array.from(new Set([opt.model, ...models].filter(Boolean))) : [];
      const keepPresets = [8000, 16000, 32000, 64000, 128000, 256000, 512000, 1000000];
      const keepOptions = opt ? Array.from(new Set(keepPresets.concat([opt.keepTokens]))).sort((a, b) => a - b) : keepPresets;
      const effortPresets = providerApi === 'deepseek' ? ['none', 'low', 'high', 'max'] : ['none', 'low', 'medium', 'high'];
      const effortOptions = opt ? Array.from(new Set([opt.effort].concat(effortPresets).filter(Boolean))) : effortPresets;
      const effortLabels = {
        none: 'none · 不思考',
        low: 'low · 低',
        medium: 'medium · 中',
        high: 'high · 高',
        max: 'max · 最高',
      };

      const optionsCard = opt
        ? h(
            'div',
            { style: S.card },
            h('div', { style: S.sectionTitle }, '模型、思考与上下文'),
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
              { style: Object.assign({}, S.row, { marginTop: '12px' }) },
              h('span', { style: S.label }, '思考程度'),
              h(
                'select',
                {
                  style: S.select,
                  value: opt.effort || 'none',
                  disabled: optDisabled,
                  onChange: (e) => setOpt({ effort: e.target.value }),
                },
                ...effortOptions.map((v) => h('option', { key: v, value: v, style: OPTION_STYLE }, effortLabels[v] || v))
              )
            ),
            h(
              'div',
              { style: Object.assign({}, S.row, { marginTop: '12px' }) },
              h('span', { style: S.label }, '上下文大小'),
              h(
                'select',
                {
                  style: S.select,
                  value: keepCustom ? '__custom__' : String(opt.keepTokens),
                  disabled: optDisabled,
                  onChange: (e) => {
                    const v = e.target.value;
                    if (v === '__custom__') {
                      setKeepCustom(true);
                    } else {
                      setKeepCustom(false);
                      setOpt({ keepTokens: Number(v) });
                    }
                  },
                },
                ...keepOptions.map((n) => h('option', { key: n, value: String(n), style: OPTION_STYLE }, n.toLocaleString() + ' tokens')),
                h('option', { value: '__custom__', style: OPTION_STYLE }, '自定义…')
              )
            ),
            keepCustom
              ? h(
                  'div',
                  { style: Object.assign({}, S.row, { marginTop: '8px' }) },
                  h('span', { style: S.label }, '自定义'),
                  h('input', {
                    type: 'number',
                    min: 1000,
                    max: 10000000,
                    step: 1000,
                    style: S.input,
                    value: String(opt.keepTokens),
                    disabled: optDisabled,
                    onChange: (e) => setOpt({ keepTokens: Math.round(Number(e.target.value)) }),
                  }),
                  h('span', null, 'tokens')
                )
              : null,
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

      const uiOpt = Object.assign({
        autoCompact: true,
        compactPercent: 70,
        contextDisplay: 'percent',
        replyColor: '#ffffff',
        replySize: 0,
      }, opt || {});
      if (!uiOpt.replyColor) uiOpt.replyColor = '#ffffff';
      const usage = (status && status.contextUsage) || { tokens: 0, limit: uiOpt.keepTokens || 1, percent: 0, persisted: false };
      const usagePct = Math.max(0, Math.min(100, Number(usage.percent) || 0));
      const fmtK = (n) => {
        const v = Number(n) || 0;
        if (v >= 1000000) return (v / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
        if (v >= 1000) return (v / 1000).toFixed(1).replace(/\.0$/, '') + 'K';
        return String(v);
      };
      const checkStyle = { display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', cursor: optDisabled ? 'default' : 'pointer' };
      const contextCard = h(
        'div',
        { style: S.card },
        h('div', { style: S.sectionTitle }, '上下文与回复显示'),
        h(
          'div',
          { style: S.row },
          h('span', { style: S.label }, '顶部显示'),
          h(
            'select',
            {
              style: S.select,
              value: uiOpt.contextDisplay,
              disabled: optDisabled,
              onChange: (e) => setOpt({ contextDisplay: e.target.value }),
            },
            h('option', { value: 'off', style: OPTION_STYLE }, '不显示'),
            h('option', { value: 'percent', style: OPTION_STYLE }, '百分比'),
            h('option', { value: 'tokens', style: OPTION_STYLE }, '用量 / 上限'),
            h('option', { value: 'both', style: OPTION_STYLE }, '百分比 + 用量 / 上限')
          ),
          h(
            'div',
            {
              style: { position: 'relative', display: 'inline-flex', alignItems: 'center' },
              onMouseEnter: () => setUsageHover(true),
              onMouseLeave: () => setUsageHover(false),
            },
            h(
              'div',
              {
                style: {
                  width: '38px',
                  height: '38px',
                  borderRadius: '50%',
                  background: 'conic-gradient(' + C.accent + ' ' + usagePct + '%, ' + C.border + ' 0)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flex: '0 0 auto',
                  cursor: 'default',
                },
              },
              h(
                'div',
                {
                  style: {
                    width: '30px',
                    height: '30px',
                    borderRadius: '50%',
                    background: C.card,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '11px',
                    fontWeight: 600,
                  },
                },
                Math.min(999, Number(usage.percent) || 0) + '%'
              )
            ),
            usageHover
              ? h(
                  'div',
                  {
                    style: {
                      position: 'absolute',
                      top: '46px',
                      left: '0',
                      zIndex: 1000,
                      width: '250px',
                      padding: '12px 14px',
                      borderRadius: '12px',
                      background: 'var(--dsw-alias-bg-layer-2, #2a2a2b)',
                      border: '1px solid ' + C.cardBorder,
                      boxShadow: '0 8px 24px rgba(0,0,0,0.35)',
                      pointerEvents: 'none',
                      fontSize: '13px',
                    },
                  },
                  h(
                    'div',
                    { style: { display: 'flex', justifyContent: 'space-between', gap: '12px', fontWeight: 600 } },
                    h('span', null, '上下文已用'),
                    h('span', null, (Number(usage.percent) || 0) + '%')
                  ),
                  h(
                    'div',
                    { style: { display: 'flex', justifyContent: 'space-between', gap: '12px', marginTop: '6px', opacity: 0.85 } },
                    h('span', null, '当前用量'),
                    h('span', null, '~' + fmtK(usage.tokens) + ' / ' + fmtK(usage.limit))
                  ),
                  h('div', { style: { marginTop: '8px', opacity: 0.8 } }, usage.persisted ? '本地已保存 · 重启后继续记住' : '还没有可恢复的上下文')
                )
              : null
          )
        ),
        h(
          'label',
          { style: Object.assign({}, checkStyle, { marginTop: '12px' }) },
          h('input', {
            type: 'checkbox',
            checked: !!uiOpt.autoCompact,
            disabled: optDisabled,
            onChange: (e) => setOpt({ autoCompact: e.target.checked }),
          }),
          '自动压缩上下文'
        ),
        h(
          'div',
          { style: Object.assign({}, S.row, { marginTop: '10px' }) },
          h('span', { style: S.label }, '压缩阈值'),
          h('input', {
            type: 'number',
            min: 5,
            max: 100,
            step: 1,
            style: Object.assign({}, S.input, { maxWidth: '110px' }),
            value: String(uiOpt.compactPercent),
            disabled: optDisabled,
            onChange: (e) => setOpt({ compactPercent: Number(e.target.value) }),
          }),
          h('span', null, '%')
        ),
        h(
          'div',
          { style: Object.assign({}, S.row, { marginTop: '12px' }) },
          h('span', { style: S.label }, '回复颜色'),
          h('input', {
            type: 'color',
            value: uiOpt.replyColor || '#ffffff',
            disabled: optDisabled,
            onChange: (e) => setOpt({ replyColor: e.target.value }),
            style: { width: '46px', height: '30px', padding: '2px', background: 'transparent', border: '1px solid ' + C.border, borderRadius: '6px', cursor: optDisabled ? 'default' : 'pointer' },
          }),
          h('span', { style: { marginLeft: '6px' } }, '字号'),
          h('input', {
            type: 'number',
            min: 8,
            max: 72,
            step: 1,
            style: Object.assign({}, S.input, { maxWidth: '78px' }),
            value: uiOpt.replySize > 0 ? String(uiOpt.replySize) : '',
            placeholder: '18',
            disabled: optDisabled,
            onChange: (e) => setOpt({ replySize: e.target.value === '' ? 0 : Math.round(Number(e.target.value)) }),
          }),
          h('span', null, 'px')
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
            busy === 'options' ? '保存中…' : '保存上下文与回复显示'
          )
        )
      );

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
            disabled: running || busyAny,
            readOnly: !!recording,
            spellCheck: false,
            onChange: (e) => {
              if (recording) return;
              setHkDraft(Object.assign({}, hkShown, { [def.key]: e.target.value }));
              setNotice('');
              setActionErr('');
            },
            style: Object.assign({}, S.input, { minWidth: '180px', flex: '1 1 180px' }),
          }),
          h(
            'button',
            {
              type: 'button',
              style: Object.assign(
                {},
                S.btn,
                { minWidth: '92px', textAlign: 'center', justifyContent: 'center' },
                rec ? S.recording : null,
                running || busyAny ? S.disabled : null
              ),
              disabled: running || busyAny,
              onClick: (e) => {
                if (e && e.currentTarget && e.currentTarget.blur) e.currentTarget.blur();
                setRecording(rec ? null : def.key);
                setActionErr('');
                setNotice('');
              },
            },
            rec ? '取消录制' : '录制'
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
          )
        ),
        h(
          'div',
          { style: Object.assign({}, S.row, { marginTop: '10px' }) },
          h(
            'button',
            {
              type: 'button',
              style: Object.assign({}, S.btn, !running || busyAny ? S.disabled : null),
              disabled: !running || busyAny,
              onClick: compactNow,
            },
            busy === 'compact' ? '压缩中…' : '压缩上下文'
          ),
          h(
            'button',
            {
              type: 'button',
              style: Object.assign({}, S.btn, busyAny ? S.disabled : null),
              disabled: busyAny,
              onClick: clearNow,
            },
            busy === 'clear' ? '清空中…' : '清空会话'
          ),
          h(
            'button',
            {
              type: 'button',
              style: Object.assign({}, S.btn, busyAny ? S.disabled : null),
              disabled: busyAny,
              onClick: exportNow,
            },
            busy === 'export' ? '导出中…' : '导出会话'
          ),
          h(
            'button',
            {
              type: 'button',
              style: Object.assign({}, S.btn, busyAny ? S.disabled : null),
              disabled: busyAny,
              onClick: clearLogsNow,
            },
            busy === 'clearLogs' ? '清空中…' : '清空日志'
          ),
          h(
            'button',
            {
              type: 'button',
              style: Object.assign({}, S.btn, busyAny ? S.disabled : null),
              disabled: busyAny,
              onClick: () => toggleTextInput(!showTextInput),
            },
            showTextInput ? '关闭发送框' : '开启发送框'
          )
        )
      );

      const todayKey = beijingDayKey(0);
      const dayOptions = recentDayOptions();
      const runStats = status && status.runStats ? status.runStats : { cny: 0, cachePercent: 0 };
      const shownStats = statsDate === todayKey ? runStats : pastStats && pastStats.date === statsDate ? pastStats : { cny: 0, cachePercent: 0 };
      const logCard = h(
        'div',
        { style: S.card },
        h('div', { style: S.sectionTitle }, '运行日志'),
        h('pre', { ref: logRef, style: S.log }, dateLogs.length ? dateLogs.join('\n') : '（这一天没有运行日志）'),
        h(
          'div',
          { style: { display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: '14px', marginTop: '6px', fontSize: '12.5px', opacity: 0.86 } },
          h(
            'select',
            {
              value: statsDate,
              onChange: (e) => changeStatsDate(e.target.value),
              style: Object.assign({}, S.select, { width: 'auto', height: '28px', padding: '2px 8px', fontSize: '12.5px' }),
            },
            dayOptions.map((d) => h('option', { key: d.key, value: d.key }, d.label + '（' + d.key.slice(5) + '）'))
          ),
          h('span', null, '累计 ¥' + (Number(shownStats.cny) || 0).toFixed(4)),
          h('span', null, '缓存命中 ' + (Number(shownStats.cachePercent) || 0) + '%')
        )
      );

      const transcriptEntries = transcript && Array.isArray(transcript.entries) ? transcript.entries : [];
      const transcriptMessages = transcript && Array.isArray(transcript.messages) ? transcript.messages : [];
      const chatView = h(
        'div',
        { style: { display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: '560px', overflowY: 'auto', padding: '2px 2px 6px' } },
        transcriptMessages.map((m, i) => {
          if (m.role === 'user') {
            return h(
              'div',
              { key: 'm' + i, style: { alignSelf: 'flex-end', maxWidth: '88%', padding: '7px 11px', borderRadius: '12px', background: 'rgba(124,92,255,0.22)', border: '1px solid rgba(124,92,255,0.38)', whiteSpace: 'pre-wrap', fontSize: '13px', lineHeight: 1.6 } },
              m.text
            );
          }
          if (m.role === 'system') {
            return h('div', { key: 'm' + i, style: { alignSelf: 'center', fontSize: '11.5px', opacity: 0.55, padding: '2px 0' } }, m.text);
          }
          const parts = [];
          if (m.reasoning) {
            parts.push(
              h(
                'details',
                { key: 'reason', open: true, style: { marginBottom: m.text || m.kind === 'action' ? '8px' : 0 } },
                h('summary', { style: { cursor: 'pointer', fontSize: '12.5px', opacity: 0.78, fontWeight: 600 } }, '思考过程'),
                h('div', { style: { whiteSpace: 'pre-wrap', fontSize: '12.5px', lineHeight: 1.65, opacity: 0.86, marginTop: '6px', paddingLeft: '8px', borderLeft: '2px solid ' + C.border } }, m.reasoning)
              )
            );
          }
          if (m.kind === 'reply') {
            parts.push(h('div', { key: 'text', style: { whiteSpace: 'pre-wrap', fontSize: '13px', lineHeight: 1.65 } }, m.text));
          } else {
            const detail = (typeof m.args === 'string' ? m.args : JSON.stringify(m.args, null, 2)) + (m.output ? '\n结果：' + m.output : '');
            parts.push(
              h(
                'details',
                { key: 'action' },
                h('summary', { style: { cursor: 'pointer', fontSize: '12px', opacity: 0.7 } }, '动作：' + (m.name || 'action')),
                h('pre', { style: { margin: '6px 0 0', padding: '8px', borderRadius: '8px', background: 'rgba(127,127,127,0.12)', whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontSize: '12px', lineHeight: 1.55, maxHeight: '220px', overflow: 'auto' } }, detail)
              )
            );
          }
          return h(
            'div',
            { key: 'm' + i, style: { alignSelf: 'flex-start', width: '100%', maxWidth: '94%', background: C.field, border: '1px solid ' + C.cardBorder, borderRadius: '12px', padding: '9px 11px', boxSizing: 'border-box' } },
            parts
          );
        })
      );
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
        transcriptMessages.length
          ? chatView
          : h(
              'pre',
              { style: S.log },
              transcriptEntries.length
                ? transcriptEntries.map((e) => e.text).join('\n')
                : transcript && transcript.note
                  ? transcript.note
                  : '（暂无会话记录）'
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
        statusCard,
        configCard,
        customModal,
        optionsCard,
        contextCard,
        modeCard,
        hotkeyCard,
        controlCard,
        logCard,
        transcriptCard,
        messages.length
          ? h(
              'div',
              {
                style: {
                  position: 'fixed',
                  left: '50%',
                  bottom: '24px',
                  transform: 'translateX(-50%)',
                  zIndex: 9999,
                  width: 'min(520px, calc(100vw - 48px))',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                  pointerEvents: 'none',
                },
              },
              ...messages
            )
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
