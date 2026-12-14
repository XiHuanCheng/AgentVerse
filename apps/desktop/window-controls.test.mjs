import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

const script = readFileSync(new URL("./src-tauri/src/window-controls.js", import.meta.url), "utf8")
  .replace("__WORKBENCH_ORIGIN__", JSON.stringify("http://127.0.0.1:48786"));

function loadBridge(url, childFrame = false) {
  const commands = [];
  const window = {
    __TAURI_INTERNALS__: {
      invoke: async (command) => {
        commands.push(command);
        if (command === "plugin:window|is_maximized") return true;
      },
    },
  };
  window.top = childFrame ? {} : window;
  runInNewContext(script, { window, location: new URL(url) });
  return { controls: window.agentVerseWindow, commands };
}

test("launcher and workbench expose the five titlebar operations", async () => {
  for (const url of ["http://tauri.localhost/", "http://127.0.0.1:48786/data-tasks"]) {
    const { controls, commands } = loadBridge(url);
    assert.ok(Object.isFrozen(controls));
    await controls.minimize();
    await controls.toggleMaximize();
    assert.equal(await controls.isMaximized(), true);
    await controls.startDragging();
    await controls.close();
    assert.deepEqual(commands, [
      "plugin:window|minimize",
      "plugin:window|toggle_maximize",
      "plugin:window|is_maximized",
      "plugin:window|start_dragging",
      "plugin:window|close",
    ]);
  }
});

test("other origins and embedded reports have no desktop controls", () => {
  for (const url of [
    "http://127.0.0.1:48787/",
    "http://localhost:48786/",
    "blob:http://127.0.0.1:48786/object",
    "https://example.org/",
  ]) {
    assert.equal(loadBridge(url).controls, undefined);
  }
  assert.equal(loadBridge("http://127.0.0.1:48786/", true).controls, undefined);
});
