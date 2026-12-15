import React from "react";
import type { Translate } from "./shared";
import css from "./preview.module.css";

// All four views refer to the same local samples. No real catalog or order IDs.
export function catalog(t: Translate) {
  return [
    {
      id: "BP-18", name: t("轻量通勤包", "Metro backpack"), stock: 768, price: 28,
      spec: t("岩灰 · 18 L · 480 g", "Slate · 18 L · 480 g"),
      detail: t("背部设有独立电脑隔层，可收纳 13 英寸笔记本。两侧弹力口袋可放水杯。", "Separate sleeve for a 13-inch laptop, with stretch bottle pockets on both sides."),
    },
    {
      id: "BT-50", name: t("随行保温杯", "Travel flask"), stock: 1240, price: 12,
      spec: t("杏黄 · 500 mL · 260 g", "Apricot · 500 mL · 260 g"),
      detail: t("双层不锈钢杯身，杯盖带可拆卸密封圈。旋开杯盖即可清洗。", "Double-wall stainless steel with a removable lid gasket. Unscrew the lid for cleaning."),
    },
    {
      id: "PC-03", name: t("旅行收纳套装", "Packing cubes"), stock: 392, price: 16,
      spec: t("青竹 · 3 件套 · 210 g", "Bamboo · Set of 3 · 210 g"),
      detail: t("大中小三种规格，衣物和充电线分区收纳。网布侧面方便快速辨认。", "Three sizes to separate clothes from cables. Mesh sides keep the contents visible."),
    },
    {
      id: "LT-02", name: t("便携露营灯", "Camp lantern"), stock: 215, price: 22,
      spec: t("陶土 · 3 档亮度 · 320 g", "Clay · 3 levels · 320 g"),
      detail: t("旋钮调节三档亮度，折叠提手可悬挂。USB-C 接口位于底座背面。", "Three brightness settings, a folding hanger and a USB-C port on the back of the base."),
    },
  ] as const;
}

export type Product = ReturnType<typeof catalog>[number];

const illustrations = {
  "BP-18": <g>
    <rect width="180" height="120" fill="#e2e9f0" />
    <path d="m0 106 180-64v78H0" fill="#ccdae6" />
    <ellipse cx="99" cy="101" rx="44" ry="5" fill="#576879" opacity=".18" />
    <path d="M80 29V19q10-5 20 0v10" stroke="#2f444e" strokeWidth="5" fill="none" />
    <rect x="57" y="24" width="68" height="76" rx="21" fill="#324857" />
    <rect x="57" y="24" width="60" height="76" rx="19" fill="#48606f" />
    <path d="M61 52q0-21 16-21h20q15 0 15 21" stroke="#93a9b3" strokeWidth="1.4" fill="none" />
    <rect x="63" y="62" width="48" height="31" rx="7" fill="#2a4352" />
    <path d="M67 70h40" stroke="#93a9b3"/><path d="M101 70v6" stroke="#e6aa66" strokeWidth="2"/>
    <path d="M81 43h12v8H81z" fill="#e0b079" />
  </g>,
  "BT-50": <g>
    <rect width="180" height="120" fill="#faecd9" />
    <circle cx="126" cy="32" r="68" fill="#f7dfbd" />
    <ellipse cx="100" cy="101" rx="34" ry="4" fill="#956235" opacity=".2" />
    <rect x="70" y="24" width="40" height="78" rx="9" fill="#c58341" />
    <rect x="70" y="24" width="35" height="78" rx="9" fill="#eaa458" />
    <rect x="70" y="16" width="40" height="18" rx="4" fill="#865232" />
    <rect x="70" y="16" width="35" height="18" rx="4" fill="#ab6736" />
    <path d="M72 37h36" stroke="#fff1dc" strokeWidth="2" />
    <path d="M76 42v45" stroke="#f7bf84" strokeWidth="3" strokeLinecap="round" />
    <circle cx="90" cy="78" r="5" stroke="#fff1dc" strokeWidth="1.6" fill="none"/>
  </g>,
  "PC-03": <g>
    <rect width="180" height="120" fill="#dfebe5" />
    <path d="M0 0h62l88 120H0z" fill="#d0e0da"/>
    <ellipse cx="94" cy="98" rx="65" ry="5" fill="#4c675f" opacity=".15"/>
    {[0, 1, 2].map(i => <g key={i} transform={`translate(${34 + i * 28} ${25 + i * 17}) scale(${1 - i * 0.21})`}>
      <rect width="80" height="68" rx="12" fill={["#426358", "#759d8b", "#b3cdb7"][i]}/>
      <rect x="6" y="8" width="68" height="52" rx="7" fill="none" stroke="#d8ecdd" />
      <path d="M8 23h65" stroke="#d8ecdd"/><path d="M62 23v10" stroke="#f7cf96" strokeWidth="3"/>
    </g>)}
  </g>,
  "LT-02": <g>
    <rect width="180" height="120" fill="#f6e5e0" />
    <path d="M0 80h180v40H0z" fill="#edd5cb" />
    <ellipse cx="98" cy="100" rx="38" ry="4" fill="#805343" opacity=".18" />
    <path d="M69 46V33a21 21 0 0 1 42 0v13" stroke="#784330" strokeWidth="3" fill="none"/>
    <rect x="67" y="41" width="46" height="50" rx="5" fill="#fff6dc" />
    {[76, 83, 90, 97, 104].map(x => <path key={x} d={`M${x} 46v35`} stroke="#f6dca9" strokeWidth="2"/>)}
    <path d="M59 44 75 27h30l16 17v4H59z" fill="#aa573d" />
    <rect x="63" y="81" width="54" height="19" rx="5" fill="#ab583f" />
    <circle cx="90" cy="90" r="5" fill="#653525" />
  </g>,
};

export function Artwork({ product }: { product: Product }) {
  return <svg viewBox="0 0 180 120" className={css.art} aria-hidden>{illustrations[product.id]}</svg>;
}
