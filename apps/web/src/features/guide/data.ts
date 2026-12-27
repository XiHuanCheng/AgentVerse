import { catalog, type Product } from "../../workbench/previews/catalog";
import type { Translate } from "../../workbench/previews/shared";

export type ThreadStatus = "needs_human" | "ai_active" | "converted";

export type MessageAttachment =
  | {
      kind: "image";
      caption: string;
      meta: string;
      palette: [string, string];
    }
  | {
      kind: "voice";
      duration: string;
      transcript: string;
    }
  | {
      kind: "product_card";
      sku: string;
      title: string;
      price: string;
      stockNote: string;
      cta: string;
    }
  | {
      kind: "payment_link";
      orderRef: string;
      amount: string;
      status: "paid" | "pending";
      label: string;
    }
  | {
      kind: "tracking_card";
      trackingNo: string;
      carrier: string;
      status: string;
      eta: string;
    };

export type ChatMessage = {
  id: string;
  sender: "buyer" | "ai" | "agent" | "system";
  senderLabel?: string;
  time: string;
  day?: string;
  lang?: string;
  text: string;
  translation?: string;
  readState?: "read" | "delivered";
  latency?: string;
  attachment?: MessageAttachment;
};

export type WhatsAppThread = {
  id: string;
  buyerName: string;
  initials: string;
  avatarTone: "emerald" | "slate" | "amber" | "violet" | "teal" | "rose";
  phone: string;
  country: string;
  city: string;
  timezone: string;
  lang: string;
  langLabel: string;
  status: ThreadStatus;
  unread: number;
  lastActive: string;
  online: boolean;
  windowLeft: string;
  source: string;
  customerTier: string;
  intent: string;
  intentScore: number;
  tags: string[];
  product: Product;
  orderId?: string;
  orderSummary?: string;
  orderAmount?: string;
  trackingId?: string;
  internalNote: string;
  suggestedReplies: Array<{
    id: string;
    label: string;
    text: string;
    translation: string;
  }>;
  messages: ChatMessage[];
};

export type ShipmentRecord = {
  id: string;
  buyerName: string;
  phone: string;
  product: Product;
  destination: string;
  carrier: string;
  statusLabel: string;
  eta: string;
  threadId: string;
  stages: string[];
};

export type GuideProductGuide = {
  product: Product;
  whatsappMentions: number;
  conversionRate: string;
  faqs: Array<{ q: string; a: string }>;
};

