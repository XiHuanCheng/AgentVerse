import type { XhsProductDto, XhsRunDto, XhsSampleDto, XhsWorkbenchDto } from "../../../lib/config-api";

type DemoNote = [
  author: string,
  title: string,
  type: string,
  age: number,
  followers: number,
  likes: number,
  collections: number,
  comments: number,
  cover: string,
  detail: string,
  intent: string,
];

type DemoResult = [
  exposure: number,
  views: number,
  likes: number,
  collections: number,
  comments: number,
  leads: number,
  decision: XhsRunDto["decision"],
  explanation: string,
];

type DemoProduct = {
  profile: XhsProductDto;
  notes: DemoNote[];
  results: DemoResult[];
};

// All names, notes and measurements are synthetic. No platform data or live links are included.
const demoProducts: DemoProduct[] = [
  {
    profile: {
      id: "demo-commuter-bottle",
      name: "云行通勤杯（演示）",
      category: "便携水杯",
      audience: "每天坐地铁或公交通勤，单手操作且会把水杯放进电脑包的上班族",
      price: "¥79–99",
      sellingPoints: "500 mL 随身容量｜杯盖单手开合｜可拆洗密封圈",
      scenes: "早高峰过闸、电脑包侧袋、下午办公桌补水",
      evidence: "用同一只通勤包记录取放动作，展示杯盖和密封圈拆装。不作绝对防漏承诺。",
    },
    notes: [
      ["阿南的早八样本", "早高峰手上还拎着早餐，我就这样开杯盖", "短视频实测", 21, 3860, 3285, 1670, 146, "另一只手拎早餐也能开？", "视频先交代过闸后的使用场景，再用同机位演示开合和回锁。结尾把适用的杯盖结构单独拍近景。", "评论常问左手操作是否顺手，是否有防误开的锁扣。"],
      ["小榛的桌面样本", "装了十分钟水，通勤包侧袋实测了这三个杯子", "图文对比", 18, 2190, 2487, 1384, 97, "侧袋放得下，还好拿吗", "封面并列三种杯身宽度，正文按耳机、雨伞和杯子同侧放时的取放体验逐张对照。", "有读者询问 500 mL 杯身直径和窄侧袋适配。"],
      ["慢慢搭个窝样本", "一周没拆杯盖，清洗才发现这块最容易漏掉", "清洁教程", 16, 6230, 1324, 978, 112, "清洗杯盖先找这条缝", "笔记用拆前、拆后照片标明卡扣位置，并记录冲洗后晾干和装回的顺序。", "评论询问密封圈是否能单买和具体拆洗步骤。"],
      ["便利店咖啡档样本", "带冰水坐地铁，白衬衣上那块水到底哪来的", "场景观察", 14, 1180, 734, 306, 59, "是冷凝水还是漏在包里？", "先区分杯盖渗水和杯壁凝露，再用纸巾同位置对照，说明只测了半小时。", "几位读者想知道冷饮、热水以及室外环境分别表现如何。"],
      ["迟到一分钟样本", "背电脑下雨天换小包，通勤水杯得这样选", "图文清单", 13, 4710, 1569, 1043, 82, "小包空间先留雨伞", "图文列出雨伞和电脑同包时容易冲突的尺寸，将杯子摆到包侧袋实拍并注明口径。", "读者要求提供包口和杯身尺寸，避免只凭容量判断。"],
      ["桃汽记事簿样本", "办公室有直饮机，我终于从大水壶换回小杯", "使用日记", 10, 912, 398, 244, 36, "一天补几次水才合适", "正文记录上午、午休、下午三次补水，说明小杯对有直饮机的人更方便。", "评论有两条问具体容量，居多是分享补水习惯。"],
      ["巷口豆浆样本", "通勤杯不是越轻越好，拿在手里先看这一处", "图文对比", 8, 3970, 2586, 1587, 164, "手小要先看这里", "在相同容量下用手指围住三种杯身，展示手小用户哪一款更好握，再加防滑材质近景。", "评论集中在把手可否折叠以及小手握持直径。"],
      ["灰兔午休样本", "茶包跟水杯一起带上班，喝完再洗麻烦吗", "清洁教程", 7, 2470, 1467, 1070, 103, "茶包不想泡一整天", "用三个时点对比泡茶、放置和清洗，给出通勤场景里实际有用的杯口尺寸。", "留言问杯口能否伸手清洗，另有人问可否加滤网。"],
      ["蜂蜜麦片日记样本", "我把保温杯放进包前多做了一个动作", "短视频实测", 5, 1810, 902, 410, 75, "倒置之前先确认这里", "视频用手指检查锁扣是否合到位，随后在洗手池上方缓慢转动杯子。", "有读者追问哪一类盖型能确认是否锁到位。"],
      ["米粒前台样本", "午休办公室喝冰水，不想弄湿文件的办法", "图文清单", 3, 768, 603, 278, 27, "文件旁边的水杯怎么摆", "图文从办公桌摆位切入，展示杯垫、带盖杯和小杯三种取舍。", "暂未观察到明确询价，部分读者收藏桌面布局。"],
      ["野柚便利站样本", "长时间背小挎包，我怎么买第一只通勤杯", "使用日记", 2, 2980, 2042, 1218, 142, "先量这里再挑尺寸", "分开测包的最窄处和拉链口，提供把雨伞移到侧边后增加的可用空间。", "近期评论询问侧袋适配和杯子的重量。"],
      ["鹿鸣陈列样本", "冬天买杯子看这张色卡就够了", "造型展示", 11, 27400, 305, 94, 22, "办公室低饱和杯子", "整篇展示配色和静物摆拍，缺少真实取放与清洗信息。", ""],
    ],
    results: [
      [61_840, 8_324, 647, 783, 112, 24, "amplify", "点击率 13.5%，收藏高于点赞。保留真实开盖特写，再做公交版。"],
      [27_630, 2_481, 171, 238, 39, 6, "reuse", "收藏率接近 10%，尺寸对照有价值。下一轮沿用三款并排结构。"],
      [18_440, 904, 51, 71, 16, 2, "iterate", "点击率 4.9%，正文有收藏价值。先换封面，保留拆洗步骤。"],
      [9_630, 627, 23, 16, 12, 0, "stop", "到第七天仍无询单，单纯凝露话题先暂停。"],
      [35_700, 3_907, 265, 403, 61, 11, "pending", "收藏表现好，仍需核对是不是小包尺寸话题带来的有效询单。"],
    ],
  },
  {
    profile: {
      id: "datalab-xhs-demo-lunch-bag",
      name: "午间织物便当袋（演示）",
      category: "午餐保温包",
      audience: "自己带饭的上班族，常带一大一小两个饭盒并需要快速清理",
      price: "¥49–69",
      sellingPoints: "双盒竖放｜可擦拭内里｜宽开口便于取餐",
      scenes: "通勤早餐和午饭同装、办公室微波炉、牛奶洒在包里",
      evidence: "不同饭盒型号的装载记录、纸巾擦拭内里前后的对比照片。",
    },
    notes: [
      ["小葵吃午饭样本", "带饭上班第一周，两个饭盒终于不挤成一团", "图文对比", 24, 2750, 2101, 1625, 131, "两个盒错开摆，盖就合上了", "分别展示 1 L 和 450 mL 的饭盒，附量尺，最后补一张提手受力的实拍图。", "有读者留言问双层长方饭盒能否同放。"],
      ["一人份食刻样本", "办公室午饭要等微波炉，便当袋里先放哪两个盒", "短视频实测", 20, 7300, 1567, 1022, 116, "排队打饭先把这盒拿出来", "镜头跟随午休取餐流程，展示两层叠放时先拿那一盒更方便。", "读者问开口能不能让长饭盒平放拿出来。"],
      ["冰牛奶站样本", "酸奶在便当袋里洒一次，我才知道内里好擦多重要", "清洁教程", 16, 1160, 1379, 1152, 94, "酸奶洒了怎么清理", "记录洒出后立即处理和放置十分钟再处理的差异，给出晾干步骤。", "留言希望看到车线会不会卡渣，以及内里能不能拆洗。"],
      ["多两口碗样本", "带一汤一饭坐半小时公交，容器先怎么摆", "使用日记", 13, 4250, 659, 473, 91, "汤盒在外侧还是中间", "先让汤盒装到刻度，公交出门与抵达时各查看一次，再补拍餐袋内部。", "出现对内里深度和瓶子能否竖放的询问。"],
      ["慢锅饭团样本", "自己带饭成本够低，便当包到底买多大才不浪费", "图文清单", 11, 3810, 1904, 1731, 154, "饭盒体积和预算一次对照", "先按米饭、菜品、点心的实际尺寸分类，再给出两种携带方案。", "评论集中在一人份带饭是否值得上大尺寸。"],
      ["蓝勺便当样本", "公司冰箱没地方，大中午的饭盒我放哪里", "场景观察", 10, 1910, 571, 290, 48, "带饭前先搞懂公司条件", "记下取餐时间和办公室空调情况，说明同一收纳做法不适合所有环境。", "有读者问袋子内壁有无分隔，更多在讨论办公条件。"],
      ["午餐零钱包样本", "有小朋友的家庭，周末出门怎么顺手带点心", "图文清单", 8, 2340, 1667, 1217, 106, "两只点心盒，外加牛奶", "用家庭周末出门的顺序依次装入主食、点心盒和牛奶，记录长度限制。", "读者追问横着放牛奶会不会挤压餐盒。"],
      ["鸡蛋卷读秒样本", "粘手的汤汁，便当袋擦完后还要做哪一步", "清洁教程", 7, 1480, 1263, 900, 72, "擦完请打开晾一下", "外侧、边角和拉链三处逐一擦干，展示放到通风处的实际展开角度。", "留言问缝边和拉链清洁用什么工具。"],
      ["纸袋小食样本", "想把丽春杯和饭盒装一个袋，先量一下这两处", "图文对比", 6, 3240, 860, 472, 55, "一个袋子装两样，尺寸怎么算", "比较杯子的高度和饭盒摆向，用卷尺画出实际空间。", "几条评论直接给出饭盒尺寸，想核对是否能放下。"],
      ["麦田下班记样本", "骑自行车带饭，篮里别把便当袋这样横着放", "短视频实测", 4, 707, 387, 269, 37, "车篮两侧会晃", "对比骑车启停时的两种放置方向，强调固定方式随车篮大小变化。", "读者主要问提手是否能固定到车篮。"],
      ["圆角生活档样本", "下雨天从地铁站出去，我靠这件事护住早餐", "场景体验", 2, 3920, 1785, 1102, 94, "饭和早餐放哪边", "按雨伞、门禁、餐包的实际顺序拍取用动作，图文记录背包分隔方式。", "讨论是否有适合小餐盒的分隔或小袋。"],
      ["浅色餐队样本", "今年网红便当袋的热门配色合集", "造型展示", 23, 39800, 343, 134, 19, "十种便当袋放一起", "转述配色、没有食品容器尺寸或日常携带照片。", ""],
    ],
    results: [
      [48_720, 6_157, 405, 638, 67, 19, "amplify", "饭盒尺寸图被反复收藏，适合做两只长方盒的延伸篇。"],
      [25_490, 2_423, 187, 229, 42, 5, "reuse", "点击和互动均在中档，保留开口取盒动作，尝试更直接的封面文字。"],
      [39_600, 4_477, 274, 611, 89, 12, "pending", "收藏很高，等待确认询单集中在内里可擦还是容量。"],
      [7_420, 516, 36, 47, 14, 0, "stop", "选题讨论偏食品携带，未引导到餐袋尺寸，暂不复制。"],
      [18_700, 876, 36, 133, 27, 3, "iterate", "点击率 4.7%，正文尺寸表有人收藏，先改封面承诺。"],
    ],
  },
  {
    profile: {
      id: "datalab-xhs-demo-cable-pouch",
      name: "灰栖数码收纳包（演示）",
      category: "数码配件收纳",
      audience: "在公司、咖啡店和共享办公桌之间移动，携带充电器、耳机和几根线的人",
      price: "¥59–89",
      sellingPoints: "弹力线槽｜配件拉链袋｜扁平包型",
      scenes: "共享工位、短途出差、三类线材混装、换包清点",
      evidence: "用不同尺寸的充电头、数据线和耳机实拍，记录装满时的厚度以及扣合情况。",
    },
    notes: [
      ["灰桌充电记录样本", "共享工位要挪桌，我的三根线总算不会忘了", "图文清单", 23, 3120, 3020, 2804, 212, "三根线从桌面到包里", "按常用、备用、借给同事三种需求分组，用同角度记录收包前后的工位。", "评论直接询问 65W 电源和两米线能否同装。"],
      ["一站到家样本", "周五短差只背电脑包，大充电头放哪里不硌", "短视频实测", 19, 1890, 1734, 1458, 124, "充电头靠哪边不硌", "分别在侧袋和扁袋装入同一个充电头，记录包背面是否凸起。", "留言问出差带两个充电头时要换多大尺寸。"],
      ["手边小卷线样本", "数据线每次拿出来都是一团，我试了这三种卷法", "图文教程", 17, 4180, 3308, 2931, 178, "三种卷法，一眼看懂", "对比松卷、线扣和自带束带，记录拿取速度以及放入袋子的尺寸。", "读者问链接和是否适合编织粗线，还有人分享自己的束线法。"],
      ["下午四点的桌样本", "同一只数码收纳袋，被我用成了桌面抽屉", "使用日记", 14, 2220, 617, 385, 39, "共享工位的随身小抽屉", "展示耳塞、转换头和 U 盘平时怎么随手塞，最后清点到底带了哪些。", "评论多问尺寸和能否把硬盘放进去。"],
      ["栗子下雨样本", "车站安检拿充电宝，怎样不用整包把线倒出来", "场景体验", 12, 5310, 1076, 869, 143, "安检前这一样放边上", "先用旧收纳混装重现取物，再拆成快速取用区和备用区。", "有读者问大充电宝能否放拉链口。"],
      ["海盐慢拍样本", "长期带小三脚架，书包里留给线材多少位置", "图文对比", 9, 1410, 752, 483, 55, "摄影配件别塞满包", "展示仅带数据线和增加小三脚架时的重量与占用，标注每样东西的长度。", "少量咨询槽能不能放粗线材。"],
      ["檐下写字样本", "桌面突然断电，充电包里找转换头我用了多久", "短视频实测", 8, 1108, 1552, 954, 110, "转换头要放在第几个格", "限时记录混装、标签和固定槽三种找物过程，展示哪一种更易复原。", "短视频评论问配件收纳槽一共有几个。"],
      ["柠茶剪辑台样本", "两个耳机一起装，耳机盒不互相碰的办法", "图文教程", 7, 2370, 1678, 1152, 88, "防磕碰先分左右", "对比两个耳机盒装在同一格和分别放置的真实体积，标出每格剩余空间。", "留言希望核对不同形状耳机盒的兼容。"],
      ["千层活动行样本", "转接头总丢，电脑包里怎么给它固定一个家", "图文清单", 5, 1870, 961, 810, 96, "一个格只放一种东西", "先把经常用的配件按频率分类，再讨论拉链小格与弹力格的位置。", "两位读者给出转接头尺寸，想判断是否能装入。"],
      ["旧文具盒计划样本", "出差的线材收拾了三次，每次忘了同一件东西", "使用日记", 4, 866, 504, 240, 27, "先拍一张出门清单", "展示忘带配件记录、收纳格位置和出门拍照时间，说明怎么快速对照。", "留言暂以分享自己的清点方法为主。"],
      ["紫苏开工样本", "视频会议边充边用，两米线怎么卷到包里", "短视频实测", 2, 3420, 2410, 1612, 151, "两米线，留端口别折弯", "从长线卷起来的直径切入，同一只收纳包分别放细线和粗编织线。", "评论问较粗的两米编织线和便携头能否同装。"],
      ["保留旧数码样本", "充电配件颜值排行，光看白色哪个好看", "造型展示", 31, 48700, 521, 150, 24, "桌面白色数码一整套", "只有外观与颜色，产品品类不一致，缺少可复用收纳场景。", ""],
    ],
    results: [
      [74_300, 10_181, 717, 1097, 174, 39, "amplify", "高点击和高收藏同时出现。保留出门清点结构，扩展两米线版本。"],
      [28_780, 2_690, 193, 316, 66, 12, "reuse", "硬件尺寸提问集中，有持续搜索需求。封面补上 65W 充电头实测。"],
      [53_500, 5_724, 433, 804, 83, 18, "pending", "先判断收藏来自卷线教程还是收纳包本身，再决定是否连续发布。"],
      [11_300, 824, 62, 52, 35, 1, "iterate", "当前覆盖人群太泛，把封面聚焦共享工位换桌动作。"],
      [21_480, 999, 40, 81, 31, 2, "stop", "话题点击偏低且七日询单少，先回到出差尺寸对比。"],
    ],
  },
];

