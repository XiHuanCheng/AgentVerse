export type Goal = "orders" | "reach";
type Item = "wagon" | "throw";

export interface Creator {
  id: string;
  name: string;
  handle: string;
  topic: string;
  topicEn: string;
  video: string;
  followers: number;
  us: number;
  engagement: number;
  conversion: number;
  fee: number;
  counter?: number;
  fit: number;
  angle: string;
  angleEn: string;
}

// Fictional profiles. Audience, engagement and historical click-to-order rates are percentages.
export const creators: Creator[] = [
  {
    id: "alex", name: "Alex Parker", handle: "@alex.trailnotes", topic: "户外露营", topicEn: "Camping",
    video: "What Fits in My Trunk for Two Nights Out",
    followers: 386000, us: 88, engagement: 6.7, conversion: 4.8, fee: 1200, fit: 99,
    angle: "从后备箱取出折叠车，把帐篷和睡袋拉到营地。",
    angleEn: "Unfold the wagon at the trunk and haul the tent and sleeping bags to camp.",
  },
  {
    id: "jamie", name: "Jamie Brooks", handle: "@jamie.gameday", topic: "家庭球赛", topicEn: "Family sports",
    video: "Our Saturday Soccer Sideline Setup",
    followers: 118000, us: 95, engagement: 7.4, conversion: 4.3, fee: 800, fit: 97,
    angle: "在停车场装好足球、折叠椅和水壶，一路拉到球场边。",
    angleEn: "Load soccer balls, chairs and water bottles in the parking lot and roll them to the sidelines.",
  },
  {
    id: "maya", name: "Maya Chen", handle: "@mayas.picnics", topic: "周末野餐", topicEn: "Picnics",
    video: "A Sunset Picnic for Six at the Lake",
    followers: 532000, us: 82, engagement: 6.1, conversion: 3.7, fee: 750, counter: 1250, fit: 90,
    angle: "从湖边停车场拉着餐篮和冰桶走到草坪，铺开野餐垫。",
    angleEn: "Wheel a picnic basket and cooler to the lakeside lawn, then unpack for sunset.",
  },
  {
    id: "noah", name: "Noah Ellis", handle: "@noah.grows", topic: "庭院园艺", topicEn: "Gardening",
    video: "Planting My First Raised Bed",
    followers: 68000, us: 90, engagement: 4.2, conversion: 3.1, fee: 700, fit: 87,
    angle: "把盆栽和园艺工具从车库拉到菜园，用完折起靠墙收纳。",
    angleEn: "Move plants and tools from the garage to the garden, then fold the wagon against the wall.",
  },
  {
    id: "grace", name: "Grace Miller", handle: "@grace.at.home", topic: "家居布置", topicEn: "Home styling",
    video: "A Reading Nook for a Small Apartment",
    followers: 163000, us: 87, engagement: 6.9, conversion: 4.4, fee: 760, fit: 49,
    angle: "搬运新买的抱枕和绿植，回家后把车折起放进玄关。",
    angleEn: "Bring cushions and plants inside and store the folded wagon in the entryway.",
  },
  {
    id: "leo", name: "Leo Kim", handle: "@leo.framebyframe", topic: "旅行摄影", topicEn: "Travel photography",
    video: "Behind the Scenes of a Desert Sunrise",
    followers: 720000, us: 57, engagement: 5.2, conversion: 2.3, fee: 1400, fit: 61,
    angle: "把三脚架和摄影包从车旁运到日出拍摄点。",
    angleEn: "Move a tripod and camera bags from the car to the sunrise shoot.",
  },
  {
    id: "zoe", name: "Zoe Reed", handle: "@zoe.familydays", topic: "亲子生活", topicEn: "Family life",
    video: "Rainy Day Fort with the Kids",
    followers: 86000, us: 82, engagement: 4.6, conversion: 2.7, fee: 580, fit: 64,
    angle: "用推车把玩具、零食和沙滩垫送到公园活动区。",
    angleEn: "Take toys, snacks and a beach mat to the playground in the wagon.",
  },
  {
    id: "ryan", name: "Ryan Stone", handle: "@ryan.streetfits", topic: "街头潮流", topicEn: "Streetwear",
    video: "Three Looks for One City Block",
    followers: 1200000, us: 18, engagement: 3.2, conversion: 1.1, fee: 900, fit: 26,
    angle: "街拍换场时展示如何搬运服装和鞋盒。",
    angleEn: "Move wardrobe changes and shoe boxes between street shoots.",
  },
  {
    id: "ella", name: "Ella Morgan", handle: "@ella.shoreday", topic: "海滩出游", topicEn: "Beach days",
    video: "What We Bring for a Full Beach Day",
    followers: 244000, us: 85, engagement: 5.7, conversion: 3.4, fee: 980, fit: 88,
    angle: "把遮阳伞、毛巾和沙滩玩具从停车场运到海边。",
    angleEn: "Roll an umbrella, towels and sand toys from the parking lot to the shore.",
  },
  {
    id: "ben", name: "Ben Rivera", handle: "@ben.riverside", topic: "野外垂钓", topicEn: "Fishing",
    video: "My Bank Fishing Kit in One Trip",
    followers: 137000, us: 89, engagement: 4.8, conversion: 3.1, fee: 830, fit: 86,
    angle: "展示鱼竿、钓箱和小椅子如何一趟搬到河岸。",
    angleEn: "Take rods, a tackle box and a folding chair to the riverbank in one trip.",
  },
  {
    id: "nina", name: "Nina Patel", handle: "@nina.weekends", topic: "社区市集", topicEn: "Farmers markets",
    video: "Can I Fit My Whole Market Haul in One Bag?",
    followers: 178000, us: 82, engagement: 5.9, conversion: 3.5, fee: 870, fit: 80,
    angle: "在市集逐摊装入蔬果，展示推车折起放回后备箱。",
    angleEn: "Load fresh produce stall by stall and fold the empty wagon into the trunk.",
  },
  {
    id: "marcus", name: "Marcus Hill", handle: "@coach.marcush", topic: "棒球训练", topicEn: "Baseball",
    video: "Packing the Dugout for Practice",
    followers: 361000, us: 89, engagement: 4.2, conversion: 2.8, fee: 1280, fit: 85,
    angle: "把头盔、手套和训练球运到场边，拍下开练前后的收纳。",
    angleEn: "Take helmets, gloves and baseballs to the dugout and show the pack-up after practice.",
  },
  {
    id: "chloe", name: "Chloe Park", handle: "@park.the.rv", topic: "房车旅行", topicEn: "RV life",
    video: "A One-Night RV Setup at the Pines",
    followers: 272000, us: 76, engagement: 6.8, conversion: 3.4, fee: 1160, fit: 84,
    angle: "把炊具运到房车旁的餐桌，再把推车折起收在车尾。",
    angleEn: "Move cookware to the RV picnic table and stow the folded wagon in back.",
  },
  {
    id: "owen", name: "Owen Reed", handle: "@owen.garage", topic: "工具收纳", topicEn: "Garage storage",
    video: "Resetting My Workbench in Ten Minutes",
    followers: 91500, us: 81, engagement: 3.8, conversion: 2.9, fee: 790, fit: 76,
    angle: "从车库分区取出工具箱，装上推车送到工作台。",
    angleEn: "Collect toolboxes around the garage and wheel them to the workbench.",
  },
  {
    id: "ava", name: "Ava Wilson", handle: "@ava.hosts", topic: "草坪派对", topicEn: "Garden parties",
    video: "A Backyard Birthday Before Guests Arrive",
    followers: 204000, us: 87, engagement: 5.4, conversion: 3.2, fee: 910, fit: 79,
    angle: "装好餐具、桌布和装饰，从露台拉到草坪，拍下派对布置过程。",
    angleEn: "Wheel tableware, linens and decorations from the patio to the lawn.",
  },
  {
    id: "ivan", name: "Ivan Torres", handle: "@ivan.coast", topic: "冲浪日常", topicEn: "Surfing",
    video: "After-Surf Gear From the Van",
    followers: 511000, us: 58, engagement: 4.3, conversion: 2.6, fee: 1720, fit: 73,
    angle: "展示冲浪后将湿衣袋、浴巾和水壶运回车旁的动线。",
    angleEn: "Pack the wetsuit bag, towels and water bottles and roll them back to the van.",
  },
  {
    id: "lily", name: "Lily Zhao", handle: "@lily.rents", topic: "租房改造", topicEn: "Rental makeovers",
    video: "A Living Room Reset on Move-In Day",
    followers: 291000, us: 80, engagement: 5.7, conversion: 3.3, fee: 1020, fit: 66,
    angle: "把台灯和装饰品从公寓大堂拉到新家，折起放进壁橱。",
    angleEn: "Take lamps and decor from the lobby to the apartment and store the folded wagon.",
  },
  {
    id: "diego", name: "Diego Cruz", handle: "@diego.grills", topic: "公园烧烤", topicEn: "Park cookouts",
    video: "Getting the Grill Station Ready at the Park",
    followers: 183000, us: 90, engagement: 5.2, conversion: 3.1, fee: 940, fit: 83,
    angle: "从停车场运冰盒、餐盘和烧烤工具到公园烤台。",
    angleEn: "Bring a cooler, plates and grill tools from the parking lot to the barbecue area.",
  },
  {
    id: "ruby", name: "Ruby Lane", handle: "@ruby.trailpaws", topic: "宠物露营", topicEn: "Camping with pets",
    video: "One Dog and a Car Full of Camping Gear",
    followers: 226000, us: 77, engagement: 6.5, conversion: 3.4, fee: 1030, fit: 82,
    angle: "把狗窝、折叠碗和犬粮从车旁送到帐篷。",
    angleEn: "Move a dog bed, bowls and food from the car to the tent.",
  },
  {
    id: "liam", name: "Liam Bell", handle: "@liam.openroad", topic: "公路旅行", topicEn: "Road trips",
    video: "What Comes Out of My Car at a Motel Stop",
    followers: 446000, us: 71, engagement: 5.3, conversion: 2.4, fee: 1390, fit: 78,
    angle: "把旅行包和洗漱用品装车，展示从车位到汽车旅馆的路线。",
    angleEn: "Roll duffels and toiletries from the parking space to the motel.",
  },
  {
    id: "mia", name: "Mia Carter", handle: "@mia.hoops", topic: "社区篮球", topicEn: "Basketball",
    video: "Open Gym Setup for Our Weekend League",
    followers: 238000, us: 88, engagement: 5.1, conversion: 3, fee: 1060, fit: 77,
    angle: "将篮球袋、标志桶和饮料从储藏室送到训练场。",
    angleEn: "Transport basketballs, cones and drinks from storage to the court.",
  },
  {
    id: "sam", name: "Sam Walker", handle: "@sam.gearcheck", topic: "骑行装备", topicEn: "Cycling",
    video: "Inside Our Race Day Support Station",
    followers: 131000, us: 78, engagement: 4.2, conversion: 2.8, fee: 790, fit: 78,
    angle: "把头盔、打气筒和补给包运到骑行赛事集合点。",
    angleEn: "Bring helmets, a pump and supplies to the cycling meet-up.",
  },
  {
    id: "ana", name: "Ana Lopez", handle: "@ana.bloomcart", topic: "鲜花摊主", topicEn: "Flower stalls",
    video: "From My Van to a Pop-Up Flower Stand",
    followers: 112000, us: 84, engagement: 6.3, conversion: 3.1, fee: 850, fit: 80,
    angle: "把成束鲜花和空花桶从货车搬到周末花摊。",
    angleEn: "Carry bouquets and empty flower buckets from the van to the stall.",
  },
  {
    id: "tyler", name: "Tyler Grant", handle: "@tyler.paddles", topic: "湖畔皮划艇", topicEn: "Kayaking",
    video: "From Parking Lot to Launch Ramp",
    followers: 373000, us: 75, engagement: 4.1, conversion: 2.7, fee: 1470, fit: 80,
    angle: "将救生衣、防水包和便携水壶拉到下水点。",
    angleEn: "Roll life jackets, dry bags and water bottles to the launch ramp.",
  },
  {
    id: "hana", name: "Hana Lee", handle: "@hana.threadwork", topic: "布艺手作", topicEn: "Fiber crafts",
    video: "Setting Up My First Maker Fair Booth",
    followers: 149000, us: 83, engagement: 5.5, conversion: 3.6, fee: 890, fit: 72,
    angle: "把布料箱和手作展架运到市集展位。",
    angleEn: "Wheel fabric bins and display stands to the craft fair booth.",
  },
  {
    id: "theo", name: "Theo Jameson", handle: "@theo.unpacks", topic: "搬家整理", topicEn: "Moving tips",
    video: "The Last Box Out of My Apartment",
    followers: 326000, us: 84, engagement: 4.6, conversion: 3.2, fee: 1190, fit: 85,
    angle: "把纸箱装进推车，一镜到底从门厅推到电梯口。",
    angleEn: "Load moving boxes and film one take from the hallway to the elevator.",
  },
  {
    id: "iris", name: "Iris Evans", handle: "@iris.paints", topic: "户外写生", topicEn: "Outdoor painting",
    video: "My Portable Watercolor Studio",
    followers: 97200, us: 77, engagement: 5.9, conversion: 2.9, fee: 735, fit: 75,
    angle: "把画板、颜料和小折凳送到公园写生点。",
    angleEn: "Move a painting board, paints and a stool to a park sketching spot.",
  },
  {
    id: "ethan", name: "Ethan Scott", handle: "@ethan.makes", topic: "庭院木工", topicEn: "Woodworking",
    video: "Building a Backyard Plant Shelf",
    followers: 217000, us: 82, engagement: 3.9, conversion: 2.9, fee: 970, fit: 70,
    angle: "把装好袋的五金配件与工具送到院内木工台。",
    angleEn: "Take packed hardware and tools out to the backyard workbench.",
  },
  {
    id: "layla", name: "Layla Khan", handle: "@layla.reads", topic: "亲子阅读", topicEn: "Family reading",
    video: "A Library Book Run for the Whole Family",
    followers: 195000, us: 80, engagement: 6.1, conversion: 3.3, fee: 860, fit: 61,
    angle: "在停车场用推车装好成袋图书，归还到社区图书馆。",
    angleEn: "Roll bags of books from the car to the local library.",
  },
  {
    id: "sean", name: "Sean Hayes", handle: "@sean.trailruns", topic: "越野跑步", topicEn: "Trail running",
    video: "Setting Up an Aid Station Before Sunrise",
    followers: 320000, us: 78, engagement: 4.6, conversion: 2.7, fee: 1340, fit: 76,
    angle: "把饮料箱和能量食品送到赛道旁的补给站。",
    angleEn: "Deliver drinks and snacks to a trail race aid station.",
  },
  {
    id: "nora", name: "Nora Davis", handle: "@nora.pours", topic: "咖啡餐车", topicEn: "Coffee carts",
    video: "Morning Prep at My Mobile Coffee Bar",
    followers: 122000, us: 84, engagement: 5.2, conversion: 3, fee: 780, fit: 78,
    angle: "把咖啡豆、纸杯和备用滤纸从库房送到餐车。",
    angleEn: "Roll beans, paper cups and filters from storage to the coffee cart.",
  },
  {
    id: "victor", name: "Victor Wang", handle: "@victor.citywalks", topic: "城市探店", topicEn: "City guides",
    video: "A Walking Tour of Downtown Pop-Ups",
    followers: 621000, us: 46, engagement: 3.8, conversion: 2, fee: 1580, fit: 50,
    angle: "展示街区快闪店之间运送陈列样品的路线。",
    angleEn: "Move display samples between downtown pop-up shops.",
  },
];

