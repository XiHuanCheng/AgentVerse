# 瑞和科技 · 内容营销 Agent

通过 AgentVerse 的「内容营销 Agent」进入。支持 `/#marketing` 与 `/data-tasks#marketing`。工作台沿用宿主登录、侧栏和语言设置，默认展示本地演示，使用浏览器状态和样片。右上角的「海报任务」单独连接工作区 API，不修改演示任务和模拟上架计划。

## 亚马逊选品与 Listing

「商品上架 → 选品分层」和首页「AI 选品」共用同一页。前者直接查看上次分析，后者先播放可跳过的 6 秒选品动效。无历史数据时会标注「模拟竞品」。使用 [Chrome 采集扩展](../../../../../extensions/amazon-selection/README.md) 将美国站或日本站样本发送到本机选品页，也可点「导入采集文件」选择 JSON。核对勾选项并点「确认并分析」后播放动效，切换分组、打开竞品库、返回已有结果都不需要等待。进度展示本地匹配过程，不发起爬取或模型请求。

1. **核对依据。** 每站按 ASIN 去重，再根据用途、品牌、标题或型号和共享的评分数据推测同款变体。需求按款计算，保留各 ASIN 供复查。详情、好评、差评分开统计，缺失字段不使用演示数据补齐。浏览器保留最近一次确认分析的样本。请使用有权处理的数据。
2. **选择规格和层级。** 使用本地中英日词典和规则，先匹配用途，再考虑需求覆盖和可验证的差异化。优先推荐利润达标且尺寸、标价接近同类样本的规格。亚马逊测试商品库共 21 款、42 个规格，含 9 款浴垫扩展款。售价、成本、库存和在售状态均为模拟值。默认示例为 7 款潜力新品、3 款在售优化。实际数量取决于样本和门槛，没有同类款式时可返回空结果。
   两组均支持按款筛选和调整 A 主推、B 测试、C 观察。有两款以上同类证据时，65 分及以上命中两项需求可主推，只命中一项可测试。60–64 分且命中两项可测试，其余先观察。层级表示推广优先级，不改动评分、利润或上架资格。切换分组会保留所选规格与层级。重新确认一批分析会清空本次选择，历史策略保留。
3. **核对比价。** 插件 1.2.0 会保留美元、日元原价。遇到异币报价，在预览中填写 1 美元对应的日元数。留空时，外币只参与非价格分析。先计算同款变体的中位价，再计算款式间的中位价，与自家折后价对照。利润使用自家模拟成本和售价。
4. **确认上品策略。** 点「采纳到上品策略」，核对层级、规格、平台、售价和优惠，可修改核心卖点。点「确认并制作」进入第三步。本机保存采纳时的竞品摘录，换批后仍能继续原方案。返回同一批分析可直接查看已采纳的策略或继续制作。
5. **制作 Listing。** 进入「制作上架」后选择生成模式，点击「生成 Listing」才发起请求。高级使用火山方舟豆包 Seed 2.1 Lite，标准默认使用智谱 GLM-4.7-Flash，也可在「标准模型」中手动选择阿里云百炼千问 Qwen3.7-Plus。快速使用 DeepSeek V4.1 Flash。系统发送本品名称、分类、场景、确认后的卖点、规格和 SKU，以及最多 12 款相关竞品的标题与摘录。每款卖点、好评、差评各取最多 4 条，每条最多 240 个字符。成本、库存和链接字段不发送。模型生成站点语言的标题、五点、描述、图片和视频建议，并列出取舍与待核实项。格式或规则检查失败时由同一模型重写一次，无模板兜底。请人工核对事实后交给创作中心。方案保存在「商品上架 → 制作上架」，发布仍为模拟流程。

「核对引用的评价原文」展示本次选用的好评和差评摘录，按正负类别逐字匹配模型输入并回查 ASIN。摘录匹配只说明原文存在，运营仍需核对模型的解读是否恰当。引用和中文审核说明不会进入对客文案。

### PostgreSQL 竞品库

