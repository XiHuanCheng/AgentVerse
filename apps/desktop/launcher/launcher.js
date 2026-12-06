const status = document.querySelector("#status");
const detail = document.querySelector("#error");
const useChinese = navigator.language.toLowerCase().startsWith("zh");

if (useChinese) {
  document.documentElement.lang = "zh-CN";
  status.textContent = "正在启动工作台…";
}

function renderStartupError() {
  const message = window.dataLabStartupError;
  if (typeof message !== "string") return;

  status.textContent = useChinese ? "工作台启动失败" : "The workbench could not start";
  detail.textContent = message;
  detail.hidden = false;
}

window.addEventListener("startup-error", renderStartupError);
renderStartupError();