const throwBriefs: Record<string, [fit: number, angle: string, angleEn: string]> = {
  alex: [63, "清晨走出帐篷，披上针织毯喝咖啡。", "Wrap up in the throw for morning coffee outside the tent."],
  jamie: [69, "坐在看台上把针织毯搭在膝头，拍下流苏细节。", "Show the fringe as you drape the throw over your lap in the bleachers."],
  maya: [78, "傍晚野餐时，把针织毯从餐篮中取出披在肩上。", "Pull the throw from your picnic basket as the sun sets."],
  noah: [43, "园艺结束后在露台小憩，展示盖毯纹理。", "Show the knit texture during a patio break after gardening."],
  grace: [99, "对比阅读角布置前后，近拍扶手椅上的针织纹和流苏。", "Restyle a reading nook and zoom in on the knit and fringe over the armchair."],
  leo: [65, "在民宿窗边拍出自然光下的粗针织纹理。", "Film the chunky knit in the natural light by a cabin window."],
  zoe: [95, "全家电影夜开场，把针织毯铺在沙发上。", "Spread the throw on the couch for family movie night."],
  ryan: [38, "用针织毯搭配街头穿搭拍摄背景。", "Use the throw as a textured backdrop for a streetwear shoot."],
  ella: [68, "日落后在海边披上针织毯，拍下海风吹动流苏。", "Wrap up at sunset and catch the fringe moving in the ocean breeze."],
  ben: [45, "在钓鱼木屋的躺椅上铺好针织毯。", "Drape the throw over a recliner in the fishing cabin."],
  nina: [72, "把市集采购的手工抱枕和针织毯配成一组。", "Style handmade market cushions with a fringed throw."],
  marcus: [50, "把针织毯带到傍晚看台，近拍边缘流苏。", "Take the throw to the evening bleachers and zoom in on the fringe."],
  chloe: [83, "用针织毯给房车卡座换个布置，展示座位前后对比。", "Refresh the RV dinette by adding a throw and filming the before and after."],
  owen: [38, "演示休息区长凳的针织毯折叠与收纳。", "Fold and store a throw on the workshop lounge bench."],
  ava: [88, "给花园长椅搭配针织毯，拍下傍晚聚会场景。", "Layer the throw on a garden bench for a twilight party."],
  ivan: [40, "冲浪后换好衣服，在车尾披上针织毯看海。", "After changing, wrap up on the tailgate and watch the ocean."],
  lily: [90, "用同一张沙发展示有无流苏针织毯的布置差别。", "Show the same couch with and without a fringed throw."],
  diego: [47, "展示野餐后在长椅上盖毯看日落的镜头。", "End the cookout with a sunset shot under the throw on a bench."],
  ruby: [76, "为木屋的休息椅铺上针织毯，和爱犬一起入镜。", "Drape the throw on a cabin chair for a portrait with the dog."],
  liam: [70, "行程结束时把针织毯铺在旅馆床尾，拍摄织纹。", "Spread the throw across the foot of the motel bed and capture the knit."],
  mia: [53, "球赛结束后在场边把针织毯搭在肩头休息。", "Drape the throw over your shoulders after the game."],
  sam: [42, "利用比赛后的休息时间拍一条针织毯细节特写。", "Film the fringe up close while resting after a ride."],
  ana: [77, "挑选与鲜花同色系的针织毯，布置客厅窗边。", "Pair the throw with coordinating blooms in a window nook."],
  tyler: [48, "划船后在干燥的木屋露台铺开针织毯。", "Unfold the knit throw on the cabin porch after paddling."],
  hana: [91, "并排展示针织毯的纹路和流苏，分享适合搭配的布艺。", "Show the knit and fringe side by side with coordinating textiles."],
  theo: [70, "开箱后把针织毯铺在新家的第一张椅子上。", "Unpack the throw and place it over the first chair in the new home."],
  iris: [68, "把针织毯作为静物，先拍流苏再展示水彩成稿。", "Frame the fringe as a still life and reveal the finished watercolor."],
  ethan: [63, "用流苏毯装饰刚完成的木凳，拍下成品。", "Style the finished wooden bench with the fringed throw."],
  layla: [90, "亲子共读前在沙发上铺好针织毯，带出流苏细节。", "Arrange the throw on a reading sofa and show its fringe before story time."],
  sean: [43, "越野赛后在休息区披上针织毯。", "Rest under the throw in the recovery tent after a trail race."],
  nora: [76, "在窗边搭一条针织毯，和晨间手冲咖啡同框。", "Frame morning pour-over coffee with a knit throw by the window."],
  victor: [65, "在街角家居店用针织毯搭配展示椅。", "Style a shop display chair with the fringed knit throw."],
};

