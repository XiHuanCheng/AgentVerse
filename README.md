<p align="center">
  <img src="apps/web/public/agentverse.svg" width="72" height="72" alt="AgentVerse" />
</p>

<h1 align="center">AgentVerse · 跨境电商一站式工作台</h1>

<p align="center">
  <a href="#工作台导览">模块导览</a> · <a href="#跨境平台运营">跨境平台运营</a> · <a href="#小红书店铺复盘与模拟整改">观看演示</a> · <a href="#快速开始">快速开始</a> · <a href="#技术栈">技术栈</a> · <a href="apps/desktop/README.md">Windows 桌面端</a>
</p>

AgentVerse 把跨境电商团队的日常问答、内容准备和经营分析放在同一个工作区。比如，日本店的地毯广告投入增加了，成交却没有跟上。运营人员可以从预警进入商品页，核对搜索词和广告成本，让 AI 起草调整方案，改好出价后确认执行，再查看七天后的模拟效果。

**当前可用**的功能包括通用对话、DataLab 数据分析、跨境平台运营演练、小红书运营和店铺复盘。AgentPlane、智能导购助手、内容营销 Agent、BizPilot 提供可交互的业务预览。跨境演练使用本地模拟数据和工作区配置的真实模型，不会操作线上店铺。

![AgentVerse 首页，左侧是业务模块和 DataLab 数据对话记录，中间可直接提问或选择模板](docs/assets/readme/agentverse-home.png)

## 工作台导览

首次打开进入「新对话」。左侧有五个业务模块，Agent Runtime 在后台运行。首页和 DataLab 侧栏都能打开「DataLab 数据对话记录」文件夹，下面的「置顶」和「最近对话」保留通用聊天。切换对话时，两类会话各自保留上下文。

| 模块 | 可以做什么 | 当前状态 |
| --- | --- | --- |
| 01 · Agent Runtime | 组织模型请求、上下文、工具调用和运行事件，保存任务记录 | 后台运行，无独立页面 |
| 02 · AgentPlane | 比较模型线路的请求量与成功率，查看评测样例和服务异常 | 交互预览 |
| 03 · 智能导购助手 | 阅读多语言买家咨询，对照商品档案查看建议回复和物流进度 | 交互预览 |
| 04 · 内容营销 Agent | 按商品和渠道浏览素材，核对本地化上架文案和直播片段 | 交互预览 |
| 05 · BizPilot | 对比不同市场的销售表现，按数量试算报价，跟进订单和销售素材 | 交互预览 |
| 06 · DataLab | 连接数据源，提问查数，预览分析结果，处理四个平台的经营预警和小红书店铺复盘 | 已接入，平台操作使用模拟计划 |

### 四个业务预览

点开截图可查看大图。页面内的查询、筛选和试算只作用于示例数据，不会向买家发消息、上架商品或更改真实订单。

| AgentPlane · 模型网关 | 智能导购助手 · 买家会话 |
| --- | --- |
| ![模型线路、成功率和每小时请求量](docs/assets/readme/agentverse-plane.png) | ![日语买家咨询、建议回复和相关商品](docs/assets/readme/agentverse-guide.png) |
| **内容营销 Agent · 素材库** | **BizPilot · 经营概览** |
| ![选中商品素材查看渠道、规格与文案](docs/assets/readme/agentverse-marketing.png) | ![对比各市场的销售额和订单](docs/assets/readme/agentverse-bizpilot.png) |

## 从一句问题开始

### 通用对话

首页提供 **18 个模板**，涵盖商品、客户沟通、翻译、营销、履约和经营分析。点击「换一组」浏览，或在「全部模板」里搜索。模板先填入输入框，补充业务信息并发送后才会调用模型。

| 工作场景 | 可以直接试问 |
| --- | --- |
| 日本站上新 | 把这款通勤包的卖点改写成两个日语标题，保留容量和尺寸，并附中文回译。 |
| 海外询盘 | 买家想订 500 件，先列出报价前需要确认的规格和交期，再起草一封英文邮件。 |
| 物流延误 | 根据以下物流轨迹写一条给买家的通知，区分已经确认的进度和仍待承运商确认的日期。 |