- 在同一台电脑的 Chrome 中打开本机选品页，扩展 1.2.0 可将两站采集篮的全部商品存入库中，也可主动开启本次工作台的自动保存。只存库时不会替换当前分析。扩展发送到选品页的选中商品、手动导入 JSON 的有效商品都在进入预览时自动保存，之后取消勾选或取消分析不会删掉库中商品。未发送、未导出且未开启自动保存的浏览器会话数据仍可能丢失。
- 点「竞品库」可按美国站、日本站、标题或 ASIN 查找历史批次。点「使用此批次」可重新勾选、调整汇率和利润门槛，然后「确认并分析」。浏览器仍只缓存最近一次确认的分析，历史批次来自数据库。老版本保留在本机的真实批次可点「保存本机批次」补存，模拟样例不入库。数据库故障时可继续分析，保留原文件并点「重试保存」。
- 后端优先使用 `AV_AMAZON_POSTGRES_URL`，未设置时复用项目的 `AV_POSTGRES_URL`。桌面版使用 SQLite 时可只给 API 设置前者，无须迁移其他数据。两者都未设置时接口返回 503。连接串只放服务器环境。首次访问在 PostgreSQL 中初始化 `<AV_PG_SCHEMA>_amz.amazon_collections`，默认是 `av_core_amz.amazon_collections`。数据库角色需有相应建表权限。备份时包含该 schema。
- 同一用户、工作区内按站点保存不可变的批次。保留采集日期、原始币种与价格、标题、ASIN、商品链接、星级、评价数、卖点和好差评摘录。仅保存规范化的公开字段，不保存 HTML、跟踪参数、折算价格或插件授权信息。内容相同且采集时间相同的批次不重复入库，商品顺序变化也能识别。新采集或补充详情保留新版本，旧版本可复查。每次最多 100 条、2 MiB。没有自动过期或自动重新采集，复用时请核对日期。
- 本机预览脚本与正式 API 共用存取逻辑。启动前为终端设置相同的 PostgreSQL 连接。预览使用独立的 `amazon-model-preview / local-preview` 身份，仅供本机演示，不会向正式账号公开数据。测试时给 `TEST_AMAZON_POSTGRES_URL` 指定测试数据库，执行 `npx vitest run apps/api/src/amazon-collections.test.ts`，会创建并清理随机测试 schema。

### 两种模型接入方式

- 工作区应用通过已登录的 `POST /api/v1/marketing/amazon-listing` 调用所选模型。进入「文件 → 模型设置 → 添加模型」，点击「使用智谱 GLM-4.7-Flash 预设」，核对 Base URL `https://open.bigmodel.cn/api/paas/v4` 和模型 ID `glm-4.7-flash`，填写智谱「模型标准 API」密钥，保存后测试连接。千问使用百炼北京接口。高级模式使用火山方舟北京接口 `https://ark.cn-beijing.volces.com/api/v3` 和模型 `doubao-seed-2-1-lite-260915`，需配置独立的火山方舟 API Key。快速模式继续使用单独配置的 DeepSeek Flash 和对应密钥。
- 本机独立预览仅监听回环地址。在仓库根目录安装依赖并完成工作区构建后，在启动终端通过 `ZHIPU_API_KEY` 或 `ZHIPUAI_API_KEY` 提供智谱密钥。可按需分别设置百炼北京的 `DASHSCOPE_API_KEY` 和 火山方舟北京的 `ARK_API_KEY`。快速模式沿用 `WORKBUDDY_MODEL_CONFIG` 指向的 DeepSeek Flash 配置文件或服务端 `LLM_*` 配置。执行 `node --import tsx scripts/amazon-selection-preview.mjs`，访问 `http://127.0.0.1:48338/`。

遇到限流、欠费或服务不可用时会提示失败，各档均不会自动切换模型。智谱 GLM-4.7-Flash 当前免费，千问、豆包与 DeepSeek 的生成和重试按各自 API 规则计费。豆包按量计费，试用额度以火山方舟账户为准。

### 选品回归验收

每次开发完成后用关键步骤截图记录验收结果，不录屏。将报告和截图保存在本地 `artifacts/`，实采数据与截图不提交到 Git。

