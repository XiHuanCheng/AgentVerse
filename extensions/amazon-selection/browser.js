export async function readTab(tabId) {
  const [frame] = await chrome.scripting.executeScript({ target: { tabId }, files: ["extract.js"] });
  if (!frame?.result) throw new Error("页面不可读，请确认页面已打开并允许访问。");
  return frame.result;
}

export function requestDetails(site) {
  const domain = site === "JP" ? "www.amazon.co.jp" : "www.amazon.com";
  return chrome.permissions.request({ origins: ["https://" + domain + "/*"] });
}

// A foreground, user-initiated queue. Never submit a form, retry a blocked page,
// or read another site's redirect. Close only an extension-created background tab.
export async function detail(item, signal) {
  const { id } = await chrome.tabs.create({ url: item.url, active: false });
  const start = Date.now();
  try {
    while (Date.now() - start < 45000) {
      await new Promise(resolve => setTimeout(resolve, 500));
      signal.throwIfAborted();
      const tab = await chrome.tabs.get(id);
      if (tab.status !== "complete") continue;
      if (!tab.url || new URL(tab.url).origin !== new URL(item.url).origin) {
        throw new Error("详情页发生跨站跳转，已停止。请确认站点后手动采集。");
      }
      const result = await readTab(id);
      if (result.error) throw new Error(result.error);
      const current = result.items.find(row => row.site === item.site && row.asin === item.asin);
      if (!current) throw new Error("详情页与所选商品不符，已停止。请打开对应规格手动采集。");
      return current;
    }
    throw new Error("等待详情页超时，已保留此前结果。");
  } finally {
    const tab = await chrome.tabs.get(id).catch(() => null);
    if (tab && !tab.active && (tab.url || tab.pendingUrl)?.startsWith(item.url)) {
      await chrome.tabs.remove(id).catch(() => {});
    }
  }
}

const localHosts = ["http://localhost/*", "http://127.0.0.1/*", "https://localhost/*", "https://127.0.0.1/*"];

// These functions run in the target tab's isolated world, without closure state.
function identifyReceiver() {
  if (!["localhost", "127.0.0.1"].includes(location.hostname)) return;
  const page = document.querySelector('[data-amazon-selection-receiver="v1"]');
  if (page) return { origin: location.origin, receiverId: page.dataset.amazonArchiveReceiver || "" };
}

function send(payload, receiverId) {
  const page = document.querySelector('[data-amazon-selection-receiver="v1"]');
  if (!page || (receiverId && page.dataset.amazonArchiveReceiver !== receiverId)) return 0;
  const requestId = receiverId && crypto.randomUUID();
  return new Promise(resolve => {
    function finish(count) {
      clearTimeout(timer);
      window.removeEventListener("message", receive);
      resolve(count);
    }
    function receive(event) {
      if (event.origin !== location.origin || event.source !== window || !Number.isInteger(event.data?.count)) return;
      if (requestId) {
        if (event.data.type === "DATAFOUNDRY_AMAZON_ARCHIVED" && event.data.requestId === requestId) finish(event.data.count);
      } else if (event.data.type === "DATAFOUNDRY_AMAZON_RECEIVED") finish(event.data.count);
    }
    const timer = setTimeout(() => finish(0), requestId ? 25000 : 3500);
    window.addEventListener("message", receive);
    window.postMessage(requestId
      ? { type: "datafoundry:amazon-archive", payload, requestId }
      : { type: "datafoundry:amazon-selection", payload }, location.origin);
  });
}

// Request access only from an explicit user action. An automatic save must never
// discover a new destination if the original page or its signed-in user changes.
async function chooseReceiver() {
  if (!await chrome.permissions.request({ origins: localHosts })) {
    throw new Error("未授予本机访问权限。可下载 JSON 文件手动导入。");
  }
  const tabs = await chrome.tabs.query({ url: localHosts, discarded: false });
  const receivers = [];
  for (const { id } of tabs) {
    const [frame] = await chrome.scripting.executeScript({
      target: { tabId: id }, func: identifyReceiver
    }).catch(() => []);
    if (frame?.result && frame.documentId) {
      receivers.push({ target: { tabId: id, documentIds: [frame.documentId] }, ...frame.result });
    }
  }
  if (!receivers.length) throw new Error("请在本机浏览器打开 DataFoundry 的亚马逊选品页再试，也可下载 JSON。");
  if (receivers.length > 1) throw new Error("检测到多个选品页，请只保留一个再发送。");
  return receivers[0];
}

export async function transfer(payload) {
  const { target } = await chooseReceiver();
  const [frame] = await chrome.scripting.executeScript({ target, func: send, args: [payload] });
  if (!frame?.result) throw new Error("未收到接收确认。请检查选品页面，必要时下载 JSON 导入。");
  await chrome.tabs.update(target.tabId, { active: true }).catch(() => {});
  return frame.result;
}

export async function connectArchive() {
  const receiver = await chooseReceiver();
  if (!receiver.receiverId) throw new Error("选品页暂不支持保存竞品，请更新并刷新页面。");
  return receiver;
}

export async function archiveTo({ target, receiverId }, batches) {
  if (!receiverId) throw new Error("请重新连接选品页。");
  let saved = 0;
  for (const payload of batches) {
    const [frame] = await chrome.scripting.executeScript({
      target, func: send, args: [payload, receiverId]
    }).catch(() => []);
    if (frame?.result !== payload.items.length) {
      throw new Error((saved ? "前 " + saved + " 件已确认。" : "")
        + "未确认本批入库，请检查选品页、登录状态和数据库连接，再点「全部存入竞品库」重试。");
    }
    saved += frame.result;
  }
  return saved;
}