- **模型与思考强度**　配置 DeepSeek V4.1 Flash 后，可以选择快速模式，并在关闭、高、最高三档之间切换。图片理解取决于所接模型服务的能力。
- **图片输入**　可通过加号、粘贴或拖放加入一张 PNG、JPEG 或 WebP 图片，最大 1 MiB。图片仅随本轮请求发送，后续追问图片内容时需重新附加。
- **操作审批**　默认在发送图片、打开外链和导出文件前询问。「帮我批准」可直接发送已选图片。「完全访问权限」经确认后仅免除本次对话里这三类操作的询问，切换对话或离开首页即恢复默认。该选项不会开放任意文件读取或后台联网。
- **记录与产物**　右上角可分享或导出对话、查看主要产物、打开右侧栏。通用对话的右栏用于定位消息，DataLab 的右栏用于预览文件和报告。

### DataLab 数据分析

从「DataLab → 新建数据任务 → 空白任务」进入。第一次体验可以直接使用内置的 **DTC Growth Review** 示例数据源。

> 对比示例订单中退款金额最高的两个渠道，分别列出退款金额、订单总数和有退款的订单数。给出优先排查建议，并指出哪些原因还需要售后记录才能确认。

1. 在输入框下方选择本次任务可用的数据源、知识库和工具。需要核对字段时，点击左上角会话标题，选择「查看表结构」下的数据源。
2. 发送后，Agent 结合表结构和业务口径生成查询。展开「工作过程」可核对工具调用、执行状态和查询证据。
3. 从右上角「主要产物」按业务标题打开结果，在右栏查看表格、图表或报告。可以继续追问、引用结果，或从历史步骤创建分支。
4. 回到首页后，展开「DataLab 数据对话记录」就能接着分析。数据对话和通用对话各自保留上下文。

| DataLab 子菜单 | 用途 |
| --- | --- |
| 跨境平台运营 | 查看跨店经营总览，从异常下钻到 Amazon、TikTok Shop、Temu 和 Shopify 的具体商品 |
| 小红书运营 | 管理产品、笔记样本、内容版本、发布回填、诊断和商品整改 |
| 数据源 | 接入数据库、数仓及 CSV、Excel 等文件，测试连接并预览数据表 |
| 知识库 | 浏览飞书和火山引擎演练资料，或在「我的知识库」上传文档、管理索引 |
| Agent 工具 | 分别管理数据 MCP 和普通 MCP，打开 Data Link 关系图谱或管理技能包 |
| 模型 | 配置模型服务，测试连接并选择默认模型 |

「资源文件」移到了普通数据任务的会话标题菜单。仍可上传附件、在右栏预览文件，也可通过 `@file` 在其他任务中引用。

### 在一处管理 MCP 和技能

进入 **DataLab → Agent 工具**，从对应分类新增连接。已有连接沿用原配置，可以在编辑时修改分类。对话输入框下的工具选择器也按相同分类展示。

- **数据 MCP** 用于连接数据服务。如果服务提供 Data Link 接口，可填写可信的图谱地址，打开「Data Link 关系图谱」查看表和业务实体的关联。图谱请求沿用该连接的认证设置。
- **普通 MCP** 用于管理其他工具服务。选择「技能管理」可单独查看和维护已有技能包。

### 用演练知识库排查经营问题

进入 **DataLab → 知识库**，可以直接浏览两套只读资料。它们在本地生成，不需要登录飞书或火山引擎，也不会同步到云端。自己上传和索引的资料仍在「我的知识库」中管理。

| 资料库 | 可以查到的内容 | 试一试 |
| --- | --- | --- |
| 飞书知识库 | 4 篇团队协作文档，覆盖运营交接、新品上架、达人拍摄和七天复验 | 搜索「浴室吸水地垫」，从泰国达人拍摄单核对需要补拍的镜头 |
| 火山引擎知识库 | 9 篇经营资料，包含跨店周报、四个平台的商品预警、市场与渠道、客户分层、商品售后和指标口径 | 搜索「ACOS」，打开日本站地毯预警，查看搜索词表现，再跳转到对应店铺和商品 |

