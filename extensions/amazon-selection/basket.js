export function merge(rows, incoming) {
  const byAsin = new Map(rows.map(row => [row.item.asin, row]));
  let skipped = 0;
  for (const item of incoming) {
    const row = byAsin.get(item.asin);
    if (row) {
      for (const key of ["title", "price", "rating", "reviewCount", "capturedAt"]) {
        if (item[key] != null) row.item[key] = item[key];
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
