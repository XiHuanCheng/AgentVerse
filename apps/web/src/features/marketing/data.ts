import type { Alert, Category, Language, Product, Scene, Strategy, Translate } from "./types";

// Keep stable platform IDs in saved drafts. Names and search aliases follow the UI language.
const platforms = new Map<string, [string, string]>([
  ["小红书", ["小红书", "RedNote"]], ["TikTok", ["TK", "TikTok"]], ["Amazon", ["亚马逊", "Amazon"]],
  ["Shopify", ["Shopify", "Shopify"]], ["Temu", ["Temu", "Temu"]], ["Shopee", ["虾皮", "Shopee"]],
]);
export const channels = [...platforms.keys()];
export function channelLabel(channel: string, t: Translate) {
  const names = platforms.get(channel);
  return names ? t(...names) : channel;
}
export function channelAliases(channel: string) {
  return platforms.get(channel) ?? [channel];
}
export function channelOptions(current: string) {
  return !current || platforms.has(current) ? channels : [...channels, current];
}

export const productChannels: Record<string, string> = {
  rug: "Amazon", bath: "TikTok", oak: "Shopee", entry: "Temu", sofa: "小红书", pillow: "Shopify",
  night: "Amazon", runner: "Shopee", chair: "Temu", jute: "TikTok", vase: "小红书", throw: "Shopify",
};

export function languageLabel(language: Language, t: Translate) {
  return { ja: t("日语", "Japanese"), th: t("泰语", "Thai"), vi: t("越南语", "Vietnamese"), en: t("英语", "English") }[language];
}

type Item = [id: string, category: Category, scene: Scene, stock: number, zh: string, en: string, feature: string, featureEn: string];
const items: Item[] = [
  ["rug", "rug", "living", 486, "奶油风客厅地毯", "Cloud pile rug", "立体绒纹，柔软脚感", "Soft, sculpted pile"],
  ["bath", "mat", "bath", 324, "浴室吸水地垫", "Ribbed bath mat", "条纹吸水，防滑底面", "Absorbent ribs and a non-slip base"],
  ["oak", "furniture", "living", 112, "原木圆边几", "Fluted oak side table", "圆角桌面，小户型适用", "Rounded edges for small spaces"],
  ["entry", "mat", "entry", 268, "弧线玄关地垫", "Arch doormat", "椰棕纤维，刮沙除尘", "Coir fibres catch dirt at the door"],
  ["sofa", "furniture", "living", 78, "云朵布艺沙发", "Cloud sofa", "柔软圈绒，弧形靠背", "Soft bouclé and a curved back"],
  ["pillow", "home", "living", 520, "焦糖丝绒抱枕", "Caramel cushion", "丝绒条纹，亲肤触感", "Soft ribbed velvet"],
  ["night", "furniture", "bedroom", 8, "胡桃木床头柜", "Walnut nightstand", "单屉收纳，轻巧细腿", "Slender legs and a handy drawer"],
  ["runner", "mat", "kitchen", 156, "格纹厨房长垫", "Checked kitchen runner", "加长覆盖，柔韧缓冲", "Long, cushioned tread"],
  ["chair", "furniture", "living", 92, "苔绿休闲椅", "Moss armchair", "环抱扶手，低矮坐姿", "Low seat with wraparound arms"],
  ["jute", "rug", "living", 180, "黄麻编织圆毯", "Braided jute rug", "天然黄麻，手编纹理", "Braided natural jute"],
  ["vase", "home", "kitchen", 246, "陶土花器", "Clay vase", "细腻竖纹，哑光质感", "Fluted matte clay"],
  ["throw", "home", "bedroom", 318, "流苏针织毯", "Fringed knit throw", "粗针织纹，蓬松保暖", "Warm, chunky knit"],
];

export function catalog(t: Translate): Product[] {
  return items.map(([id, category, scene, stock, zh, en, feature, featureEn]) => ({
    id, name: t(zh, en), category, scene, stock, sellingPoint: t(feature, featureEn),
    imageUrl: "/marketing/" + id + ".webp", productUrl: "/marketing/" + id + "-white.webp", videoUrl: "/marketing/" + id + ".mp4",
  }));
}

