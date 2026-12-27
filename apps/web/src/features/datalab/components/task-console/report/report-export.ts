const photoPath = "/marketing/bath.webp";
const policy = "default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'";

async function embeddedPhoto(): Promise<string | null> {
  try {
    const response = await fetch(photoPath, { mode: "same-origin", redirect: "error" });
    if (!response.ok) return null;
    const blob = await response.blob();
    if (!blob.size || blob.type !== "image/webp") return null;
    return await new Promise<string | null>(resolve => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = reader.onabort = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/** Export only the rendered report, without the surrounding editor or application runtime. */
export async function exportHtmlReport(
  article: HTMLElement, title: string, locale: string, css: string,
): Promise<Blob> {
  // Import into a document without a browsing context so cloned images never start a request.
  const doc = article.ownerDocument.implementation.createHTMLDocument("");
  doc.documentElement.lang = locale;
  doc.head.innerHTML = '<meta charset="utf-8"><meta http-equiv="Content-Security-Policy">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">';
  doc.head.querySelector("meta[http-equiv]")!.setAttribute("content", policy);
  doc.title = title;
  const style = doc.createElement("style");
  style.textContent = "body{margin:0;background:#f5f7f6}\n" + css;
  doc.head.append(style);

  const copy = doc.importNode(article, true);
  copy.querySelectorAll("script,iframe,object,embed,link,style,base,meta,source,video,audio").forEach(node => node.remove());
  for (const element of [copy, ...copy.querySelectorAll("*")]) {
    for (const attr of Array.from(element.attributes)) {
      if (/^on|^srcset$|^ping$/i.test(attr.name)) element.removeAttribute(attr.name);
      if (attr.name === "href" && !/^(#|https?:\/\/)/i.test(attr.value)) element.removeAttribute("href");
    }
  }
  const photos: HTMLImageElement[] = [];
  for (const img of copy.querySelectorAll("img")) {
    if (img.classList.contains("dlr-photo") && img.getAttribute("src") === photoPath) photos.push(img);
    else img.remove();
  }
  if (photos.length) {
    const uri = await embeddedPhoto();
    for (const img of photos) {
      if (uri) img.setAttribute("src", uri);
      else img.remove();
    }
  }
  doc.body.append(copy);
  return new Blob(["<!doctype html>\n", doc.documentElement.outerHTML], { type: "text/html;charset=utf-8" });
}
