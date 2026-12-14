// Run node scripts/marketing-samples.mjs [product-id] to rebuild the local
// sample layouts. Sharp and tsx are only used here, never in the client.

import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { tsImport } from "tsx/esm/api";

const { catalog, localizedCopy } = await tsImport("../apps/web/src/app/data-tasks/agentverse/marketing/data.ts", import.meta.url);
const output = name => fileURLToPath(new URL("../apps/web/public/marketing/" + name, import.meta.url));

// Left, top and width of the 4:3 detail window on each square 623 px scene.
const focus = {
  rug: [111, 263, 427], bath: [49, 246, 440], oak: [110, 105, 388],
  entry: [118, 180, 446], sofa: [260, 172, 350], pillow: [75, 79, 393],
  night: [94, 165, 387], runner: [187, 307, 375], chair: [53, 116, 386],
  jute: [101, 326, 388], vase: [175, 223, 318], throw: [60, 132, 442],
};
const colors = {
  furniture: ["#efe8dd", "#623e2c"], home: ["#f4e6da", "#843e27"],
  rug: ["#f6efe1", "#7c5229"], mat: ["#eceee3", "#4c5630"],
};

function card(body) {
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"
    width="960" height="720" viewBox="0 0 960 720">${body}</svg>`);
}

function detail(photo, id) {
  const [x, y, width] = focus[id];
  // The small locator shows where the close-up fits in the original scene.
  return card(`
    <svg width="960" height="720" viewBox="${x} ${y} ${width} ${width * .75}">
      <image width="623" height="623" xlink:href="${photo}"/>
    </svg>
    <rect x="766" y="526" width="166" height="166" fill="white"/>
    <svg x="771" y="531" width="156" height="156" viewBox="0 0 623 623">
      <image width="623" height="623" xlink:href="${photo}"/>
      <rect x="${x}" y="${y}" width="${width}" height="${width * .75}" fill="none" stroke="#3d281a" stroke-width="12"/>
      <rect x="${x}" y="${y}" width="${width}" height="${width * .75}" fill="none" stroke="#fff" stroke-width="7"/>
    </svg>`);
}

async function label(text, font, color) {
  // Pango measures and wraps the localized text before positioning it on the card.
  const safe = text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const { data, info } = await sharp({ text: {
    text: `<span foreground="${color}">${safe}</span>`, font, width: 266, wrap: "word-char", spacing: 6, rgba: true,
  } }).png().toBuffer({ resolveWithObject: true });
  return {
    height: info.height,
    at: y => `<image x="38" y="${y}" width="${info.width}" height="${info.height}" xlink:href="data:image/png;base64,${data.toString("base64")}"/>`,
  };
}

async function poster(photo, product, number, language) {
  const [paper, accent] = colors[product.category];
  const heading = { ja: "Noto Serif SC 36", th: "Tahoma 34", vi: "Arial 38", en: "Georgia 45" };
  const body = { ja: "Noto Sans SC 23", th: "Tahoma 24", vi: "Arial 25", en: "Arial 25" };
  const name = localizedCopy(product.id, language, "title");
  const title = await label(language === "ja" ? name.replace("の", "の\n") : name, heading[language], "#332820");
  const point = await label(localizedCopy(product.id, language, "points"), body[language], "#5b5045");
  const top = Math.round((720 - title.height - point.height - 32) / 2);
  if (top < 140) throw Error(`Check text fit for ${product.id} / ${language}`);
  return card(`
    <rect width="960" height="720" fill="${paper}"/>
    <image x="336" y="62" width="596" height="596" xlink:href="${photo}"/>
    <g font-family="Arial, sans-serif" fill="${accent}">
      <text x="38" y="88" font-size="23" letter-spacing="4" font-weight="bold">RUIHE HOME</text>
      <path d="M38 115H298 M38 598H298" stroke="${accent}" stroke-opacity=".46"/>
      ${title.at(top)}
      ${point.at(top + title.height + 32)}
      <text x="38" y="646" font-size="19" letter-spacing="2.4">COLLECTION</text>
      <text x="298" y="647" text-anchor="end" font-family="Georgia,serif" font-style="italic" font-size="32">${number}</text>
    </g>`);
}

const products = catalog((_, english) => english);
const filter = process.argv[2];
if (filter && !products.some(p => p.id === filter)) throw Error("Unknown product " + filter);
for (const [index, product] of products.entries()) {
  const { id } = product;
  if (filter && id !== filter) continue;
  // librsvg supports embedded PNG on all target platforms.
  const png = await sharp(output(id + ".webp")).png().toBuffer();
  const photo = "data:image/png;base64," + png.toString("base64");
  await sharp(detail(photo, id)).webp({ quality: 85 }).toFile(output(id + "-detail.webp"));
  for (const language of ["ja", "vi", "th", "en"]) {
    const layout = await poster(photo, product, String(index + 1).padStart(2, "0"), language);
    await sharp(layout).webp({ quality: 81 }).toFile(output(`${id}-poster-${language}.webp`));
  }
}
