import { describe, expect, it } from "vitest";
import { modules, resolveView } from "./navigation";

describe("AgentVerse desktop navigation", () => {
  it.each(["", "#", "#unknown", "#toString", "#/login", "#datalab-extra", "#marketing-creators-extra"])(
    "retains the appropriate landing page for an unrecognized fragment %j", hash => {
      expect(resolveView("/", hash)).toBe("home");
      expect(resolveView("/data-tasks", hash)).toBe("datalab");
    },
  );

  it.each(["/", "/data-tasks"])("resolves nested marketing and BizPilot workspaces on %s", path => {
    expect(resolveView(path, "#marketing-creators")).toBe("marketing-creators");
    expect(resolveView(path, "#bizpilot-sales")).toBe("bizpilot-sales");
    expect(resolveView(path, "#bizpilot-supply")).toBe("bizpilot-supply");
    expect(resolveView(path, "#bizpilot-logistics")).toBe("bizpilot-logistics");
    expect(resolveView(path, "#bizpilot-finance")).toBe("bizpilot-finance");
  });

  it("offers one general chat plus five distinct module destinations from both entrypoints", () => {
    const ids = ["home", "plane", "guide", "marketing", "bizpilot", "datalab"];
    expect(modules.map(m => m.id)).toEqual(ids.slice(1));
    for (const path of ["/", "/data-tasks"]) {
      for (const id of ids) {
        const url = new URL(path + "?thread=legacy#" + id, "https://workspace.example");
        expect(resolveView(url.pathname, url.hash)).toBe(id);
      }
    }
  });
});