火山引擎知识库与经营总览使用同一份近七天演练明细。搜索覆盖标题、正文和表格。点击「引用到新对话」可把文档带入新数据任务，补充问题后再发送。

![火山引擎演练知识库中的跨店周报和店铺排名](docs/assets/readme/agentverse-kb-weekly.png)

<details>
<summary>查看日本站地毯预警和搜索词明细</summary>

![从 ACOS 的环比变化下钻到搜索词的点击成交率和广告花费](docs/assets/readme/agentverse-kb-amazon.png)

</details>

## 跨境平台运营

从 **DataLab → 跨境平台运营 → 经营总览** 进入。瑞和科技经营 8 家模拟店铺，覆盖 7 个国家。11 款商品与内容营销模块共用商品编号和图片，从小件浴室地垫到需要海外仓配送的沙发都有。浏览经营数据无需配置模型。要生成报告、追问或执行方案，请在「模型」中选用支持工具调用的工作区模型。

![经营总览，四个商品预警、AI 经营简报、近七天销售趋势和平台贡献](docs/assets/readme/agentverse-ops-overview.png)

### 四个可以走完的运营任务

| 平台与市场 | 从哪条异常开始 | 要核对什么 | 确认后会模拟什么操作 |
| --- | --- | --- | --- |
| Amazon · 美国、日本 | 日本站奶油风客厅地毯的广告成本占比从 16.19% 升到 56.03% | 对比出价、搜索词、点击和归因成交，找出高花费低转化词 | 调整单次竞价并添加否定词 |
| TikTok Shop · 泰国、越南 | 泰国站浴室吸水地垫播放增长，点击成交率从 4.27% 降到 1.76% | 拆分达人、短视频和直播表现，生成泰语实测脚本 | 替换投放素材 |
| Temu · 德国、法国 | 德国站弧线玄关地垫促销后库存只够卖半天 | 对照日均销量、在途件数、仓库和履约时效 | 按确认的件数生成补货单 |
| Shopify · 美国、英国 | 英国站云朵布艺沙发的结账完成率降到 20% | 逐步核对浏览、加购、结账和付款，检查运费与配送提示 | 提前展示大件运费并设置弃购提醒 |

**以 Amazon 日本店为例**

1. 点击「今日关注」中的日本站预警。右侧助手带入店铺、地毯和近七天数据，确认问题后发送。切换到「AI 助手」可以查看数据工具调用、结果和模型回复。
2. 打开「复盘报告」。结论下方是建议行动和执行方案。将单次出价改为 59 日元，保留需要否定的搜索词，保存后核对新版本。指标、证据与数据来源保持原样。
3. 依次点击「确认当前版本」和「模拟执行」。工具从已确认的版本读取方案，回执列出执行前和回读后的设置。改版需要重新确认，旧版本会被拒绝，重复提交同一版本只产生一份回执。
4. 点击「模拟七天后复验」，查看逐日走势和下一步建议。复验可能显示改善、变化不明显或仍需优化。结果取决于演练规则，不能用来预测真实投放收益。
5. 从「复盘报告」列表或左侧数据对话文件夹重新打开任务，可以继续追问。点击「重新演练」可保留上一轮报告并开始新一轮。

| Amazon · 调价后回读与复验 | TikTok Shop · 诊断与泰语脚本 |
| --- | --- |
| ![Amazon 模拟调价到 59 日元，复验 ACOS](docs/assets/readme/agentverse-ops-amazon.png) | ![泰国店地垫视频表现与复盘建议](docs/assets/readme/agentverse-ops-tiktok.png) |
| **Temu · 补货后仍需跟进** | **Shopify · 结账漏斗与复验** |
| ![德国店补货 240 件后的库存变化](docs/assets/readme/agentverse-ops-temu.png) | ![英国店沙发运费展示调整和结账完成率](docs/assets/readme/agentverse-ops-shopify.png) |

### 数据和 AI 如何配合