const BUSINESS_DATE = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const DEMO_METRIC_SOURCE = "https://example.invalid/datalab/xhs/";

export function isDemoXhsMetricSource(source: XhsRunDto["metricSource"]): boolean {
  return source?.kind === "historical-replay" && source.url.startsWith(DEMO_METRIC_SOURCE);
}

function dateBefore(date: string, days: number): string {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - days);
  return day.toISOString().slice(0, 10);
}

function referenceSample(product: DemoProduct, note: DemoNote, index: number, today: string): XhsSampleDto {
  const [author, title, contentType, age, followers, likes, collections, comments, coverText, sourceText, intentSignal] = note;
  const status = index < 9 ? "selected" : index < 11 ? "candidate" : "discarded";
  return {
    id: `${product.profile.id}-sample-${index + 1}`,
    productId: product.profile.id,
    title,
    url: "",
    author,
    publishedOn: dateBefore(today, age),
    notes: "合成笔记样本。用于演示筛选和拆解流程，未关联平台账户。",
    status,
    rejectionReason: status === "discarded" ? "内容与目标使用场景关联弱，暂无足够意向信号。" : "",
    followers,
    likes,
    collections,
    comments,
    intentSignal,
    contentType,
    coverText,
    sourceText,
  };
}

function makeRun(product: DemoProduct, sample: XhsSampleDto, index: number, today: string): XhsRunDto {
  const outcome = product.results[index];
  const drafted = index < 7;
  const checksComplete = index < 6;
  const capturedOn = dateBefore(today, Math.max(0, 8 - index * 2));
  const [exposure, views, likes, collections, comments, leads, decision, decisionNotes] =
    outcome ?? [0, 0, 0, 0, 0, 0, "pending", ""] as const;
  return {
    id: sample.id,
    sampleId: sample.id,
    breakdown: {
      topic: sample.title,
      title: "把读者遇到的难点放在标题前半句，给出具体操作线索。",
      cover: sample.coverText,
      body: sample.sourceText,
      comments: sample.intentSignal,
      transfer: "首图直接展示实际操作\n摆放与尺寸用近景或量尺交代",
    },
    draft: {
      axis: "scene",
      direction: drafted ? `保留操作顺序，切换到自有产品使用场景。证据：${product.profile.evidence}` : "",
      title: drafted ? sample.coverText : "",
      coverText: drafted ? sample.coverText : "",
      body: drafted ? `${sample.sourceText}\n用于自有产品时，按 ${product.profile.scenes} 实拍过程，注明尺寸与适用条件，再补充读者关心的细节。` : "",
      editReason: drafted ? "把单纯功能描述换成目标人群可复核的具体操作。" : "",
    },
    publication: {
      checks: { experience: checksComplete, claims: checksComplete, originality: checksComplete },
      state: checksComplete ? "finalized" : "draft",
      url: "",
      publishedOn: outcome ? dateBefore(capturedOn, 7) : "",
      reviewNotes: outcome ? "已录入模拟发布后的第 7 日数据，未真实发布。" : checksComplete ? "演示草稿已通过发布前检查，等待人工发布。" : "",
    },
    metrics: outcome ? { exposure, views, likes, collections, comments, leads, capturedOn } : null,
    ...(outcome ? {
      metricSource: {
        kind: "historical-replay" as const,
        title: "合成数据｜发布后第 7 日回填",
        url: `${DEMO_METRIC_SOURCE}${product.profile.id}`,
      },
    } : {}),
    decision,
    decisionNotes,
  };
}

