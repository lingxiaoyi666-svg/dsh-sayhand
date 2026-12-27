# Skydive DSH Sayhand · Voice Control for Windows

![Skydive DSH Sayhand](assets/banner.png)

**Say it once, and let your Windows desktop do the rest — inside DeepSeek Harness.**

> **Re-creation (二创) based on Lenfaa's sayhand / Attribution**
>
> **Skydive DSH Sayhand** is maintained by **lingxiaoyi666-svg** as an **unofficial DSH plugin re-created (二创) based on sayhand by Lenfaa**: original author **Lenfaa**, original project **sayhand**, **https://github.com/Lenfaa/sayhand** (MIT License). All credit for sayhand belongs to the original author.
> This repository only adds DSH integration and packaging as a derivative work; it is not affiliated with or endorsed by Lenfaa.

A native DSH plugin that wraps [Lenfaa/sayhand](https://github.com/Lenfaa/sayhand): a green-glowing one-click toggle next to the chat input, plus a complete settings console for models, reasoning effort, context, hotkeys and session transcripts — no terminal required. The UI follows DSH's own theme tokens, so it looks right in dark and light mode.

[中文](README.md) · [MIT License](LICENSE) · [Issues](https://github.com/lingxiaoyi666-svg/skydive-dsh-sayhand/issues) · [Releases](https://github.com/lingxiaoyi666-svg/skydive-dsh-sayhand/releases)

![License](https://img.shields.io/badge/license-MIT-3fb950?style=flat-square)
![Platform](https://img.shields.io/badge/platform-Windows%20x64-4d6bfe?style=flat-square)
![DSH Plugin](https://img.shields.io/badge/DSH-plugin-7c3fe6?style=flat-square)
![sayhand](https://img.shields.io/badge/sayhand-0.1.0%2B-1f2328?style=flat-square)
![Skydive](https://img.shields.io/badge/Skydive-DSH%20Sayhand-4d6bfe?style=flat-square)

## Quick start (all in one)

1. **Download extended sayhand** from [Releases](https://github.com/lingxiaoyi666-svg/skydive-dsh-sayhand/releases/latest): get `skydive-sayhand-windows-x64.zip` and extract it to a fixed folder such as `D:\Tools\sayhand\`.
2. **Install the plugin**: in DSH open **Settings → Plugins → Add plugin** and enter `github:lingxiaoyi666-svg/skydive-dsh-sayhand` (or run `dsh plugin --profile desktop add github:lingxiaoyi666-svg/skydive-dsh-sayhand`).
3. **Restart DSH completely**, open **Settings → 语音控电脑**, choose the sayhand folder, select a vision model, enter your API key and save.
4. **Use it**: click the **语音控电脑** toggle next to the chat input. Type or attach images in the top bar, or hold the talk hotkey. See [Installation](#installation) and the usage guide for details.

## New in v1.5.0

- **Run log follows the selected date**: the date selector in the log footer now switches both cost and run log. Choosing a day shows that day's activity reconstructed from `run-*.jsonl`, with a timestamp on each line. Clear logs clears the displayed logs for the current day; earlier dates remain available through the selector.
- **Memory survives restarts**: fixed a case where a saved context ended with an unanswered tool call, causing the server to reject the first request after restart and reset the memory. Loading now trims the incomplete tail while keeping the completed conversation.

- **Type at the top of the screen**: after starting via the Sayhand toggle, a styled input bar appears at the top center; press Enter or click Send.
- **Persistent context**: the conversation is saved to `context.json` in the sayhand folder and survives restarts. Added Clear session and Export session (Markdown).
- **Context compression**: manual compression plus automatic compression with an adjustable percentage threshold and an on-screen notice.
- **Context display**: choose percentage, tokens/limit, both, or off at the top of the screen.
- **Reply appearance**: set the reply text color and font size; original color and size are kept when unset. Position is automatic (dragging remembers the new position).
- **Draggable replies**: drag an AI reply with the mouse; the next reply starts where you left it.
- **Attachments in the top input**: attach images (PNG/JPG/WebP/BMP/GIF) and text files; images are sent to the vision model with the message and text files are included as context. This needs the matching extended sayhand build with the `/send` attachment protocol.
- **One-click send-box toggle**: the Control section now has a Close send box / Open send box button. Closing hides the top send box immediately while voice input stays available; opening restores it.
- **Ready at startup**: starting from the input toggle or the Control section opens the session immediately, and "就绪" (ready) appears at the top without waiting for you to speak first.
- **Persistent transcript and run log**: the transcript reads the latest 30 runs, and the run log is reconstructed per date from sayhand's `run-*.jsonl`. Closing sayhand or DSH no longer hides earlier conversations and logs.
- **Clear conversation vs. clear logs**: Clear session clears the AI context and the transcript while keeping the run log; new conversation continues to be recorded. Clear logs clears the transcript and the current day's displayed run log; earlier dates remain available. The cost ledger `costs.jsonl` is kept in both cases for today's total.
- **Context usage resets on clear**: after Clear session the top context-usage ring immediately drops to 0%; the cumulative cost in the log footer still shows today's real amount and is not changed by clearing.
- **Only the cache-hit percentage is reset**: Clear session and Clear logs reset the footer's cache-hit percentage to zero while keeping the cumulative cost; new calls recompute the cache-hit percentage. Previous dates remain available and the raw `costs.jsonl` ledger is not deleted.
- **Custom API provider**: a Custom API… button after the provider dropdown opens a dialog for Provider ID, API protocol (OpenAI-compatible / DeepSeek-compatible), API URL, model ID, and API key. Add and use writes `settings.toml` / `.env` and adds the provider to the model dropdown. The gateway must support the OpenAI Responses API; a Chat-Completions-only gateway cannot be used directly.
- **Custom provider selected automatically**: after Add and use succeeds, the active provider switches to the new Provider ID and it appears in the provider dropdown; validation errors are shown inside the dialog instead of behind it.
- **Fetch available models**: a Fetch available models button after the model ID field in the custom API dialog calls `/models` with the current URL and key, then shows a model dropdown. When the API explicitly reports image capability, options say image-supported / not image-supported; otherwise the dialog tells you to check the gateway documentation. sayhand needs screen images, so text-only models cannot be used properly.
- **RMB cost and cache stats by date**: DeepSeek usage is priced directly from the official CNY price list, not by multiplying a USD estimate by 7.2. `deepseek-flash` off-peak rates are CNY 0.02 (cache hit), 1 (cache miss), and 4 (output) per million tokens; `deepseek-v4-pro` is 0.15 / 4.5 / 13.5. Beijing weekday peak hours (09:00–12:00, 14:00–18:00) double those rates; ASR is CNY 0.39/hour. Other models fall back to 1 USD ≈ 7.2 CNY. A date selector in the log footer shows the cumulative cost and cache-hit percentage for today, yesterday, and up to 6 days earlier (7 days total), based on `costs.jsonl` including ASR.
- **Chat-style transcript**: user messages, AI replies, expandable reasoning, and tool actions are rendered like the DSH chat window; the context usage ring updates after new messages.

> These features require the matching extended sayhand build (arbitrary hotkeys, persistent context, dragging, color/position, `/compact` and `/clear`). This repository does not currently ship that binary.

---

## Why this plugin

[sayhand](https://github.com/Lenfaa/sayhand) is a single Rust executable that watches your screen with a vision model and drives the mouse and keyboard from spoken instructions. Great engine — but it lives in a terminal: you have to remember commands, edit `settings.toml`, fiddle with environment variables, hotkeys and logs by hand.

**DSH Sayhand makes it part of DSH:**

- 🟢 **One-click toolbar toggle** — placed between the permission selector and the prompt optimizer. Click to start; while running the whole pill turns **green** with “语音控电脑 · 已开启”; click again to stop. Status is polled every 2.5 s, so instances started from the settings panel or CLI are recognised too.
- 🎛 **Full settings console** — no terminal, no manual file edits.
- 🧠 **Refresh & choose models** — asks your provider's `/models` endpoint with the stored key, then lets you pick from the dropdown or enter a custom model ID.
- 🧩 **The options that matter** — reasoning effort, context budget, multi-turn memory, text logging, dry-run/execute mode; screenshot-related topics are kept as short notes instead of knobs.
- ⌨️ **Custom hotkeys** — record a key combo or type it (`ctrl+alt+f10`); validated for syntax and conflicts before saving.
- 📜 **Session transcript** — parses the latest sayhand JSONL run log into “you said / model actions / requests & replies”.
- 🎨 **Theme-aware** — every colour comes from DSH's `--dsw-alias-*` tokens.
- 🛡 **Safe by default** — without “Allow real computer control”, sayhand only prints planned actions. The plugin terminates the sayhand process it started when DSH exits or the plugin unloads.
- 🔐 **Keys never come back to the UI** — they are written only to `.env` in the sayhand folder; the status API reports configured / not configured.
- 📦 **Zero dependencies, no build step** — two JS files using Node built-ins and the host-provided React.

![Skydive feature illustration: top input, on-screen reply, and date-specific run log](assets/features.png)

> The banner and feature illustration are mockups of the UI; the real panel follows DSH's theme.

---

## Requirements

| Item | Requirement |
| --- | --- |
| OS | Windows 10 2004 (19041)+, x64 (sayhand's own requirement) |
| Host | DeepSeek Harness (tested on Desktop) |
| sayhand | Install [sayhand 0.1.0](https://github.com/Lenfaa/sayhand/releases) separately and extract it to a fixed folder |
| Account | OpenAI API key (supports always-on Live voice) or DeepSeek API key (push-to-talk / typing) |
| Microphone | Needed for voice; without one you can still type instructions in the panel |

> These features use the **Skydive extended sayhand** build (top `/send` input, attachments, arbitrary hotkeys, persistent context and restart repair, draggable replies, colors and `/compact`, `/clear`). Its Windows binary is attached to this repository's [Releases](https://github.com/lingxiaoyi666-svg/skydive-dsh-sayhand/releases), and the modified source is in [`sayhand-extended/`](sayhand-extended/). Stock sayhand 0.1.0 also works, but without the extended input/attachment features.

---

## Installation

![One-stop install: download extended sayhand → install the Skydive plugin → enter folder and key → start voice control](assets/install-flow.png)

### 1. Download Skydive extended sayhand (recommended one-stop path)

1. Download `skydive-sayhand-windows-x64.zip` from this repository's [Releases](https://github.com/lingxiaoyi666-svg/skydive-dsh-sayhand/releases/latest).
2. Extract it to a fixed directory, e.g. `D:\Tools\sayhand\`. Keep `sayhand.exe`, `libstdc++-6.dll`, `libgcc_s_seh-1.dll` and `libwinpthread-1.dll` together.
3. Run `.\sayhand.exe check` once there to generate `settings.toml` and `prompts\`, and to verify your microphone and display.

> Prefer to build it yourself? The modified Rust source is in [`sayhand-extended/`](sayhand-extended/), based on Lenfaa's sayhand 0.1.0 (MIT). You can also install stock 0.1.0 from [Lenfaa/sayhand Releases](https://github.com/Lenfaa/sayhand/releases), but the top input, attachments and other extended features will not be available.

### 2. Install the plugin

**DSH Desktop:** open **Settings → Plugins → Add plugin / Install from GitHub** and enter:

```text
github:lingxiaoyi666-svg/skydive-dsh-sayhand
```

Then **fully quit and reopen DSH** (closing the window on Desktop may only hide it to the tray — use the tray icon → Quit).

**CLI:**

```powershell
dsh plugin --profile desktop add github:lingxiaoyi666-svg/skydive-dsh-sayhand
# for the web profile:
dsh plugin --profile web add github:lingxiaoyi666-svg/skydive-dsh-sayhand
```

No build scripts, no third-party dependencies — installing from GitHub source is enough.

### 3. Point the plugin at sayhand

Open **Settings → 语音控电脑 (Voice PC)**. The plugin searches common locations automatically (user folder, Downloads, Desktop, `D:\Tools`, `D:\Projects`, `D:\Apps`, up to three levels deep, so extracted folders like `sayhand-0.1.0\sayhand-0.1.0-windows-x64\` are found).

If it is not found (or the wrong copy is picked), paste the **folder containing `sayhand.exe`** into “程序目录” and click “保存目录”. The choice is remembered in `%DSH_HOME%\sayhand-plugin\.sayhand-prefs.json`.

---

## Quick start

1. **Key** — in “模型与 API Key”, pick OpenAI or DeepSeek, paste the key, click “保存设置”.
2. **Model** — in “模型、上下文与图片”, click “刷新模型列表”, choose a vision-capable model, click “保存模型设置”.
3. **Talk** — click the **🎤 语音控电脑** pill next to the input (or “开始” in the panel). It turns green when sayhand is running. Green means the process is alive — you still start a session with the hotkey:
   - **DeepSeek:** `Ctrl+Alt+Shift+F9` to open a session → **hold `F8`** while speaking → release to transcribe and send → `Ctrl+Alt+Shift+F9` to close.
   - **OpenAI Live:** `Ctrl+Alt+Shift+F9` opens an always-listening session; just talk. Press `Esc` twice to abort the current task.
   - All three hotkeys are customisable in the settings panel.

> Leave “允许实际操作电脑（--execute）” unchecked first: sayhand will only describe actions. Tick it once you trust the behaviour.

---

## Feature guide

### Toolbar toggle

| Button | Meaning | Click |
| --- | --- | --- |
| Grey “语音控电脑” | Not running | Start sayhand |
| Green “语音控电脑 · 已开启” | Running | Stop sayhand |
| “开启中… / 关闭中…” | Switching | Wait |

It reuses the **last used mode** (dry-run or execute), persisted across DSH restarts. Hover for PID, mode and errors.

### Settings console

| Section | What it does |
| --- | --- |
| **Running status** | State, PID, mode, last exit code; edit the sayhand folder; refresh |
| **Model & API key** | Provider switch, key storage, configured indicators |
| **Model, effort & context** | Refresh/choose/custom model; reasoning effort; context budget; multi-turn memory; transcript text logging; notes |
| **Run mode** | “Allow real computer control (--execute)”; shows the active hotkeys |
| **Hotkeys** | Record / type start-stop, confirm and push-to-talk keys; reset to defaults |
| **Control** | Start (dry-run / execute), Stop |
| **Type to sayhand** | Sends a line to sayhand's stdin, like typing in a terminal |
| **Runtime log** | Activity for the date selected in the footer, reconstructed from `run-*.jsonl`, including errors |
| **Session transcript** | Text view of the latest `run-*.jsonl` events |

> Settings are read by sayhand only at startup, so the plugin refuses config writes while it is running — stop it first.

### Models

“刷新模型列表” calls the current provider's `/models` endpoint with the saved key (15 s timeout) and shows the live list. In Dec 2026 DeepSeek returned `deepseek-flash` and `deepseek-v4-pro`. Choose one or pick “自定义模型…” and type an ID. **The model must accept image input** — sayhand sees the screen through screenshots.

**Reasoning effort (`effort`)** is selectable right below: OpenAI supports `none / low / medium / high`, DeepSeek supports `none / low / high / max`. Higher effort means more thinking, slower replies and more tokens; DeepSeek's quick text-only requests always use `none`.

### Context size, memory and caching

| Option | `settings.toml` | Meaning |
| --- | --- | --- |
| Context size | `[provider.<name>] keep_tokens` | When history and screenshots exceed this token budget, sayhand summarises the state and restarts the context. **Not** the model's maximum window |
| Keep session context | `[model] session` | On: one conversation continues across requests; Off: every request is self-contained |

Presets: 8k / 16k / 32k / 64k / 128k / 256k tokens; custom values already in the file (DeepSeek default 18000, OpenAI default 32000) are kept as options.

**About caching:**

- `session = true` (default) is multi-turn **conversation memory**: OpenAI continues with `previous_response_id` and `store: false`; DeepSeek sends the whole conversation each time.
- **Provider-side prompt caching is automatic** (DeepSeek context disk cache, OpenAI prompt caching). sayhand has no switch for it; it only accounts for `cached_tokens` in its cost ledger.
- **Screenshots are not cached on disk locally** — they live in sayhand's process memory only.

### Notes

Uncommon image knobs such as screenshot clarity and zoom crops are no longer shown in the panel. Only these reminders remain:

- sayhand sees and acts through **screen captures**, which are sent to your chosen provider (OpenAI or DeepSeek). Keep passwords, keys and other sensitive content off the screen.
- With “Allow real computer control (--execute)” ticked, the model really clicks and types and can misclick — try dry-run first.
- The model must accept **image input**, and more reasoning effort usually means slower and more expensive.
- For fine tuning of `small_height`, `show_press` or `halves`, edit `settings.toml` in the sayhand folder directly; the plugin does not overwrite them.

### Hotkeys

| Action | Key | Default |
| --- | --- | --- |
| Start / end session | `[hotkeys] toggle` | `Ctrl+Alt+Shift+F9` |
| Confirm an irreversible step | `[hotkeys] confirm` | `Ctrl+Alt+Shift+Enter` |
| Push to talk | `[hotkeys] talk` | `F8` |

Click “录制”, press the desired combo (`Esc` cancels), or type it manually, then “保存快捷键” and restart sayhand.

Rules (matching sayhand's `src/keys.rs` / `src/config.rs`):

- `toggle` / `confirm`: one main key plus any of Ctrl / Alt / Shift / Win, or a **single key on its own** (a digit or letter such as `7` or `a` is accepted). A bare digit/letter is captured globally by sayhand, so typing it normally will accidentally toggle the session or confirm — prefer modifier combos or F-keys.
- `talk`: exactly one **unmodified spare key** — F1–F24, Insert, Home, End, PageUp, PageDown, PrintScreen, Pause, ScrollLock or Apps.
- `toggle` and `confirm` must differ; `talk` cannot share its main key with either (e.g. `toggle = "ctrl+f8"` forbids `talk = "f8"`).
- Doubling `Esc`, the on-screen stop button and `Ctrl+C` are hard-coded inside sayhand and cannot be changed.

### Transcript

Reads the latest `run-*.jsonl` and formats it as a dialogue of “你：…”, “动作：…”, “→ 请求模型”, “← 模型已返回”. With the default `[log] text = false`, speech and typed text are logged only as character counts; tick “记录对话文本到日志”, save and restart sayhand to see the actual words in new sessions.

The transcript is an **activity log**, not the full model context. Historical screenshots, system prompts and raw request bodies stay in sayhand's process memory and are not exposed by any API.

### Mode and lifecycle

- Unchecked: `sayhand run` — prints planned actions, never touches input devices.
- Checked: `sayhand run --execute` — really moves the cursor and types.
- On DSH exit or plugin unload the plugin kills the sayhand process it started (`taskkill /PID <pid> /T /F`), so an unattended voice session cannot keep controlling the PC.
- If DSH crashed and left an orphan, the next load finds its PID in `runtime.json` and lets you stop it; typing into that orphan is unavailable until restarted from the panel.

---

## HTTP API (host side)

All routes live on DSH's local web server and enforce same-origin (`Sec-Fetch-Site` / `Origin` vs `Host`).

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/dsh-sayhand/status` | State, folder, key presence (never the key), model/context options, hotkeys, recent runtime output |
| POST | `/dsh-sayhand/location` | `{ dir }` validate & store the sayhand folder |
| POST | `/dsh-sayhand/config` | `{ provider?, key? }` switch provider / write `.env`; refused while running |
| POST | `/dsh-sayhand/options` | `{ model, effort, keepTokens, session, logText }` |
| POST | `/dsh-sayhand/hotkeys` | `{ hotkeys: { toggle, confirm, talk } }` validate and save |
| POST | `/dsh-sayhand/models` | `{ provider? }` live model IDs from the provider |
| POST | `/dsh-sayhand/start` | `{ execute: boolean }` |
| POST | `/dsh-sayhand/stop` | stop the tracked process |
| POST | `/dsh-sayhand/input` | `{ text }` write to sayhand stdin |
| GET | `/dsh-sayhand/transcript` | last 200 formatted events from the latest run log |
| GET | `/dsh-sayhand/logs?date=YYYY-MM-DD` | run log for the chosen date (last 400 lines, timestamped) |

---

## Privacy & data

- The plugin makes no outbound request except `/models` when you click “Refresh models”, authenticated with the saved provider key.
- Voice and screenshots are sent by sayhand to your chosen provider; Live sends audio and screen continuously. Read sayhand's privacy notes.
- API keys are stored in plain text in `.env` beside sayhand (sayhand's own design); the plugin never returns them to the UI or logs.
- With `[log] text = true`, local logs contain transcripts of what you said/typed — keep that folder private.
- Plugin state lives in `%DSH_HOME%\sayhand-plugin\`.

---

## FAQ

**The button stays grey / does nothing.** Check status and runtime logs in Settings: sayhand missing, wrong folder, missing/invalid key or a non-vision model are the usual causes. Hover the button for the error.

**It is running (green) but does not react to my voice.** Green only means the process is alive. On DeepSeek press `Ctrl+Alt+Shift+F9`, then hold `F8` while talking and release. Configure Live voice for OpenAI. Check the microphone with `sayhand.exe check`.

**Refresh models returns 401 / missing key.** Keys entered only in Windows user environment variables are not visible to the plugin; also save the same key in the panel. ChatGPT-subscription auth has no API key — use “自定义模型…” to type a model ID.

**Is there caching?** Multi-turn memory via `session = true` (default), automatic provider prompt caching without a switch, and no local screenshot cache. See above.

**Why are there no image options in the panel?** Screenshot clarity, `show_press` and `halves` were removed from the panel as low-value knobs; only the notes remain. Edit `settings.toml` directly if you need them. sayhand has no way to disable screenshots — it cannot work without them.

**Can I see the full context conversation?** No — only the log-based transcript. Enable `log.text` to record spoken/typed words.

**I installed it but see no panel or button.** Fully quit DSH Desktop from the tray and reopen; closing the window may just hide it.

**macOS / Linux?** Not supported — sayhand is Windows-only (DXGI capture, SendInput, Win32 hotkeys).

---

## Development

No build step. Clone, link into a DSH profile (or `dsh plugin --profile desktop add <local path>`), restart DSH and edit freely.

- Host side: Node built-ins only (`node:child_process`, `node:fs`, `node:os`, `node:path`, `node:url`, global `fetch`).
- Client side: self-registering `window.__ModuleLoader__.load` bundle with no top-level `import`; React is provided by the host.
- Issues and PRs are welcome. Bugs in sayhand itself belong to [Lenfaa/sayhand](https://github.com/Lenfaa/sayhand/issues).

---

## License & credits

- Original project **sayhand**: by **Lenfaa**, **[https://github.com/Lenfaa/sayhand](https://github.com/Lenfaa/sayhand)**, MIT License — without the original author this plugin would not exist
- This project (re-created based on Lenfaa's sayhand / DSH plugin wrapper): [MIT License](LICENSE) © 2026 lingxiaoyi666-svg
- [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) — the host
- Not affiliated with sayhand or DeepSeek. Model usage is billed by your provider; real execution can misclick — try dry-run first.