- **筛选和提问**　支持近 7、14、30 或 90 天，可组合平台、国家、店铺、品类、商品、渠道和人群。例如选英国后问「近七天毛利最高的是哪个商品？」。自由提问只生成分析报告，需要模拟执行时从预警进入对应任务。
- **统一口径**　经营明细固定为 2026 年 9 月 15 日至 12 月 13 日，复验模拟随后七天。单店按当地货币显示，多店按固定演练汇率折算美元。销售趋势与前一个等长周期对比，90 天视图不补造前期数据。商品预警统一核对近七天全渠道数据，避免把渠道切片误作整店异常。
- **数据范围**　服务端按账号和工作区保存报告快照、对话、版本和回执。提问会把问题和相关模拟经营证据发给所选模型服务。演练不会连接真实广告账户、店铺、ERP 或物流系统。模型不可用或未完成工具调用时可重试。
- **代码入口**　[前端与图表](apps/web/src/app/data-tasks/agentverse/operations) · [模拟明细与指标](apps/api/src/platform-ops-data.ts) · [工具调用和报告版本](apps/api/src/platform-ops.ts) · [共享类型](packages/contracts/src/platform-ops.ts)。看板调用 `POST /api/v1/platform-ops/query`，会话通过 `GET /api/v1/sessions/:id/platform-ops-demo` 恢复，通过同一路径的 `POST` 提交操作。

## 小红书店铺复盘与模拟整改

**演练无需上传报表。** 在「DataLab → 新建数据任务」选择「小红书店铺复盘（演练）」，发出预填问题「帮我看看这家小红书店铺最近有什么问题」。演练需要配置支持工具调用的模型。

1. **查数据**　模型调用工具读取本地两周样例。支付订单从 200 单降至 160 单，降幅 20%，两周访客数均为 7,000。先核对支付转化，再查具体商品和同期变更。
2. **改报告**　从「主要产物」打开右侧报告。复盘结论下方紧接「建议行动」，可以修改诊断、整改说明和替换素材，原始指标和来源保留。
3. **确认版本**　保存并确认当前版本，再执行模拟整改。改版后需要重新确认，重复提交同一版本会返回已有结果。
4. **查回执**　点击「查看整改任务」进入「小红书运营 → 商品整改」，核对修改前后的素材、确认记录与复验指标。工具只更新本会话的模拟推广计划，不会操作真实店铺或消耗广告预算。

![DataLab 店铺复盘演示，修改报告、确认版本、执行模拟整改并查看回执](docs/assets/readme/datalab-shop-review.gif)

