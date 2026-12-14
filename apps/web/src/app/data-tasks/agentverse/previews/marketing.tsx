import { Artwork, catalog } from "./catalog";
import { Explorer, Facts, type Tabs, type Translate } from "./shared";
import css from "./preview.module.css";

function time(seconds: number) {
  return [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, "0")).join(":");
}

export function marketingTabs(t: Translate): Tabs {
  const products = catalog(t);
  const posts = [
    {
      product: products[0], title: t("通勤包里装什么", "What's in my bag?"), lang: "ja",
      channel: t("日本 · Instagram", "Japan · Instagram"),
      copy: "ノートパソコンもボトルも、定位置へ。毎日の通勤にちょうどいい18L。",
      translation: t("电脑、水杯各有位置。18 升，装下日常通勤所需。", "A place for your laptop and bottle. 18 liters for the daily commute."),
      format: "JPG · 1440 × 1800",
    },
    {
      product: products[1], title: t("把清晨带上路", "Morning to go"), lang: "vi",
      channel: t("越南 · TikTok Shop", "Vietnam · TikTok Shop"),
      copy: "Mang theo 500 ml cà phê cho buổi sáng. Nắp có vòng đệm tháo rời, dễ vệ sinh.",
      translation: t("装上 500 毫升晨间咖啡。杯盖密封圈可拆卸，方便清洗。", "Take 500 ml of morning coffee with you. The removable gasket makes cleanup simple."),
      format: "MP4 · 00:24",
    },
    {
      product: products[2], title: t("一只行李箱，三个分区", "One suitcase, three zones"), lang: "th",
      channel: t("泰国 · Shopee", "Thailand · Shopee"),
      copy: "แยกเสื้อผ้าและสายชาร์จให้เป็นระเบียบด้วยกระเป๋าจัดเก็บ 3 ขนาด",
      translation: t("三种尺寸的收纳袋，衣物和充电线各归其位。", "Organize clothes and cables with packing cubes in three sizes."),
      format: "JPG · 1600 × 1600",
    },
    {
      product: products[3], title: t("帐篷里的暖光", "A soft glow after dark"), lang: "ja",
      channel: t("日本 · TikTok Shop", "Japan · TikTok Shop"),
      copy: "テントで過ごす夜に。明るさを3段階から選べるコンパクトなランタン。",
      translation: t("帐篷里的夜晚，便携露营灯提供三档亮度。", "A compact lantern with three settings for nights in the tent."),
      format: "MP4 · 00:31",
    },
  ];
  const clips = [
    { start: 42, end: 65, post: posts[0], text: t("先放入 13 英寸电脑，再放水杯和雨伞。一个镜头展示隔层，也能看清包的厚度。", "Pack a 13-inch laptop, a bottle and an umbrella in one shot to show the sleeve and bag depth.") },
    { start: 148, end: 172, post: posts[1], text: t("旋开杯盖，取下密封圈。近距离演示拆洗步骤，结尾给出重新安装的特写。", "Unscrew the lid and remove the gasket. Show cleaning in close-up, then refit the seal.") },
    { start: 286, end: 317, post: posts[3], text: t("关掉帐篷主灯，缓慢旋转旋钮。在相同机位下展示三档亮度的实际差别。", "Dim the tent and slowly turn the dial. Use a fixed camera position to compare three levels of brightness.") },
  ];
  return [
    [t("素材库", "Assets"),
      <Explorer t={t} gallery label={t("搜索素材或渠道", "Find asset or channel")}
        rows={posts.map(p => ({ name: p.title, description: p.channel, leading: <Artwork product={p.product} /> }))}>
        {i => {
          const p = posts[i];
          return <>
            <h2>{p.title}</h2>
            <Facts entries={[[t("关联商品", "Product"), p.product.name], [t("素材规格", "Format"), p.format]]} />
            <h3>{p.channel}</h3><blockquote lang={p.lang}>{p.copy}</blockquote>
            <h3>{t("文案译文", "Translation")}</h3><p>{p.translation}</p>
          </>;
        }}
      </Explorer>],
    [t("商品上架", "Listings"),
      <Explorer t={t} label={t("搜索商品或渠道", "Find product or channel")}
        rows={posts.map(p => ({ name: p.product.name, description: p.channel, leading: <Artwork product={p.product} /> }))}>
        {i => {
          const p = posts[i];
          return <>
            <div className={css.heading}><h2>{p.product.name}</h2><span className={css.warm}>{t("待审核", "In review")}</span></div>
            <p>{p.product.id} · {p.product.spec}</p>
            <h3>{t("本地化文案", "Localized copy")} · {p.channel}</h3><blockquote lang={p.lang}>{p.copy}</blockquote>
            <h3>{t("核对项", "Checklist")}</h3>
            <p>{t("商品规格和素材已匹配。发布前需确认当地售价、配送范围及库存。", "Specifications match the asset. Verify local price, shipping coverage and inventory before publishing.")}</p>
          </>;
        }}
      </Explorer>],
    [t("直播切片", "Live clips"),
      <Explorer t={t} label={t("搜索片段或时间", "Find clip or timestamp")}
        rows={clips.map(c => ({ name: c.post.title, description: time(c.start) + " – " + time(c.end), leading: <Artwork product={c.post.product} /> }))}>
        {i => {
          const clip = clips[i];
          return <>
            <div className={css.heading}><h2>{clip.post.title}</h2><small>{time(clip.end - clip.start)}</small></div>
            <div className={css.product}><Artwork product={clip.post.product} /></div>
            <figure>
              <figcaption>{t("出行好物直播", "Travel essentials live")} · {time(clip.start)} – {time(clip.end)}</figcaption>
              <div className={css.tracks} aria-hidden>
                {clips.map((c, n) => <span key={c.start} data-selected={i === n}
                  style={{ left: c.start / 360 * 100 + "%", width: (c.end - c.start) / 360 * 100 + "%" }} />)}
              </div>
              <div className={css.axis}><span>00:00</span><span>06:00</span></div>
            </figure>
            <h3>{t("画面要点", "Shot notes")}</h3><p>{clip.text}</p>
          </>;
        }}
      </Explorer>],
  ];
}
