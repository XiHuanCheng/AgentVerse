"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, BookOpen, ChevronRight, FileText, Layers3, MessageSquarePlus, Origami, Search, X } from "lucide-react";
import type { OpsDashboard } from "@datafoundry/contracts";
import { useLocale } from "../../../../i18n/locale-context";
import { configApi } from "../../../../lib/config-api/client";
import { type OperationsNav } from "../operations/Navigation";
import { platforms } from "../operations/metrics";
import { buildLibraries, type DemoDocument, type DemoLibrary } from "./catalog";
import css from "./Knowledge.module.css";

type LibraryId = DemoLibrary["id"];
type Props = {
  active: LibraryId | null;
  onSelect(id: LibraryId): void;
  onQuote(text: string): void;
  onOpenOperations: OperationsNav["open"];
};

function documentText(doc: DemoDocument) {
  return [doc.title, doc.category, doc.summary, ...doc.sections.flatMap(s=>[
    s.heading, s.body, ...(s.table ? [s.table.columns, ...s.table.rows].map(row=>row.join(" | ")) : []),
  ])].join("\n");
}

function SourceIcon({id}: {id:LibraryId}) {
  const Icon = id === "feishu" ? Origami : Layers3;
  return <span className={css.icon} data-source={id}><Icon size={22} strokeWidth={1.8} aria-hidden/></span>;
}

