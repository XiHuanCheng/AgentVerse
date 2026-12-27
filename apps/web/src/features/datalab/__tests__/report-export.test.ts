/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { exportHtmlReport } from "../components/task-console/report/report-export";

const css = ".dlr{color:#123}@media print{.dlr{margin:0}}";
function article(content: string) {
  const node = document.createElement("article");
  node.className = "dlr";
  node.innerHTML = content;
  return node;
}
afterEach(() => vi.unstubAllGlobals());

describe("exportHtmlReport", () => {
  it("exports a standalone script-free report with escaped title, anchors, print CSS and disclosure state", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const source = article(
      '<details open><summary>范围</summary><p id="data">限定单品</p></details>' +
      '<a href="#data" onclick="bad()">返回</a><a href="javascript:bad()">忽略</a>' +
      '<script>bad()</script><img src="https://example.org/tracker" class="dlr-photo">',
    );
    const original = source.outerHTML;
    const title = '泰国店 & </title><script>bad()</script>';
    const blob = await exportHtmlReport(source, title, "zh-CN", css);
    const html = await blob.text();
    expect(blob.type).toBe("text/html;charset=utf-8");
    expect(html).toContain("<!doctype html>");
    expect(html).not.toMatch(/<script|javascript:|onclick=|<img|example\.org/);
    const doc = new DOMParser().parseFromString(html, "text/html");
    expect(doc.documentElement.lang).toBe("zh-CN");
    expect(doc.title).toBe(title);
    expect(doc.querySelector("meta[http-equiv]")?.getAttribute("content")).toContain("default-src 'none'; script-src 'none'");
    expect(doc.querySelector("style")?.textContent).toContain(css);
    expect(doc.querySelector("article.dlr details[open] summary")?.textContent).toBe("范围");
    expect(doc.querySelector("a")?.getAttribute("href")).toBe("#data");
    expect(fetch).not.toHaveBeenCalled();
    expect(source.outerHTML).toBe(original);
  });

  it("inlines only the local cover once without changing the displayed article", async () => {
    const fetch = vi.fn().mockResolvedValue({
      ok: true, blob: async () => new Blob(["abc"], { type: "image/webp" }),
    });
    vi.stubGlobal("fetch", fetch);
    const source = article(
      '<img class="dlr-photo" src="/marketing/bath.webp" srcset="https://example.org/image 2x">' +
      '<img src="/marketing/bath.webp"><img class="dlr-photo" src="/marketing/other.webp">',
    );
    const html = await (await exportHtmlReport(source, "报告", "zh", css)).text();
    expect(fetch).toHaveBeenCalledExactlyOnceWith("/marketing/bath.webp", { mode: "same-origin", redirect: "error" });
    expect(html).toContain("data:image/webp;base64,YWJj");
    expect(html.match(/<img /g)).toHaveLength(1);
    expect(html).not.toMatch(/srcset|example\.org|\/marketing\//);
    expect(source.querySelectorAll("img")).toHaveLength(3);
  });

  it.each(["offline", "wrong type", "404"])("omits an unavailable photo and retains the report (%s)", async reason => {
    vi.stubGlobal("fetch", vi.fn(async () => {
      if (reason === "offline") throw new Error(reason);
      return { ok: reason !== "404", blob: async () => new Blob(["wrong"], { type: "text/html" }) };
    }));
    const source = article('<img class="dlr-photo" src="/marketing/bath.webp"><h1>复盘</h1>');
    const html = await (await exportHtmlReport(source, "报告", "zh", css)).text();
    expect(html).not.toContain("<img");
    expect(html).toContain("<h1>复盘</h1>");
  });
});