- 先核对首次推荐与上次结果恢复，再用采集文件检查站点、去重数量、缺失评价提示和同类商品匹配。标清哪些是本次在线采集、历史样本回放或模拟数据。
- 将同一个 SKU 从「采纳到上品策略」跟到模拟上架，核对层级、规格、文案语言、成交价和库存。再提高利润门槛，检查不达标商品无法进入制作。
- 报告写明版本、测试环境、预期和实际结果、未验证项。保留桌面与窄屏关键截图，发现问题时附修复前后对照。

## 服务端海报

1. 选择「海报任务」，也可从「创作中心 → 图片生成 → 在服务端制作海报」带入商品、平台、语言和文案。打开页面先读取工作区最近 50 条任务。服务停用时可点「返回本地演示」。
2. 检查样图和文案，点「提交海报」。服务端按请求键去重，Worker 使用商品样图与文案合成 JPEG。编辑对话、视频分镜和浏览器内的审核操作不随海报请求发送。
3. 刷新页面可恢复任务进度。排队或合成中可取消，合成失败后可重试。等待确认期间若连接中断，先核对任务再重发。相同的未确认请求在同一标签页复用原键。
4. 生成完成后可查看和下载海报。点击「审核通过」确认当前产物版本。仅更新审核记录，不向电商平台发布。

页面在浏览器标签页可用的会话存储中按账号记录当前模式和待确认请求。任务、产物和审核状态以服务端为准。

## 演示路径

1. 从首页点「AI 选品」，切换「潜力新品」「在售优化」，按 A、B、C 筛选。核对商品名旁的层级和推荐规格，展开「查看评分与依据」，点「采纳到上品策略」。
2. 核对「上品策略」中的价格和卖点，确认后在「制作上架」生成并编辑 Listing，交给创作中心。原有多平台历史策略仍可在第二步打开。
3. 创作中心支持本地规则改稿、撤销和评价。任务审核后用文案做图，再从已入库的场景图进入「图生视频」。新增浴垫款有独立场景图和白底图，视频沿用浴垫品类样片。
4. 可选六个平台的本地爆款样片参考节奏，也可只用商品信息。生成 5 或 6 个共 15 秒的分镜，编辑、排序并逐镜通过。调整已审镜头后需复审，变更创作条件后需重新生成。旧三镜草稿可扩展并保留已编辑内容。
5. 视频任务完成后可预览并评价。播放器叠加分镜字幕，下载的是无字幕 MP4 样片。文案、图、视频任务和分镜都可独立点赞或点踩。
6. 审核入库图片或视频后，在「商品上架 → 制作上架」模拟发布。日本站奶油风客厅地毯会触发七日点击率下降 32% 的示例预警。采纳整改建议后，重新制作、审核、模拟上架即可关闭预警。

「生成任务」首列按图片、视频和文案标识类型，可按类型、状态和关键词筛选。点击缩略图预览，在列表或详情内点「满意」或「不满意」。通过「重新生成」可按原参数提交，也可返回创作中心调整。已入库任务会生成新任务并保留原素材与评价，待审核任务会更新版本并重新审核。未通过分镜审核的视频需先进入创作中心审核。

「生成任务」预留一条失败任务，可试用重试与重做。单个待审或失败任务最多重做或重试三次。浏览器按账号保存选品结果、策略、任务、草稿、收藏、评价和预警，依据任务开始时间恢复进度。点击运营总览底部的「重置工作台」并确认可重跑演示。

## 素材库

初始库包含 12 条视频样片、84 张图片、12 条营销文案和 3 个直播高光片段。视频提供种草内容、转化口播、爆款复刻和投放素材四个演示分类。图片含 12 张白底图、12 张场景图、12 张细节图和 48 张四语海报。「投放平台」包含小红书、TK、亚马逊、Shopify、Temu 和虾皮，每个平台预置 2 条视频、14 张图片和 2 条文案。平台名称支持中英文搜索，审核入库的作品归入创作时选定的平台。

在「图片素材」选择「营销海报」「地毯」，可见 8 张海报。再选泰语并搜索「奶油风」，可预览唯一匹配的泰语海报。「做同款」会带入对应的商品、语言、风格和提示词。各素材区独立显示收藏，切换分区会清空筛选条件。审核后的新内容会出现在相应分区最前面。

## 迁移边界与验证

