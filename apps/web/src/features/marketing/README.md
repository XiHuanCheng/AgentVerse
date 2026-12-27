# 瑞和科技 · 内容营销 Agent

通过 AgentVerse 的「内容营销 Agent」进入。支持 `/#marketing` 与 `/data-tasks#marketing`。工作台沿用宿主登录、侧栏和语言设置，默认展示本地演示，使用浏览器状态和样片。右上角的「海报任务」单独连接工作区 API，不修改演示任务和模拟上架计划。

## 亚马逊选品与 Listing

从首页点「AI 选品」，首次直接看到标为「模拟竞品」的示例推荐，之后显示上次确认的结果。使用 [Chrome 采集扩展](../../../../../extensions/amazon-selection/README.md) 将美国站或日本站样本发送到本机选品页，也可点「导入采集文件」选择 JSON。预览勾选项后确认分析。点「新建分析」可切换示例站点或查看插件说明。原有分层仍可从「多平台选品」进入。

1. **核对依据。** 每站按 ASIN 去重，再根据用途、品牌、标题或型号和共享的评分数据推测同款变体。需求按款计算，保留各 ASIN 供复查。详情、好评、差评分开统计，缺失字段不使用演示数据补齐。浏览器保留最近一次确认分析的样本。请使用有权处理的数据。
2. **选择规格。** 使用本地中英日词典和规则，优先匹配用途，再考虑需求覆盖和可验证的差异化。优先推荐利润达标且尺寸、标价接近同类样本的规格。本机的 12 款、24 个规格为模拟商品，售价、成本、在售状态也为模拟值。没有同类款式时可返回空结果。
3. **核对比价。** 插件 1.1.0 会保留美元、日元原价。遇到异币报价，在预览中填写 1 美元对应的日元数。留空时，外币只参与非价格分析。先计算同款变体的中位价，再计算款式间的中位价，与自家折后价对照。利润使用自家模拟成本和售价。
4. **制作 Listing。** 选好规格和生成模式，点击「采纳并制作」才发起请求。高级使用火山方舟豆包 Seed 2.1 Lite，标准默认使用智谱 GLM-4.7-Flash，也可在「标准模型」中手动选择阿里云百炼千问 Qwen3.7-Plus。快速使用 DeepSeek V4.1 Flash。系统发送本品名称、分类、场景、卖点、规格和 SKU，以及最多 12 款相关竞品的标题与摘录。每款卖点、好评、差评各取最多 4 条，每条最多 240 个字符。成本、库存和链接字段不发送。模型生成站点语言的标题、五点、描述、图片和视频建议，并列出取舍与待核实项。格式或规则检查失败时由同一模型重写一次，无模板兜底。请人工核对事实后交给创作中心。方案保存在「商品上架 → 制作上架」，发布仍为模拟流程。

「核对引用的评价原文」展示本次选用的好评和差评摘录，按正负类别逐字匹配模型输入并回查 ASIN。摘录匹配只说明原文存在，运营仍需核对模型的解读是否恰当。引用和中文审核说明不会进入对客文案。

### 两种模型接入方式

- 工作区应用通过已登录的 `POST /api/v1/marketing/amazon-listing` 调用所选模型。进入「文件 → 模型设置 → 添加模型」，点击「使用智谱 GLM-4.7-Flash 预设」，核对 Base URL `https://open.bigmodel.cn/api/paas/v4` 和模型 ID `glm-4.7-flash`，填写智谱「模型标准 API」密钥，保存后测试连接。千问使用百炼北京接口。高级模式使用火山方舟北京接口 `https://ark.cn-beijing.volces.com/api/v3` 和模型 `doubao-seed-2-1-lite-260915`，需配置独立的火山方舟 API Key。快速模式继续使用单独配置的 DeepSeek Flash 和对应密钥。
- 本机独立预览仅监听回环地址。在仓库根目录安装依赖并完成工作区构建后，在启动终端通过 `ZHIPU_API_KEY` 或 `ZHIPUAI_API_KEY` 提供智谱密钥。可按需分别设置百炼北京的 `DASHSCOPE_API_KEY` 和 火山方舟北京的 `ARK_API_KEY`。快速模式沿用 `WORKBUDDY_MODEL_CONFIG` 指向的 DeepSeek Flash 配置文件或服务端 `LLM_*` 配置。执行 `node --import tsx scripts/amazon-selection-preview.mjs`，访问 `http://127.0.0.1:48338/`。

遇到限流、欠费或服务不可用时会提示失败，各档均不会自动切换模型。智谱 GLM-4.7-Flash 当前免费，千问、豆包与 DeepSeek 的生成和重试按各自 API 规则计费。豆包按量计费，试用额度以火山方舟账户为准。

### 选品回归验收

每次开发完成后用关键步骤截图记录验收结果，不录屏。将报告和截图保存在本地 `artifacts/`，实采数据与截图不提交到 Git。

- 先核对首次推荐与上次结果恢复，再用采集文件检查站点、去重数量、缺失评价提示和同类商品匹配。标清哪些是本次在线采集、历史样本回放或模拟数据。
- 将同一个 SKU 从「采纳并制作」跟到模拟上架，核对规格、文案语言、成交价和库存。再提高利润门槛，检查不达标商品无法进入制作。
- 报告写明版本、测试环境、预期和实际结果、未验证项。保留桌面与窄屏关键截图，发现问题时附修复前后对照。

## 服务端海报

1. 选择「海报任务」，也可从「创作中心 → 图片生成 → 在服务端制作海报」带入商品、平台、语言和文案。打开页面先读取工作区最近 50 条任务。服务停用时可点「返回本地演示」。
2. 检查样图和文案，点「提交海报」。服务端按请求键去重，Worker 使用商品样图与文案合成 JPEG。编辑对话、视频分镜和浏览器内的审核操作不随海报请求发送。
3. 刷新页面可恢复任务进度。排队或合成中可取消，合成失败后可重试。等待确认期间若连接中断，先核对任务再重发。相同的未确认请求在同一标签页复用原键。
4. 生成完成后可查看和下载海报。点击「审核通过」确认当前产物版本。仅更新审核记录，不向电商平台发布。

页面在浏览器标签页可用的会话存储中按账号记录当前模式和待确认请求。任务、产物和审核状态以服务端为准。

## 演示路径

1. 在「商品上架 → 选品分层」查看 12 款商品的 24 个规格。AI 根据模拟的周销量、增长率、毛利率和库存覆盖天数推荐 A 主推、B 测试、C 观察。可筛选、批量勾选、手动改层。确认后，按最终层级给出优惠和推广建议。
2. 在「上品策略」点详情调整平台、语言、价格、优惠和卖点。也可以从总览直接打开已完成选品的日本市场奶油风客厅地毯策略。
3. 「采纳并制作」默认先写文案。试试在「对话调整」里输入「文案改为 クリームのラグで、足もとにやさしさを。」。支持本地规则改稿、撤销和评价。任务审核后用文案做图，再从已入库的场景图进入「图生视频」。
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
