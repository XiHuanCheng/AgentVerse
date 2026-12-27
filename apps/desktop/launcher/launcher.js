const statusLine = document.querySelector("#status");
const detail = document.querySelector("#error");
const useChinese = navigator.language.toLowerCase().startsWith("zh");
const controls = window.agentVerseWindow;

if (useChinese) {
  document.documentElement.lang = "zh-CN";
  statusLine.textContent = "正在启动工作台…";
}
if (window.agentVerseCheckWorkspace) {
  statusLine.textContent = useChinese
    ? "正在检查本地更新。如有改动，工作台将自动编译，请稍候…"
    : "Checking for local changes. The workbench will rebuild if needed…";
}

function setButtonLabel(button, text) {
  button.title = text;
  button.setAttribute("aria-label", text);
}

async function updateMaximizeButton() {
  const maximized = await controls.isMaximized();
  const label = maximized ? (useChinese ? "还原" : "Restore") : (useChinese ? "最大化" : "Maximize");
  setButtonLabel(document.querySelector("#maximize"), label);
  document.querySelector("#size-icon").setAttribute("d",
    maximized ? "M1.5 3.5h7v7h-7zM3.5 3.5v-2h7v7h-2" : "M1.5 1.5h9v9h-9z");
}

if (controls) {
  const minimize = document.querySelector("#minimize");
  const close = document.querySelector("#close");
  setButtonLabel(minimize, useChinese ? "最小化" : "Minimize");
  setButtonLabel(close, controls.closeToTray
    ? (useChinese ? "关闭到系统托盘" : "Hide in system tray")
    : (useChinese ? "关闭" : "Close"));
  minimize.addEventListener("click", controls.minimize);
  close.addEventListener("click", controls.close);
  document.querySelector("#maximize").addEventListener("click", controls.toggleMaximize);
  document.querySelector("#drag-handle").addEventListener("mousedown", (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    if (event.detail === 2) controls.toggleMaximize();
    else controls.startDragging();
  });
  window.addEventListener("resize", updateMaximizeButton);
  updateMaximizeButton();
}

function renderStartupError() {
  const message = window.agentVerseStartupError;
  if (typeof message !== "string") return;

  statusLine.textContent = useChinese ? "工作台启动失败" : "The workbench could not start";
  detail.textContent = message;
  detail.hidden = false;
}

window.addEventListener("startup-error", renderStartupError);
renderStartupError();
