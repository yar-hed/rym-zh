# RYM 简体中文汉化

一个 Chrome / Edge 浏览器扩展，把 [Rate Your Music](https://rateyourmusic.com)（RYM）的界面翻译成简体中文。

- **界面汉化**：导航栏、按钮、表头、排行榜筛选、日期、评分人数、排名、流派名、描述词等，用内置词典即时替换。
- **正文翻译**：流派介绍、乐评、艺人简介等长段文字整段翻成中文；艺人和专辑链接尽量保持原文、仍可点击，每段下面可以切换“显示原文”。
- **歌名、专辑名补中文**：除中文外，外文歌名和专辑名后面用括号补上中文译名，原文和链接不变。
- **专名不乱翻**：艺人名、片单名、用户名保持原文；歌名和专辑名保留原文、只在后面补中文，方便搜索和对照。
- **翻译引擎可自选**：智谱 GLM（免费）、DeepSeek、通义千问、Kimi、OpenAI、Claude、本机 Ollama 等，或者完全离线的 Chrome 内置翻译模型。

### 哪些是词典翻的，哪些是模型翻的

| 内容 | 翻译方式 | 弹窗里的开关 |
|---|---|---|
| 导航、按钮、表头、日期、评分人数、排名等界面文字 | 内置词典，即时 | 始终开启（随“启用汉化”） |
| 流派名、描述词 | 内置词典，即时 | 翻译流派名和描述词 |
| 流派介绍、艺人简介、片单说明、乐评、留言 | 翻译模型 | 翻译介绍和评论 |
| 外文歌名、专辑名后的中文 | 翻译模型 | 外文歌名、专辑名后补中文 |

“翻译模型”指你在“翻译引擎设置”里选的引擎：大模型（智谱、DeepSeek 等）或 Chrome 离线模型。

> 本项目与 Rate Your Music / Sonemic 无关，是爱好者做的非官方汉化。

## 安装

目前没有上架应用商店，需要以“开发者模式”加载：

1. 下载本仓库：点页面上方绿色的 **Code → Download ZIP**，解压，得到一个文件夹（里面能直接看到 `manifest.json`）。这个文件夹之后不要删除或移动。
2. 打开扩展管理页：
   - Chrome：地址栏输入 `chrome://extensions`
   - Edge：地址栏输入 `edge://extensions`
3. 打开 **开发者模式**（Chrome 在右上角，Edge 在左侧）。
4. 点 **加载已解压的扩展程序**（Edge 叫“加载解压缩的扩展”），选第 1 步的文件夹。
5. 打开或刷新 rateyourmusic.com 即可。建议把扩展固定到工具栏。

> 不要直接把 zip 拖进扩展页面，Chrome 不认压缩包，会报 “Could not unzip extension”。

**更新**：下载新版覆盖原文件夹，然后在扩展页点插件卡片上的刷新图标。

## 配置翻译引擎

界面汉化开箱即用。正文和歌名翻译需要选一个翻译引擎：点工具栏上的“汉”字图标 → **翻译引擎设置…**

### 推荐：智谱 GLM-4.7-Flash（免费）

1. 打开 [open.bigmodel.cn](https://open.bigmodel.cn/)，用手机号注册并登录。
2. 在控制台的 API Key 页面新建一个 Key 并复制。
3. 在设置页点上方的 **智谱 GLM-4.7-Flash（免费）**，把 Key 粘到 “API Key”。
4. 点 **测试 / 测速**，看到“可以用！”后点 **保存并设为当前**。

免费版一次只能处理一个请求，评论很多的页面会一段段慢慢出来，属正常现象。

### 其他引擎

设置页预置了 DeepSeek、硅基流动、阿里云百炼（通义千问）、Kimi、OpenRouter、OpenAI、Claude（Anthropic）、本机 Ollama，点一下即可填好地址和模型，粘贴 Key 即可。也可以选“空白自定义”，自己填写：

| 选项 | 说明 |
|---|---|
| 请求地址 | 例如 `https://xxx.com/v1`，会自动补 `/chat/completions`（Anthropic 格式补 `/v1/messages`） |
| 完整 URL | 打开后请求地址原样使用，不自动补路径 |
| 上游格式 | OpenAI Chat Completions（兼容格式）或 Anthropic Messages |
| 认证方式 | `Authorization: Bearer`、`x-api-key`、`api-key`（Azure）或不认证 |
| 模型 | 可点“获取模型列表”从接口读取 |
| 同时请求数 / 温度 / JSON 模式 | 免费接口通常把同时请求数设为 1 |
| 额外请求参数 | 合并进请求体的 JSON，例如 `{"thinking": {"type": "disabled"}}` |
| 附加翻译要求 | 追加到提示词，例如“流派名保留英文” |

可以保存多套配置，随时切换。

### 不想注册：Chrome 离线模型

在设置页左侧选 **Chrome 离线模型** 并设为当前。使用 Chrome 自带的 [Translator API](https://developer.chrome.com/docs/ai/translator-api)，免费、文字不离开本机，但效果不如大模型。需要电脑版 Chrome 138+（Edge 148+）；第一次使用时在 RYM 页面右下角点蓝色按钮下载模型。遇到西班牙文、匈牙利文等其他语言的标题时，右下角会再提示下载对应语言的模型。

## 隐私

- 界面汉化完全在本地完成。
- 选择大模型时，需要翻译的正文和歌名会发送到**你自己配置的服务商**；选择 Chrome 离线模型时不出本机。
- API Key 只保存在本机浏览器的 `chrome.storage.local`，不会同步，也不会发送给除该服务商以外的任何地方。
- 扩展只在 `rateyourmusic.com` 上运行。

## 工作原理

| 文件 | 作用 |
|---|---|
| `manifest.json` | Manifest V3 配置 |
| `dict/ui.js` | 界面词典和带数字文字的正则规则（日期、评分人数、排名等） |
| `dict/genres.js` | 流派名词典，以及拼接复合流派名用的修饰词（如 Atmospheric + Sludge Metal → 氛围污泥金属） |
| `dict/descriptors.js` | 描述词词典 |
| `content.js` | 遍历页面文字做词典替换，`MutationObserver` 处理动态加载的内容；跳过专辑/艺人/片单/用户链接和用户写的正文 |
| `para.js` | 正文翻译和歌名补中文：只翻译滚动到眼前的段落，翻译后把链接文字重新变回链接 |
| `bridge.js` | 在页面主环境调用 Chrome 内置 Translator API |
| `background.js` | 按设置调用大模型接口（OpenAI 兼容 / Anthropic 格式） |
| `options.html` / `options.js` | 翻译引擎设置页 |
| `popup.html` / `popup.js` | 工具栏弹窗：开关各项翻译 |

## 补充或修改翻译

词典是普通的 JavaScript 对象，格式是 `"英文原文": "中文",`：

- 界面文字：`dict/ui.js`
- 流派名：`dict/genres.js`
- 描述词：`dict/descriptors.js`

改完后在扩展页点刷新图标，再刷新 RYM 页面。发现漏翻或错翻，欢迎提 Issue 或 Pull Request；附上页面地址，或者用浏览器“另存为 → 网页，仅 HTML”保存的页面，方便定位。

## 已知限制

- RYM 改版后，部分界面文字或页面结构可能变化，需要更新词典或选择器。
- 词典按整段文字匹配，个别冷门页面可能还有英文。
- 机器翻译偶尔不通顺；可以在弹窗里单独关闭“正文”或“歌名”翻译。

## 许可证

[MIT](LICENSE)：可以自由使用、修改和分发，保留版权声明即可。
