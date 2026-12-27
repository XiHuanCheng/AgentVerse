import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { parseMarkdown, plain, ReportBody } from "../components/task-console/report/ReportBody";

const render = (source: string) => renderToStaticMarkup(createElement(ReportBody, {
  nodes: parseMarkdown(source).children,
}));

describe("ReportBody", () => {
  it("keeps Chinese text, soft breaks and nested Markdown semantics", () => {
    const html = render([
      "### 一、**复盘**", "",
      "**范围** 单品\r\n本周 120 单  \n上周 240 单", "",
      "> *建议* 转换视频开头\n> ~~增加预算~~", "",
      "3. 先改 V01", "   - [x] 核对价格", "   - [ ] 观察七天", "",
      "---", "",
      "~~~sql", "SELECT 1 < 2", "~~~",
    ].join("\n"));
    expect(html).toContain("<h3>一、<strong>复盘</strong></h3>");
    expect(html).toContain("单品<br/>本周 120 单<br/>上周 240 单");
    expect(html).toContain("<blockquote><p><em>建议</em> 转换视频开头<br/><del>增加预算</del></p></blockquote>");
    expect(html).toContain('<ol start="3"><li>先改 V01<ul><li>');
    expect(html).toContain('type="checkbox" disabled="" checked=""');
    expect(html).toContain("<hr/>");
    expect(html).toContain('<pre><code data-language="sql">SELECT 1 &lt; 2</code></pre>');
  });

  it("marks numeric data and totals without classifying names or dates as numbers", () => {
    const html = render([
      "| 渠道 | 净贡献 | 成交率 | 周期 |",
      "| --- | --- | ---: | --- |",
      "| V01 | **-5,032.81** | 1.21% | 2026-12-13 |",
      "| **合计** | 1,721.41 THB | +2.51 个百分点 |",
    ].join("\n"));
    expect(html).toContain('<div class="dlr-table"><table><thead>');
    expect(html).toContain('<th scope="col" data-number="true">净贡献</th>');
    expect(html).toContain('<td>V01</td><td data-number="true"><strong>-5,032.81</strong></td>');
    expect(html).toContain('<td data-number="true" style="text-align:right">1.21%</td><td>2026-12-13</td>');
    expect(html).toContain('<tr data-total="true"><td><strong>合计</strong></td>');
    expect(html).toContain('<td data-number="true">1,721.41 THB</td>');
    expect(html).toContain("+2.51 个百分点</td><td></td></tr>");
  });

  it("preserves safe links across sections and keeps footnotes readable", () => {
    const root = parseMarkdown("详见[依据][data]，见注[^1]。\n\n[data]: https://example.org/docs\n\n[^1]: 仅含单品。");
    const one = renderToStaticMarkup(createElement(ReportBody, { nodes: [root.children[0]] }));
    expect(one).toContain('href="https://example.org/docs" target="_blank" rel="noopener noreferrer">依据</a>');
    expect(one).toContain("<sup>[1]</sup>");
    expect(renderToStaticMarkup(createElement(ReportBody, { nodes: root.children }))).toContain('role="doc-footnote"');
    expect(render("http://example.org")).toContain('href="http://example.org"');
  });

  it("never loads images or runs embedded markup and blocks non-web or credentialed links", () => {
    const html = render([
      "![图示](https://example.org/track.png) ![详情][image]", "",
      "[image]: https://example.org/ref.png", "",
      "[A](javascript:alert%281%29) [B](data:text/plain,Hi) [C](//example.org) [D](file:///data)",
      "[E](mailto:user@example.org) [F](https://user:secret@example.org) [G](/local) [H](https://%zz)", "",
      "<script>window.x = 1</script>", "",
      "说明<br/><img src=x onerror=bad()>结论", "",
      "~~~html", "<img src=x>", "~~~",
    ].join("\n"));
    expect(html).toContain("图示 详情");
    expect(html).toContain("A B C D");
    expect(html).toContain("说明<br/>结论");
    expect(html).toContain("&lt;img src=x&gt;");
    expect(html).not.toMatch(/href=|<img|<script|onerror|example\.org|javascript:|data:text|secret/i);
  });

  it("provides plain text for headings, table data and lists without exposing URLs or raw HTML", () => {
    const root = parseMarkdown("## **视频** [V01](https://example.org) <b>复验</b>\n\n- 成交\n- 净贡献");
    expect(plain(root.children[0])).toBe("视频 V01 复验");
    expect(plain(root)).toBe("视频 V01 复验\n成交\n净贡献");
    expect(plain(parseMarkdown("|指标|数量|\n|---|---|\n|订单|**120**|"))).toBe("指标\t数量\n订单\t120");
    expect(render("")).toBe("");
  });
});