export default function DemoKnowledge({active, onSelect, onQuote, onOpenOperations}: Props) {
  const {locale} = useLocale();
  const en = locale === "en";
  const [data,setData] = useState<OpsDashboard>();
  const [loadingError,setLoadingError] = useState(false);
  const [revision,setRevision] = useState(0);
  const [query,setQuery] = useState("");
  const [selection,setSelection] = useState("");
  const article = useRef<HTMLElement>(null);
  const index = useMemo(()=>data ? buildLibraries(data) : [],[data]);
  const lib = index.find(l=>l.id===active);
  const match = query.trim().toLowerCase();
  const results = lib?.documents.filter(doc=>documentText(doc).toLowerCase().includes(match)) ?? [];
  const doc = results.find(d=>d.id===selection) ?? results[0];

  useEffect(()=>{
    const controller = new AbortController();
    setLoadingError(false);
    void configApi.getOperations({days:7},controller.signal).then(({dashboard})=>{
      if (!controller.signal.aborted) setData(dashboard);
    }).catch(()=>{ if (!controller.signal.aborted) setLoadingError(true); });
    return ()=>controller.abort();
  },[revision]);
  useEffect(()=>{ if(article.current) article.current.scrollTop=0; },[doc?.id]);

  if (loadingError) return <div role="alert" className="av-resource-empty">
    <p>{en ? "Demo documents could not be loaded." : "暂时无法读取经营演练资料。"}</p>
    <button className="av-resource-action mt-2" onClick={()=>setRevision(v=>v+1)}>{en?"Retry":"重试"}</button>
  </div>;
  if (!data) return <p role="status">{en ? "Loading demo libraries…" : "正在读取演练知识库…"}</p>;

  const range = data.startDate + " – " + data.endDate;
  function select(id:LibraryId, documentId = "") {
    setQuery(""); setSelection(documentId); onSelect(id);
  }
  const name = (l:DemoLibrary)=> en ? (l.id==="feishu" ? "Feishu" : "Volcengine") : l.name;
  const demo = <span className={css.badge}>{en?"Demo":"演练"}</span>;
  if (!lib) return <section className={css.hub} aria-label={en?"Demo libraries":"演练知识库"}>
    <div className={css.heading}>
      <h3>{en ? "Ruihe · Operations library" : "瑞和科技 · 运营资料"}</h3>
      <span>{en ? "Local demo · No external sync" : "本地演练 · 未连接外部平台"}</span>
    </div>
    <div className={css.cards}>
      {index.map(l=><article key={l.id}>
        <button className={css.open} data-library={l.id} onClick={()=>select(l.id)}>
          <SourceIcon id={l.id}/>
          <span><strong>{name(l)} {demo}</strong>
            <small>{l.documents.length}{en ? " documents" : " 篇文档"}　·　{l.id==="feishu" ? en?"Team playbooks":"团队协作" : en?"Business intelligence":"经营数据"}</small>
          </span>
          <ChevronRight size={16}/>
        </button>
        <p>{l.description}</p>
        {l.documents.slice(0,3).map(d=><button key={d.id} className={css.shortcut} onClick={()=>select(l.id,d.id)}>
          <FileText size={14}/><span>{d.title}</span><ArrowUpRight size={14}/>
        </button>)}
        <button className={css.more} onClick={()=>select(l.id)}>{en?"Browse all":"查看全部文档"}<ChevronRight size={14}/></button>
      </article>)}
    </div>
  </section>;

  const target = doc && data.alerts.find(a=>a.platform===doc.platform && a.productId===doc.productId);
  const product = doc && data.products.find(p=>p.id===doc.productId);
  const quote = (d: DemoDocument) => onQuote([
    en ? "Review the following demo document. Summarize the priorities and list what still needs to be verified."
      : "请依据下方演练资料梳理优先事项，列出可执行的建议和需要核实的假设。",
    "", "【" + lib.name + " · 瑞和科技 · 演练资料 · " + range + "】", documentText(d)
  ].join("\n"));

  return <section className={css.hub} data-reader={lib.id}>
    <div className={css.heading}>
      <div className="av-resource-tabs">
        {index.map(l=><button type="button" key={l.id} aria-pressed={l.id===active} onClick={()=>select(l.id)}>{name(l)}</button>)}
      </div>
      <span>{range} · {en?"Demo":"模拟数据"}</span>
    </div>
    <div className={css.reader}>
      <div className={css.directory}>
        <label className={css.search}>
          <Search size={15}/>
          <input type="search" aria-label={en?"Search documents":"搜索知识库"} placeholder={en?"Search documents":"搜索标题、内容或指标"} value={query}
            onChange={e=>setQuery(e.target.value)}/>
          {query && <button type="button" aria-label={en?"Clear search":"清空搜索"} onClick={()=>setQuery("")}><X size={14}/></button>}
        </label>
        <div className={css.entries}>
          <div><BookOpen size={14}/>{en?"Documents":"文档目录"} · {results.length}</div>
          {results.map(d=><button key={d.id} aria-current={doc?.id===d.id ? "page" : undefined}
              onClick={()=>setSelection(d.id)}>
            <span>{d.category}</span>
            <strong>{d.title}</strong>
          </button>)}
        </div>
      </div>
      {doc ? <article ref={article} className={css.article} aria-label={doc.title}>
        <header>
          <div className={css.top}>
            {demo}{doc.category}
            <button className="av-resource-action" onClick={()=>quote(doc)} title={en?"Fill a new prompt without sending":"带入新数据任务，确认后再发送"}>
              <MessageSquarePlus size={15}/>{en?"Use in new chat":"引用到新对话"}
            </button>
          </div>
          {product && <img src={"/marketing/"+product.id+".webp"} width="56" height="56" alt={product.name}/>}
          <h3>{doc.title}</h3>
          <p>{doc.summary}</p>
          {doc.platform && <button type="button" className={css.more} onClick={()=>onOpenOperations({
            view:doc.platform!, ...(target && {shopId:target.shopId,productId:target.productId})
          })}>{en?"Open ":"查看 "}{platforms[doc.platform]}{en?" operations":" 经营数据"}<ArrowUpRight size={14}/></button>}
        </header>
        {doc.sections.map(s=><section key={s.heading}>
          <h4>{s.heading}</h4>
          <p>{s.body}</p>
          {s.table && <div className={css.table}>
            <table aria-label={s.heading}>
              <thead><tr>{s.table.columns.map(c=><th key={c} scope="col">{c}</th>)}</tr></thead>
              <tbody>{s.table.rows.map((row,i)=><tr key={i}>
                {row.map((cell,j)=>j===0 ? <th scope="row" key={j}>{cell}</th> : <td key={j}>{cell}</td>)}
              </tr>)}</tbody>
            </table>
          </div>}
        </section>)}
        <footer>{en?"Source":"来源"} · {lib.name} · 瑞和科技 · {range} · {en?"Demo only":"仅供演练"}</footer>
      </article> : <div className={css.empty}><Search size={22}/>{en?"No results. Try another keyword.":"没有匹配的文档，试试其他关键词。"}</div>}
    </div>
  </section>;
}
