# Skydive sayhand 扩展版

这是 **Lenfaa** 原版 [sayhand](https://github.com/Lenfaa/sayhand) 0.1.0 的二创扩展版源码，MIT License。原版版权归 **Lenfaa** 所有；本目录只包含为 Skydive DSH Sayhand 插件所需的增量修改。原始 README 保留在 `README.upstream.md` / `README.upstream.zh-CN.md`。

## 相比原版 0.1.0 的修改

- 支持顶部输入框的 `/send` 协议：文本、图片（PNG/JPG/WebP/BMP/GIF）和文本文件附件可随消息一起发送给视觉模型。
- 支持任意单键或组合键作为开始/确认/按住说话热键，并改进热键冲突校验。
- 支持回复文字颜色、字号、位置自定义和鼠标拖动；拖动时用户优先抢回鼠标控制，鼠标悬停时延长显示。
- 支持 `/compact`、`/clear`、上下文持久化、自动/手动压缩和上下文用量查询。
- 持久化上下文时自动截掉末尾未完成的工具调用，避免重启后 DeepSeek 返回 `No tool output found` 并清空记忆。
- 支持 `--start` 启动后立即进入会话，并输出插件所需的就绪/状态行。
- 支持自定义 OpenAI/DeepSeek 兼容服务商配置（由插件写入 `settings.toml` / `.env`）。

## 构建（Windows x64）

需要 Rust 工具链（GNU x64 目标，例如 `x86_64-pc-windows-gnu`）和 MinGW-w64。原版 README 的构建说明仍然适用。

```powershell
cargo build --release
```

生成的 `target\release\sayhand.exe` 依赖同目录的 `libstdc++-6.dll`、`libgcc_s_seh-1.dll`、`libwinpthread-1.dll`。插件仓库的 Releases 提供已编译的 `skydive-sayhand-windows-x64.zip`，普通用户不需要自己编译。

## 安全

- 本目录不含真实 API Key、`.env`、个人设置、运行日志、上下文或成本记录。
- 真实的 API Key 只应保存在你本机解压目录的 `.env` 中，不要提交到 Git。