- 从旧版 fuzhuang-workflow 的 MarketingPage、StyleReferencePanel、JimengStudio 和 JimengResultPreview 改造选品、风格、分镜、参考图和媒体预览。AssetsPage、JobsPage 中的筛选和任务交互合并进统一页面。
- `service.ts` 管理本地演示。`poster-jobs.ts` 和 `use-poster-jobs.ts` 管理工作区海报请求、恢复和轮询。`PosterWorkspace.test.tsx` 验证请求重试、取消竞争和审核回执。
- 运行 `npm run test:web`、`npm run typecheck` 和 `npm run build:web`。完整路径测试还覆盖切出营销模块、恢复进度与语言切换。

## 演示媒体

`apps/web/public/marketing` 包含 12 件商品的 84 张 WebP 和 12 条 432 × 768、15 秒的无声 MP4。场景和白底照片使用内置 imagegen 生成，白底图分别以上一轮的同组场景为参考。每组按左上、右上、左下、右下拆分。细节图和四语海报由 `node scripts/marketing-samples.mjs` 从本地商品图及文案排版。视频用 FFmpeg 将场景、局部和白底三个镜头按 5 秒一段剪辑。

### 场景图提示词

每组分别在下列通用提示词后追加对应商品描述。

> A photorealistic home furnishings photography contact sheet, square, EXACTLY 2 columns x 2 rows of 4 separate full-bleed photographs in a strict grid with edges meeting exactly at 50%, no gutters, no borders, no text or watermark or people. Each quadrant a distinct magazine-quality natural interior product photograph. Captivating, real lived-in textures, directional sunlit windows creating long soft shadows, refined Japandi design, warm oak, light limestone, bright daylight, clean and calm earthy palette with hints of green. Product must fill center of its own photo, centered for both horizontal and vertical crops. Tactile with rich contrast. The four photographs in reading order from top-left, top-right, bottom-left, bottom-right:

**第 1 组**

> 1. Cream rectangular luxurious fluffy living room rug with subtle raised irregular linear pattern, against a low oatmeal sofa and a sunlit wood floor. 2. Muted sage-green ribbed rectangular absorbent bath mat, at a white freestanding bathtub, pale travertine bathroom. 3. A single minimal round natural oak pedestal side table with carved fluted wood on cylinder base, ceramic cup and magazine, by an ivory curtain in a small living room. 4. Caramel coir doormat with black arched rainbow line motif and no text in an elegant pale wood entryway.

**第 2 组**

> 1. Curved ivory boucle three-seat sofa with two sand linen cushions, midcentury apartment. 2. Square rust velvet cushion with fine cord texture on cream sofa with linen throw. 3. Floating style warm walnut bedside table with one drawer on slender legs beside linen bed, small reading light. 4. Olive green narrow checkered anti-fatigue kitchen runner mat on a tiled floor by warm cream cabinetry.

**第 3 组**

> 1. Boucle accent chair in moss green with rounded arms on a sunlit floor next to tall dry grasses. 2. A large circular braided natural jute rug beneath a wooden low table on a sunlit living room floor. 3. A ribbed pale clay ceramic vase with two sculptural leafy branches on a kitchen island. 4. A soft beige chunky knit blanket with draped fringed ends on a pale linen bed.

### 白底图提示词

每组分别在下列通用提示词后追加对应商品描述。

> Transform the provided home decor 2x2 contact sheet into a matching 2x2 clean product catalog sheet on seamless pure white, keeping the same FOUR specific products in the same positions, scale to comfortably fill each quadrant with white space surrounding. Only one isolated object per quadrant with subtle grounding shadow. No props, no backgrounds, no labels or text, no margins between cells. Preserve all textures, colors, and forms, show the full product with nothing cropped. Same exact square grid. In reading order, isolate ONLY

**第 1 组**

> the cream living room rug alone in three quarter angled view, the sage ribbed bath mat, the oak fluted base round table without props, and the caramel doormat with the black arch.

**第 2 组**

> the boucle sofa, the rust cushion by itself, the walnut nightstand with empty top, and the green checkered kitchen runner.

**第 3 组**

> the olive green chair, the round braided jute rug without furniture, the fluted ceramic vase without leaves or stems, and the textured knit blanket neatly folded.
