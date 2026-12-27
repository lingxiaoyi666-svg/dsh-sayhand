# Skydive DSH Sayhand · 语音控电脑

![Skydive DSH Sayhand](assets/banner.png)

**在 DeepSeek Harness 里说一句话，让它替你看屏幕、动鼠标、敲键盘。**

> **二创声明 / Attribution**
>
> 本项目 **Skydive DSH Sayhand** 由 **lingxiaoyi666-svg** 维护，**基于 Lenfaa 的 sayhand 二创**（非官方 DSH 插件封装）：原作者 **Lenfaa**，原项目 **sayhand**，原仓库：**https://github.com/Lenfaa/sayhand** （MIT License）。感谢原作者！
> sayhand 本体的全部版权与功劳归 **Lenfaa** 所有；本仓库是基于它的二创作品，只做 DSH 集成与封装，与原作者无隶属关系，也未获原作者背书。

把 [Lenfaa/sayhand](https://github.com/Lenfaa/sayhand) 接进 DSH 的原生插件：输入框旁多一个会变绿的一键开关，设置里多一整套控制台——测模型、填 Key、刷模型列表、调思考程度和上下文、改快捷键、看会话记录，全都不用在终端里敲命令。界面颜色跟随 DSH 主题，深色 / 浅色都好看。

[English](README.en.md) · [MIT License](LICENSE) · [问题反馈](https://github.com/lingxiaoyi666-svg/skydive-dsh-sayhand/issues) · [下载 Releases](https://github.com/lingxiaoyi666-svg/skydive-dsh-sayhand/releases)

![License](https://img.shields.io/badge/license-MIT-3fb950?style=flat-square)
![Platform](https://img.shields.io/badge/platform-Windows%20x64-4d6bfe?style=flat-square)
![DSH Plugin](https://img.shields.io/badge/DSH-plugin-7c3fe6?style=flat-square)
![sayhand](https://img.shields.io/badge/sayhand-0.1.0%2B-1f2328?style=flat-square)
![Skydive](https://img.shields.io/badge/Skydive-DSH%20Sayhand-4d6bfe?style=flat-square)

## 一条龙快速开始

1. **下载扩展版 sayhand**：到 [Releases](https://github.com/lingxiaoyi666-svg/skydive-dsh-sayhand/releases/latest) 下载 `skydive-sayhand-windows-x64.zip`，解压到 `D:\Tools\sayhand\` 这类固定目录。
2. **安装插件**：DSH 的「设置 → 插件 → 添加插件」里填 `github:lingxiaoyi666-svg/skydive-dsh-sayhand`（或命令行 `dsh plugin --profile desktop add github:lingxiaoyi666-svg/skydive-dsh-sayhand`）。
3. **重启 DSH**：完全退出（含托盘）再打开，进入「设置 → 语音控电脑」，填 sayhand 目录、选视觉模型、填 API Key 并保存。
4. **开始用**：点输入框旁的「语音控电脑」；可以直接在屏幕顶部打字、发图，也可以按住说话。详细步骤见[安装](#安装)与[使用指南](#使用指南)。

## v1.5.0 新增

- **运行日志跟随日期**：运行日志右下角的日期下拉框同时切换费用和运行日志。选择哪一天，就显示那一天 `run-*.jsonl` 还原出的活动日志，每行带时间；`清空日志` 只清空当天的显示记录，更早日期的历史仍可通过日期选择回看。
- **重启后保留记忆**：修复保存的上下文末尾带有未完成工具调用、导致重启后的第一次请求被服务端拒绝并清空记忆的问题；现在加载时会自动截掉不完整的尾部，保留此前已完成的对话。

- **屏幕顶部直接打字**：点「语音控电脑」启动后，屏幕顶部中间会出现输入框，按 Enter 或点「发送」即可；样式与 sayhand 的顶部提示条一致。
- **上下文持久化**：会话保存在 sayhand 目录的 `context.json`，关闭再打开仍保留；支持「清空会话」和「导出会话」（Markdown）。
- **上下文压缩**：设置里可手动压缩，也可开启自动压缩并调整阈值百分比；达到阈值时自动压缩并在屏幕顶部提示。
- **上下文显示**：设置里可选择顶部显示百分比、用量/上限、两者或关闭。
- **回复文字自定义**：可设置回复文字颜色和字号；不设置时保持原版颜色与字号。位置自动（拖动后记住新位置）。
- **回复文字可拖动**：用鼠标按住 AI 回复文字即可拖动，拖到哪里，下一次输出就从哪里开始。
- **顶部输入支持附件**：可以点「附件」添加图片（PNG/JPG/WebP/BMP/GIF）或文本文件；图片会随消息一起发给视觉模型，文本文件内容会作为上下文发送。需要重新编译的扩展版 sayhand 才支持 `/send` 附件协议。
- **发送框一键开关**：设置「控制」区新增「关闭发送框 / 开启发送框」按钮；关闭后立即隐藏顶部发送框，语音仍可用（按住说话 / 快捷键），再点「开启发送框」恢复显示。
- **启动立即就绪**：点击输入框旁开关或控制区开始后，sayhand 自动进入会话，屏幕顶部马上显示「就绪」，不用先说话。
- **会话记录和运行日志一直保留**：会话记录读取最近 30 次运行；运行日志按日期从 sayhand 的 `run-*.jsonl` 还原。关闭 sayhand、关闭 DSH 再打开，之前的对话和日志仍能看到。
- **清空会话和清空日志**：`清空会话` 清空 AI 上下文和会话记录，运行日志保留，之后的新对话会继续记录；`清空日志` 清空会话记录和当天的运行日志显示，历史日期仍可回看。两者的计费记录 `costs.jsonl` 都保留，用于今日累计。
- **清空后上下文用量归零**：清空会话后顶部上下文用量圆环立即变为 0%；右下角的累计花费仍显示今天真实金额，不会被清空会话改动。
- **清空只清零缓存命中率**：`清空会话` 或 `清空日志` 会把右下角的缓存命中率归零，累计花费保持不变；之后的新调用重新计算缓存命中率。历史日期仍可查，原始账单 `costs.jsonl` 不删除。
- **运行日志人民币显示**：DeepSeek 费用按官方中文价目表直接以人民币计算，不再用美元乘 7.2 估算。`deepseek-flash` 空闲时段为缓存命中 0.02 元、缓存未命中 1 元、输出 4 元每百万 tokens；`deepseek-v4-pro` 为 0.15 / 4.5 / 13.5 元；北京时间工作日 9:00–12:00、14:00–18:00 高峰时段翻倍；ASR 按限时价 0.39 元/小时。其他模型才按 1 USD≈7.2 CNY 估算。右下角「今日累计」来自 `costs.jsonl`，包含语音识别等全部费用；同时显示今日缓存命中率（%）。
- **费用按日期查看**：运行日志右下角新增日期下拉框，可查看今天、昨天及往前最多 6 天（共 7 天）的累计花费和缓存命中率；数据来自 `costs.jsonl`，包含语音识别等全部费用。
- **自定义 API（模型）**：服务商下拉框后面新增「自定义 API…」按钮，点击弹出对话框；填写 Provider ID、API 协议（OpenAI 兼容 / DeepSeek 兼容）、API 地址、模型 ID 和 API 密钥，点「添加并使用」会写入 sayhand 的 `settings.toml` / `.env`，并把该服务商加入模型下拉框。需要网关兼容 OpenAI Responses API；只支持 Chat Completions 的网关不能直接使用。
- **自定义服务商自动选中**：添加并使用成功后，当前服务商会切换到刚添加的 Provider ID，并在「服务商」下拉框里显示出来；添加失败时错误直接显示在弹窗里，不会藏在弹窗后面。
- **获取可用模型**：自定义 API 弹窗的模型 ID 输入框后面新增「获取可用模型」按钮，用当前填写的 API 地址和密钥请求 `/models`，返回后显示可用模型下拉框；接口明确给出图片能力时会标注「支持图片 / 不支持图片」，没有标注的会提示需查看网关说明。sayhand 需要看屏幕截图，纯文字模型不能正常使用。
- **会话记录改成对话视图**：像 DSH 聊天窗口一样显示你的消息、AI 回复、可展开的思考过程（reasoning）和工具动作；上下文用量圆环会在每次收到新消息后更新。

> 以上功能依赖配套的 **Skydive sayhand 扩展版**（支持顶部 `/send` 输入、附件、任意热键、上下文持久化与重启修复、拖动、颜色/位置和 `/compact`、`/clear` 指令）。扩展版二进制随本仓库的 [Releases](https://github.com/lingxiaoyi666-svg/skydive-dsh-sayhand/releases) 提供，修改后的源码在 [`sayhand-extended/`](sayhand-extended/)；也可以只用原版 sayhand 0.1.0，但顶部输入、附件等扩展功能不可用。

---

## 为什么做这个插件

[sayhand](https://github.com/Lenfaa/sayhand) 本身已经很强：Rust 写的单文件程序，视觉模型看屏幕截图，直接操作鼠标键盘，语音指令就能控电脑。但它是个纯终端程序——要开 PowerShell、进目录、记命令、手动设环境变量、改 `settings.toml`、改快捷键、看日志，每次用都像在运维。

**DSH Sayhand 把它变成了 DSH 的一部分：**

- 🟢 **输入框一键开关**：按钮在「完全权限」和「优化提示词」之间。点一下自动启动 sayhand，运行中**绿色常亮**并显示「语音控电脑 · 已开启」；再点一下关闭。状态每分钟自动同步，在设置里或命令行启动的 sayhand 也能被识别。
- 🎛 **设置里的完整控制台**：不用离开 DSH，不碰终端，不改配置文件。
- 🧠 **模型自己选**：点「刷新模型列表」实时向服务商 `/models` 接口要列表，下拉选；没有想要的还能自定义模型 ID。
- 🧩 **该有的选项都有**：思考程度（effort）、上下文大小、多轮记忆开关、日志文本、演练/实操模式；截图等敏感事项只在「注意事项」里提示。
- ⌨️ **快捷键随心改**：点「录制」直接按下组合键，或者手动写 `ctrl+alt+f10`；保存前校验格式与冲突。
- 📜 **会话记录看得见**：像聊天窗口一样显示你说的话、AI 回复、思考过程和工具动作。
- 🎨 **跟随 DSH 主题**：所有颜色取自 DSH 的 `--dsw-alias-*` 主题变量，深色模式不刺眼、白字不会糊在白底上。
- 🛡 **默认安全**：不勾选「允许实际操作电脑」时是演练模式，只输出动作、不动鼠标键盘；DSH 退出 / 插件卸载时会收掉自己启动的 sayhand 进程。
- 🔐 **Key 不回传**：API Key 只写进 sayhand 目录的 `.env`，状态接口只告诉你「已配置 / 未配置」，永远不会把明文发给界面或日志。
- 📦 **零依赖、免构建**：插件只有两个 JS 文件，全部用 Node 内置模块和 DSH 自带的 React，不需要 `npm install`，不需要编译。

![Skydive 功能示意图：顶部输入框、屏幕回复和按天运行日志](assets/features.png)

> 上图为功能示意图，实际界面跟随 DSH 主题变化。

---

## 系统要求

| 项目 | 要求 |
| --- | --- |
| 操作系统 | Windows 10 2004（19041）及以上，x64（sayhand 的硬性要求） |
| 宿主 | DeepSeek Harness（桌面版已测试） |
| sayhand | 单独安装 [sayhand 0.1.0 Release](https://github.com/Lenfaa/sayhand/releases)，解压到一个固定文件夹 |
| 账号 | OpenAI API Key（支持持续语音 Live）或 DeepSeek API Key（按住说话 / 打字） |
| 麦克风 | 语音输入需要；没有麦克风也能用面板里的「打字给 sayhand」 |

> 插件包本身不包含 sayhand；配套的 Skydive 扩展版二进制放在本仓库 [Releases](https://github.com/lingxiaoyi666-svg/skydive-dsh-sayhand/releases)，模型和 API Key 需要你自己申请。

---

## 安装

![一条龙安装：下载扩展版 sayhand → 安装 Skydive 插件 → 填目录和 Key → 开始语音控电脑](assets/install-flow.png)

### 第一步：下载 Skydive 扩展版 sayhand（一条龙推荐）

1. 打开本仓库的 [Releases](https://github.com/lingxiaoyi666-svg/skydive-dsh-sayhand/releases/latest)，下载 `skydive-sayhand-windows-x64.zip`。
2. 解压到一个固定目录，例如 `D:\Tools\sayhand\`（不要直接在压缩包里运行）。确认 `sayhand.exe`、`libstdc++-6.dll`、`libgcc_s_seh-1.dll`、`libwinpthread-1.dll` 在同一层。
3. 在该目录打开终端运行一次：

   ```powershell
   .\sayhand.exe check
   ```

   它会生成 `settings.toml`、`prompts\`，并检查麦克风与显示器。不需要 Rust、Python 或 VC 运行库。

> 想自己编译或审计？修改后的 Rust 源码在 [`sayhand-extended/`](sayhand-extended/)，基于 Lenfaa 的 sayhand 0.1.0（MIT）。也可以从 [Lenfaa/sayhand Releases](https://github.com/Lenfaa/sayhand/releases) 安装原版 0.1.0，但顶部输入、附件、拖动等扩展功能不可用。

### 第二步：安装插件

**方式 A：DSH 桌面版（推荐）**

1. 打开 DSH 的 **设置 → 插件**（或插件管理页）。
2. 选择「添加插件 / 从 GitHub 安装」，填入：

   ```text
   github:lingxiaoyi666-svg/skydive-dsh-sayhand
   ```

3. 安装完成后**完全退出并重新打开 DSH**（桌面版只关窗口可能只是隐藏到托盘，请用托盘图标右键 → 退出）。

**方式 B：命令行**

```powershell
dsh plugin --profile desktop add github:lingxiaoyi666-svg/skydive-dsh-sayhand
# Web 版 profile 用：
dsh plugin --profile web add github:lingxiaoyi666-svg/skydive-dsh-sayhand
```

> 插件没有构建脚本、没有第三方依赖，从 GitHub 源码直接安装即可。

### 第三步：让插件找到 sayhand

重新打开 DSH 后，进入 **设置 → 语音控电脑**：

- 插件会自动在用户目录、`Downloads`、`Desktop`、`D:\Tools`、`D:\Projects`、`D:\Apps` 等常见位置查找 `sayhand.exe`，最多向下找三层（能识别 `sayhand-0.1.0\sayhand-0.1.0-windows-x64\` 这种 Release 解压结构）。
- 没找到或找错了，在「运行状态」的**程序目录**里填 `sayhand.exe` 所在的**文件夹**（不是 exe 文件本身），点「保存目录」。
- 之后目录会记在 `%DSH_HOME%\sayhand-plugin\.sayhand-prefs.json`（`DSH_HOME` 默认 `C:\Users\<你>\.dsh`）。

---

## 快速上手（3 步）

1. **填 Key**：在「模型与 API Key」选服务商（OpenAI / DeepSeek），粘贴 Key，点「保存设置」。
2. **选模型**：在「模型、思考与上下文」点「刷新模型列表」，从下拉框选一个支持图片输入的模型，再选好「思考程度」，点「保存模型设置」。
3. **说话**：
   - 直接用输入框旁的 **🎤 语音控电脑** 按钮启动（或点面板里的「开始」）。
   - 按钮变绿 = sayhand 正在运行。**绿色只代表进程开着，不代表它正在收音**；还要按 sayhand 的会话热键。
   - **DeepSeek**：按 `Ctrl+Alt+Shift+F9` 开始会话 → **按住 `F8` 说话** → 松开后它转写并发给模型 → 再按 `Ctrl+Alt+Shift+F9` 结束会话。
   - **OpenAI（Live）**：`Ctrl+Alt+Shift+F9` 开始会话后持续监听，直接说话即可；连按两次 `Esc` 停止当前任务。
   - 所有按键都能在设置里改，见下文「快捷键」。

> 第一次建议**不要勾选**「允许实际操作电脑（--execute）」，先看演练模式输出的动作是否符合预期，再勾选实操。

---

## 使用指南

### 1. 输入框一键开关

位置：对话输入框右侧，`完全权限` 和 `优化提示词` 之间。

| 按钮状态 | 含义 | 点击效果 |
| --- | --- | --- |
| 灰色「语音控电脑」 | 未运行 | 自动启动 sayhand |
| 绿色「语音控电脑 · 已开启」 | 运行中 | 停止 sayhand |
| 「开启中… / 关闭中…」 | 正在切换 | 等它完成 |

- 启动时沿用**上一次的模式**：上次是实操，一键启动就是实操；上次是演练，就是演练。模式偏好会跨 DSH 重启记住。
- 按钮每 2.5 秒同步一次状态；无论 sayhand 是从面板、设置还是命令行启动的，只要运行中都会变绿。
- 鼠标悬停可看到当前 PID、模式与出错原因。

### 2. 设置面板

**设置 → 语音控电脑**，从上到下：

| 分区 | 能做什么 |
| --- | --- |
| **运行状态** | 看运行中 / 未运行、PID、实操还是演练、上次退出码；填 sayhand 程序目录；刷新状态 |
| **模型与 API Key** | 切换服务商、保存 API Key、看两家 Key 是否已配置（不回显明文） |
| **模型、思考与上下文** | 刷新并选择模型 / 自定义模型；思考程度（effort）；上下文大小；会话上下文缓存（多轮记忆）；对话文本日志；注意事项 |
| **运行模式** | 「允许实际操作电脑（--execute）」勾选；显示当前生效的快捷键 |
| **快捷键** | 录制 / 手填 开始结束、确认、按住说话 三个热键；填入默认值；保存 |
| **控制** | 开始（演练 / 实操）、停止 |
| **打字给 sayhand** | 把文字写进 sayhand 的标准输入，相当于在终端里打字 |
| **运行日志** | 按右下角选择的日期显示当天活动日志（从 `run-*.jsonl` 还原）；报错、缺失 Key、连接失败都在这里 |
| **会话记录** | 解析最近一次 `run-*.jsonl`，显示文字版活动记录 |

> 修改配置类设置（服务商、模型、上下文、截图、快捷键、日志）前需要**先停止 sayhand**——sayhand 只在启动时读 `settings.toml`，插件会拦住运行中的写入并提示。

### 3. 模型：刷新后再选

- 点「刷新模型列表」→ 插件带着当前服务商已保存的 Key 请求它的 `/models` 接口（超时 15 秒）。
- 返回的是服务商**实时列表**，不是写死的。2026-12 实测 DeepSeek 返回 `deepseek-flash`、`deepseek-v4-pro`。
- 下拉选择后点「保存模型设置」→ 写入 `settings.toml` 的 `[provider.<服务商>] model`。
- 列表里没有想要的模型：选「自定义模型…」，手动填模型 ID。
- ⚠️ 模型必须支持**图片输入**。sayhand 靠截图看屏幕，纯文本模型无法正常控制电脑。
- 如果 Key 只配在 Windows 用户环境变量而不是 `.env`，模型刷新会提示找不到 Key；把同一个 Key 也存一份到面板即可（或直接用自定义模型手填）。
- **思考程度（effort）**：OpenAI 可选 `none / low / medium / high`，DeepSeek 可选 `none / low / high / max`。越高模型思考越多，也越慢、越费 token；DeepSeek 的纯文字快速请求始终使用 `none`。写入 `[provider.<name>] effort`。

### 4. 上下文大小与会话记忆

| 选项 | 写入 `settings.toml` | 作用 |
| --- | --- | --- |
| 上下文大小 | `[provider.<name>] keep_tokens` | 历史对话与截图超过这个 token 数时，sayhand 做状态摘要并重新开始。**不是模型的最大上下文窗口** |
| 保留会话上下文 | `[model] session` | 开：同一会话持续记住前面的话；关：每次请求独立 |

预设上下文大小：8k / 16k / 32k / 64k / 128k / 256k tokens；当前配置文件里的非预设值（如 DeepSeek 默认 18000、OpenAI 默认 32000）也会出现在下拉框中。

**关于「缓存」的真相：**

- `session = true`（默认）是**多轮上下文记忆**：OpenAI 用 `previous_response_id` 续接且 `store: false`；DeepSeek 每次请求携带完整对话。关掉它，每句话都是独立的。
- **服务商侧的提示词缓存是自动的**：DeepSeek 上下文硬盘缓存、OpenAI prompt caching 都由服务商自行命中并计费，sayhand 里没有对应开关，它只在账本里统计 `cached_tokens` 并按缓存价计费。
- **本地不缓存截图**：历史画面只在 sayhand 进程内存里，退出即失；日志默认也不记文字内容。

### 5. 注意事项

截图清晰度、局部放大图这类不常用的图片选项不再放在面板里，只保留下面这些提醒：

- sayhand 靠**屏幕截图**看屏幕并操作，截图会发送给你选择的服务商（OpenAI 或 DeepSeek）；屏幕上别放密码、密钥等敏感内容。
- 勾选「允许实际操作电脑（--execute）」后模型会真的点击和输入，可能看错、点错；建议先用演练模式确认行为。
- 模型必须支持**图片输入**，否则 sayhand 无法看屏幕；模型思考得越多通常越慢、越费 token。
- 需要细调截图相关参数时，可以直接编辑 sayhand 目录下 `settings.toml` 里的 `small_height`、`show_press`、`halves`，插件不会覆盖它们。

### 6. 快捷键

默认值（与 sayhand 一致）：

| 用途 | 配置项 | 默认 |
| --- | --- | --- |
| 开始 / 结束会话 | `[hotkeys] toggle` | `Ctrl+Alt+Shift+F9` |
| 确认不可撤销操作 | `[hotkeys] confirm` | `Ctrl+Alt+Shift+Enter` |
| 按住说话（非 Live） | `[hotkeys] talk` | `F8` |

**改法**：先停止 sayhand → 在快捷键一栏点「录制」→ 按下想要的组合键（`Esc` 取消）→ 或直接手动输入如 `ctrl+alt+f10` → 点「保存快捷键」→ 重新开始 sayhand。

**规则**（与 sayhand 的 `src/keys.rs` / `src/config.rs` 对齐）：

- `toggle` / `confirm`：一个主键 + Ctrl / Alt / Shift / Win 任意组合，也可以直接设成**单个按键**（包括单个数字或字母，如 `7`、`a`）。单个数字/字母会被 sayhand 全局占用，平时打字按到它会误触发会话或确认，建议优先用修饰键组合或 F 键。
- `talk`：必须是不带修饰键的**单个空闲键**：F1–F24、Insert、Home、End、PageUp、PageDown、PrintScreen、Pause、ScrollLock、Apps。
- `toggle` 与 `confirm` 不能相同；`talk` 不能和它们的**主键**相同（如 `toggle = "ctrl+f8"` 时 `talk` 不能用 `f8`）。
- 系统保留的组合（如 Ctrl+W、Win 键组合、Alt+F4）可能被 Windows 先截走，建议用 `Ctrl+Alt+Shift+字母` 或 F 键组合。
- 连按两次 `Esc` 停止任务、屏幕顶部停止按钮、`Ctrl+C` 是 sayhand 内部写死的，`[hotkeys]` 里没有对应项，插件也改不了。

### 7. 会话记录

「会话记录（来自 sayhand 日志）」读取最近一次运行的 `run-*.jsonl`，整理成：

```text
启动：deepseek-flash @ deepseek
会话开始
你：打开记事本，输入你好
→ 请求模型（2 张图）
动作：open_app("notepad")
← 模型已返回（1200 ms）
动作：click(...)
任务结束：done
会话结束：toggle
```

- **默认 `log.text = false`**：语音和输入文字只记录字数，记录里显示「（未记录文本，N 字）」。想在记录里看到自己说的话，在设置里勾选「记录对话文本到日志」→ 保存 → 重新开始 sayhand，对新会话生效。
- 这是**活动日志**，不是模型的完整上下文。历史截图、系统提示词、完整的多轮请求体只存在于 sayhand 进程内存里，没有对外接口，插件读不到也不会伪造。
- 只回读最近 256 KB 的日志、最多展示最近 200 条事件；日志目录跟随 `settings.toml` 的 `[log] dir`。

### 8. 演练 / 实操与进程生命周期

- 不勾选「允许实际操作电脑」：`sayhand run`，只记录/输出将要执行的动作，不动鼠标键盘。
- 勾选：`sayhand run --execute`，真的会移动鼠标、敲键盘、点按钮。请先读 sayhand 的[隐私与安全说明](https://github.com/Lenfaa/sayhand#隐私)。
- DSH 退出、插件卸载时，插件会用 `taskkill /PID <pid> /T /F` 收掉自己启动的 sayhand 进程，避免无人看管的语音会话继续操作电脑。
- DSH 异常退出留下孤儿进程时，下次加载会通过 `runtime.json` 里的 PID 认出它并允许停止；这种进程没有 stdin 管道，「打字给 sayhand」不可用，停止后重新从面板启动即可。

---

## 配置项对照表

| 设置面板 | `settings.toml` | 备注 |
| --- | --- | --- |
| 服务商 | `[model] provider` | `openai` / `deepseek` |
| 模型 | `[provider.<name>] model` | 需要支持图片输入 |
| 思考程度 | `[provider.<name>] effort` | OpenAI：none/low/medium/high；DeepSeek：none/low/high/max |
| API Key | 同目录 `.env` 的 `OPENAI_API_KEY` / `DEEPSEEK_API_KEY` | 不写进 `settings.toml`，不回传界面 |
| 上下文大小 | `[provider.<name>] keep_tokens` | 1000–1000000 的整数 |
| 会话记忆 | `[model] session` | 默认 `true` |
| 记录对话文本 | `[log] text` | 默认 `false`，涉及隐私 |
| 快捷键 | `[hotkeys] toggle / confirm / talk` | 见上文规则 |
| 实操模式 | 命令行 `--execute` | 插件记住上次选择 |
| 程序目录 | `%DSH_HOME%\sayhand-plugin\.sayhand-prefs.json` | 插件状态文件，不动 sayhand 本体 |

---

## 数据与隐私

- 插件本身**不联网**，唯一的外发请求是你点击「刷新模型列表」时向所选服务商请求 `/models`，使用已保存的 Key 作 Bearer 认证。
- 语音、屏幕截图由 sayhand 发给**你选择的服务商**（OpenAI 或 DeepSeek）；Live 模式会持续发送声音和屏幕。请阅读 sayhand 的隐私说明。
- API Key 以明文形式保存在 sayhand 目录的 `.env`（这是 sayhand 自己的设计）；插件只负责写入和判断是否已配置，状态 JSON 与日志中不包含 Key。
- 会话记录来自本机日志文件；`log.text = true` 时日志会包含你的语音转写与输入文字，请自行保管该目录。
- 插件状态（上次模式、sayhand 目录、运行 PID）保存在 `%DSH_HOME%\sayhand-plugin\`，卸载插件后可手动删除该目录。

---

## 工作原理

```text
┌──────────────────────── DeepSeek Harness（Electron / Web）────────────────────────┐
│                                                                                  │
│  输入框工具栏                      设置 → 语音控电脑                               │
│  [🎤 语音控电脑]  ──fetch──┐       ┌─ 状态 / Key / 模型 / 上下文 / 图片 / 快捷键 ┐│
│         ▲                  ▼       │            /dsh-sayhand/*                  │
│         │          ┌──────────────────────────────────────────┐                  │
│         └──────────│ index.js（宿主侧，Node 内置模块，零依赖）    │                  │
│                    │ 同源校验 · 读写 settings.toml/.env · 进程管理 │                  │
│                    └───────────────┬──────────────────────────┘                  │
│                                    │ spawn / stdin / stdout/stderr               │
└────────────────────────────────────┼─────────────────────────────────────────────┘
                                     ▼
                       sayhand.exe run [--execute]
                       ├─ 全局热键 / 麦克风 / 屏幕截图
                       ├─ OpenAI Responses API 或 DeepSeek API（视觉模型）
                       └─ Windows SendInput 鼠标键盘
```

### 仓库结构

```text
skydive-dsh-sayhand/
├─ package.json          # DSH 插件清单（dsh.bundle / dsh.client.immediately）
├─ cordis.patch.yml      # 把插件插入 profile 层栈
├─ index.js              # 宿主侧：/dsh-sayhand/* 路由、配置读写、进程管理、日志解析
├─ client.js             # 客户端：设置分区 + 输入框一键开关（window.__ModuleLoader__）
├─ overlay-input.ps1     # 屏幕顶部输入框（PowerShell + WPF）
├─ save-dialog.ps1       # 附件选择对话框
├─ sayhand-extended/     # Skydive 扩展版 sayhand 源码（基于 Lenfaa/sayhand，MIT）
├─ README.md / README.en.md
├─ assets/               # 图标、banner、安装流程与功能示意图
└─ LICENSE (MIT)
```

### 宿主侧 HTTP 接口

全部只挂在 DSH 本机 `webServer` 上，并做同源校验（`Sec-Fetch-Site` / `Origin` 对 `Host`）。

| 方法 | 路径 | 作用 |
| --- | --- | --- |
| GET | `/dsh-sayhand/status` | 运行状态、指定目录、Key 是否配置（不返回 Key）、模型与上下文选项、快捷键、最近运行输出 |
| POST | `/dsh-sayhand/location` | `{ dir }` 设置并校验 sayhand 程序目录 |
| POST | `/dsh-sayhand/config` | `{ provider?, key? }` 切换服务商 / 写入 `.env`；运行中拒绝 |
| POST | `/dsh-sayhand/options` | `{ model, effort, keepTokens, session, logText }` 写入模型、思考程度、上下文、日志选项 |
| POST | `/dsh-sayhand/hotkeys` | `{ hotkeys: { toggle, confirm, talk } }` 校验冲突并写入 `[hotkeys]` |
| POST | `/dsh-sayhand/models` | `{ provider? }` 用已保存的 Key 请求服务商 `/models`，仅返回模型 ID 列表 |
| POST | `/dsh-sayhand/start` | `{ execute: boolean }` 启动 sayhand |
| POST | `/dsh-sayhand/stop` | 停止 sayhand（含上次会话遗留的进程） |
| POST | `/dsh-sayhand/input` | `{ text }` 写进 sayhand stdin |
| GET | `/dsh-sayhand/transcript` | 解析最近一次 `run-*.jsonl`，返回最近 200 条文字版会话记录 |
| GET | `/dsh-sayhand/logs?date=YYYY-MM-DD` | 返回指定日期的运行日志（最近 400 行，带时间） |

---

## 常见问题（FAQ）

**Q：按钮一直是灰的 / 点不动？**
先看设置面板的状态和运行日志。常见原因：还没装 sayhand、目录不对、没保存 Key、Key 无效、模型不支持图片输入。按钮在读到状态前会禁用，悬停可看具体报错。

**Q：点绿色按钮启动了，但说话它没反应？**
绿色只表示 sayhand 进程开着。DeepSeek 模式需要先按 `Ctrl+Alt+Shift+F9` 开始会话，再**按住 `F8`** 说话，松开后才会转写；OpenAI 模式要配置 Live 语音（`[provider.openai] live` 非空）。若用 DeepSeek 且一直没反应，确认当前服务商确实是 DeepSeek，并且麦克风被 sayhand 正确识别（terminal 运行 `sayhand.exe check` 看麦克风）。

**Q：刷新模型列表报 401 / 找不到 Key？**
面板保存的 Key 在 `.env` 里；如果你只把 Key 设在系统环境变量里，模型刷新功能可能读不到。把同一个 Key 也在面板里保存一次即可。OpenAI 订阅（ChatGPT 登录）不走 API Key，请用「自定义模型…」手填。

**Q：现在到底有没有缓存？**
有 `session = true` 的多轮上下文记忆（默认开）；服务商自己的提示词缓存自动生效、没有开关；本地不缓存截图。详见上文「上下文大小与会话记忆」。

**Q：为什么设置里没有图片相关选项？**
截图清晰度、`show_press`、`halves` 这类不常用的图片选项已经从面板移除，只在「注意事项」里提醒截图会发给服务商、模型必须支持图片输入。需要细调时直接改 `settings.toml` 即可；sayhand 本身没有「关闭图片」的配置项，关掉截图它就无法工作。

**Q：设置里能看到完整的上下文对话吗？**
不能。完整上下文（含历史截图、系统提示词、请求体）只在 sayhand 内存里，不落盘，也没有对外接口。会话记录面板读取的是日志，默认只能看到字数；勾选「记录对话文本」并重启 sayhand 后可看到你说的话和动作。

**Q：快捷键按了没反应 / 被别的软件截走了？**
避免用系统保留组合（Ctrl+W、Alt+F4、Win 组合、Ctrl+Shift+Esc 等）；换成 `Ctrl+Alt+F10`、`Ctrl+Shift+F9` 这类。保存后必须重新开始 sayhand 才生效。

**Q：安装后设置里没有「语音控电脑」/ 输入框没有按钮？**
DSH 桌面版只关窗口可能只是隐藏到托盘。请右键托盘图标 → 退出，再重新打开 DSH。装好或更新插件后都需要完整重启一次。

**Q：我改了 `settings.toml` 里的模型，面板为什么没变？**
面板在打开时读取一次配置；点一下「刷新」按钮，或收起再打开设置分区即可重新读取。运行中不允许从面板写配置，先停止。

**Q：支持 macOS / Linux 吗？**
不支持。sayhand 是 Windows 专属（DXGI 截图 + SendInput + Win32 热键）。

---

## 开发与贡献

仓库没有构建步骤，改完源码重启 DSH 即可生效：

```powershell
git clone https://github.com/lingxiaoyi666-svg/skydive-dsh-sayhand.git
cd skydive-dsh-sayhand
# 本地调试：把仓库链到 `%DSH_HOME%\profiles\desktop\node_modules\dsh-sayhand`，
# 并在该 profile 的 package.json dependencies + dsh.profile.bundles 里登记；
# 或者直接 `dsh plugin --profile desktop add <本目录路径>`。
```

- 宿主侧只用 Node 内置模块（`node:child_process` / `node:fs` / `node:os` / `node:path` / `node:url` 与全局 `fetch`）。
- 客户端是 DSH 的 `window.__ModuleLoader__.load` 自注册格式，不打包、无顶层 `import`，`require('react')` 由宿主提供。
- 欢迎提交 Issue / PR：新功能、Bug 修复、文档与英文润色都欢迎。涉及 sayhand 本体的 bug 请去 [Lenfaa/sayhand](https://github.com/Lenfaa/sayhand/issues) 反馈。
- 插件已通过真实 DSH 桌面环境使用验证；发布前用 Node 对 `index.js` / `client.js` 做了语法检查与 mock 路由测试（状态、配置、模型刷新、快捷键校验、会话记录、位置探测）。

---

## License 与致谢

- 原项目 **sayhand**：作者 **Lenfaa**，原仓库 **[https://github.com/Lenfaa/sayhand](https://github.com/Lenfaa/sayhand)**，MIT License —— 没有原作者就没有这个插件
- 本项目（基于 Lenfaa 的 sayhand 二创 / DSH 插件封装）：[MIT License](LICENSE) © 2026 lingxiaoyi666-svg
- [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) —— 宿主平台
- 插件与 sayhand 官方、DeepSeek 官方均无隶属关系；模型产生的费用由你的服务商账号承担，实操有误操作风险，请先在演练模式确认行为。
