import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, CheckCircle2, ChevronLeft, ChevronRight, CircleAlert, CloudUpload, Search, X } from "lucide-react";
import { listCollections, readCollection, saveCollection, type CollectionPage, type CollectionQuery, type SaveReceipt } from "./amazonCollectionsClient";
import { importLimit, parseAmazonImport } from "./amazonImport";
import type { AmazonSample, AmazonSite } from "./amazonTypes";
import type { Translate } from "./types";
import css from "./amazonSelection.module.css";

function withoutBatch(batches: AmazonSample[][], samples: AmazonSample[]) {
  if (!batches.length) return batches;
  const key = JSON.stringify(samples);
  return batches.filter(batch => batch !== samples && JSON.stringify(batch) !== key);
}

export function useAmazonArchive() {
  const [pending, setPending] = useState(0);
  const [failed, setFailed] = useState<AmazonSample[][]>([]);
  const [receipt, setReceipt] = useState<SaveReceipt>();
  const [revision, setRevision] = useState(0);
  const save = useCallback(async (samples: AmazonSample[]) => {
    setPending(count => count + 1);
    setReceipt(undefined);
    try {
      const result = await saveCollection(samples);
      if (result.saved !== samples.length) throw new Error("INCOMPLETE_COLLECTION");
      // A user can also retry by sending the same batch again from the extension.
      setFailed(batches => withoutBatch(batches, samples));
      setReceipt(result);
      setRevision(n => n + 1);
      return result.saved;
    } catch {
      setFailed(batches => [...withoutBatch(batches, samples), samples]);
      return 0;
    } finally {
      setPending(count => count - 1);
    }
  }, []);

  function retry() {
    setFailed([]);
    for (const items of failed) void save(items);
  }
  return { save, revision, pending, failed, retry, receipt, dismiss: () => setReceipt(undefined) };
}

type Archive = ReturnType<typeof useAmazonArchive>;

export function ArchiveNotice({ t, archive }: { t: Translate; archive: Archive }) {
  const { pending, failed, receipt } = archive;
  if (failed.length) return <div role="alert" className={css.saveWarning}>
    <CircleAlert size={16}/><span>{failed.length}{t(
      " 批竞品未能确认入库。可继续分析，请保留采集文件。",
      (failed.length === 1 ? " batch" : " batches") + " unconfirmed. Keep your export. You can still analyze your selection.",
    )}</span>
    <button type="button" className={css.link} disabled={!!pending} onClick={archive.retry}>{t("重试保存", "Retry save")}</button>
  </div>;
  if (pending) return <p role="status" className={css.muted}>{t("正在保存至竞品库…", "Saving to competitor library…")}</p>;
  if (!receipt) return null;
  const { created, saved } = receipt;
  return <div role="status" className={css.saved}>
    <CheckCircle2 size={16}/><span>{created
      ? t("已保存 " + saved + " 件竞品，下次可从竞品库直接选用。", saved + " items saved for reuse in the competitor library.")
      : t("这 " + saved + " 件竞品已在库中，未重复保存。", "All " + saved + " items were already in the library.")}</span>
    <button type="button" aria-label={t("关闭保存提示", "Dismiss save notice")} onClick={archive.dismiss}><X size={15}/></button>
  </div>;
}

// Archive-only messages never change the current analysis. A positive receipt means
// the server has confirmed the full batch, not merely that this tab received it.
export async function receiveArchive(data: { payload: unknown; requestId: unknown }, save: Archive["save"]) {
  const { payload, requestId } = data;
  if (typeof requestId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)) return;
  let count = 0;
  try {
    if (new Blob([JSON.stringify(payload)]).size <= importLimit) {
      const result = parseAmazonImport(payload);
      if (!result.rejected && !result.merged) count = await save(result.samples);
    }
  } catch { /* Malformed or cyclic payload. The extension must retain the batch. */ }
  window.postMessage({ type: "DATAFOUNDRY_AMAZON_ARCHIVED", requestId, count }, location.origin);
}

const pageSize = 20;
const all: CollectionQuery = { site: "", q: "", offset: 0 };
type Props = {
  t: Translate;
  archive: Archive;
  local?: AmazonSample[];
  reuse(result: ReturnType<typeof parseAmazonImport>): void;
};

