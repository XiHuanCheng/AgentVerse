import type { RunAgentInput } from "@ag-ui/client";
import { expect, it } from "vitest";
import { generalChatImage } from "./general-chat-image.js";

const jpeg = "/9j/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAj/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAAAP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AKpAB//Z";
const webp = "UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAUAmJaQAA3AA/vz0AAA=";
const input = (data: string, mimeType = "image/jpeg"): RunAgentInput => ({
  threadId: "av-general-a", runId: "run", state: {}, context: [], tools: [], forwardedProps: {},
  messages: [{ role: "user", id: "current", content: [{ type: "binary", mimeType, data }] }]
});

it("accepts JPEG and WebP data with matching content, including a 1 MiB JPEG", () => {
  expect(generalChatImage(input(webp, "image/webp"))).toEqual({ data: webp, mimeType: "image/webp" });
  expect(generalChatImage(input(jpeg))).toEqual({ data: jpeg, mimeType: "image/jpeg" });
  // JPEG permits fill bytes (FF) immediately before its end marker.
  const bytes = Buffer.from(jpeg, "base64");
  const large = Buffer.concat([bytes.subarray(0, -2), Buffer.alloc(1024 * 1024 - bytes.length, 0xff), bytes.subarray(-2)]);
  expect(generalChatImage(input(large.toString("base64")))?.mimeType).toBe("image/jpeg");
});

it("rejects data URLs, truncated files and embedded image data from earlier messages", () => {
  for (const data of ["data:image/jpeg;base64," + jpeg, jpeg.slice(0, -8), jpeg + "\n", webp]) {
    expect(() => generalChatImage(input(data))).toThrow("CHAT_IMAGE_INVALID_FORMAT");
  }
  const history = input(jpeg);
  history.messages.push({ role: "user", id: "next", content: "继续" });
  expect(() => generalChatImage(history)).toThrow("CHAT_IMAGE_ONLY_ONE");
});
