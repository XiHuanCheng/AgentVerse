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
function hasReceiver() {
  return ["localhost", "127.0.0.1"].includes(location.hostname)
    && !!document.querySelector('[data-amazon-selection-receiver="v1"]');
}

function send(payload) {
  if (!document.querySelector('[data-amazon-selection-receiver="v1"]')) return 0;
  return new Promise(resolve => {
    function finish(count) {
      clearTimeout(timer);
      window.removeEventListener("message", receive);
      resolve(count);
    }
    function receive(event) {
      if (event.origin === location.origin && event.source === window
        && event.data?.type === "DATAFOUNDRY_AMAZON_RECEIVED" && Number.isInteger(event.data.count)) {
        finish(event.data.count);
      }
    }
    const timer = setTimeout(() => finish(0), 3500);
    window.addEventListener("message", receive);
    window.postMessage({ type: "datafoundry:amazon-selection", payload }, location.origin);
  });
}

export async function transfer(payload) {
  if (!await chrome.permissions.request({ origins: localHosts })) {
    throw new Error("未授予本机访问权限。可下载 JSON 文件手动导入。");
  }
  const tabs = await chrome.tabs.query({ url: localHosts, discarded: false });
  const receivers = [];
  for (const { id } of tabs) {
    const [frame] = await chrome.scripting.executeScript({
      target: { tabId: id }, func: hasReceiver
    }).catch(() => []);
    if (frame?.result && frame.documentId) receivers.push({ tabId: id, documentIds: [frame.documentId] });
  }
  if (!receivers.length) throw new Error("请在本机浏览器打开 DataFoundry 的亚马逊选品页再试，也可下载 JSON。");
  if (receivers.length > 1) throw new Error("检测到多个选品页，请只保留一个再发送。");
  const [frame] = await chrome.scripting.executeScript({
    target: receivers[0], func: send, args: [payload]
  });
  if (!frame?.result) throw new Error("未收到接收确认。请检查选品页面，必要时下载 JSON 导入。");
  await chrome.tabs.update(receivers[0].tabId, { active: true }).catch(() => {});
  return frame.result;
}
