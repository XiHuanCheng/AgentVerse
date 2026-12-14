import type { RunAgentInput } from "@ag-ui/client";
import type { GeneralChatOptions } from "@datafoundry/contracts";

const MAX_BYTES = 1024 * 1024;

/** Only local data on this turn may be sent. Never copy attachments from client-supplied history. */
export const generalChatImage = (input: RunAgentInput): GeneralChatOptions["image"] => {
  const current = [...input.messages].reverse().find((message) => message.role === "user");
  let image: GeneralChatOptions["image"];
  for (const message of input.messages) {
    if (message.role !== "user" || !Array.isArray(message.content)) continue;
    for (const part of message.content) {
      if (part.type === "text") continue;
      if (current !== message || image) throw new Error("CHAT_IMAGE_ONLY_ONE");
      if (part.type !== "binary" || part.url !== undefined || !part.data) {
        throw new Error("CHAT_IMAGE_LOCAL_DATA_REQUIRED");
      }
      const { data, mimeType } = part;
      if (data.length > Math.ceil(MAX_BYTES / 3) * 4) throw new Error("CHAT_IMAGE_TOO_LARGE");
      const bytes = Buffer.from(data, "base64");
      if (bytes.length > MAX_BYTES) throw new Error("CHAT_IMAGE_TOO_LARGE");
      if (bytes.toString("base64") !== data || !matchesImageFormat(bytes, mimeType)) {
        throw new Error("CHAT_IMAGE_INVALID_FORMAT");
      }
      image = { data, mimeType };
    }
  }
  return image;
};

const matchesImageFormat = (
  bytes: Buffer, type: string
): type is NonNullable<GeneralChatOptions["image"]>["mimeType"] => {
  if (type === "image/png") {
    return bytes.length >= 45 && bytes.toString("hex", 0, 16) === "89504e470d0a1a0a0000000d49484452"
      && bytes.readUInt32BE(16) > 0 && bytes.readUInt32BE(20) > 0 && bytes.includes("IDAT", 33)
      && bytes.subarray(-12).toString("hex") === "0000000049454e44ae426082";
  }
  if (type === "image/jpeg") {
    return bytes.length >= 32 && bytes.toString("hex", 0, 3) === "ffd8ff"
      && bytes.includes(Buffer.from([0xff, 0xda])) && bytes.readUInt16BE(bytes.length - 2) === 0xffd9;
  }
  return type === "image/webp" && bytes.length >= 25 && bytes.toString("latin1", 0, 4) === "RIFF"
    && bytes.readUInt32LE(4) + 8 === bytes.length && bytes.toString("latin1", 8, 12) === "WEBP"
    && ["VP8 ", "VP8L", "VP8X"].includes(bytes.toString("latin1", 12, 16))
    && bytes.readUInt32LE(16) <= bytes.length - 20;
};
