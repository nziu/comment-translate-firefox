# Firefox Translations for Comment Translate

给 [Comment Translate](https://github.com/intellism/vscode-comment-translate) 使用的**本地离线翻译源**。

它通过 WebAssembly 直接运行 Firefox 官方「Firefox Translations」设备端模型。无需 API Key、无需账号，**代码和注释不会上传到任何服务器**；只有首次使用某个语言对时会下载模型索引和模型文件。

## 功能

- 首次下载后完全离线翻译。
- 支持 50+ 语言，包括简体中文、繁体中文、日语、韩语、俄语、德语、法语、西班牙语等。
- 没有直接模型的语言对自动经英语中转（`es → fr` 实际执行 `es → en → fr`）。
- 代码友好：反引号、星号、emoji、中文等会正确还原，不会出现 `<0x60>` 这样的字节标记。
- 按 ICU 分句，并按目标语言规则重新拼接，避免中文→英文出现 `data.It will…`。
- 推理运行在 Worker 线程，不阻塞扩展宿主；空闲后自动退出并释放模型内存。
- 支持 Comment Translate 的悬停翻译、沉浸式翻译、选区翻译、Markdown 预览和变量命名。

## 环境要求

- 桌面版 VS Code **1.92+**（Windows / macOS / Linux）。
- [Comment Translate](https://marketplace.visualstudio.com/items?itemName=intellsmi.comment-translate)
  （`intellsmi.comment-translate`，已声明为扩展依赖，会自动安装）。
- 首次使用每个语言对时需要网络。

不支持 vscode.dev 网页版（需要 Node.js Worker 和 WASM）。

## 安装

### 安装 VSIX

```bash
pnpm run package
code --install-extension release/comment-translate-firefox-0.0.1.vsix
```

### 本地开发

```bash
pnpm install
pnpm run compile
pnpm run lint
# 在 VS Code 中按 F5，或使用 "Run Extension" 调试配置
```

## 使用

1. 安装本扩展（Comment Translate 会作为依赖自动安装）。
2. 打开命令面板，执行 **Change translation source**。
3. 选择 **Firefox Translations (local)**。
4. 把鼠标悬停在注释或字符串上。首次翻译某个语言对时会提示下载模型（压缩后通常 20–80MB）。

可以提前执行 **Firefox Translations: Prefetch Model** 下载 `en → 目标语言` 模型。

## 语言代码

Comment Translate 使用 Google 风格语言代码，Firefox 模型对中文区分简繁。扩展会自动映射：

| Comment Translate | Firefox 模型 |
| --- | --- |
| `zh-CN`、`zh` | `zh-Hans` |
| `zh-TW`、`zh-HK` | `zh-Hant` |
| `no` | `nb` |
| `pt-BR`、`pt-PT` | `pt` |
| `fil` | `tl` |
| `iw` | `he` |
| `en-US`、`en-GB` | `en` |

当 `commentTranslate.sourceLanguage` 为 `auto` 时，扩展使用轻量脚本检测：

- 假名 → 日语，谚文 → 韩语，汉字 → 按常用简繁字符判断 `zh-Hans` / `zh-Hant`。
- 西里尔、阿拉伯、希伯来、希腊、泰语、天城文等按文字系统推断。
- 拉丁字母默认英语；带明显特征字符（`ñ`、`ã`、`ß`、`ł`、`ğ`、`ő`、`ř`、`ș` 等）时识别为对应语言。

短小的西班牙语/法语/德语注释可能无法准确自动识别，建议显式设置
`commentTranslate.sourceLanguage`。如果检测出的源语言等于目标语言，会直接返回原文。

## 设置

| 设置 | 默认值 | 说明 |
| --- | --- | --- |
| `firefoxTranslate.cacheDir` | 扩展全局存储目录 | 模型缓存目录。目录结构与 `fxtranslate` CLI 兼容，可指向 `~/.cache/fxtranslate/models` 共享模型。 |
| `firefoxTranslate.recordsUrl` | Mozilla Remote Settings | 模型索引地址。网络受限时可改为镜像。 |
| `firefoxTranslate.attachmentsBaseUrl` | Mozilla 附件 CDN | 模型文件下载地址，可改为镜像。 |
| `firefoxTranslate.idleUnloadMinutes` | `10` | 空闲多少分钟后停止 Worker 释放内存；`0` 表示禁用自动释放。 |
| `firefoxTranslate.downloadTimeoutSeconds` | `300` | 单个模型文件的下载超时。 |

## 命令

- **Firefox Translations: Clear Model Cache**：删除已下载模型。如果 `cacheDir` 与 CLI 共享，会清空整个目录。
- **Firefox Translations: Prefetch Model**：提前下载 `en → X` 模型。
- **Firefox Translations: Show Supported Languages**：查看支持的目标语言，并可直接设置
  `commentTranslate.targetLanguage`。
- **Firefox Translations: Show Log**：查看下载、路由、引擎和耗时日志。

## 模型缓存

默认位置：

- Linux：`~/.config/Code/User/globalStorage/nziu.comment-translate-firefox/models`
- macOS：`~/Library/Application Support/Code/User/globalStorage/nziu.comment-translate-firefox/models`
- Windows：`%APPDATA%\Code\User\globalStorage\nziu.comment-translate-firefox\models`

每个语言对一个目录，例如 `en-zh-Hant/`：

```text
model.enzh.intgemm.alphas.bin
srcvocab.enzh.spm
trgvocab.enzh.spm
lex.50.50.enzh.s2t.bin
```

模型索引缓存为 `records.json`，有效期 24 小时；刷新失败时会继续使用旧索引，已缓存模型仍可离线使用。

### 与 fxtranslate CLI 共享

缓存结构与 [`fxtranslate`](https://www.npmjs.com/package/fxtranslate) 一致：

```bash
fxtranslate models add en zh-Hant --cache-dir /path/to/firefoxTranslate.cacheDir
```

然后把 `firefoxTranslate.cacheDir` 指向同一路径即可。

## 工作原理

- 模型来自 Firefox 的 `translations-models-v2` Remote Settings 集合。
- 模型附件在本地做 zstd 解压和 SHA-256 校验后再使用。
- 推理是同步 WASM，放在 Worker 线程中执行，扩展宿主保持响应。
- 空闲后终止 Worker，释放 WASM 线性内存（单语言对通常约 200–400MB RSS）。

## 已知限制

- **首次使用需要联网**下载模型，之后完全本地。
- **内存占用**：单个语言对约 200–400MB；经英语中转会同时加载两个模型。
- **自动语言检测是启发式**，短拉丁文本可能识别错误，必要时手动设置 `sourceLanguage`。
- **中转模型**：大多数非英语语言对经英语中转，延迟和效果不如直接模型。
- 默认使用 Mozilla 的模型服务。大量分发时建议通过 `recordsUrl` / `attachmentsBaseUrl`
  指向自建镜像（模型为 MPL-2.0）。
- **仅桌面版 VS Code**；Remote-SSH/Dev Container 可用（扩展运行在工作区一侧），vscode.dev 不可用。

## 故障排查

**提示不支持 X → Y**
检查源语言和目标语言，执行 **Firefox Translations: Show Supported Languages**。如果注释不是英语但被识别成英语，请设置 `commentTranslate.sourceLanguage`。

**模型下载失败**
检查代理/防火墙，确保能访问 `firefox.settings.services.mozilla.com` 和
`firefox-settings-attachments.cdn.mozilla.net`，或配置镜像地址。

**第一次翻译很慢**
正在下载并解压模型。之后会复用缓存。建议提前 Prefetch。

**每个注释都慢**
首次加载模型需要从磁盘读取；切换目标语言会重新加载模型。沉浸式阅读时尽量保持同一目标语言。

**没有翻译**
确认 Comment Translate 的翻译源已选择 **Firefox Translations (local)**，并确认
`commentTranslate.hover.enabled` 已开启。

## 开发

```bash
pnpm install
pnpm run compile
pnpm run lint
pnpm run test

# 真实模型端到端引擎测试（会下载模型到临时缓存）：
pnpm run test:integration

# 使用已缓存模型做完整扩展入口冒烟测试：
FX_TEST_CACHE=/path/to/cache pnpm run test:smoke

# 复用已有缓存做引擎测试：
FX_TEST_CACHE=/path/to/cache pnpm run test:integration

# 更新 vendored 引擎（固定 0.5.0；默认拒绝 scalar WASM，除非加 --allow-scalar）：
pnpm run vendor

# 打包 VSIX：
pnpm run package
```

`third_party/fxtranslate/` 是 vendored 的依赖；其中 wasm 使用 0.5.0 源码以
`RUSTFLAGS="-C target-feature=+simd128"` 重新构建，启用 SIMD128 int8 GEMM 内核。
`pnpm run vendor` 会下载上游 npm 发布包里的 scalar 版本，并默认拒绝覆盖当前 SIMD
构建（除非传入 `--allow-scalar`）。如需从源码重建，检出 `fxtranslate` 0.5.0 对应的
`gregtatum/translations` 提交 `f2f77cd`，然后运行：

```bash
RUSTFLAGS="-C target-feature=+simd128" \
  wasm-pack build --target nodejs --no-default-features crates/fxtranslate-wasm
```

将 `pkg/` 中生成的文件复制到 `third_party/fxtranslate/wasm/` 即可。第三方许可证见
`THIRD_PARTY_NOTICES.md`。

## 隐私

- 不会上传代码、注释或翻译结果。
- 仅请求模型索引和模型文件。
- 无遥测、无统计、无账号、无 API Key。

## 许可证

扩展代码使用 MIT；`fxtranslate` 和 Firefox Translations 模型使用 MPL-2.0。
详见包内的 `LICENSE` 与 `THIRD_PARTY_NOTICES.md`。

Firefox 是 Mozilla Foundation 的商标。本项目与 Mozilla 无官方关联。
