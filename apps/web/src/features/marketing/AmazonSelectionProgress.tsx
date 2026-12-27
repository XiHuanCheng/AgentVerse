import { memo, useEffect, useId, useState } from "react";
import { Check, ChevronsRight, ScanSearch, Sparkles } from "lucide-react";
import type { AmazonBatch, AmazonPick } from "./amazonTypes";
import type { Translate } from "./types";
import css from "./amazonProgress.module.css";

const duration = 6_000;

// Keep the illustration independent of the clock. Only the CSS transforms
// move the package, the scan plane and the four catalog photos.
const Scanner = memo(function Scanner({ picks }: { picks: AmazonPick[] }) {
  const id = useId();
  const paint = (part: string) => "url(#" + id + part + ")";
  const photos = picks.slice(0, 4).map(pick => pick.product);
  return <div className={css.scanner} aria-hidden="true">
    <svg viewBox="0 0 640 240" fill="none">
      <defs>
        <linearGradient id={id + "left"} x2="0.35" y2="1">
          <stop stopColor="#ffad51"/><stop offset="1" stopColor="#ff5a1e"/>
        </linearGradient>
        <linearGradient id={id + "right"} x2="0.8" y2="1">
          <stop stopColor="#ff7432"/><stop offset="1" stopColor="#c63016"/>
        </linearGradient>
        <linearGradient id={id + "lid"} x2="0.75" y2="1">
          <stop stopColor="#fff1b4"/><stop offset="1" stopColor="#ffa044"/>
        </linearGradient>
        <linearGradient id={id + "line"}>
          <stop stopColor="#64ceff" stopOpacity="0"/><stop offset=".26" stopColor="#7eeeff"/>
          <stop offset=".5" stopColor="white"/><stop offset=".74" stopColor="#7eeeff"/>
          <stop offset="1" stopColor="#64ceff" stopOpacity="0"/>
        </linearGradient>
        <radialGradient id={id + "halo"}>
          <stop stopColor="#ffb03b" stopOpacity=".95"/><stop offset=".55" stopColor="#fd6d30" stopOpacity=".35"/>
          <stop offset="1" stopColor="#e53448" stopOpacity="0"/>
        </radialGradient>
        <path id={id + "star"} d="M0 -10 Q1 -1 9 0 Q1 1 0 10 Q-1 1 -9 0 Q-1 -1 0 -10" fill="#ffdf9a"/>
      </defs>
      <g stroke="#7cbeff" strokeOpacity=".28">
        <ellipse cx="320" cy="127" rx="264" ry="84" transform="rotate(-6 320 127)" strokeDasharray="2 7" className={css.orbit}/>
        <ellipse cx="320" cy="127" rx="227" ry="66" transform="rotate(9 320 127)"/>
        <ellipse cx="320" cy="127" rx="210" ry="55" transform="rotate(-9 320 127)" stroke="#ffb17b" strokeOpacity=".52"/>
        <ellipse cx="320" cy="129" rx="164" ry="66" strokeDasharray="18 7 3 5" className={css.orbit}/>
      </g>
      <g className={css.sparks}>
        <use href={"#" + id + "star"} x="217" y="62"/><use href={"#" + id + "star"} x="402" y="42"/>
        <use href={"#" + id + "star"} x="443" y="142"/>
        <circle cx="140" cy="65" r="3" fill="#a2f3ff"/><circle cx="445" cy="197" r="3" fill="#8edbff"/>
        <circle cx="188" cy="192" r="3" fill="#ff9864"/><circle cx="511" cy="75" r="3" fill="#ffb078"/>
      </g>
      <ellipse cx="320" cy="192" rx="120" ry="35" fill={paint("halo")}/>
      {[63, 86, 108].map((r, i) => <ellipse key={r} cx="320" cy="190" rx={r} ry={r / 4.2}
        stroke="#ffb564" opacity={.9 - i * .25} strokeWidth={i ? 1 : 2}
        strokeDasharray={i === 1 ? "26 5 3 7" : undefined} className={css.orbit}/>)}
      <g className={css.box}>
        <g stroke="#ffc28c" strokeWidth="1.6" strokeLinejoin="round">
          <path d="M258 76 320 45 382 76 320 108Z" fill={paint("lid")}/>
          <path d="M258 76 320 108V176L258 144Z" fill={paint("left")}/>
          <path d="M382 76 320 108V176L382 144Z" fill={paint("right")}/>
        </g>
        <path d="M280 65 297 56.5 359 88V116L354 114 349 120 343 119V96Z" fill="#fff4ca" opacity=".92"/>
        <path d="M259 77 320 109 381 77 M320 109V174" stroke="#ffdf9b" strokeWidth="2"/>
        <g transform="translate(268 114) skewY(27)">
          <rect width="29" height="21" rx="2" fill="#fff4d8"/>
          <path d="M4 4H16M4 8H24M4 12V17M7 12V17M11 12V17M13 12V17M16 12V17M21 12V17M23 12V17" stroke="#ad5019" strokeWidth="1.2"/>
        </g>
        <path d="M353 146 370 137 M357 140V129L354 134 M357 129 360 131 M366 135V124L363 129 M366 124 369 126"
          stroke="#ffcc99" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
      </g>
      <g className={css.beam}>
        <path d="M190 87H450" stroke={paint("line")} strokeWidth="2.5"/>
        <path d="M180 87H460" stroke={paint("line")} strokeWidth="10" opacity=".16"/>
      </g>
    </svg>
    {photos.map((item, i) => item && <img key={item.id} src={item.imageUrl} data-index={i} alt=""/>)}
  </div>;
});

