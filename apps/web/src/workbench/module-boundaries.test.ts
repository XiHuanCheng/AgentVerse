import { expect, it } from "vitest";
import { checkImports } from "../../../../scripts/check-module-boundaries.mjs";

const chat = "apps/web/src/features/chat/compose.ts";

it("permits imports from public modules and each feature's own private files", () => {
  expect(checkImports(chat, [
    'import { Marketing } from "../marketing";',
    'export type { Draft } from "../marketing/index.js";',
    'const screen = import("./private");',
    'const example = \'import "../marketing/private";\';',
    '// import "../marketing/private";',
  ].join("\n"))).toEqual([]);
});

it.each([
  'import "../marketing/service";',
  'export * from "../guide/guide";',
  'type Job = import("../marketing/types").Job;',
  'const data = require("../datalab/session");',
  'const plane = import("../plane/../plane/private");',
  'import "../marketing/media.module.css";',
])("blocks cross-feature access in %s", statement => {
  expect(checkImports(chat, statement)).toHaveLength(1);
});

it("also checks the workbench and backend, including emitted .js specifiers", () => {
  expect(checkImports("apps/web/src/workbench/Shell.tsx", 'import "../features/chat/GeneralPane";')).toHaveLength(1);
  expect(checkImports("apps/api/src/modules/chat/index.ts", 'import "../marketing/jobs.js";')).toHaveLength(1);
  expect(checkImports("apps/api/src/server.ts", 'import "./modules/marketing/index.js";')).toEqual([]);
});
