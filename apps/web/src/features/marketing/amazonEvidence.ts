import { bathStyles } from "./amazonCatalog";
import type { AmazonSample, AmazonTheme } from "./amazonTypes";
import type { Translate } from "./types";

// Names describe buyer needs. The same need can have both favourable and
// unfavourable evidence. A negative mention alone is never a product claim.
type Signal = [zh: string, en: string, pattern: RegExp];
const signals = {
  grip: ["防滑抓地", "Grip", /\b(?:non ?skid|non ?slip|anti ?slip|grip(?:py)?|slip\w*|skid\w*|slides?|sliding|stays? in place)\b|防滑|打滑|滑り|すべり|滑る|ずれ|ズレ/],
  absorb: ["吸水", "Absorbency", /\b(?:absorb\w*|soak\w*|puddle\w*|soggy)\b|吸水|吸湿|积水|水滴|水を吸/],
  dry: ["速干", "Drying speed", /quick dry|dries|drying|to dry|damp|速干|快干|瞬间干燥|速乾|乾き|乾く|乾か/],
  dirt: ["刮沙除尘", "Dirt capture", /\b(?:dirt|dust|mud(?:dy)?|scrap(?:e|ing)\w*|debris|sand|grit)\b|[防除刮拦阻集挡去吸][尘沙砂泥]|灰尘|泥沙|泥土|泥落|砂落|靴の砂|ホコリ|泥除/],
  coir: ["椰棕纤维", "Coir", /coir|coconut fib|椰棕|椰丝|ヤシ|コイヤ/],
  thin: ["厚度与开门间隙", "Thickness & clearance", /low (?:profile|pile)|ultra ?thin|(?:under|catches on) (?:the )?door|door (?:catches|clearance)|\b(?:thin|thick\w*)\b|厚|超薄|卡门|挡门|薄型|薄手|ドア(?:が|に引)/],
  wash: ["清洁与洗护", "Cleaning & care", /\b(?:wash\w*|clean\w*|rinse)\b|水洗|清洗|机洗|洗涤|易.{0,2}清洁|污渍|洗濯|洗える|丸洗|手入れ/],
  waterproof: ["防水", "Water resistance", /water ?(?:proof|resistant)|防水|撥水/],
  durability: ["耐用性", "Durability", /durab\w*|fray\w*|shed\w*|wears? out|fell apart|耐用|耐久|掉毛|脱落|ほつれ|丈夫|毛抜け/],
  cushion: ["缓冲减压", "Cushioning", /anti ?fatigue|cushion(?:ed|ing)|standing comfort|缓冲|减压|抗疲劳|疲れ|クッション性/],
  soft: ["柔软触感", "Soft texture", /\b(?:soft\w*|plush|fluffy|cozy|cosy|scratchy|shag(?:gy)?)\b|柔软|亲肤|绒感|长绒|ふわふわ|やわらか|柔らか|肌触り|シャギー/],
  woven: ["编织纹理", "Woven texture", /braid\w*|wov\w*|weav\w*|knit\w*|编织|针织|手编|ニット|編み/],
  jute: ["黄麻材质", "Jute", /\bjute\b|黄麻|ジュート/],
  rib: ["条纹肌理", "Ribbed texture", /ribbed|striped?|条纹|リブ|ストライプ/],
  warm: ["保暖", "Warmth", /\bwarm\w*|保暖|温暖|暖か|あたたか/],
  round: ["圆形轮廓", "Round shape", /\b(?:round|circular)\b|圆形|圆毯|圆桌|圆边几|円形|丸型|ラウンド/],
  compact: ["节省空间", "Compact footprint", /small spaces?|space sav\w*|compact|小户型|省空间|节省空间|省スペース|コンパクト/],
  wood: ["木质", "Wood", /\b(?:wood\w*|oak|walnut)\b|木质|原木|胡桃木|木製|オーク|ウォールナット/],
  storage: ["收纳", "Storage", /drawers?|storage|抽屉|收纳|引き出し|収納/],
  arms: ["扶手支撑", "Arm support", /arm ?rests?|armchair|扶手|肘掛|肘置/],
  velvet: ["丝绒面料", "Velvet", /velvet|丝绒|ベルベット/],
  clay: ["陶器材质", "Ceramic", /ceramic|pottery|clay|陶土|陶器|陶瓷/],
  curves: ["弧形设计", "Curved design", /curv\w*|arch(?:ed)? |弧形|弧线|曲线|アーチ|曲線/],
  length: ["加长覆盖", "Extended coverage", /\blong (?:kitchen |floor )?(?:mat|rug|runner)|extra long|too short|加长|长垫|ロング|長め|短い/],
} satisfies Record<string, Signal>;

