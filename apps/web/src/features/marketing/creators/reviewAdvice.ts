import { assignment, skuName, type Sku } from "./bundles";
import { creators } from "./campaign";
import { settle } from "./economics";
import type { Item } from "./library";
import type { Post } from "./Report";
import { money, type Context } from "./shared";
import type { Campaign } from "./workflow";

const percent = (n: number) => (n * 100).toFixed(2) + "%";

const shots: Record<Sku, [string, string]> = {
  wagon: ["实拍装车和折叠后的尺寸", "show the loaded cart and its folded dimensions"],
  throw: ["拍出毯子展开后的覆盖范围", "show the unfolded throw for scale"],
  chair: ["标出座高和座宽，再拍真人试坐", "show seat height and width, then film someone sitting"],
  pillow: ["标出抱枕尺寸，拍清拆洗方式", "show cushion dimensions and how the cover comes off"],
  oak: ["量出桌面直径，展示摆放空间", "measure the tabletop and show what fits"],
  vase: ["近拍瓶口宽度和插花后的高度", "show the vase opening and height with flowers"],
};

// Reprice whole orders with the same commission, fixed allocation and return count.
// The target is a sensitivity check for one SKU, not a forecast of incremental sales.
function extraOrders(sku: Sku, line: ReturnType<typeof settle>, fee: number, rate: number) {
  for (let n = 1; n <= 1000; n++) {
    if (settle(sku, fee, rate, { ...line, orders: line.orders + n }).profit >= 0) return n;
  }
}

