import { describe, expect, it, vi } from "vitest";
import { isFlash, needsApproval } from "./ComposerOptions";

vi.mock("./ComposerOptions.module.css", () => ({default:{}}));

describe("approval choices stay within the chat surface", () => {
  it("asks for each action in the default mode", () => {
    for (const action of ["attachment", "download", "link", "full"] as const)
      expect(needsApproval("ask", action)).toBe(true);
  });
  it("only automatically approves selected image attachments in assisted mode", () => {
    expect(needsApproval("auto","attachment")).toBe(false);
    expect(needsApproval("auto","link")).toBe(true);
    expect(needsApproval("auto","download")).toBe(true);
  });
  it("always requires explicit elevation", () => {
    expect(needsApproval("full","link")).toBe(false);
    expect(needsApproval("full","download")).toBe(false);
    expect(needsApproval("auto","full")).toBe(true);
  });
  it("recognizes a Flash profile by model ID before considering the display name", () => {
    const model = {id: "server-default", enabled:true, name:"DeepSeek V4.1 Flash", description:""};
    expect(isFlash(model)).toBe(true);
    expect(isFlash({...model,settings:{modelName:"deepseek-flash"}})).toBe(true);
    expect(isFlash({...model,settings:{modelName:"some-other-provider"}})).toBe(false);
  });
});
