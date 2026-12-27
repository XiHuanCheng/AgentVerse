import { archiveTo, connectArchive, detail, requestDetails, transfer } from "./browser.js";
import { archiveBatches, batchLimit, merge, selection } from "./basket.js";

const $ = id => document.getElementById(id);
const store = chrome.storage.session;
const { basket = { US: [], JP: [], site: "US" } } = await store.get("basket");
const rows = () => basket[basket.site];
const save = () => store.set({ basket });
const groups = { bullets: "卖点", positive: "好评", negative: "差评" };
let preview = false;
let busy = false;
let controller;
let automaticReceiver;

function message(text, warn = false) {
  $("notice").textContent = text;
  $("notice").classList.toggle("warn", warn);
  if (text && $("notice").getBoundingClientRect().top < 0) window.scrollTo(0, 0);
}

function node(tag, text) {
  const element = document.createElement(tag);
  element.textContent = text;
  return element;
}

function summary() {
  const items = selection(rows()).items;
  const n = items.length;
  $("count").textContent = (basket.site === "JP" ? "日本站" : "美国站") + " · 已选 " + n + " 件";
  $("summary").textContent = Object.entries(groups).map(([key, label]) => {
    return label + " " + items.filter(item => item[key].length > 0).length + "/" + n;
  }).join("　");
  $("all").checked = n > 0 && n === rows().length;
  $("all").indeterminate = n > 0 && n < rows().length;
  $("detail").disabled = !n || n > 20 || busy;
  $("preview").disabled = !n || busy;
  $("clear").disabled = !rows().length || busy;
  $("all").disabled = !rows().length || busy;
  $("send").disabled = busy;
  $("back").disabled = busy;
  $("stop").hidden = !controller;
  $("detail").hidden = preview || !!controller;
  $("archive").disabled = busy || !(basket.US.length + basket.JP.length);
  $("auto").disabled = busy;
  $("auto").checked = !!automaticReceiver;
}

function renderRow(row) {
  const { item } = row;
  const card = node("article", "");
  if (!preview) {
    const check = node("input", "");
    check.type = "checkbox";
    check.setAttribute("aria-label", "选择 " + item.asin);
    check.checked = row.selected;
    check.disabled = busy;
    check.addEventListener("change", () => {
      row.selected = check.checked;
      summary();
      save();
    });
    card.append(check);
  }
  const content = node("div", "");
  const link = node("a", item.title + " ↗");
  link.href = item.url;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  const amount = item.sourcePrice ?? item.price;
  const currency = item.currency ?? (item.site === "JP" ? "JPY" : "USD");
  const meta = [item.asin, amount ? currency + " " + amount : "暂无报价",
    item.rating ? item.rating + " 星" : "暂无评分", item.reviewCount != null ? item.reviewCount + " 个评分" : null,
    new Date(item.capturedAt).toLocaleString()].filter(Boolean);
  const badge = node("div", meta.join("　"));
  badge.className = "meta";
  const evidence = node("details", "");
  evidence.append(node("summary", Object.entries(groups).map(([key, label]) => label + " " + item[key].length).join("　")));
  for (const [key, label] of Object.entries(groups)) {
    const block = node("div", item[key].length ? label : label + " · 暂无可用资料");
    if (item[key].length) {
      const list = node("ul", "");
      for (const text of item[key]) list.append(node("li", text));
      block.append(list);
    }
    evidence.append(block);
  }
  content.append(link, badge, evidence);
  card.append(content);
  return card;
}

function render() {
  $("title").textContent = preview ? "确认导入竞品" : "亚马逊竞品采集";
  $("intro").hidden = $("library").hidden = preview;
  $("help").textContent = preview
    ? "请在本机浏览器打开 AgentVerse 的亚马逊选品页。确认发送后，选品页会尝试将所选商品存入当前账号的竞品库。请在选品页核对入库结果并选择分析样本。"
    : "点击「补充详情与评价」后，插件按顺序打开所选商品，读取页面可见卖点与好差评。每批最多 20 件。每站最多保留 100 件。";
  $("tabs").hidden = $("selection").hidden = $("preview").hidden = preview;
  $("confirm").hidden = !preview;
  for (const id of ["US", "JP"]) {
    $(id).setAttribute("aria-pressed", String(basket.site === id));
    $(id).textContent = (id === "US" ? "美国站" : "日本站") + " · " + basket[id].length;
    $(id).disabled = busy;
  }
  const visible = rows().filter(row => !preview || row.selected);
  const empty = node("div", "暂无竞品。打开商品页面，点击浏览器工具栏中的「亚马逊选品」扩展。");
  empty.className = "empty";
  $("items").replaceChildren(...(visible.length ? visible.map(renderRow) : [empty]));
  summary();
}

function archiveStatus(text, warn = false) {
  $("archiveStatus").textContent = text;
  $("archiveStatus").classList.toggle("warn", warn);
}

// Only a click can bind the receiver. Keep it in memory for this workbench
// and never replace it silently after a partial or unconfirmed save.
async function archive(groups, enable = false) {
  archiveStatus("正在连接竞品库…");
  try {
    const receiver = automaticReceiver ?? await connectArchive();
    const saved = await archiveTo(receiver, archiveBatches(...groups));
    if (enable) automaticReceiver = receiver;
    archiveStatus((automaticReceiver ? "自动保存已开启 · " : "") + receiver.origin
      + (saved ? " · 本次确认已存 " + saved + " 件（含已在库商品）。" : " · 等待采集。"));
  } catch (error) {
    const stopped = automaticReceiver || enable;
    automaticReceiver = undefined;
    archiveStatus((stopped ? "自动保存已关闭。" : "") + error.message, true);
    window.scrollTo(0, 0);
  }
}