export function AmazonSelectionProgress({ batch, picks, t, finish }: {
  batch: AmazonBatch; picks: AmazonPick[]; t: Translate; finish(): void;
}) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const start = performance.now();
    const tick = window.setInterval(() => setElapsed(performance.now() - start), 60);
    const done = window.setTimeout(finish, duration);
    return () => { window.clearInterval(tick); window.clearTimeout(done); };
  }, [finish]);
  const percent = Math.min(99, Math.floor(elapsed * 100 / duration));
  const phase = Math.min(2, Math.floor(elapsed * 3 / duration));
  const count = batch.samples.length;
  const reviews = batch.samples.reduce((n, s) => n + s.positive.length + s.negative.length, 0);
  const steps = [
    [t("归并竞品", "Group styles"), t("正在识别同款竞品", "Grouping similar listings"),
      t("比对 " + count + " 个 ASIN 的标题、规格和评价数", "Comparing titles, sizes and review counts across " + count + " ASINs")],
    [t("提炼需求", "Find needs"), t("正在提炼买家需求", "Finding buyer needs"),
      reviews ? t("结合商品卖点与 " + reviews + " 条买家反馈，寻找共同需求", "Comparing product claims with " + reviews + " review excerpts")
        : t("暂无评价原文，依据标题和已有卖点分析", "Using titles and available features only. No reviews in this batch.")],
    [t("匹配商品", "Rank matches"), t("正在匹配自家商品", "Ranking your products"),
      t("按用途和卖点排序，核对规格、库存与利润门槛", "Checking use, features, variants, stock and profit floors")],
  ];
  return <div className={css.stage}>
    <div className={css.toolbar}>
      <span><ScanSearch size={16}/>{batch.settings.site === "JP" ? t("日本站", "Japan") : t("美国站", "US")}
        {" · "}{batch.demo ? t("模拟竞品", "Sample data") : batch.fromLibrary ? t("竞品库", "Library") : t("插件导入", "Import")}</span>
      <button type="button" onClick={finish}>{t("跳过", "Skip")}<ChevronsRight size={15}/></button>
    </div>
    <Scanner picks={picks}/>
    <div className={css.status} role="status" aria-atomic="true">
      <div key={phase}><strong><Sparkles size={21}/>{steps[phase][1]}</strong>
        <p>{steps[phase][2]}</p></div>
    </div>
    <div className={css.meter}>
      <div className={css.track} role="progressbar" aria-label={t("选品进度", "Selection progress")}
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <div style={{ width: percent + "%" }}/>
      </div>
      <b aria-hidden="true">{percent}%</b>
      <div className={css.steps}>
        {steps.map(([title], i) => <span key={i} aria-current={i === phase ? "step" : undefined} data-done={i < phase}>
          {i < phase ? <Check size={13}/> : <i/>}{title}
        </span>)}
      </div>
    </div>
  </div>;
}