function rationale(row: Creator, affordable: boolean, goal: Goal, usFollowers: number) {
  const { fee, us, fit, conversion, engagement } = row;
  if (!affordable) return [`报价 $${fee}，超过当前预算。`, `The $${fee} quote exceeds the budget.`];
  if (us < 60) return [`美国受众仅占 ${us}%，本地覆盖有限。`, `Only ${us}% of followers are in the US.`];
  if (fit < 60) return [`场景匹配度 ${fit}/100，需确认拍摄方向。`, `Content fit is ${fit}/100. Check the concept first.`];
  if (goal === "orders") {
    return [`美国受众 ${us}%，历史点击成交率 ${conversion}%。`, `${us}% US audience, ${conversion}% historical click-to-order rate.`];
  }
  const audience = usFollowers.toLocaleString("en-US");
  return [`约 ${audience} 名美国粉丝，互动率 ${engagement}%。`, `About ${audience} US followers, ${engagement}% engagement.`];
}

export function rankCreators(budget: number, goal: Goal, item: Item = "wagon") {
  return creators.map(creator => {
    const { id, us, followers, fee, conversion, engagement } = creator;
    const [fit, angle, angleEn] = item === "throw" ? throwBriefs[id] : [creator.fit, creator.angle, creator.angleEn];
    const usFollowers = Math.round(followers * us / 100);
    // Demo benchmarks: 8% engagement, 5% conversion and 500k US followers earn full points.
    const activity = Math.min(1, engagement / 8);
    const score = Math.round(goal === "orders"
      ? 0.35 * fit + 0.25 * us + 30 * Math.min(1, conversion / 5) + 10 * activity
      : 0.2 * fit + 0.2 * us + 45 * Math.min(1, usFollowers / 500000) + 15 * activity);
    const affordable = fee <= budget;
    const row = { ...creator, fit, angle, angleEn };
    const [why, whyEn] = rationale(row, affordable, goal, usFollowers);
    return { ...row, score, affordable, why, whyEn };
  }).sort((a, b) => Number(b.affordable) - Number(a.affordable) || b.score - a.score);
}