export function reviewAdvice(ctx: Context, rows: Post[], item: Item, next?: Campaign) {
  const { t } = ctx;
  const sold = rows.reduce((sum, p) => sum + p.result.orders, 0);
  const clicks = rows.reduce((sum, p) => sum + p.result.clicks, 0);
  const returns = rows.reduce((sum, p) => sum + p.result.returns, 0);
  const avgReturns = sold ? returns / sold : 0;
  const sku = (key: Sku) => skuName(key, t);
  const price = (value: number) => money(value, 2);

  return rows.map(post => {
    const { creator, pair, fee, result: r, rate } = post;
    const slot = pair && next?.pairs?.findIndex(keys => keys.join() === pair.join());
    const replacement = slot === undefined ? undefined : creators.find(c => c.id === next?.ids[slot] && c.id !== creator.id);
    const lost = pair && "parts" in r ? (r.parts[0].profit <= r.parts[1].profit ? 0 : 1) : undefined;
    const products = pair ? pair.map(sku).join(" + ") : sku(item);
    const entry = { post, products };
    if (r.profit < 0) {
      const covered = Math.round((r.profit + fee) * 100) / 100;
      const conversion = clicks && r.clicks && rows.length > 1
        ? t("点击下单率 ", "Click conversion ") + percent(r.orders / r.clicks) + t("，本轮 ", " vs round ") + percent(sold / clicks) + t("。", ". ") : "";
      const context = pair && lost !== undefined && "parts" in r
        ? sku(pair[lost]) + t("分摊后亏 ", " lost ") + price(-r.parts[lost].profit) + t("。", ". ") : "";
      const name = creator.name.split(" ")[0];
      const terms = covered >= 0
        ? t("若留用 ", "To keep ") + name + t("，按本轮表现，固定费须从 ", " at this performance, negotiate the fee from ") +
          money(fee) + t(" 谈到 ", " down to ") + price(covered) + t(" 以内才能保本。", " or less to break even. ")
        : t("即使免固定费仍亏 ", "Even without a fee the loss is ") + price(-covered) + t("。先核对商品链接和结账流程。", ". Check links and checkout first. ");
      const change = replacement
        ? (covered >= 0 ? t("谈不拢再换 ", "If talks fail, test ") : t("再换 ", "Then test ")) +
          replacement.name + t(" 试投一条双品视频。", " with one video for both products.")
        : next && !next.ids.includes(creator.id) ? t("下轮计划暂停合作。", "The plan pauses this creator.") : "";
      const target = replacement
        ? replacement.name.split(" ")[0] + t(" 报价 ", " quotes ") + money(replacement.fee) +
          (replacement.fee > covered
            ? t("，扣固定费前的毛利须比 ", ". Pre-fee earnings must exceed ") + name + t(" 本条多 ", "'s by ") +
              price(replacement.fee - covered) + t(" 才能保本。", " to break even.")
            : t("，扣固定费前的毛利达到该金额即可保本。", ". Pre-fee earnings must cover this amount to break even."))
        : t("净收益至少 $0，再考虑追加。", "Require nonnegative profit before scaling.");
      return { ...entry, priority: 0, impact: -r.profit, label: t("先止亏", "Stop losses"),
        evidence: t("整条亏 ", "Post loss ") + price(-r.profit) + t("。", ". ") + conversion + context,
        change: terms + change,
        target,
      };
    }

    if (r.orders && rows.length > 1 && r.returns / r.orders > avgReturns) {
      const index = "parts" in r && r.parts[1].returns > r.parts[0].returns ? 1 : 0;
      const key = pair ? pair[index] : item;
      const breakdown = "parts" in r ? sku(key) + t("退了 ", " had ") + r.parts[index].returns + t(" 单。", " returns.") : "";
      const maxReturns = Math.floor(r.orders * returns / sold);
      return { ...entry, priority: 1, impact: r.refunds, label: t("查退货", "Review returns"),
        evidence: t("卖 ", "Sold ") + r.orders + t(" 单退 ", ", returned ") + r.returns + t(" 单，退货率 ", ". Rate ") +
          percent(r.returns / r.orders) + t("，高于本轮 ", ", above ") + percent(avgReturns) + t("。", ". ") + breakdown,
        change: t("先核对", "Check ") + sku(key) + t("的退货原因。若涉及尺寸，下条", " return reasons. If sizing is cited, ") +
          t(...shots[key]) + t("。", "."),
        target: t("同样 ", "At ") + r.orders + t(" 单，退货控制在 ", " orders, limit returns to ") + maxReturns +
          t(" 单以内，至少减少 ", ", down by ") + (r.returns - maxReturns) + t(" 单。", " or more."),
      };
    }

    if (pair && lost !== undefined && "parts" in r && r.parts[lost].profit < 0) {
      const key = pair[lost];
      const line = r.parts[lost];
      const extra = extraOrders(key, line, r.fees[lost], rate);
      return { ...entry, priority: 2, impact: -line.profit, label: t("调单品", "Fix the mix"),
        evidence: sku(pair[1 - lost]) + t("赚 ", " earned ") + price(r.parts[1 - lost].profit) + t("，", ". ") +
          sku(key) + t("分摊一半固定费后亏 ", " lost after splitting fees ") + price(-line.profit) + t("。", "."),
        change: t("保留", "Keep ") + sku(pair[1 - lost]) + t("镜头。给", " footage. For ") + sku(key) +
          t("单独加一镜，", ", add a separate shot to ") + t(...shots[key]) + t("，挂对应链接。", " and link the item."),
        target: extra ? t("费率和退货数不变，", "At the same rates and returns, ") + sku(key) +
          t("需多卖 ", " needs ") + extra + t(" 单且不退货才能保本。", " more kept orders to break even.") : t("单品净收益达到 $0。", "Break even on this item."),
      };
    }

    const keep = next && next.ids.includes(creator.id);
    const key = pair?.[0] ?? item;
    return { ...entry, priority: 3, impact: r.profit, label: t("保留有效镜头", "Reuse the format"),
      evidence: t("扣除退款和全部测算成本后，净收益 ", "Profit after refunds and modeled costs ") + price(r.profit) + t("。", "."),
      change: (keep ? t("续投只改开场，", "In the follow-up, change only the opening to ") : t("把这条作为对照，新片开场", "Use this post as a baseline. Open by showing how to ")) +
        t(...shots[key]) + t("。", "."),
      target: t("固定费不变，净收益不低于 ", "At unchanged fees, retain at least ") + price(r.profit) + t("。", " in profit."),
    };
  }).sort((a, b) => a.priority - b.priority || b.impact - a.impact);
}
