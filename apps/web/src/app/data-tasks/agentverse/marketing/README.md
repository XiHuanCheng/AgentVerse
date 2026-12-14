# 瑞和科技 · 内容营销 Agent

通过 AgentVerse 的「内容营销 Agent」进入。支持 `/#marketing` 与 `/data-tasks#marketing`。工作台沿用宿主登录、侧栏和语言设置，营销模块只读本地媒体和浏览器状态，未配置模型、积分、店铺或外发请求。

## 演示路径

1. 在「运营总览」采纳奶油风客厅地毯的日本市场策略。点商品图可先改卖点、语言、售价和优惠。
2. 在「创作中心」生成场景图。任务进入待审核后点「审核入库」，接着从任务详情点「图生视频」。
3. 展开三个五秒分镜，修改提示词和字幕。生成视频并审核，点「查看素材」预览。播放器会叠加分镜字幕，下载的是无字幕 MP4 样片。
4. 在「商品上架」找到该商品并模拟上架。演示会生成一条七日点击率下降 32% 的预警。
5. 在「监控预警」采纳该商品的整改建议。重新制作、审核入库、模拟上架，原预警会转为已处理。

「生成任务」中预留了一条失败任务，可试用重试与重做。两者共用三次额度。浏览器按账号持久化任务、草稿、收藏、策略和预警状态，依据任务开始时间恢复进度。点击「瑞和科技 · 示例数据」旁的重置按钮并确认，可重跑首轮演示。

## 素材库

初始库包含 12 条视频样片、84 张图片、12 条营销文案和 3 个直播高光片段。视频提供种草内容、转化口播、爆款复刻和投放素材四个演示分类。图片含 12 张白底图、12 张场景图、12 张细节图和 48 张四语海报。「投放平台」包含小红书、TK、亚马逊、Shopify、Temu 和虾皮，每个平台预置 2 条视频、14 张图片和 2 条文案。平台名称支持中英文搜索，审核入库的作品归入创作时选定的平台。

在「图片素材」选择「营销海报」「地毯」，可见 8 张海报。再选泰语并搜索「奶油风」，可预览唯一匹配的泰语海报。「做同款」会带入对应的商品、语言、风格和提示词。各素材区独立显示收藏，切换分区会清空筛选条件。审核后的新内容会出现在相应分区最前面。

## 迁移边界与验证

- 从旧版 fuzhuang-workflow 的 MarketingPage、StyleReferencePanel、JimengStudio 和 JimengResultPreview 改造选品、风格、三段分镜、参考图和媒体预览。AssetsPage、JobsPage 中的筛选和任务交互合并进统一页面。
- `service.ts` 负责排队、查询进度、审核、模拟上架和预警关联。数据库、真实生成、转码和电商平台调用不在客户端执行。样片不会依据输入提示词重绘画面。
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
