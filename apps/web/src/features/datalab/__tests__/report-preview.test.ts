import { describe, expect, it } from "vitest";
import type { DataArtifact } from "../../../workbench/workspace-state";
import { latestReport, linkReportMentions, reportLinks } from "../artifact-presentation";

const report: DataArtifact = {
  id: "doc", runId: "run", type: "report", title: "复盘.md", kind: "memo",
  sourcePath: "reports/复盘.md", fileId: "file", summary: "", recordedAtMs: 10,
};

describe("DataLab report preview", () => {
  it("selects the newest report, ignoring tables and preferring a new version in the active run", () => {
    const other = { ...report, id: "other", runId: "old", recordedAtMs: 20 };
    const table: DataArtifact = { ...report, id: "table", type: "dataset", kind: "csv", recordedAtMs: 30 };
    expect(latestReport([table])).toBeUndefined();
    expect(latestReport([other, report, table])).toBe(other);
    expect(latestReport([report, table, other], "run")).toBe(report);
    expect(latestReport([{ ...report, type: "file" }])?.id).toBe(report.id);
  });

  it("links the filename and relative path only for known reports outside code blocks", () => {
    const links = reportLinks([report]);
    expect(linkReportMentions("`复盘.md`", links)).toContain("[复盘.md](#report-");
    expect(linkReportMentions("`reports/复盘.md`", links)).toContain("[reports/复盘.md](#report-");
    const technical = "`not-a-report.md`\n\n```js\nconst name = `复盘.md`\n```";
    expect(linkReportMentions(technical, links)).toBe(technical);
  });

  it("does not guess which output to open for an ambiguous basename", () => {
    const links = reportLinks([report, { ...report, id: "second", sourcePath: "other/复盘.md" }]);
    expect(linkReportMentions("`复盘.md`", links)).toBe("`复盘.md`");
    expect(links.get("reports/复盘.md")).toBe(report);
  });
});