export function createDemoXhsWorkbench(now = new Date()): XhsWorkbenchDto {
  const parts = BUSINESS_DATE.formatToParts(now);
  const calendarPart = (name: "year" | "month" | "day") => parts.find((part) => part.type === name)?.value;
  const today = `${calendarPart("year")}-${calendarPart("month")}-${calendarPart("day")}`;
  const datasets = demoProducts.map((product) => {
    const samples = product.notes.map((note, index) => referenceSample(product, note, index, today));
    const runs = samples.slice(0, 8).map((sample, index) => makeRun(product, sample, index, today));
    return { product: { ...product.profile }, samples, runs };
  });

  return { revision: 0, state: {
    activeProductId: demoProducts[0]?.profile.id ?? null,
    products: datasets.map(({ product }) => product),
    samples: datasets.flatMap(({ samples }) => samples),
    runs: datasets.flatMap(({ runs }) => runs),
    settings: {
      thresholds: { viewsGood: 5000, viewsFair: 1000, ctrGood: 10, ctrFair: 6 },
      rules: {
        samples: ["优先记录近 30 天的真实动作型选题，单独看明确询单或尺寸提问。"],
        decode: ["先从同场景样本归纳结构，再判断哪一条规则适合自有产品。"],
        rewrite: ["每轮替换一项变量，并保留前后封面和修改原因。"],
        publish: ["先核对封面承诺、具体尺寸和实拍依据。"],
        backfill: ["统一按发布后第七日回填。点击率 = 浏览 / 曝光。"],
        diagnose: ["用点击率看封面吸引力，用收藏和询单判断内容是否有实际价值。"],
      },
    },
  } };
}