上方为早期 DataLab 桌面端录制的自动播放演示，省略部分模型等待时间。新版的入口和导航见下图。[下载带配乐的 MP4](https://raw.githubusercontent.com/XiHuanCheng/DataLab/main/docs/assets/readme/datalab-shop-review.mp4) · 配乐 [Break Away，Ahjay Stelino / Mixkit](https://mixkit.co/free-stock-music/corporate-music/)

### 小红书运营工作台

选择产品后，从顶部切换找爆款、拆解、改写生成、定稿与发布、回填与评级、诊断与决策。总览展示待办数量，产品档案和商品整改可以直接打开。演练工作区提供示例笔记和历史指标，切换回自己的工作区即可管理自己的数据。

![小红书运营工作台，产品选择、九个页面入口、笔记进度和运营流程](docs/assets/readme/agentverse-xhs.png)

已有千帆报表时，可在普通数据任务的**会话标题菜单**打开「店铺复盘」，导入包含两个完整周的 CSV 或 XLSX。要体验内置预警和下一周回放，可在同一菜单选择「运行模拟监控」。

## 技术栈

| 层级 | 技术与目录 | 职责 |
| --- | --- | --- |
| Windows 桌面 | [Tauri 2、Rust、WebView2](apps/desktop) | 创建桌面窗口，启动和管理本机 Web 与 API 服务 |
| 交互界面 | [Next.js 15、React 19、TypeScript、Tailwind CSS 4、Recharts](apps/web) | 模块导航、流式对话、图表、工作过程和文件预览 |
| 主后端 | [Node.js、TypeScript](apps/api) | 账号、工作区、模型配置、数据任务、小红书业务与工具接口 |
| Agent 运行时 | [Mastra、AG-UI、CopilotKit、MCP](packages/agent-runtime) | 编排模型与工具调用，通过事件流更新前端 |
| 数据访问 | [数据网关](packages/data-gateway)、DuckDB | 连接数据源，执行只读查询，处理行数限制、超时、字段脱敏和审计 |
| 状态与产物 | [SQLite、libSQL](packages/metadata)、[文件](packages/files)、[产物](packages/artifacts) | 保存会话、工作区配置、执行记录和输出文件 |
| 知识与扩展 | [知识库](packages/knowledge)、[技能](packages/skills)、[模型适配](packages/providers) | 检索业务文档，加载技能，接入模型服务 |
| 可选服务 | [FastAPI、Uvicorn、pandas、NumPy、SQLGlot](services/api-python) · [DataLink](services/datalink/README_zh.md) | 分别提供 Python 表格分析和业务语义关联 |
| 终端与测试 | [React、Ink](apps/tui)、Vitest、Node.js Test Runner、pytest | 终端数据任务与自动化测试 |

默认启动 Web 和 Node.js API。Python 服务与 DataLink 按需部署。通用对话和数据任务共用账号与模型配置，首页对话不会自动调用 DataLab 的数据工具。

```mermaid
flowchart LR
    UI["AgentVerse · Windows / Web"] --> Chat["新对话"]
    UI --> Data["DataLab 数据任务"]
    UI --> Demo["四个业务预览"]
    Demo --> Sample["前端示例数据"]
    Chat --> Runtime["Agent Runtime"]
    Data --> Runtime
    Runtime <--> Model["工作区模型"]
    Runtime --> Store["会话与产物"]
    Data --> Gateway["数据网关"]
    Gateway --> DB["数据库 · 数仓 · 文件"]
    Data --> Review["店铺复盘"]
    Data --> Ops["跨境平台运营"]
    Ops --> Evidence["90 天店铺与商品明细"]
    Ops --> Runtime
    Ops --> Confirm
    Confirm --> Replay["平台工具模拟执行、回读与七天复验"]
    Review --> Confirm["用户确认版本"]
    Confirm --> Plan["模拟推广计划与回执"]
```

## 快速开始

### 在本机运行 Web 和 API

需要 Git、npm 和 Node.js 22 或更新版本。桌面端构建使用 Windows x64 和 Node.js 24。

```bash
git clone https://github.com/XiHuanCheng/DataLab.git
cd DataLab
npm install
```

首次运行时，复制配置样例。已有本地配置的工作区请保留原文件和密钥。

**macOS / Linux**

```bash
cp -n .env.example .env
cp -n apps/web/.env.example apps/web/.env.local
```

**Windows PowerShell**

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
if (!(Test-Path apps/web/.env.local)) { Copy-Item apps/web/.env.example apps/web/.env.local }
```

编辑根目录的 `.env`。下面的命令每次生成一个随机值，分别运行两次，给两个密钥使用不同的值。

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

| 配置项 | 本机体验 |
| --- | --- |
| `AUTH_SESSION_SECRET` | 会话密钥，至少 32 个随机字符 |
| `SECRET_MASTER_KEY` | 用于保护已保存凭据。首次设置后妥善备份，升级时保留 |
| `AUTH_PUBLIC_BASE_URL` | 默认 `http://127.0.0.1:3000`，在浏览器使用相同地址访问 |
| `AUTH_EMAIL_DELIVERY` | 本机可用 `test`，注册验证信息见 API 控制台。公开部署请配置 SMTP |
| `LLM_PROVIDER`、`LLM_BASE_URL`、`LLM_MODEL`、`LLM_API_KEY` | 可配置服务端默认模型，也可登录后进入「DataLab → 模型」添加 |
| `API_PROXY_TARGET` | 位于 `apps/web/.env.local`，默认指向 `http://127.0.0.1:8787` |

```bash
npm run build
npm run build:web
npm run start
```

打开 [本机登录页](http://127.0.0.1:3000/login)，注册并完成验证。登录后进入 [AgentVerse 首页](http://127.0.0.1:3000/) 或 [DataLab](http://127.0.0.1:3000/data-tasks)。旧的 `/data-tasks` 链接仍然可用。

### Windows 桌面端

已有 DataLab 桌面版时，按原安装范围升级，保留本机工作区、凭据和登录状态。应用名称为 AgentVerse，当前用户版沿用原有安装路径。桌面包在本机使用 `48786` 和 `48787` 两个回环端口。

从源码启动时，先安装 Rust MSVC 工具链、Visual Studio C++ 生成工具和 WebView2。在仓库根目录运行 `npm run dev`，再打开一个终端执行下面的命令。

```powershell
Set-Location apps/desktop
npx --yes @tauri-apps/cli@2.13.0 dev
```

构建 MSI、升级旧版，以及选择性复用本机 WorkBuddy 模型配置的步骤见 [Windows 桌面端指南](apps/desktop/README.md)。服务端配置的默认模型可供该服务上的账号使用，部署前请核对注册范围和模型用量。

### Linux 部署

Ubuntu 或 Debian 可在仓库根目录运行 `./deploy.sh`。脚本安装依赖、生成配置、构建并启动服务。需要终端界面时可在另一终端运行 `./deploy.sh tui`。公网部署请先阅读[部署与认证指南](docs/zh/quick-start.md)。

### 数据与模型

- 数据任务通过数据网关执行只读分析。建议为数据库配置只读账号，并按团队需要限定可查询的表和字段。
- 本机运行时，选择外部模型仍会把相应的提示词、所选图片或任务所需的数据上下文发给模型服务。接入业务数据前，请核对服务地址与可发送的数据范围。
- 请勿提交 `.env`、API 密钥、本地模型配置、工作区数据库或真实客户资料。店铺演练中的推广写入仅发生在本机模拟计划中。

## 开发与测试

仓库使用 npm workspaces。常用命令在根目录执行。

| 命令 | 用途 |
| --- | --- |
| `npm run dev` | 启动前端与 API 开发服务 |
| `npm run build` | 编译 TypeScript 后端和共享包 |
| `npm run build:web` | 构建生产版网页 |
| `npm run test:web` | 运行前端测试 |
| `npx vitest run apps/api/src/agentverse-chat.test.mjs` | 检查通用对话与 DataLab 会话隔离 |
| `npx vitest run apps/api/src/platform-ops.test.ts apps/api/src/platform-ops-data.test.ts` | 核对指标、四平台工具、版本确认、重复执行、复验与账号隔离 |
| `node --test apps/desktop/window-controls.test.mjs` | 验证桌面窗口操作 |
| `npm run smoke:data-gateway` | 检查数据网关 |

## 项目文档

| 想了解的内容 | 参考资料 |
| --- | --- |
| 安装与使用 | [桌面端](apps/desktop/README.md) · [部署](docs/zh/quick-start.md) · [终端界面](docs/zh/guides/tui.md) |
| DataLab | [功能概览](docs/zh/overview.md) · [能力全览](docs/zh/capabilities.md) · [网页数据任务](docs/zh/guides/web-workbench.md) |
| 数据接入 | [数据源指南](docs/zh/guides/data-sources.md) · [支持的数据源](docs/zh/reference/supported-datasources.md) |
| 工程与集成 | [架构概览](docs/zh/architecture/overview.md) · [REST API](docs/zh/reference/rest-api.md) · [运行时与 AG-UI](docs/zh/reference/agent-runtime.md) · [安全说明](docs/zh/security.md) |
| 扩展服务 | [Python 服务](services/api-python/README.md) · [DataLink](services/datalink/README_zh.md) |

## 参与贡献与许可证

欢迎通过 [Issues](https://github.com/XiHuanCheng/DataLab/issues) 提交问题和建议。请附复现步骤、运行环境与脱敏截图。提交代码时同步更新相关测试与文档，详见[贡献指南](CONTRIBUTING.md)。

AgentVerse 在 DataLab 基础上演进，源自 [DataFoundry](https://github.com/datagallery-lab/datafoundry)。项目保留上游署名与提交历史，采用 [Apache License 2.0](LICENSE)。感谢 LINUX DO 社区和相关开源项目的贡献。