async function archiveAll(enable) {
  busy = true;
  render();
  try {
    await archive([basket.US, basket.JP], enable);
  } finally {
    busy = false;
    render();
    consumeInbox();
  }
}
$("archive").onclick = () => archiveAll(false);
$("auto").onchange = () => {
  if ($("auto").checked) return archiveAll(true);
  automaticReceiver = undefined;
  archiveStatus("自动保存已关闭。已入库商品不受影响。");
};

for (const id of ["US", "JP"]) {
  $(id).onclick = () => {
    basket.site = id;
    message("");
    render();
    save();
  };
}
$("all").onchange = () => {
  for (const row of rows()) row.selected = $("all").checked;
  render();
  save();
};
$("clear").onclick = () => {
  if (!confirm("清空当前站点采集的全部竞品？")) return;
  basket[basket.site] = [];
  message("");
  render();
  save();
};
for (const id of ["back", "preview"]) {
  $(id).onclick = () => {
    if (id === "preview" && new Blob([JSON.stringify(selection(rows()))]).size > batchLimit) {
      message("本批超过 2 MB，请减少勾选数量并分批发送。", true);
      window.scrollTo(0, 0);
      return;
    }
    preview = id === "preview";
    message("");
    render();
    window.scrollTo(0, 0);
  };
}
$("download").onclick = () => {
  const link = node("a", "");
  link.download = "amazon-" + basket.site + "-" + Date.now() + ".json";
  link.href = URL.createObjectURL(new Blob([JSON.stringify(selection(rows()))], { type: "application/json" }));
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
};
$("send").onclick = async () => {
  busy = true;
  summary();
  try {
    const count = await transfer(selection(rows()));
    message("选品页已接收 " + count + " 件，请在选品页核对入库结果。");
  } catch (error) {
    message(error.message, true);
  } finally {
    busy = false;
    summary();
    consumeInbox();
  }
};
$("stop").onclick = () => controller?.abort();
$("detail").onclick = async () => {
  const items = selection(rows()).items;
  if (!items.length || items.length > 20) return;
  busy = true;
  controller = new AbortController();
  render();
  let completed = 0;
  try {
    if (!await requestDetails(basket.site)) throw new Error("未授权批量读取。可手动打开每个详情页，点击扩展图标补充。");
    for (const item of items) {
      controller.signal.throwIfAborted();
      message("正在补充 " + (completed + 1) + "/" + items.length + " · " + item.asin);
      const result = await detail(item, controller.signal);
      controller.signal.throwIfAborted();
      merge(rows(), [result]);
      completed++;
      await save();
      summary();
    }
    message("已读取 " + completed + " 个详情页。仅统计页面实际提供的资料。");
  } catch (error) {
    message((controller.signal.aborted ? "已停止补充。" : error.message) + " 已完成 " + completed + " 件。", true);
  } finally {
    controller = null;
    if (completed && automaticReceiver) {
      summary();
      await archive([rows()]);
    } else if (completed) {
      archiveStatus("补充资料仅在采集篮中，请存入竞品库或下载 JSON。");
    }
    busy = false;
    render();
    consumeInbox();
  }
};

// Drain once the workbench is ready, including clicks while a batch is running.
let pending = Promise.resolve();
function consumeInbox() {
  pending = pending.then(async () => {
    if (busy) return;
    const data = await store.get(null);
    if (busy) return;
    for (const [key, batch] of Object.entries(data)) {
      if (busy) return;
      if (!key.startsWith("capture:")) continue;
      preview = false;
      if (batch.site) basket.site = batch.site;
      if (batch.error) message(batch.error, true);
      else {
        const before = rows().length;
        const skipped = merge(rows(), batch.items);
        message("本页读取 " + batch.items.length + " 件，新增 " + (rows().length - before) + " 件。"
          + (skipped ? "采集篮已满，另有 " + skipped + " 件未加入采集篮。" : "同款已合并。"), !!skipped);
        if (automaticReceiver) {
          // Keep a reusable snapshot after each capture, including the latest
          // details of existing ASINs. Also archive rows beyond the basket cap.
          const known = new Set(rows().map(row => row.item.asin));
          const extra = batch.items.filter(item => !known.has(item.asin)).map(item => ({ item }));
          busy = true;
          try {
            render();
            await archive([rows(), extra]);
          } finally {
            busy = false;
          }
          if (!automaticReceiver && skipped) message("采集篮已满，另有 " + skipped
            + " 件无法确认保存。请核对竞品库，存好当前采集篮后清空并重新采集本页。", true);
        } else if (!$("archiveStatus").classList.contains("warn")) {
          archiveStatus("新采集资料仅在采集篮中，请存入竞品库或下载 JSON。");
        }
      }
      render();
      await save();
      await store.remove(key);
    }
  }).catch(() => message("无法保存本批数据，请下载已选商品并清空当前站后重试。", true));
}
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "session" && Object.entries(changes).some(([key, change]) => key.startsWith("capture:") && change.newValue)) {
    consumeInbox();
  }
});
render();
consumeInbox();
