import type { Translate } from "./types";

export function styles(t: Translate) {
  return [
    { key: "warm", name: t("奶油暖调", "Soft cream"), direction: t("柔和暖光，低饱和米色调", "Soft warm light and muted cream tones") },
    { key: "natural", name: t("自然原木", "Natural wood"), direction: t("窗边自然光，突出木纹与织物质感", "Natural window light on wood and fabric textures") },
    { key: "minimal", name: t("现代极简", "Minimal"), direction: t("冷白漫射光，简洁构图，留出呼吸感", "Cool white diffused light, uncluttered framing and open space") },
  ];
}