export function createGuideData(t: Translate): {
  wabaAccount: {
    name: string;
    phone: string;
    tier: string;
    quality: string;
  };
  metrics: Array<{ label: string; value: string; delta: string }>;
  threads: WhatsAppThread[];
  shipments: ShipmentRecord[];
  productGuides: GuideProductGuide[];
} {
  const products = catalog(t);

  const threads: WhatsAppThread[] = [
    {
      id: "wa-uk-hannah",
      buyerName: "Hannah Miller",
      initials: "HM",
      avatarTone: "amber",
      phone: "+44 7700 900412",
      country: t("英国", "United Kingdom"),
      city: t("伦敦", "London"),
      timezone: "GMT+0",
      lang: "en",
      langLabel: t("英语 · UK", "English · UK"),
      status: "needs_human",
      unread: 2,
      lastActive: "10:42",
      online: true,
      windowLeft: "23h 18m",
      source: t("Instagram Click-to-WhatsApp 广告", "Instagram Click-to-WhatsApp Ad"),
      customerTier: t("高意向新客", "High-intent prospect"),
      intent: t("组合优惠议价 · 尺码适配", "Bundle discount · Size fit"),
      intentScore: 89,
      tags: [t("待人工确认折扣", "Discount approval"), t("高客单组合", "Bundle cart"), t("宠物家庭", "Pet-friendly")],
      product: products[0],
      orderSummary: t("拟购：BP-18 通勤包 × 1 + PC-03 收纳套装 × 1", "Cart: BP-18 Backpack × 1 + PC-03 Cubes × 1"),
      orderAmount: "$44.00",
      internalNote: t("客户打算一次买两件送伴侣当圣诞后旅行装备，询问是否可以给 10% 组合折扣并确认伦敦 4 日达。", "Buyer wants 2 items for a trip and asked for a 10% bundle discount with 4-day London delivery."),
      suggestedReplies: [
        {
          id: "uk-r1",
          label: t("批准 8% 组合券并发链接", "Approve 8% bundle + link"),
          text: "Hi Hannah! Just checked with our store manager — we can do 8% off for the Metro Backpack + Packing Cubes bundle ($40.48 total, free UK tracked shipping, arrives in 3–4 working days to London). Want me to send the checkout link right here?",
          translation: t("嗨 Hannah！刚帮您向店长申请了 8% 组合折扣（通勤包 + 收纳套装合计 $40.48，英国免邮追踪快递，3-4 个工作日送达伦敦）。需要我现在把结账链接发给您吗？", "Approved 8% bundle offer ($40.48 total) with free 3–4 day UK tracked shipping."),
        },
        {
          id: "uk-r2",
          label: t("补充防水与电脑隔层实拍", "Share waterproof & laptop note"),
          text: "Both fit easily as a cabin personal item on BA / Ryanair, and the slate fabric has a water-repellent coating for London rain. Happy to reserve both sets from our UK warehouse today!",
          translation: t("两件都可以轻松作为英航/瑞安航空的随身行李登机，岩灰面料带防泼水涂层，伦敦雨天也没问题。今天可以直接为您从英国仓锁库存！", "Cabin-friendly on BA/Ryanair with water-repellent slate fabric; UK stock ready."),
        },
      ],
      messages: [
        {
          id: "m1",
          sender: "system",
          time: "10:28",
          day: t("今天", "Today"),
          text: t("客户通过 Instagram Click-to-WhatsApp 广告进入会话 · 已开启 24h WABA 客服窗口", "Entered via Instagram Click-to-WhatsApp Ad · 24h WABA window opened"),
        },
        {
          id: "m2",
          sender: "buyer",
          time: "10:29",
          lang: "en",
          text: "Hi! Saw your Slate Metro Backpack on IG. Does a 14-inch MacBook Pro fit, or only 13-inch? I commute on the Tube every day so need something super light 😅",
          translation: t("嗨！在 IG 上看到你们的岩灰通勤包。能装下 14 寸 MacBook Pro 吗，还是只能装 13 寸？我每天坐地铁通勤，想找个特别轻的 😅", "Asked whether a 14-inch MacBook Pro fits and noted daily Tube commute."),
        },
        {
          id: "m3",
          sender: "ai",
          senderLabel: t("AI 导购 · 1.6s", "AI Guide · 1.6s"),
          time: "10:29",
          lang: "en",
          readState: "read",
          text: "Hey Hannah! Good news — our BP-18 Metro Backpack weighs just 480g and the padded rear sleeve fits 13\" laptops snugly and also fits the slim 14\" MacBook Pro (up to 31.3 cm wide) without a bulky hard case.",
          translation: t("嗨 Hannah！好消息——BP-18 轻量通勤包净重仅 480g，背部加厚独立隔层专为 13 寸设计，同时也能装下不带厚保护壳的轻薄款 14 寸 MacBook Pro（宽度 31.3cm 以内）。", "Confirmed 480g weight and slim 14-inch MacBook Pro fit."),
          attachment: {
            kind: "product_card",
            sku: "BP-18",
            title: t("轻量通勤包 · 岩灰 18L", "Metro Backpack · Slate 18L"),
            price: "$28.00",
            stockNote: t("英国本地仓现货 · 768 件", "UK local stock · 768 in stock"),
            cta: t("查看商品详情", "View product"),
          },
        },
        {
          id: "m4",
          sender: "buyer",
          time: "10:35",
          lang: "en",
          text: "Oh nice!! Here's my current bag next to my laptop — it's falling apart lol. Also thinking of grabbing the bamboo packing cubes for my trip next Friday.",
          translation: t("哇不错！！这是我现在的包和电脑放一起的照片——已经快散架了哈哈。另外还想顺便买套青竹旅行收纳袋，下周五出差用。", "Shared photo of current bag and mentioned adding Bamboo Packing Cubes for Friday trip."),
          attachment: {
            kind: "image",
            caption: "IMG_4821.jpg · laptop_compare",
            meta: "1.4 MB · 10:35",
            palette: ["#dfe7ec", "#8da1ae"],
          },
        },
        {
          id: "m5",
          sender: "buyer",
          time: "10:42",
          lang: "en",
          text: "If I take both the backpack + packing cubes together, can you do 10% off? And will it definitely get to London before Thursday?",
          translation: t("如果我把通勤包和收纳套装一起买了，能给个 9 折吗？而且周四前肯定能送到伦敦吗？", "Requested 10% bundle discount and confirmation of delivery to London before Thursday."),
        },
        {
          id: "m6",
          sender: "system",
          time: "10:42",
          text: t("AI 触发人工接管提醒：客户申请超过自动授权上限（5%）的 10% 组合折扣，已生成建议话术等待确认", "Human handoff triggered: buyer requested 10% bundle discount (above 5% AI limit); draft reply ready"),
        },
      ],
    },
    {
      id: "wa-vn-minh",
      buyerName: "Minh Anh Nguyễn",
      initials: "MA",
      avatarTone: "emerald",
      phone: "+84 90 342 8819",
      country: t("越南", "Vietnam"),
      city: t("胡志明市", "Ho Chi Minh City"),
      timezone: "GMT+7",
      lang: "vi",
      langLabel: t("越南语 · VN", "Vietnamese · VN"),
      status: "ai_active",
      unread: 0,
      lastActive: "10:36",
      online: true,
      windowLeft: "22h 41m",
      source: t("独立站商品页 WhatsApp 悬浮窗", "Storefront WhatsApp Widget"),
      customerTier: t("团购潜力客", "Group-buy lead"),
      intent: t("清洗细节 · 3 件团购下单", "Cleaning care · 3-pack order"),
      intentScore: 92,
      tags: [t("AI 全程托管", "AI handled"), t("已发支付链接", "Checkout sent"), t("办公室团购", "Office group buy")],
      product: products[1],
      orderId: "VN-1610",
      orderSummary: t("BT-50 随行保温杯（杏黄 500mL）× 3", "BT-50 Travel Flask (Apricot 500mL) × 3"),
      orderAmount: "$32.40",
      trackingId: "VN-1610",
      internalNote: t("AI 已自动推送 3 件 9 折结账链接，客户已读消息，预计 15 分钟内付款。", "AI sent the 3-pack 10% off checkout link; message read by buyer."),
      suggestedReplies: [
        {
          id: "vn-r1",
          label: t("温和提醒链接有效期", "Gentle checkout reminder"),
          text: "Chào Minh Anh ạ, link thanh toán ưu đãi 3 bình vẫn còn hiệu lực trong 2 giờ nữa nhé. Nếu bạn cần đổi màu cho đồng nghiệp cứ nhắn shop hỗ trợ ngay ạ 😊",
          translation: t("Minh Anh 您好，3 个保温杯的优惠结账链接 2 小时内都有效哦。如果同事想换其他颜色随时告诉我，马上帮您调整 😊", "Reminder that the 3-flask checkout link stays valid for 2 hours; color swaps welcome."),
        },
      ],
      messages: [
        {
          id: "v1",
          sender: "system",
          time: "10:15",
          day: t("今天", "Today"),
          text: t("客户从独立站 BT-50 商品页发起 WhatsApp 咨询 · AI 导购自动接入", "Started WhatsApp chat from BT-50 product page · AI Guide connected"),
        },
        {
          id: "v2",
          sender: "buyer",
          time: "10:16",
          lang: "vi",
          text: "Shop ơi, bình giữ nhiệt màu mơ này có tháo được vòng đệm trên nắp để vệ sinh không? Mình hay uống cà phê sữa đá sợ bám mùi lắm.",
          translation: t("店家你好，这款杏黄色的保温杯，杯盖里的密封圈能拆下来洗吗？我经常喝冰炼乳咖啡，很怕留味道。", "Asked if the apricot flask lid gasket is removable for cleaning after iced coffee."),
        },
        {
          id: "v3",
          sender: "ai",
          senderLabel: t("AI 导购 · 1.4s", "AI Guide · 1.4s"),
          time: "10:16",
          lang: "vi",
          readState: "read",
          text: "Dạ có ạ! Vòng đệm silicon trên nắp BT-50 tháo rời rất dễ bằng tay, rửa riêng với nước ấm rồi lau khô lắp lại là không hề ám mùi cà phê đâu ạ. Thân inox 304 hai lớp giữ đá tới 12 tiếng luôn nhé.",
          translation: t("可以的！BT-50 杯盖上的硅胶密封圈徒手就能轻松拆下，温水洗净晾干后装回，完全不会残留咖啡味。双层 304 不锈钢杯身保冰可达 12 小时哦。", "Confirmed removable silicone gasket for easy cleaning and 12h cold retention."),
        },
        {
          id: "v4",
          sender: "buyer",
          time: "10:24",
          lang: "vi",
          text: "Ok ổn áp nha! Mấy chị cùng phòng cũng thích màu này, mua 3 cái có giảm thêm không shop?",
          translation: t("听起来很靠谱！办公室几个姐姐也很喜欢这个颜色，买 3 个还能再优惠点吗？", "Office colleagues also like the color; asked for a discount on 3 units."),
        },
        {
          id: "v5",
          sender: "ai",
          senderLabel: t("AI 导购 · 2.1s", "AI Guide · 2.1s"),
          time: "10:24",
          lang: "vi",
          readState: "read",
          text: "Mua 3 bình shop áp dụng ngay ưu đãi giảm 10% còn $32.40 (miễn phí giao nhanh nội thành TP.HCM, nhận hàng ngày mai). Mình gửi sẵn link đặt hàng cho bạn ở đây nha 👇",
          translation: t("买 3 个直接享 9 折优惠，合计 $32.40（胡志明市内免运费次日达）。已经帮您把下单链接发在下面啦 👇", "Applied 10% 3-pack discount ($32.40) with free next-day Ho Chi Minh City delivery and sent checkout link."),
          attachment: {
            kind: "payment_link",
            orderRef: "WA-CHK-8921",
            amount: "$32.40",
            status: "pending",
            label: t("WhatsApp 快捷结账 · BT-50 × 3（已含 9 折）", "WhatsApp Express Checkout · BT-50 × 3 (10% off)"),
          },
        },
        {
          id: "v6",
          sender: "buyer",
          time: "10:36",
          lang: "vi",
          text: "Để mình hỏi chị Lan chốt địa chỉ văn phòng rồi thanh toán liền nha 👍",
          translation: t("我问一下 Lan 姐确认好办公室地址就马上付款哈 👍", "Checking office address with colleague Lan before paying."),
        },
      ],
    },
    {
      id: "wa-th-nattapong",
      buyerName: "Nattapong S.",
      initials: "NS",
      avatarTone: "violet",
      phone: "+66 81 924 5530",
      country: t("泰国", "Thailand"),
      city: t("曼谷", "Bangkok"),
      timezone: "GMT+7",
      lang: "th",
      langLabel: t("泰语 · TH", "Thai · TH"),
      status: "ai_active",
      unread: 0,
      lastActive: "10:18",
      online: false,
      windowLeft: "21h 52m",
      source: t("订单短信 / 售后卡 WhatsApp 入口", "Order SMS / After-sales Card"),
      customerTier: t("已购买家 · 1 单", "Verified buyer · 1 order"),
      intent: t("物流催派 · 时效核实", "Delivery tracking · ETA check"),
      intentScore: 76,
      tags: [t("物流追踪", "Tracking"), t("AI 自动闭环", "AI resolved"), t("已安抚", "Reassured")],
      product: products[2],
      orderId: "TH-2018",
      orderSummary: t("PC-03 旅行收纳套装（青竹 3 件套）× 1", "PC-03 Packing Cubes (Bamboo Set of 3) × 1"),
      orderAmount: "$16.00",
      trackingId: "TH-2018",
      internalNote: t("已自动同步 Flash Express 曼谷分拨节点，客户满意，无需人工介入。", "Auto-synced Bangkok hub scan; buyer satisfied, no escalation needed."),
      suggestedReplies: [
        {
          id: "th-r1",
          label: t("签收后自动回访话术", "Post-delivery check-in"),
          text: "สวัสดีค่ะคุณณัฐพงศ์ หากได้รับพัสดุแล้วพบปัญหาใดๆ สามารถทักมาทาง WhatsApp นี้ได้ตลอดเลยนะคะ ขอให้เดินทางไปเชียงใหม่อย่างราบรื่นค่ะ ✈️",
          translation: t("Nattapong 您好，收到包裹后有任何问题随时通过这个 WhatsApp 联系我们，祝您清迈出差顺利 ✈️", "Let us know once received; have a smooth trip to Chiang Mai."),
        },
      ],
      messages: [
        {
          id: "t1",
          sender: "system",
          time: "10:11",
          day: t("今天", "Today"),
          text: t("系统已自动匹配手机号对应的历史订单 TH-2018（PC-03 旅行收纳套装）", "Matched phone number to order TH-2018 (PC-03 Packing Cubes)"),
        },
        {
          id: "t2",
          sender: "buyer",
          time: "10:12",
          lang: "th",
          text: "สวัสดีครับ เช็คพัสดุ TH-2018 ให้หน่อยครับ เห็นค้างอยู่ตั้งแต่เมื่อวาน วันศุกร์ผมต้องบินไปเชียงใหม่จะทันไหมครับ",
          translation: t("你好，帮我查一下 TH-2018 这个包裹，我看从昨天开始就没动静了，我周五要飞清迈来得及吗？", "Asked about parcel TH-2018 stuck since yesterday; flying to Chiang Mai on Friday."),
        },
        {
          id: "t3",
          sender: "ai",
          senderLabel: t("AI 导购 · 已调用物流 API", "AI Guide · Logistics API"),
          time: "10:12",
          lang: "th",
          readState: "read",
          text: "สวัสดีค่ะคุณณัฐพงศ์ ตรวจสอบให้เรียบร้อยแล้วนะคะ พัสดุ TH-2018 ถึงศูนย์คัดแยกกรุงเทพฯ เมื่อเวลา 13:45 น. และจัดเข้าคิวส่งรอบพรุ่งนี้เช้าช่วง 10:00–13:00 น. ทันก่อนเดินทางวันศุกร์แน่นอนค่ะ",
          translation: t("Nattapong 您好，已帮您核实完毕！包裹 TH-2018 已到达曼谷分拨中心，并已排入明天上午 10:00–13:00 的派送班次，周五出发前肯定能收到。", "Verified parcel arrived at Bangkok hub and scheduled for delivery tomorrow 10:00–13:00."),
          attachment: {
            kind: "tracking_card",
            trackingNo: "TH-2018",
            carrier: "Flash Express TH",
            status: t("已达曼谷分拨中心 · 等待本地派送", "At Bangkok hub · Awaiting local delivery"),
            eta: t("预计明日 10:00–13:00 送达", "ETA tomorrow 10:00–13:00"),
          },
        },
        {
          id: "t4",
          sender: "buyer",
          time: "10:18",
          lang: "th",
          text: "โล่งใจเลยครับ ขอบคุณมากครับ 🙏",
          translation: t("那我就放心了，非常感谢 🙏", "Relieved, thank you very much!"),
        },
      ],
    },
    {
      id: "wa-us-carlos",
      buyerName: "Carlos Mendoza",
      initials: "CM",
      avatarTone: "rose",
      phone: "+1 (512) 555-0194",
      country: t("美国", "United States"),
      city: t("奥斯汀", "Austin, TX"),
      timezone: "GMT-6",
      lang: "en",
      langLabel: t("英语 · US", "English · US"),
      status: "needs_human",
      unread: 1,
      lastActive: "09:54",
      online: false,
      windowLeft: "19h 05m",
      source: t("Shopify 独立站 Wholesale 咨询按钮", "Shopify Wholesale Inquiry"),
      customerTier: t("潜在小 B 渠道商", "B2B Wholesale Lead"),
      intent: t("60 台批发报价 · 定制贴标", "60-unit wholesale quote · Custom label"),
      intentScore: 94,
      tags: [t("B2B 大单", "Wholesale lead"), t("待人工报价", "Quote needed"), t("语音转文字", "Voice transcribed")],
      product: products[3],
      orderSummary: t("询盘：LT-02 便携露营灯（陶土色）× 60 台", "Inquiry: LT-02 Camp Lantern (Clay) × 60 pcs"),
      orderAmount: "~$1,056.00",
      internalNote: t("奥斯汀户外集合店店主，首单试采 60 台。需人工确认 50+ 台 FOB/DDP 阶梯价及外盒 Logo 贴标 MOQ。", "Austin outdoor shop owner requesting 60-unit trial order; needs human quote for DDP tier & box sticker MOQ."),
      suggestedReplies: [
        {
          id: "us-r1",
          label: t("发送 60 台阶梯报价单", "Send 60-unit tier quote"),
          text: "Hi Carlos! Thanks for the voice note. For 60 pcs of the LT-02 Clay Camp Lantern, our wholesale tier is $16.50/unit DDP to Austin (ships in 5 days, CE/FCC/UN38.3 docs included). Custom box sleeve stickers start at 50 pcs (+$0.40/unit). Should I email you a formal proforma invoice?",
          translation: t("嗨 Carlos！收到您的语音。60 台陶土色 LT-02 露营灯的批发价为 $16.50/台（含税送到奥斯汀，5 天内发出，附 CE/FCC/UN38.3 认证）。外盒贴标 50 件起订（+$0.40/台）。需要我发一份正式形式发票到您邮箱吗？", "60-unit wholesale quote at $16.50/unit DDP Austin + $0.40/unit custom sticker from 50 pcs."),
        },
      ],
      messages: [
        {
          id: "c1",
          sender: "system",
          time: "09:46",
          day: t("今天", "Today"),
          text: t("客户通过独立站 Wholesale 入口发起对话 · 已自动启用语音转写", "Started via Wholesale link · Voice transcription enabled"),
        },
        {
          id: "c2",
          sender: "buyer",
          time: "09:47",
          lang: "en",
          text: "",
          translation: t("（语音转写）嗨，我是奥斯汀一家户外装备集合店的老板。看到你们那款陶土色露营灯质感很棒，想先拿 60 台放店里试销。顺便确认下充电口是不是 USB-C，有没有 FCC 认证，还有能不能贴我们店里的外盒标？", "Voice transcript: Austin outdoor shop owner asking for 60 Clay lanterns, USB-C, FCC cert, and custom box sticker."),
          attachment: {
            kind: "voice",
            duration: "0:18",
            transcript: "Hey there, I run an outdoor gear boutique in Austin, Texas. Love the clay finish on your LT-02 camp lantern — looking to bring in 60 units for a spring test. Quick check: is it USB-C rechargeable, do you have FCC certs, and can we add our store sticker on the box?",
          },
        },
        {
          id: "c3",
          sender: "ai",
          senderLabel: t("AI 导购 · 2.3s", "AI Guide · 2.3s"),
          time: "09:48",
          lang: "en",
          readState: "read",
          text: "Hi Carlos! Great to connect with an Austin shop 🙌 Yes — the LT-02 Camp Lantern has a recessed USB-C charging port on the back of the base, 3-level rotary dimming, and full FCC / CE / UN38.3 battery documentation ready to share.",
          translation: t("嗨 Carlos！很高兴认识奥斯汀的同行 🙌 是的——LT-02 便携露营灯底座背面配有隐藏式 USB-C 充电口，支持旋钮三档调光，并且具备完整的 FCC / CE / UN38.3 电池认证文件可随时提供。", "Confirmed back-base USB-C port, 3-level dimmer, and FCC/CE/UN38.3 documentation."),
        },
        {
          id: "c4",
          sender: "buyer",
          time: "09:54",
          lang: "en",
          text: "Awesome. What's your landed wholesale price to Austin for 60 units, and lead time if we want custom box stickers?",
          translation: t("太棒了。60 台含税送到奥斯汀的批发价是多少？如果加定制外盒贴标交期要多久？", "Asked for 60-unit landed wholesale price to Austin and lead time with custom stickers."),
        },
        {
          id: "c5",
          sender: "system",
          time: "09:54",
          text: t("AI 已将此会话标记为「B2B 批发询盘」并分配给大客户经理跟进", "AI flagged thread as B2B Wholesale Lead and assigned to Key Account Manager"),
        },
      ],
    },
    {
      id: "wa-my-aisyah",
      buyerName: "Aisyah Rahman",
      initials: "AR",
      avatarTone: "teal",
      phone: "+60 12 684 3021",
      country: t("马来西亚", "Malaysia"),
      city: t("吉隆坡", "Kuala Lumpur"),
      timezone: "GMT+8",
      lang: "en",
      langLabel: t("英语 · MY", "English · MY"),
      status: "converted",
      unread: 0,
      lastActive: t("昨天 22:15", "Yesterday 22:15"),
      online: false,
      windowLeft: "11h 12m",
      source: t("老客复购 · WhatsApp 历史会话", "Returning customer · WhatsApp"),
      customerTier: t("VIP 老客 · 累计 3 单", "VIP Repeat · 3 orders"),
      intent: t("复购成交 · 已付款", "Repeat purchase · Paid"),
      intentScore: 100,
      tags: [t("AI 自动成单", "AI converted"), t("老客复购", "Repeat buyer"), t("已付款", "Paid")],
      product: products[0],
      orderId: "MY-8841",
      orderSummary: t("BP-18 轻量通勤包（岩灰 18L）× 1", "BP-18 Metro Backpack (Slate 18L) × 1"),
      orderAmount: "$28.00",
      trackingId: "JP-4317",
      internalNote: t("已于昨晚 22:12 通过 WhatsApp 结账链接付款，仓库今日上午已打包完毕。", "Paid via WhatsApp checkout link at 22:12 yesterday; packed at warehouse this morning."),
      suggestedReplies: [
        {
          id: "my-r1",
          label: t("推送已打包发货通知", "Send packed notification"),
          text: "Hi Aisyah! Quick update — your order MY-8841 is packed and waiting for courier pickup today. I'll drop the tracking link right here once scanned!",
          translation: t("嗨 Aisyah！同步一下进展——您的订单 MY-8841 已经打包完成，今天等待快递员揽收，扫描后我第一时间把物流链接发在这里！", "Order MY-8841 is packed and awaiting courier pickup today."),
        },
      ],
      messages: [
        {
          id: "a1",
          sender: "buyer",
          time: "22:04",
          day: t("昨天", "Yesterday"),
          lang: "en",
          text: "Hi again! Loved the travel flask from last month. Thinking of getting the Metro Backpack for work — can it fit my 13\" MacBook Air + folding umbrella + the 500ml flask?",
          translation: t("又来找你们啦！上个月买的保温杯超好用。想再入一个通勤包上班背，能同时装下 13 寸 MacBook Air + 折叠伞 + 500ml 保温杯吗？", "Repeat buyer asking if BP-18 fits 13\" MacBook Air, umbrella, and 500ml flask."),
        },
        {
          id: "a2",
          sender: "ai",
          senderLabel: t("AI 导购 · 1.5s", "AI Guide · 1.5s"),
          time: "22:04",
          lang: "en",
          readState: "read",
          text: "Welcome back Aisyah! 😊 Yes, easily — your 13\" MacBook Air goes in the padded back sleeve, and both side stretch pockets hold your 500ml flask on one side and a folding umbrella on the other without crowding the 18L main compartment.",
          translation: t("欢迎回来 Aisyah！😊 完全没问题——13 寸 MacBook Air 放背部加厚电脑仓，两侧弹力袋刚好一边放 500ml 保温杯、一边放折叠伞，完全不占 18L 主仓空间。", "Confirmed laptop sleeve + dual side stretch pockets for flask and umbrella."),
        },
        {
          id: "a3",
          sender: "ai",
          senderLabel: t("AI 导购 · 自动发单", "AI Guide · Checkout"),
          time: "22:12",
          lang: "en",
          readState: "read",
          text: "Payment received! Thank you so much Aisyah — order MY-8841 is confirmed and queued for morning dispatch.",
          translation: t("已收到付款！非常感谢 Aisyah——订单 MY-8841 已确认，已排入今早发货批次。", "Order MY-8841 confirmed after payment."),
          attachment: {
            kind: "payment_link",
            orderRef: "MY-8841",
            amount: "$28.00",
            status: "paid",
            label: t("已支付 · BP-18 轻量通勤包 × 1", "Paid · BP-18 Metro Backpack × 1"),
          },
        },
        {
          id: "a4",
          sender: "buyer",
          time: "22:15",
          lang: "en",
          text: "Super smooth, thanks!!",
          translation: t("太丝滑了，谢谢！！", "Super smooth, thanks!"),
        },
      ],
    },
    {
      id: "wa-de-lukas",
      buyerName: "Lukas Weber",
      initials: "LW",
      avatarTone: "slate",
      phone: "+49 151 2340 8891",
      country: t("德国", "Germany"),
      city: t("慕尼黑", "Munich"),
      timezone: "GMT+1",
      lang: "de",
      langLabel: t("德语 · DE", "German · DE"),
      status: "ai_active",
      unread: 0,
      lastActive: t("昨天 19:40", "Yesterday 19:40"),
      online: false,
      windowLeft: "08h 37m",
      source: t("Google Shopping 独立站引流", "Google Shopping Storefront"),
      customerTier: t("售前咨询新客", "Pre-sale prospect"),
      intent: t("欧盟退换货政策 · 净重确认", "EU return policy · Weight check"),
      intentScore: 68,
      tags: [t("德语自动接待", "German AI"), t("欧盟仓发货", "EU warehouse")],
      product: products[0],
      internalNote: t("客户重点关注欧盟本地退货成本，AI 已明确说明德国本地仓 14 天免费退换。", "Buyer asked about EU return shipping; AI confirmed 14-day local German return hub."),
      suggestedReplies: [
        {
          id: "de-r1",
          label: t("发送德语首单 5% 优惠码", "Send 5% DE welcome code"),
          text: "Hallo Lukas, falls du dich für den BP-18 entscheidest: mit dem Code WILLKOMMEN5 bekommst du 5% Rabatt auf deine erste Bestellung – Versand direkt aus unserem EU-Lager.",
          translation: t("你好 Lukas，如果你决定入手 BP-18，使用优惠码 WILLKOMMEN5 首单可享 95 折，直接从欧盟仓发出。", "Offer 5% welcome code WILLKOMMEN5 shipping directly from EU warehouse."),
        },
      ],
      messages: [
        {
          id: "d1",
          sender: "buyer",
          time: "19:38",
          day: t("昨天", "Yesterday"),
          lang: "de",
          text: "Hallo, wie schwer ist der BP-18 Rucksack genau und wie läuft eine Rücksendung aus Deutschland ab?",
          translation: t("你好，BP-18 背包准确有多重？另外从德国退货是怎么操作的？", "Asked exact weight of BP-18 backpack and German return process."),
        },
        {
          id: "d2",
          sender: "ai",
          senderLabel: t("AI 导购 · 1.9s", "AI Guide · 1.9s"),
          time: "19:38",
          lang: "de",
          readState: "read",
          text: "Hallo Lukas! Der BP-18 wiegt genau 480 g (18 L Volumen). Für Deutschland bieten wir 14 Tage kostenlose Rücksendung über unser lokales Rücksendelager in Frankfurt an – ein vorfrankiertes DHL-Etikett ist auf Anfrage sofort verfügbar.",
          translation: t("你好 Lukas！BP-18 净重正好 480g（18L 容量）。德国地区支持 14 天免费退换，直接退回我们在法兰克福的本地退货仓，需要时可立即提供预付费 DHL 退货面单。", "Confirmed 480g weight and 14-day free return to Frankfurt hub with prepaid DHL label."),
        },
        {
          id: "d3",
          sender: "buyer",
          time: "19:40",
          lang: "de",
          text: "Perfekt, danke für die schnelle Antwort!",
          translation: t("完美，谢谢这么快的回复！", "Perfect, thanks for the quick reply!"),
        },
      ],
    },
  ];

  const shipments: ShipmentRecord[] = [
    {
      id: "TH-2018",
      buyerName: "Nattapong S.",
      phone: "+66 81 924 5530",
      product: products[2],
      destination: t("曼谷", "Bangkok"),
      carrier: "Flash Express TH",
      statusLabel: t("等待本地配送", "Awaiting local delivery"),
      eta: t("明日 10:00–13:00", "Tomorrow 10:00–13:00"),
      threadId: "wa-th-nattapong",
      stages: [
        t("09:12　清迈仓出库", "09:12　Departed Chiang Mai"),
        t("13:45　到达曼谷分拨中心", "13:45　Arrived at Bangkok hub"),
        t("13:51　等待本地配送", "13:51　Awaiting local delivery"),
      ],
    },
    {
      id: "VN-1610",
      buyerName: "Minh Anh Nguyễn",
      phone: "+84 90 342 8819",
      product: products[1],
      destination: t("河内", "Hanoi"),
      carrier: "Giao Hàng Nhanh",
      statusLabel: t("买家已签收", "Signed by buyer"),
      eta: t("已签收", "Delivered"),
      threadId: "wa-vn-minh",
      stages: [
        t("08:35　河内仓出库", "08:35　Departed Hanoi warehouse"),
        t("09:40　配送员已取件", "09:40　With courier"),
        t("12:05　买家已签收", "12:05　Signed by buyer"),
      ],
    },
    {
      id: "JP-4317",
      buyerName: "Aisyah Rahman",
      phone: "+60 12 684 3021",
      product: products[0],
      destination: t("吉隆坡 / 京都仓转运", "Kuala Lumpur / Osaka hub"),
      carrier: "DHL eCommerce",
      statusLabel: t("打包完成，等待揽收", "Packed, awaiting collection"),
      eta: t("预计 3 天内送达", "ETA in 3 days"),
      threadId: "wa-my-aisyah",
      stages: [
        t("11:02　订单确认", "11:02　Order confirmed"),
        t("11:23　大阪仓拣货", "11:23　Picked at Osaka warehouse"),
        t("13:34　打包完成，等待揽收", "13:34　Packed, awaiting collection"),
      ],
    },
  ];

  const productGuides: GuideProductGuide[] = [
    {
      product: products[0],
      whatsappMentions: 48,
      conversionRate: "21.4%",
      faqs: [
        { q: t("能装 14 寸 MacBook Pro 吗？", "Fits 14\" MacBook Pro?"), a: t("可装轻薄款 14 寸（宽度 ≤ 31.3 cm），13 寸机型带保护壳也可轻松放入。", "Fits slim 14\" (≤ 31.3 cm wide); 13\" fits even with a sleeve.") },
        { q: t("雨天防泼水吗？", "Water-repellent in rain?"), a: t("表层采用防泼水涂层，日常通勤小雨可直接擦干。", "Water-repellent outer fabric handles daily light rain.") },
      ],
    },
    {
      product: products[1],
      whatsappMentions: 39,
      conversionRate: "26.8%",
      faqs: [
        { q: t("密封圈可以拆下来洗吗？", "Removable lid gasket?"), a: t("食品级硅胶密封圈可徒手拆洗，不串味、不漏水。", "Food-grade silicone gasket removes by hand for odor-free cleaning.") },
        { q: t("保冷保热多久？", "Hot/cold retention?"), a: t("双层 304 不锈钢，保冷 12 小时、保温 6 小时。", "Double-wall 304 steel keeps drinks cold 12h or hot 6h.") },
      ],
    },
    {
      product: products[2],
      whatsappMentions: 24,
      conversionRate: "18.9%",
      faqs: [
        { q: t("适合 20 寸登机箱吗？", "Fits 20\" carry-on?"), a: t("三件套专为 20–24 寸行李箱设计，刚好铺满单侧箱体。", "Sized for 20–24\" luggage, filling one side cleanly.") },
      ],
    },
    {
      product: products[3],
      whatsappMentions: 31,
      conversionRate: "19.2%",
      faqs: [
        { q: t("充电接口和认证？", "Charging port & certs?"), a: t("底座背面 USB-C 接口，具备 FCC / CE / UN38.3 完整认证。", "Rear-base USB-C port with full FCC, CE, and UN38.3 certs.") },
      ],
    },
  ];

  return {
    wabaAccount: {
      name: "Ruihe Home Official",
      phone: "+86 755 8692 4108",
      tier: t("WABA API 已连接 · 绿标认证", "WABA API Live · Verified"),
      quality: t("账号评级：高（绿色）", "Quality: High (Green)"),
    },
    metrics: [
      { label: t("24h 活跃会话", "Active 24h chats"), value: "14", delta: t("待人工 2", "2 handoffs") },
      { label: t("AI 自动接待率", "AI auto-resolve"), value: "84.6%", delta: "+3.2%" },
      { label: t("今日 WhatsApp 成单", "WA orders today"), value: "9", delta: "$1,428" },
      { label: t("平均首次响应", "Avg first reply"), value: "1.9s", delta: t("真人感拟态", "Natural pace") },
    ],
    threads,
    shipments,
    productGuides,
  };
}