// Compare feasible groups of one to three by total adjusted score, preferring the cheaper group on a tie.
export function recommend(
  budget: number, goal: Goal, fees?: Record<string, number>, prior: Record<string, number> = {}, item: Item = "wagon",
): string[] {
  if (!Number.isFinite(budget) || budget <= 0) return [];
  const ranked = rankCreators(budget, goal, item).map(({ id, score, fee }) => ({
    id, score: score + (prior[id] ?? 0), fee: fees ? fees[id] : fee,
  })).sort((a, b) => b.score - a.score);
  let best = { ids: [] as string[], score: 0, spend: 0 };
  const search = (start: number, ids: string[], score: number, spend: number) => {
    if (score > best.score || (score === best.score && spend < best.spend)) best = { ids, score, spend };
    if (ids.length === 3) return;
    for (let i = start; i < ranked.length; i++) {
      const row = ranked[i];
      if (!Number.isFinite(row.fee) || row.fee <= 0 || row.score <= 0) continue;
      const cost = spend + Math.round(row.fee * 100);
      if (cost <= Math.round(budget * 100)) search(i + 1, [...ids, row.id], score + row.score, cost);
    }
  };
  search(0, [], 0, 0);
  return best.ids;
}

// Post-publication data stays separate from ranking. Fees buy a single post;
// accepting a higher quote does not buy extra orders in the simulation.
const week: Record<string, [views: number, clicks: number, wagonOrders: number, throwOrders: number]> = {
  alex: [200000, 1800, 20, 14], jamie: [40000, 1250, 50, 25], maya: [156000, 1910, 39, 44],
  noah: [28500, 853, 31, 12], grace: [59000, 1630, 16, 69], leo: [195000, 1180, 28, 23],
  zoe: [35000, 912, 21, 38], ryan: [235000, 360, 0, 3],
  ella: [110000, 1610, 37, 22],
  ben: [53300, 930, 26, 9],
  nina: [88400, 1680, 39, 36],
  marcus: [146000, 1800, 31, 16],
  chloe: [122000, 1790, 45, 40],
  owen: [34700, 601, 14, 6],
  ava: [101000, 1348, 28, 44],
  ivan: [191000, 1154, 17, 12],
  lily: [136000, 1930, 26, 52],
  diego: [93500, 1304, 33, 13],
  ruby: [121000, 1640, 43, 38],
  liam: [168500, 1578, 23, 24],
  mia: [97400, 1170, 24, 14],
  sam: [43100, 678, 13, 7],
  ana: [52300, 952, 26, 22],
  tyler: [157600, 1593, 26, 12],
  hana: [78500, 1239, 23, 47],
  theo: [128000, 1745, 39, 31],
  iris: [40900, 627, 13, 16],
  ethan: [86100, 1093, 22, 17],
  layla: [92100, 1456, 22, 45],
  sean: [146000, 1321, 21, 10],
  nora: [61700, 984, 23, 26],
  victor: [227000, 1630, 18, 24],
};

