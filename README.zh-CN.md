# Comment Translate Local (Firefox 模型)

[English](README.md)

给 [Comment Translate](https://github.com/intellism/vscode-comment-translate) 使用的**本地离线翻译源**，通过 WebAssembly 在本地运行开源的 Firefox Translations 模型。

- **本地隐私**：无需 API Key、无需账号，**代码和注释不会上传到任何服务器**。
- **首次下载后完全离线**：按语言对按需下载模型（压缩后通常 20–80 MB）并校验缓存到本地。
- **支持 50+ 语言**：自动区分中文简繁（`zh-Hans` / `zh-Hant`），无直连模型的语言对自动经英语中转。
- **代码友好**：正确还原反引号、星号、emoji 等符号，并使用 ICU 分句与目标语言空格规则拼接。
- **自动释放内存**：推理在后台 Worker 线程执行，空闲超时后自动退出以释放模型内存（单语言对约 200–400 MB）。

## 使用

要求桌面版 VS Code **1.92+**（Windows / macOS / Linux；不支持 `vscode.dev` 网页版）；安装本扩展时会自动安装依赖扩展 [Comment Translate](https://marketplace.visualstudio.com/items?itemName=intellsmi.comment-translate)。

1. 打开命令面板，执行 **Change translation source**。
2. 选择 **本地离线 (Firefox 模型)**（英文界面为 **Local (Firefox Models)**）。
3. 将鼠标悬停在注释或字符串上即可翻译（首次使用某语言对会自动下载对应模型）。

也可以提前执行 **Comment Translate Local: 预取模型**（**Prefetch Model**）预下载模型。

## 设置

| 设置 | 默认值 | 说明 |
| --- | --- | --- |
| `firefoxTranslate.cacheDir` | 扩展全局存储目录 | 模型缓存目录（目录结构与 [`fxtranslate`](https://www.npmjs.com/package/fxtranslate) CLI 兼容）。 |
| `firefoxTranslate.recordsUrl` | Mozilla Remote Settings | 模型索引地址；网络受限时可指向镜像。 |
| `firefoxTranslate.attachmentsBaseUrl` | Mozilla 附件 CDN | 模型文件 CDN 基地址；可按需指向镜像。 |
| `firefoxTranslate.idleUnloadMinutes` | `10` | 空闲多少分钟后停止 Worker 释放内存（`0` 表示禁用）。 |
| `firefoxTranslate.downloadTimeoutSeconds` | `300` | 单个模型文件的下载超时时间（秒）。 |

## 命令

- **Comment Translate Local: 预取模型**（`Prefetch Model`）— 提前下载 `en → X` 模型。
- **Comment Translate Local: 查看支持的语言**（`Show Supported Languages`）— 查看支持的目标语言，并可直接写入 `commentTranslate.targetLanguage`。
- **Comment Translate Local: 清除模型缓存**（`Clear Model Cache`）— 删除已缓存的模型（若与 `fxtranslate` 共享目录会清空整个 `cacheDir`）。
- **Comment Translate Local: 查看日志**（`Show Log`）— 打开 **Comment Translate Local** 输出通道查看下载、路由与耗时日志（不记录原文）。

## 注意事项

- **语言映射与检测**：自动将 `zh-CN` / `zh` 映射为 `zh-Hans`，`zh-TW` / `zh-HK` 映射为 `zh-Hant`，`no` 映射为 `nb`。`sourceLanguage` 为 `auto` 时使用轻量脚本检测；较短的非英语拉丁语注释如有误判，可显式设置 `commentTranslate.sourceLanguage`。
- **索引与缓存**：模型索引 `records.json` 缓存 24 小时，刷新失败时自动回退旧缓存保持离线可用；默认缓存在 VS Code `globalStorage/nziu.comment-translate-firefox/models`。
- **模型服务**：默认使用 Mozilla Remote Settings 服务，高并发分发建议通过 `recordsUrl` / `attachmentsBaseUrl` 配置自建镜像。

## 许可证

扩展代码采用 MIT 协议；内置 `fxtranslate` 引擎与 Firefox Translations 模型采用 MPL-2.0 协议，详见 [LICENSE](LICENSE) 与 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。Firefox 是 Mozilla Foundation 的商标，本项目与 Mozilla 无官方关联。