// Title and benefit pairs for each catalog item, in catalog order.
const phrases: Record<Exclude<Language, "en">, string[]> = {
  ja: [
    "クリーム色のリビングラグ｜立体的な毛並みが足元をやさしく包みます", "リブ編みバスマット｜水滴を吸い取り、足元はさらり", "オークのサイドテーブル｜小さな空間にもなじむ丸い天板",
    "アーチ柄の玄関マット｜ヤシ繊維が靴の砂を落とします", "雲のようなソファ｜丸みのある背もたれでゆったり", "キャラメル色のクッション｜なめらかなベルベットの肌触り",
    "ウォールナットのナイトテーブル｜ベッドサイドの小物を引き出しへ", "チェック柄キッチンマット｜長いマットで調理中の足元をやさしく", "モスグリーンのチェア｜体を包む丸い肘掛け",
    "ジュートの円形ラグ｜天然素材の編み目が引き立つ一枚", "陶器の花瓶｜マットな風合いと繊細な縦のライン", "フリンジニットブランケット｜ざっくり編んだ心地よい暖かさ",
  ],
  vi: [
    "Thảm phòng khách màu kem｜Bề mặt nổi êm dịu dưới chân", "Thảm phòng tắm｜Gân nổi thấm nước và đế chống trượt", "Bàn tròn gỗ sồi｜Mặt bàn bo tròn vừa góc nhỏ",
    "Thảm cửa hình vòm｜Xơ dừa giữ lại cát bụi", "Sofa mây｜Tựa lưng cong ôm lấy cơ thể", "Gối nhung màu caramel｜Vân sọc mềm mại",
    "Tủ đầu giường gỗ óc chó｜Ngăn kéo gọn gàng cho vật dụng nhỏ", "Thảm bếp ca rô｜Lớp đệm êm dọc khu bếp", "Ghế xanh rêu｜Tay vịn ôm trọn dáng ngồi",
    "Thảm tròn sợi đay｜Vân đan mộc mạc tự nhiên", "Bình gốm｜Đường gân dọc và lớp men mờ", "Chăn len tua rua｜Sợi đan dày giữ ấm",
  ],
  th: [
    "พรมห้องนั่งเล่นสีครีม｜ลายนูนสัมผัสนุ่มสบายเท้า", "พรมเช็ดเท้าห้องน้ำ｜ลอนซับน้ำพร้อมฐานกันลื่น", "โต๊ะข้างไม้โอ๊ก｜ขอบมนสำหรับพื้นที่เล็ก",
    "พรมเช็ดเท้าลายโค้ง｜ใยมะพร้าวช่วยดักฝุ่น", "โซฟาก้อนเมฆ｜พนักพิงโค้งรับแผ่นหลัง", "หมอนอิงสีคาราเมล｜กำมะหยี่ริ้วนุ่มน่าสัมผัส",
    "โต๊ะข้างเตียงไม้วอลนัต｜ลิ้นชักเก็บของชิ้นเล็ก", "พรมครัวลายตาราง｜รองรับเท้าตลอดแนวเคาน์เตอร์", "เก้าอี้สีเขียวมอส｜ที่วางแขนโอบรับตัว",
    "พรมกลมปอกระเจา｜ลายถักจากเส้นใยธรรมชาติ", "แจกันเซรามิก｜ผิวด้านพร้อมลายเส้นแนวตั้ง", "ผ้าห่มถักพู่｜ไหมเส้นหนาให้ความอบอุ่น",
  ],
};
export function localizedCopy(productId: string, language: Language, variant = "description") {
  const i = items.findIndex(item => item[0] === productId);
  if (i < 0) return "";
  const [title, benefit] = language === "en" ? [items[i][5], items[i][7]] : phrases[language][i].split("｜");
  if (variant === "title") return title;
  if (variant === "points") return benefit;
  const end = { ja: "。暮らしに、心地よいひとときを。", vi: ". Thêm chút ấm áp cho ngôi nhà của bạn.", th: " เติมความอบอุ่นให้บ้านคุณ", en: ". Make everyday moments feel like home." };
  if (variant === "closing") return end[language].replace(/^[。 .]+/, "");
  return title + " — " + benefit + end[language];
}