export function AmazonCollections({ t, archive, local, reuse }: Props) {
  const [keyword, setKeyword] = useState("");
  const [query, setQuery] = useState(all);
  const [page, setPage] = useState<CollectionPage>();
  const [opening, setOpening] = useState("");
  const [error, setError] = useState<"list" | "detail">();
  const detail = useRef<AbortController | null>(null);

  useEffect(() => {
    setOpening("");
    return () => detail.current?.abort();
  }, [query]);

  useEffect(() => {
    const controller = new AbortController();
    setPage(undefined);
    setError(undefined);
    listCollections(query, controller.signal).then(result => {
      if (!controller.signal.aborted) setPage(result);
    }).catch(() => {
      if (!controller.signal.aborted) setError("list");
    });
    return () => controller.abort();
  }, [query, archive.revision]);

  async function open(id: string) {
    const controller = new AbortController();
    detail.current = controller;
    setOpening(id);
    setError(undefined);
    try {
      const result = parseAmazonImport(await readCollection(id, controller.signal));
      if (result.rejected || result.merged) throw new Error("INVALID_COLLECTION");
      if (!controller.signal.aborted) reuse(result);
    } catch {
      if (!controller.signal.aborted) setError("detail");
    } finally {
      if (!controller.signal.aborted) setOpening("");
    }
  }

  const filtered = query.q || query.site;
  const format = new Intl.DateTimeFormat(t("zh-CN", "en-US"), { dateStyle: "medium", timeStyle: "short" });
  return <section className={css.panel} aria-label={t("竞品库", "Competitor library")}>
    <div className={css.row}>
      <h3>{t("历史采集批次", "Saved collections")}</h3>
      {local && <button className={css.link} type="button" disabled={!!archive.pending}
        onClick={() => void archive.save(local)}>
        <CloudUpload size={16}/> {t("保存本机批次（" + local.length + " 件）", "Save local batch (" + local.length + ")")}</button>}
    </div>
    <form className={css.filters} onSubmit={e => {
      e.preventDefault();
      setQuery({ site: query.site, q: keyword.trim(), offset: 0 });
    }}>
      <select aria-label={t("筛选站点", "Filter by market")} value={query.site}
        onChange={e => setQuery({ site: e.target.value as AmazonSite | "", q: keyword.trim(), offset: 0 })}>
        <option value="">{t("全部站点", "All markets")}</option>
        <option value="US">{t("美国站", "US")}</option>
        <option value="JP">{t("日本站", "Japan")}</option>
      </select>
      <input type="search" maxLength={100} aria-label={t("商品标题或 ASIN", "Product title or ASIN")}
        value={keyword} onChange={e => setKeyword(e.target.value)}
        placeholder={t("搜索批次中的商品标题或 ASIN", "Find a product title or ASIN")}/>
      <button type="submit" className={css.primary}><Search size={16}/>{t("搜索", "Search")}</button>
      {(filtered || keyword) && <button type="button" className={css.link} onClick={() => {
        setKeyword(""); setQuery(all);
      }}>{t("清空筛选", "Clear filters")}</button>}
    </form>
    {error === "list" ? <div role="alert" className={css.saveWarning}>
      <CircleAlert size={16}/>{t("暂时无法读取竞品库，请检查登录状态和数据库连接。", "Library unavailable. Check your sign-in and database connection.")}
      <button type="button" className={css.link} onClick={() => setQuery({ ...query })}>{t("重新加载", "Reload")}</button>
    </div> : !page ? <p role="status" className={css.muted}>{t("正在读取竞品库…", "Loading collections…")}</p> : <>
      {error === "detail" && <p role="alert" className={css.warning}><CircleAlert size={16}/>
        {t("暂时无法读取这批竞品，请重试或选择其他批次。", "Could not open this batch. Retry or choose another.")}</p>}
      {!page.batches.length ? <p className={css.empty}>{filtered
        ? t("没有找到符合条件的批次，请更换站点或关键词。", "No matches. Try another market or keyword.")
        : t("还没有保存的竞品。导入采集文件或从插件发送后，批次会保存在这里。", "No collections yet. Import a file or send items from the extension to save them here.")}</p>
        : <div className={css.collectionRows}>{page.batches.map(batch =>
          <div key={batch.id} className={css.collectionRow}>
            <span className={css.tag}>{batch.site === "US" ? t("美国站", "US") : t("日本站", "Japan")}</span>
            <div className={css.collectionTitle}>
              <strong title={batch.title}>{batch.title}</strong>
              <small>{t("采集于 ", "Collected ")}<time dateTime={batch.capturedAt}>{format.format(new Date(batch.capturedAt))}</time>
                {" · "}{t(batch.count + " 件竞品，" + batch.withReviews + " 件含评价", batch.count + " items, " + batch.withReviews + " with reviews")}</small>
            </div>
            <button type="button" className={css.secondary} disabled={!!opening} onClick={() => void open(batch.id)}>
              {opening === batch.id ? t("载入中…", "Loading…") : t("使用此批次", "Use batch")}<ArrowRight size={15}/>
            </button>
          </div>)}</div>}
      {(query.offset > 0 || page.hasMore) && <div className={css.pagination}>
        <button type="button" className={css.secondary} disabled={!query.offset}
          onClick={() => setQuery({ ...query, offset: query.offset - pageSize })}><ChevronLeft size={15}/>{t("上一页", "Previous")}</button>
        <small>{t("第 ", "Page ")}{query.offset / pageSize + 1}{t(" 页", "")}</small>
        <button type="button" className={css.secondary} disabled={!page.hasMore}
          onClick={() => setQuery({ ...query, offset: query.offset + pageSize })}>{t("下一页", "Next")}<ChevronRight size={15}/></button>
      </div>}
    </>}
  </section>;
}