export type Topic = keyof typeof signals;
type Kind = keyof typeof verified;

// A material mentioned in a low-star review ("the coir sheds") isn't a
// competitive edge. Award a bonus only for a specific unmet need we can meet.
const unmet: Partial<Record<Topic, RegExp>> = {
  grip: /\b(?:slippery|slips|sliding|slides|skids|poor grip|no grip)\b|打滑|不防滑|滑る|滑りやすい|ずれる/,
  absorb: /(?:not|n't|barely|poor).{0,12}absorb|puddle|不吸水|吸水.{0,4}(?:差|弱|悪)|水を吸わ/,
  dirt: /(?:not|n't|barely).{0,15}(?:trap|catch|remove)|不除尘|刮不掉|泥が落ちない/,
  soft: /not soft|scratchy|不够软|不柔软|扎人|肌触りが悪い/,
  warm: /not warm|不保暖|暖かくない/,
  length: /too short|太短|短い/,
};

// Only attributes in our local catalog are allowed to contribute to a match.
// In particular, a competitor offering a thin doormat does not establish that
// our own doormat is thin.
const verified = {
  entry: ["dirt", "coir", "curves"], bath: ["absorb", "grip", "rib"], runner: ["length", "cushion"],
  rug: ["soft"], jute: ["jute", "woven", "round"], pillow: ["velvet", "soft", "rib"],
  oak: ["round", "wood", "compact"], night: ["wood", "storage"], sofa: ["curves", "soft"],
  chair: ["arms"], vase: ["clay"], throw: ["woven", "warm"],
} satisfies Record<string, Topic[]>;

// Match the product being sold, not an isolated adjective, ASIN rating, or
// incidental location in the description ("vase for bedside table").
const types: Partial<Record<Kind, RegExp>> = {
  entry: /\b(?:door ?mats?|(?:welcome|entrance|entry(?:way)?|front door) (?:(?:door|floor|area) )?(?:rugs?|mats?)|(?:rugs?|mats?) for (?:the )?(?:front door|entryway|entrance))\b|玄关|门垫|入户|进门|门口|前门|门前|入口垫|除泥垫|玄関|泥落としマット|ドアマット/,
  bath: /\b(?:(?:bath(?:room)?|shower|toilet) (?:floor )?(?:mats?|rugs?|carpets?)|bathmats?|(?:mats?|rugs?) for (?:the )?bath\w*)\b|浴室|卫浴|洗澡垫|浴垫|卫生间|バス(?:マット|ラグ)|浴場マット|お風呂マット|足ふきマット|足拭きマット|脱衣所/,
  runner: /\b(?:(?:kitchen|anti ?fatigue) (?:sink |floor |runner )?(?:mats?|rugs?|runners?)|kitchen runners?|(?:mats?|rugs?) for (?:the )?kitchen)\b|厨房|厨用|キッチン(?:用|フロア)?マット|台所マット/,
  oak: /\b(?:side|end|accent|sofa) tables?\b|边几|边桌|サイドテーブル/,
  night: /\b(?:night ?stands?|bed ?side (?:tables?|cabinets?))\b|床头柜|ナイトテーブル|ベッドサイドテーブル/,
  pillow: /\b(?:throw |decorative |accent |sofa )?pillows?\b|\bcushions?\b|抱枕|靠枕|クッション(?!性)/,
  throw: /\b(?:blankets?|throws?(?! pillows?))\b|针织毯|盖毯|毛毯|ブランケット|毛布|ひざ掛け/,
  vase: /\bvases?\b|花器|花瓶|フラワーベース/,
  chair: /\b(?:arm ?chairs?|(?:lounge|accent|reading|recliner) chairs?)\b|休闲椅|扶手椅|アームチェア|ラウンジチェア/,
  sofa: /\b(?:sofas?|couches|couch|loveseats?|sectionals?)\b|沙发|ソファ/,
};
const accessory = /\b(?:rug pads?|rug tape|(?:bath |door ?)?mat holders?|table lamps?|(?:pillow|cushion|sofa|couch|chair)s? (?:cases?|covers?)|pillowcases?|table runners?|mouse (?:pads?|mats?)|(?:car|auto|vehicle|truck|garage|chair|office chair|yoga|gym) (?:floor )?mats?)\b|沙发套|抱枕套|垫套|汽车脚垫|车用脚垫|クッションカバー|ソファカバー|ラグパッド|車用マット/;
const floor = /\b(?:rugs?|carpets?|(?:door|bath)?mats?|runners?)\b|垫|地毯|圆毯|マット|ラグ|カーペット/;
const rugAccessory = /\b(?:rug|carpet) (?:grippers?|tape|cleaners?|shampoo|sweepers?|brush\w*|stain removers?)\b|地毯(?:清洁剂|清洗机|防滑贴)|カーペットクリーナー/;

function identify(text: string, details = ""): Kind[] {
  const hit = (Object.keys(types) as Kind[]).map(kind => ({ kind, index: text.search(types[kind]!) }))
    .filter(hit => hit.index >= 0)
    .filter(hit => !["entry", "bath", "runner"].includes(hit.kind) || floor.test(text))
    .sort((a, b) => a.index - b.index)[0];
  const rugIndex = text.search(/\b(?:rugs?|carpets?)\b|地毯|圆毯|(?:リビング)?ラグ|カーペット/);
  if (hit && (rugIndex < 0 || hit.index <= rugIndex || ["bath", "entry", "runner"].includes(hit.kind))) return [hit.kind];
  if (rugIndex < 0) return [];
  // Only use material and shape to refine a rug after ruling out bath,
  // entrance and kitchen use. Generic titles can be clarified by bullets.
  for (const source of [text, details]) {
    if (signals.jute[2].test(source)) return ["jute"];
    if (signals.soft[2].test(source)) return ["rug"];
    if (signals.round[2].test(source) || signals.woven[2].test(source)) return ["jute"];
  }
  return ["rug", "jute"];
}

function normalize(text: string) {
  return text.normalize("NFKC").toLowerCase().replace(/[-‐‑–—_/]+/g, " ").replace(/\s+/g, " ").trim();
}

type Source = "claims" | "positive" | "negative";
interface Evidence {
  members: { asin: string; topics: Set<Topic>; thin: boolean; thick: boolean }[];
  exact: Kind[];
  similar: Kind[];
  claims: Set<Topic>;
  positive: Set<Topic>;
  negative: Set<Topic>;
  problems: Set<Topic>;
}
const topics = Object.keys(signals) as Topic[];
function detect(lines: string[]) {
  const data = normalize(lines.join(" "));
  return new Set(topics.filter(key => signals[key][2].test(data)));
}

// The collector has no authoritative parent ASIN. Match only when the same
// rating pool corroborates a branded title with the same use and model/stem.
// In particular, sharing a brand, stars or a category alone is insufficient.
const size = /\d+(?:\.\d+)?\s*(?:mm|cm|厘米|毫米|センチ|インチ|inches|in|ft|")?\s*[×✕x*]\s*\d+(?:\.\d+)?\s*(?:mm|cm|厘米|毫米|センチ|インチ|inches|in|ft|")?/giu;
const color = /\b(?:black|white|grey|gray|blue|green|red|pink|beige|brown|yellow|ivory|navy)\b|(?:深|浅)?(?:黑|白|灰|蓝|绿|红|粉|米|棕|黄|象牙)色|ブラック|ホワイト|ブルー|グレー/gu;
function familyKey(sample: AmazonSample, kinds: Kind[]) {
  const { asin, site, rating, reviewCount } = sample;
  if (kinds.length !== 1 || !rating || !reviewCount || reviewCount < 10) return asin;
  const title = sample.title.normalize("NFKC").toLowerCase().trim();
  const brand = title.match(/^\[?(\p{L}[\p{L}\d]+)/u)?.[1];
  if (!brand || floor.test(brand) || detect([brand]).size
    || /^(bath|bathroom|door|kitchen|entrance|floor|area|non|anti|quick|home|large|small)$/.test(brand)) return asin;
  const stem = title.replace(size, " ").replace(color, " ");
  if (stem === title) return asin;
  // Keep model suffixes distinct, even within a shared review pool. Only
  // structured manufacturer codes may override different feature wording.
  const model = title.match(/\b[a-z]{2,}-[a-z\d]+-\d{3,}$/)?.[0];
  const identity = model ? title.split(/\s+/).slice(0, 2).join(" ") + " " + model
    : stem.replace(/(?:瞬间|快速)干燥/g, "速干").replace(/[\s,，()]+/g, " ").trim();
  return JSON.stringify([site, kinds[0], brand, rating, reviewCount, identity]);
}

export function collectEvidence(samples: AmazonSample[]): Evidence[] {
  const grouped = new Map<string, AmazonSample>();
  for (const sample of samples) {
    const asin = sample.asin.toUpperCase();
    const existing = grouped.get(asin);
    if (!existing) grouped.set(asin, { ...sample, asin });
    else grouped.set(asin, {
      ...existing, title: existing.title.length >= sample.title.length ? existing.title : sample.title,
      bullets: existing.bullets.concat(sample.bullets), positive: existing.positive.concat(sample.positive),
      negative: existing.negative.concat(sample.negative),
    });
  }
  const families = new Map<string, Evidence>();
  for (const sample of grouped.values()) {
    const title = normalize(sample.title);
    const details = normalize(sample.bullets.join(" "));
    const skip = accessory.test(title) || rugAccessory.test(title);
    const exact = skip ? [] : identify(title, details);
    const similar = skip || exact.length ? [] : identify(details);
    if (!skip && !exact.length && !similar.length && /\bfloor mats?\b|地垫|フロアマット/.test(title)) {
      similar.push("entry", "bath", "runner");
    }
    const claims = detect([title, ...sample.bullets]);
    const positive = detect(sample.positive);
    const negative = detect(sample.negative);
    const reviews = sample.negative.map(normalize);
    const problems = new Set([...negative].filter(k => reviews.some(line => unmet[k]?.test(line))));
    // The general thickness topic covers both profiles. Use affirmative
    // evidence to distinguish the two before matching a particular style.
    const profile = normalize([title, details, ...sample.positive].join(" "));
    const member = { asin: sample.asin, topics: new Set([...claims, ...positive, ...negative]),
      thin: /\bthin\b|low (?:profile|pile)|薄型|薄手|超薄/.test(profile),
      thick: /\bthick\b|厚/.test(profile) };
    const key = familyKey(sample, exact);
    const family = families.get(key);
    if (!family) {
      families.set(key, { members: [member], exact, similar, claims, positive, negative, problems });
    } else {
      family.members.push(member);
      for (const topic of claims) family.claims.add(topic);
      for (const topic of positive) family.positive.add(topic);
      for (const topic of negative) family.negative.add(topic);
      for (const topic of problems) family.problems.add(topic);
    }
  }
  return [...families.values()];
}

function name(topic: Topic, t: Translate) {
  const [zh, en] = signals[topic];
  return t(zh, en);
}

export function summarizeEvidence(rows: Evidence[], t: Translate): AmazonTheme[] {
  return topics.map(topic => {
    const relevant = rows.filter(r => r.claims.has(topic) || r.positive.has(topic) || r.negative.has(topic));
    const asins = relevant.flatMap(r => r.members.filter(s => s.topics.has(topic)).map(s => s.asin));
    const count = (source: Source) => rows.filter(r => r[source].has(topic)).length;
    return { name: name(topic, t), mentions: relevant.length, asins,
      claims: count("claims"), positive: count("positive"), negative: count("negative") };
  }).filter(theme => theme.mentions)
    .sort((a, b) => b.mentions - a.mentions || b.positive + b.negative - a.positive - a.negative).slice(0, 10);
}

export function evidenceFor(productId: string, rows: Evidence[], t: Translate) {
  const style = bathStyles.get(productId);
  const kind = style ? "bath" : productId as Kind;
  const exact = rows.filter(r => r.exact.includes(kind));
  const relevant = exact.length ? exact : rows.filter(r => r.similar.includes(kind));
  if (!relevant.length) return;

  // Recompute on the matching use case; unrelated reviews in a mixed import
  // must not become evidence for this product. One vote per style and topic.
  const supported: Topic[] = style?.features ?? verified[kind];
  const demand = topics.map(key => {
    const weight = relevant.reduce((n, row) => n + (row.positive.has(key) ? 2 : row.claims.has(key) ? 1 : 0), 0);
    const complaints = relevant.filter(r => r.negative.has(key)).length;
    const support = relevant.filter(row => row.positive.has(key) || row.claims.has(key)).length;
    return { key, weight, complaints, support };
  }).filter(d => d.weight || d.complaints).sort((a, b) => b.weight + b.complaints - a.weight - a.complaints).slice(0, 10);
  const matched = demand.filter(d => d.weight > 0 && supported.includes(d.key));
  // A generic mat or one title alone should not unlock the whole specialist
  // range. A complaint by itself is never proof of a selling point.
  if (style && (exact.length < 2 || !matched.some(d => d.key === style.features[0]))) return;
  const profile = style?.profile;
  if (profile && !exact.some(row => row.members.some(item => item[profile]))) return;
  const unverified = demand.filter(d => !supported.includes(d.key));
  const gap = unverified.find(d => d.complaints >= 2)
    ?? unverified.find(d => d.support >= 2 && d.support >= relevant.length / 2);
  const advantage = demand.filter(d => supported.includes(d.key) && relevant.filter(row => row.problems.has(d.key)).length >= 2);
  const total = demand.reduce((n, d) => n + d.weight, 0);
  const coverage = total ? matched.reduce((n, d) => n + d.weight, 0) / total : 0;
  // 45 for the correct use, 15 for breadth of evidence, 30 for matching the
  // needs, up to 10 for a verified feature addressing repeated complaints.
  // A single title matching every stated feature has little corroboration.
  const corroboration = relevant.length > 1 ? 1 : 0.5;
  const breakdown = {
    use: exact.length ? 45 : 10, share: Math.round(15 * relevant.length / rows.length),
    demand: Math.round(30 * coverage * corroboration), advantage: Math.min(10, advantage.length * 5),
  };
  return {
    families: relevant.map(r => r.members.map(m => m.asin)), backup: !exact.length, breakdown,
    score: breakdown.use + breakdown.share + breakdown.demand + breakdown.advantage,
    matches: matched.map(d => name(d.key, t)), advantages: advantage.map(d => name(d.key, t)),
    support: matched[0]?.support,
    gap: gap && name(gap.key, t),
  };
}
