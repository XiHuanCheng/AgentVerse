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

export function artifactFilename(filename: string, title: string): string {
  const match = sqlResultName.exec(filename.split(/[\\/]/u).at(-1) ?? "");
  if (!match || sqlResultName.test(title)) return filename;
  const safe = title.replace(/[\\/:*?"<>|\p{Cc}]/gu, "-").trim().slice(0, 80);
  if (!safe) return filename;
  const extension = match[1] ?? "";
  return safe.toLowerCase().endsWith(extension.toLowerCase()) ? safe : safe + extension;
}