export function recommendations(products: Product[], t: Translate): Strategy[] {
  const offers = [t("首发 9 折", "10% off launch"), t("两件 85 折", "15% off two"), t("限时免邮", "Free shipping")];
  const markets = { ja: t("日本", "Japan"), th: t("泰国", "Thailand"), vi: t("越南", "Vietnam"), en: t("美国", "US") };
  const rows: [string, Language, string, string][] = [
    ["rug", "ja", "¥8,900", t("奶油风客厅收藏量增长 28%，用自然光展现绒面层次。", "Cream interiors earned 28% more saves. Highlight the pile in daylight.")],
    ["bath", "th", "฿399", t("雨季吸水垫搜索量增长 36%，建议实拍吸水前后对比。", "Searches rose 36% in the rainy season. Show a quick water test.")],
    ["oak", "vi", "₫690,000", t("小户型家具近期热销，展示沙发旁的收纳与使用场景。", "Compact pieces are trending. Show how it fits next to a sofa.")],
    ["entry", "en", "$25", t("玄关焕新主题升温，推荐展示鞋底除尘效果。", "Show how coir catches dirt for entryway makeovers.")],
    ["sofa", "ja", "¥79,000", t("弧形家具互动率上涨，建议用全景展示客厅搭配。", "Curved sofas get more engagement. Show a full room.")],
    ["pillow", "en", "$19", t("焦糖色家纺热度上升，适合与浅色沙发搭配。", "Pair trending caramel textiles with a cream sofa.")],
    ["jute", "th", "฿1,290", t("用自然纹理突出材质。", "Highlight the woven texture.")],
    ["runner", "vi", "₫320,000", t("对比展示长垫覆盖范围。", "Show the length of the runner.")],
    ["night", "ja", "¥14,000", t("拍摄床边置物和收纳细节。", "Film bedside storage details.")],
    ["chair", "en", "$159", t("标注实际尺寸，明确座高。", "Include dimensions and seat height.")],
    ["throw", "vi", "₫490,000", t("强调针织面料与触感。", "Highlight texture and drape.")],
  ];
  return rows.map(([productId, language, price, reason], index) => ({
    id: productId, productId, language, channel: productChannels[productId], price, market: markets[language], reason, offer: offers[index % 3],
    point: products.find(p => p.id === productId)!.sellingPoint, stage: index < 6 ? "pending" : productId === "throw" ? "fix" : "listed",
    assetIds: index < 6 ? [] : ["scene-" + productId],
  }));
}

export function trafficAlert(strategyId: string, t: Translate): Alert {
  return { id: "ctr-" + strategyId, strategyId, type: "ctr", level: "high", status: "open",
    title: t("点击率下降 32%", "CTR down 32%"), metric: t("点击率", "CTR"), unit: "%", values: [5, 4.8, 4.9, 4.2, 4.4, 3.8, 3.4],
    advice: t("更换客厅场景主图，突出地毯纹理和空间比例。", "Replace the hero image to show scale and texture in a living room.") };
}
export function warnings(t: Translate): Alert[] {
  return [trafficAlert("jute", t),
    {id: "stock", strategyId: "night", type:"stock", level:"high", status:"open", title:t("库存仅剩 8 件", "Only 8 left"), metric:t("可售库存", "Stock"), unit:"", values:[42,39,31,28,23,15,8], advice:t("暂停推广并建议补货，移除限时抢购文案。", "Pause promotion, restock and remove flash sale copy.")},
    {id:"conversion", strategyId:"runner", type:"conversion", level:"medium", status:"open", title:t("转化率低于目标", "Conversion below target"), metric:t("转化率", "Conversion"), unit:"%", values:[3.4,3,3.2,2.7,2.8,2.4,1.8], advice:t("用短视频演示长垫的防滑底面和缓冲效果。", "Use a short clip to demonstrate grip and cushioning.")},
    {id:"rating", strategyId:"chair", type:"rating", level:"medium", status:"open", title:t("尺寸相关差评增加", "More size complaints"), metric:t("差评率", "Negative reviews"), unit:"%", values:[1.2,1.3,1.1,1.9,2.3,3,3.4], advice:t("补充座高、座深尺寸说明图，展示实际比例。", "Add a dimension guide with seat height and depth.")},
    {id:"compliance", strategyId:"throw", type:"compliance", level:"high", status:"open", title:t("文案违规，已模拟下架", "Copy flagged, listing paused"), metric:t("风险词数", "Flagged terms"), unit:"", values:[0,0,0,0,0,1,2], advice:t("移除绝对化保暖承诺，改为描述面料与针织工艺。", "Remove absolute claims. Describe fabric and knit instead.")},
  ];
}
