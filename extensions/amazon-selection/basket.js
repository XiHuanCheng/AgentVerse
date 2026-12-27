export function merge(rows, incoming) {
  const byAsin = new Map(rows.map(row => [row.item.asin, row]));
  let skipped = 0;
  for (const item of incoming) {
    const row = byAsin.get(item.asin);
    if (row) {
      for (const key of ["title", "rating", "reviewCount", "capturedAt"]) {
        if (item[key] != null) row.item[key] = item[key];
      }
      if (item.sourcePrice != null || item.price != null) {
        // Replace the full quote, including removing a stale native price
        // when a subsequent detail page switches to another currency.
        for (const key of ["sourcePrice", "currency", "price"]) {
          if (item[key] == null) delete row.item[key];
          else row.item[key] = item[key];
        }
      }
      for (const key of ["bullets", "positive", "negative"]) {
        row.item[key] = [...new Set([...item[key], ...row.item[key]])].slice(0, 10);
      }
    } else if (rows.length < 100) {
      const added = { item, selected: incoming.length === 1 };
      rows.push(added);
      byAsin.set(item.asin, added);
    } else {
      skipped++;
    }
  }
  return skipped;
}

export function selection(rows) {
  return { version: 1, items: rows.filter(row => row.selected).map(row => row.item) };
}

// Keep each marketplace separate. The wire limit applies to UTF-8 bytes,
// including the envelope and separators, not JS character count.
export const batchLimit = 2 * 1024 * 1024;
export function archiveBatches(...groups) {
  const batches = [];
  const overhead = JSON.stringify({ version: 1, items: [] }).length;
  for (const rows of groups) {
    let items = [];
    let bytes = overhead;
    for (const { item } of rows) {
      const size = new Blob([JSON.stringify(item)]).size;
      if (size + overhead > batchLimit) throw new Error("单件商品资料超过 2 MB，无法入库。");
      if (items.length === 100 || bytes + size + (items.length ? 1 : 0) > batchLimit) {
        batches.push({ version: 1, items });
        items = [];
        bytes = overhead;
      }
      bytes += size + (items.length ? 1 : 0);
      items.push(item);
    }
    if (items.length) batches.push({ version: 1, items });
  }
  return batches;
}
