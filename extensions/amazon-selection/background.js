import { readTab } from "./browser.js";

// One inbox entry per click, so a second capture cannot overwrite the first one
// while the workbench is opening. Session storage never leaves this browser.
chrome.action.onClicked.addListener(async tab => {
  let batch;
  if (/^https:\/\/(?:www\.)?amazon\.(?:com|co\.jp)\//i.test(tab.url || "")) {
    try {
      batch = await readTab(tab.id);
    } catch {
      batch = { error: "无法读取当前页面。请等待页面加载完成后重试。" };
    }
  } else {
    batch = { error: "请先打开亚马逊美国站或日本站，再点击扩展按钮。" };
  }
  await chrome.storage.session.set({ ["capture:" + crypto.randomUUID()]: batch });
  const url = chrome.runtime.getURL("workspace.html");
  const [workspace] = await chrome.runtime.getContexts({ contextTypes: ["TAB"], documentUrls: [url] });
  if (workspace) {
    const current = await chrome.tabs.update(workspace.tabId, { active: true }).catch(() => null);
    if (current) {
      if (current.windowId !== tab.windowId) await chrome.windows.update(current.windowId, { focused: true });
      return;
    }
  }
  await chrome.tabs.create({ url });
});
