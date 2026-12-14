(() => {
  const workbench = __WORKBENCH_ORIGIN__;
  if (window.top !== window || location.protocol !== "http:") return;
  if (location.origin !== "http://tauri.localhost" && location.origin !== workbench) return;

  const invoke = (command) => window.__TAURI_INTERNALS__.invoke("plugin:window|" + command);
  Object.defineProperty(window, "agentVerseWindow", {
    value: Object.freeze({
      closeToTray: __CLOSE_TO_TRAY__,
      minimize: () => invoke("minimize"),
      toggleMaximize: () => invoke("toggle_maximize"),
      isMaximized: () => invoke("is_maximized"),
      close: () => invoke("close"),
      startDragging: () => invoke("start_dragging"),
    }),
  });
})();