export function performance(id: string, fee: number, round: number, item: Item = "wagon") {
  const sample = week[id];
  if (!Array.isArray(sample) || !Number.isFinite(fee) || fee <= 0) return { views: 0, clicks: 0, orders: 0 };
  const [views, clicks, wagonOrders, throwOrders] = sample;
  const scale = round <= 1 ? 1 : 1 + ((round + clicks) % 7 - 3) * 0.04;
  return {
    views: Math.round(views * scale), clicks: Math.round(clicks * scale),
    orders: Math.round((item === "wagon" ? wagonOrders : throwOrders) * scale),
  };
}

type Result = { id: string; fee: number; views: number; clicks: number; orders: number };
const round2 = (value: number) => Math.round(value * 100) / 100;

export function summarize(rows: Result[], price: number, goal: Goal) {
  const { views, clicks, orders, spend } = rows.reduce((sum, row) => ({
    views: sum.views + row.views, clicks: sum.clicks + row.clicks,
    orders: sum.orders + row.orders, spend: round2(sum.spend + row.fee),
  }), { views: 0, clicks: 0, orders: 0, spend: 0 });
  const revenue = round2(orders * price);
  const average = spend > 0 ? (goal === "orders" ? orders : views) / spend : 0;
  const prior: Record<string, number> = {};
  let winner: string | null = null;
  let best = 0;
  for (const row of rows) {
    const yieldPerDollar = row.fee > 0 ? (goal === "orders" ? row.orders : row.views) / row.fee : 0;
    // Each 10% above/below the blended result is worth +/-4 points, capped at 25.
    const delta = average && row.fee > 0 ? Math.round(40 * (yieldPerDollar / average - 1)) : 0;
    prior[row.id] = Math.max(-25, Math.min(25, delta));
    if (yieldPerDollar > best) {
      best = yieldPerDollar;
      winner = row.id;
    }
  }
  return {
    views, clicks, orders, spend, revenue, prior, winner,
    roas: spend ? round2(revenue / spend) : null, cpa: orders ? round2(spend / orders) : null,
  };
}
