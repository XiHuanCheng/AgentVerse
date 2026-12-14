import { expect, it } from "vitest";
import { catalog, localizedCopy } from "./data";
import { buildShots, referenceProfile } from "./storyboard";
import type { Draft, Translate } from "./types";

const zh: Translate = value => value;
const en: Translate = (_, value) => value;
const rug = catalog(zh).find(p => p.id === "rug")!;
const draft: Draft = {
  kind: "video", variant: "showcase", productId: rug.id, channel: "Amazon", language: "ja",
  prompt: "落地窗外有雨", style: "natural", shots: [],
};
const formats = ["showcase", "feature", "lifestyle", "animate"];

it.each([5, 6] as const)("builds different reference cuts with %i complete shots totaling 15 seconds", shotCount => {
  const boards = formats.map(referenceFormat =>
    buildShots(rug, { ...draft, shotCount, videoReferenceId: "video-sofa", referenceFormat }, zh));
  expect(new Set(boards.map(shots => shots.map(s => s.title).join())).size).toBe(formats.length);
  expect(new Set(boards.map(shots => shots.map(s => s.seconds).join())).size).toBe(formats.length);
  for (const shots of boards) {
    expect(shots).toHaveLength(shotCount);
    expect(shots.reduce((sum, s) => sum + s.seconds, 0)).toBe(15);
    expect(shots.every(s => s.title && s.prompt && s.caption && s.seconds > 0 && Number.isInteger(s.seconds))).toBe(true);
    expect(shots.map(s => s.prompt).join()).toContain("厚度");
    expect(JSON.stringify(shots)).not.toContain("云朵布艺沙发");
    expect(shots.at(-1)?.caption).toBe(localizedCopy("rug", "ja", "closing"));
  }
});

it("defaults to six product shots and applies image-to-video framing without a video reference", () => {
  const shots = buildShots(rug, { ...draft, variant: "animate", referenceId: "scene-rug" }, zh);
  expect(shots).toHaveLength(6);
  expect(shots[0].prompt).toContain("参考图为首帧");
  expect(shots[0].prompt).toContain("落地窗外有雨");
  expect(shots.every(s => s.prompt.includes("木纹"))).toBe(true);
  expect(shots[1].caption).toBe(localizedCopy("rug", "ja", "points"));
  expect(draft.shots).toEqual([]);
});

it("follows a selected hook but builds the story from the active product and the edited brief", () => {
  const bath = catalog(en).find(p => p.id === "bath")!;
  const shots = buildShots(bath, {
    ...draft, productId: bath.id, language: "en", videoReferenceId: "video-rug", referenceFormat: "feature",
    prompt: "Keep the bath in soft focus.", sellingPoint: "Grip on wet tiles",
    copyText: "Fresh out of the shower?\nSee the raised ribs.\nReady for tomorrow.",
  }, en);
  expect(referenceProfile("feature", en).name).toBe("Problem first");
  expect(referenceProfile("feature", zh).rhythm).toContain("实测");
  expect(shots[0].title).toBe("The problem");
  expect(shots[0].caption).toBe("Fresh out of the shower?");
  expect(shots.map(s => s.caption)).toContain("See the raised ribs.");
  expect(shots.at(-1)?.caption).toBe("Ready for tomorrow.");
  const story = shots.map(s => s.prompt).join(" ");
  for (const part of [bath.name, "bathroom", "Grip on wet tiles", "drops", "soft focus"]) expect(story).toContain(part);
  expect(story).not.toContain("rug");
});

it.each(["ja", "th", "vi", "en"] as const)("keeps the requested %s captions across products and interface languages", language => {
  for (const p of catalog(zh)) {
    const shots = buildShots(p, { ...draft, language, productId: p.id, shotCount: 5 }, zh);
    expect(shots[0].caption).toBe(localizedCopy(p.id, language, "title"));
    expect(shots[1].caption).toBe(localizedCopy(p.id, language, "points"));
    expect(shots.map(s => s.caption)).toEqual(
      buildShots(p, { ...draft, language, productId: p.id, shotCount: 5 }, en).map(s => s.caption));
    expect(shots.reduce((duration, shot) => duration + shot.seconds, 0)).toBe(15);
  }
});
