# AgentVerse Windows 工作台

[项目主页](https://github.com/XiHuanCheng/AgentVerse) · [问题反馈](https://github.com/XiHuanCheng/AgentVerse/issues) · [旧版 DataLab v0.2.7 发布记录](../../docs/zh/releases/desktop-0.2.7.md)

Tauri 2 提供可拖动、缩放的无边框桌面窗口，Next.js 页面和 TypeScript API 在本机运行。启动后进入 AgentVerse 首页，原有数据任务在 DataLab 中继续使用，旧链接 `/data-tasks` 仍可直达。桌面工作区沿用原有账号、会话和模型配置。

首页的「新对话」使用工作区模型。通用会话与 DataLab 数据任务分别保存，首页不调用 DataLab 数据工具。

## 关闭窗口与退出

点击右上角的 **×** 或按 **Alt+F4**，窗口会隐藏到 Windows 系统托盘。当前对话和本地服务继续运行。点击托盘里的 AgentVerse 图标，或再次打开快捷方式，即可回到原窗口。图标可能在任务栏右侧的「显示隐藏的图标」中。

要完全退出或安装更新，右键点击托盘图标，选择 **退出 AgentVerse**。这会同时停止本机的 Web 和 API 服务。如果系统托盘初始化失败，关闭窗口会直接退出，避免进程留在后台却没有操作入口。

## 首页对话与审批

首页提供 18 个跨境电商模板。点击「换一组」浏览，或在「全部模板」按分类和关键词查找。选择模板会填入提问框，编辑并发送后才调用模型。

「快速模式」使用 DeepSeek V4.1 Flash。点击输入框右下角选择思考强度，默认为「关闭」，也可选「高」或「最高」。用加号、粘贴或拖放附加一张 PNG、JPEG 或 WebP 图片，最大 1 MiB。图片只发给当轮选定模型，追问需要重新附加。会话中会保存文字问题和回答。

首页的「操作审批」默认每次询问。选择「帮我批准」后，发送已选图片无需额外确认，打开外部链接和导出文件仍需要确认。「完全访问权限」需单独确认，只免除本次对话中上述操作的询问。切换会话或离开首页会恢复默认值。审批选项不会授予后台联网、任意文件读取或执行系统命令的能力。

在 DataLab 中，展开左侧「DataLab 数据对话记录」可以查找和继续历史任务。文件夹下方保留 AgentVerse 的置顶和最近对话，点击即可返回通用聊天。右上角可分享或导出普通数据对话、查看「主要产物」以及打开文件侧栏。点击产物名称即可在右侧预览。点击普通数据任务左上角的会话标题，可以查看表结构、管理资源文件、运行模拟监控、打开店铺复盘或选择本地文件。

## 工具与运营知识库

「DataLab → Agent 工具」把 MCP 连接分为「数据 MCP」和「普通 MCP」。在「数据 MCP」中可以进入原来的 Data Link 关系图谱。技能管理也在同一页。调整分类无需重新创建连接。

「DataLab → 知识库」包含飞书和火山引擎两套本地演练资料。飞书收录运营交接和协作流程，火山引擎按经营总览的近七天数据生成周报、商品预警和分析表。打开预警可跳到对应平台、店铺与商品。选择「引用到新对话」只会填入草稿，确认发送后才会调用模型。自建知识库和文档仍可在「我的知识库」管理。

## 跨境平台运营演练

展开「DataLab → 跨境平台运营」，从经营总览查看瑞和科技 8 家店铺的 90 天模拟数据。可按店铺、国家、品类、渠道或客户人群筛选。

点击「AI 助手」，可以在右侧提问，同时操作左侧图表。拖动分隔线调整宽度，双击恢复默认宽度。空间不足时，看板和助手上下排列。收起助手再打开，未发送的问题仍会保留。

查看已有报告时，追问沿用该报告的数据范围。要按看板上的新筛选条件提问，点击右栏的「新一轮分析」。

从「今日关注」选择 Amazon 广告、Temu 补货或 Shopify 结账预警，或在 TikTok Shop 预警下选择「向 AI 追问」。发送预填的问题，让支持工具调用的工作区模型诊断。编辑复盘报告并确认当前版本后，点击「模拟执行」，核对回执，再点击「模拟七天后复验」。结果仅供演练。在「跨境平台运营 → 经营总览 → 复盘报告」中可以重新打开报告并继续追问。报告关联的对话不显示在侧栏的「DataLab 数据对话记录」中。

### TikTok Shop 预警与多表分析

在「DataLab 数据对话记录」中打开「TikTok · 泰国店转化预警」。内置样本对比 2026 年 11 月 30 日至 12 月 6 日和 12 月 7 日至 13 日。两周点击量均不低于 500、播放量上升且点击成交率下降至少 1 个百分点时，DataLab 会主动显示一条未读预警。预警按本机账号和样本周期去重。

点击「生成复盘」查看达人和素材对比，按「确认整改 → 重新上架」完成演练。消息里的「查看数据看板」直接打开 TikTok Shop 看板的「多表分析」，可在 30 条关联明细与 6 张源表间切换。回到对话后可用「七天复验」查看独立的模拟数据。演练进度保存在本机，无需调用模型，不连接真实店铺。

点击「新建数据任务」进入空白对话，再点击输入框上方的「TikTok 多表分析」模板。输入框会填入可编辑的问题，并为该对话单独选中「TikTok Shop 泰国店 · 经营与达人合作」只读 SQLite 库。选择支持工具调用的模型，发送后可以在同一对话中继续追问。

模板面向店铺运营。聊天先说该改哪条视频、影响多少订单和今天怎么做，报告展开对比数据与七天复验建议。生成 Markdown 报告后，右侧自动显示正文。点击聊天里标出的报告文件名可以重新打开。

数据库中，`performance` 和 `settlements` 通过 `id` 关联，再连接素材、达人、商品和店铺表，得到浴室吸水地垫两周的 30 条明细。查询全店渠道排名和退款时使用 `sku_channel_weekly`，其中 48 行覆盖 6 款商品、4 个渠道和 2 周。按 `shopId` 和 `productId` 联合关联商品。该表已包含地垫数据，不能再累加明细。

[查看四个平台的示例及截图](../../README.md#跨境平台运营)

## 小红书店铺复盘（演练）

登录并选择可用的模型后，在 DataLab 点击「新建数据任务」，再点击输入框上方的「小红书店铺复盘（演练）」模板。编辑并发送问题后，Agent 会按需调用工具，诊断内置模拟店铺的支付订单和访客变化，并生成可编辑的复盘报告。确认当前版本后，点击「执行模拟整改」更新演练的模拟推广计划，再通过「查看整改任务」进入「小红书运营」查看素材变更记录。 [查看桌面操作演示](../../README.md#小红书店铺复盘与模拟整改)

## 运行模拟监控

登录后，点击普通数据任务左上角的会话标题，选择「运行模拟监控」。对话会根据内置的模拟店铺数据发出预警并生成 HTML 报告。确认采用报告后，可以审核素材变更、执行模拟投流并回放下一周。整个流程只使用本机服务，执行结果随当前账号的会话保存。

## 开发

准备 Windows x64、Node.js 24 x64、Rust MSVC 工具链、Visual Studio C++ 生成工具和 WebView2。首次获取代码时运行以下命令。

```powershell
git clone https://github.com/XiHuanCheng/AgentVerse.git
Set-Location AgentVerse
npm install
```

在仓库根目录运行 Web 和 API。

```powershell
npm run dev
```

另开终端，在 `apps/desktop` 运行桌面端。

```powershell
npx --yes @tauri-apps/cli@2.13.0 dev
```

窗口默认连接 `127.0.0.1:3000`。如果仓库的 `WEB_PORT` 使用其他端口，在第二个终端启动桌面端前设置 `$env:AGENTVERSE_DESKTOP_WEB_PORT = "<WEB_PORT>"`。

## 构建安装包

在 `apps/desktop` 运行以下命令。第一步构建 Web、API、Windows 可执行文件和计算机版 MSI，第二步复用同一份构建产物生成当前用户版 MSI 并验证升级范围。

```powershell
npx --yes @tauri-apps/cli@2.13.0 build --config src-tauri/tauri.release.conf.json
.\package-per-user.ps1
```

| 安装范围 | 产物目录 | 升级方式 |
| --- | --- | --- |
| 当前用户 | `src-tauri/target/release/bundle/per-user` | 原有 DataLab 安装在 `%LOCALAPPDATA%\Programs\DataLab` 时选这个包，以原用户身份安装 |
| 此计算机所有用户 | `src-tauri/target/release/bundle/msi` | 适用于原有计算机版 MSI |

升级前退出旧桌面端，按原安装范围选择一个包。当前用户版沿用原程序路径 `DataLab\datalab-desktop.exe`，开始菜单显示 AgentVerse。两种安装范围各自保留原来的 MSI 升级标识。重复构建同一版本时用 `-OutputDirectory` 指定新目录。要单独核验安装包，可以运行 `.\verify-per-user.ps1 -Installer <当前用户版 MSI 路径>`。

应用使用本机回环端口 `48786` 和 `48787`。首次启动会用 Windows 自带的 `tar.exe` 解包运行环境。工作区和启动日志保存在当前用户的本地应用数据目录中。在 `apps/desktop` 下用 PowerShell 运行以下命令即可打开该目录。

```powershell
$appId = (Get-Content -Raw .\src-tauri\tauri.conf.json | ConvertFrom-Json).identifier
Invoke-Item -LiteralPath (Join-Path $env:LOCALAPPDATA $appId)
```

请保留其中的 `storage`、`runtime-secrets` 和 `EBWebView`，分别用于业务数据、解密凭据和浏览器登录状态。登录过期时使用原账号重新登录即可。

首次使用时，打开 AgentVerse 并注册本地账号，把页面提供的验证码粘贴到验证框，再登录并配置模型。

## Windows 托盘验收

在有交互桌面的 Windows 上，用 PowerShell 7、Node.js 22.13 以上版本和 Rust 工具链执行。先在 `apps/desktop` 运行 `node package-runtime.mjs`，或使用上面构建安装包时生成的 `runtime.tar.gz` 和 `runtime-id.txt`。将临时目录指定到空间充足的盘。

```powershell
pwsh -NoProfile -File ./verify-tray.ps1 -Scratch (Join-Path $env:TEMP 'agentverse-tray')
```

可用 `-ArchiveDirectory` 指定存放运行包和校验文件的目录。脚本在临时目录编译带独立标识的桌面端，使用端口 49786 和 49787、独立 WebView2 配置、SQLite 数据和本地模拟模型。测试会显示窗口和托盘菜单。它向测试进程发送原生窗口和托盘消息，检查关闭后隐藏、重复启动恢复、图标单击和菜单恢复、后台任务继续执行、菜单退出后子进程停止和端口释放，以及重新启动后待确认任务仅恢复一次。

每次验收保留 `run-*/data/logs` 和测试数据供排查。确认进程已退出后可删除对应的 `run-*` 目录。源代码和已安装的桌面端无需改动。

## 提供默认模型

在启动 AgentVerse 的环境中设置 `LLM_PROVIDER=openai-compatible`、`LLM_BASE_URL=https://api.deepseek.com/v1` 和 `LLM_MODEL=deepseek-flash`，并通过本机部署环境提供 `LLM_API_KEY`。登录后，每个账号都可使用「DeepSeek V4.1 Flash」，已有可用模型仍可选择。API 密钥由部署环境提供，安装包可独立构建和分发。

若已在 WorkBuddy 配置自己的 DeepSeek Flash API，可以在启动 AgentVerse 前，将 `WORKBUDDY_MODEL_CONFIG` 设为该自定义 `models.json` 的绝对路径。API 读取其中的模型 ID、HTTPS `/chat/completions` 地址和 `apiKey`。`apiKey` 可以是部署环境中的 `${DEEPSEEK_API_KEY}` 引用。部署环境已有 `LLM_API_KEY` 时优先使用 `LLM_*` 配置。

也可以在[本地应用数据目录](#构建安装包)创建空文件 `use-workbuddy-model` 并重启桌面端。这样未设置上述环境变量时，本机 API 会读取 `%USERPROFILE%\.workbuddy\models.json`。该模型供本机服务上的账号使用，移除空文件并重启即可取消此选项。
