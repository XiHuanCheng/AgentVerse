import type { DataArtifact } from "../../workbench/workspace-state";

// The server uses an audit ID as the name of a SQL result. Keep that name on
// the original run so that tool-call reconciliation continues to work.
const sqlResultName = /^SQL result\s+[0-9a-f-]{8,}(\.[a-z0-9]+)?$/iu;

export function presentArtifacts(artifacts: DataArtifact[], sessionTitle: string | undefined, fallback: string) {
  const generated = artifacts.filter(({ title }) => sqlResultName.test(title.trim()));
  if (!generated.length) return artifacts;
  const title = sessionTitle?.trim();
  const label = title && !sqlResultName.test(title) ? title : fallback;
  let index = 0;
  return artifacts.map((artifact) => {
    if (artifact !== generated[index]) return artifact;
    index++;
    return { ...artifact, title: generated.length > 1 ? `${label} · ${index}` : label };
  });
}

export function isReportArtifact(artifact: DataArtifact): boolean {
  if (artifact.type === "report") return true;
  const path = artifact.detail?.type === "file" ? artifact.detail.path : artifact.sourcePath;
  return artifact.type === "file" && /\.(?:md|mdx|markdown)$/iu.test(path || artifact.title);
}

export function latestReport(artifacts: DataArtifact[], runId?: string) {
  let latest: DataArtifact | undefined;
  for (const artifact of artifacts) {
    if (!isReportArtifact(artifact) || !(artifact.fileId || artifact.previewAvailable || artifact.detail)) continue;
    if (latest && runId && (latest.runId === runId) !== (artifact.runId === runId)) {
      if (artifact.runId === runId) latest = artifact;
    } else if (!latest || (artifact.recordedAtMs ?? 0) >= (latest.recordedAtMs ?? 0)) {
      latest = artifact;
    }
  }
  return latest;
}

// Resolve only output names from this conversation. Never open arbitrary local paths.
export function reportLinks(artifacts: DataArtifact[]) {
  const byPath = new Map<string, DataArtifact | null>();
  for (const artifact of artifacts) {
    if (!isReportArtifact(artifact)) continue;
    const path = artifact.detail?.type === "file" ? artifact.detail.path : artifact.sourcePath;
    for (const name of new Set([path, artifact.title, path?.split(/[\\/]/u).at(-1)])) {
      if (!name) continue;
      byPath.set(name, byPath.has(name) ? null : artifact);
    }
  }
  return byPath;
}

export function linkReportMentions(content: string, links: ReturnType<typeof reportLinks>) {
  if (!links.size) return content;
  // Leave fenced code and unrecognised inline code untouched.
  return content.replace(/```[\s\S]*?(?:```|$)|~~~[\s\S]*?(?:~~~|$)|`([^`\r\n]+)`/gu, (match, name?: string) => {
    if (!name || !links.get(name)) return match;
    return `[${name.replace(/[\\[\]]/gu, "\\$&")}](#report-${encodeURIComponent(name).replaceAll(")", "%29").replaceAll("(", "%28")})`;
  });
}

export function artifactFilename(filename: string, title: string): string {
  const match = sqlResultName.exec(filename.split(/[\\/]/u).at(-1) ?? "");
  if (!match || sqlResultName.test(title)) return filename;
  const safe = title.replace(/[\\/:*?"<>|\p{Cc}]/gu, "-").trim().slice(0, 80);
  if (!safe) return filename;
  const extension = match[1] ?? "";
  return safe.toLowerCase().endsWith(extension.toLowerCase()) ? safe : safe + extension;
}
