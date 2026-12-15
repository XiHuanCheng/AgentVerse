"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUp, Database, FilePenLine, ImagePlus, LayoutGrid, Plus, Square, X } from "lucide-react";
import { useLocale } from "../../i18n/locale-context";
import { useDataTaskIdentity } from "../../workbench/identity";
import { RichMarkdown } from "../../workbench/chat/ArtifactMarkdownPreview";
import { ChatMessageAvatar, ChatMessageFeedbackProvider, ChatMessageTime, ChatReplyFeedback, CopyContentButton } from "../../workbench/chat/ChatMessageMeta";
import type { GeneralChat } from "./use-general-chat";
import { ChatHeader, ContentsIcon, Popover } from "../../workbench/chat/ChatHeader";
import type { Models } from "../../workbench/contract";
import { useApprovals, useChatModel } from "./ComposerOptions";
import { PromptTemplates, TemplatePicker } from "./PromptTemplates";

export function GeneralPane({ chat, models, modelId, loading, configure, visible, openData }: Models & {
  chat: GeneralChat; visible: boolean; openData(): void;
}) {
  const { locale } = useLocale();
  const { currentUser } = useDataTaskIdentity();
  const en = locale === "en";
  const t = (zh: string, english: string) => en ? english : zh;
  const [side,setSide] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const { id, thread: { draft, lines, runId, loading: restoring, error, retry, readFailed, limited } } = chat;
  const picker = useChatModel(models, modelId, loading, configure, visible);
  const { model } = picker;
  const approvals = useApprovals(id, visible);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [imageError, setImageError] = useState("");
  const [reading, setReading] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const reader = useRef<FileReader | null>(null);
  const { image } = chat.thread;
  useEffect(() => {
    setImageError(""); setReading(false); setTemplatesOpen(false);
    return () => { reader.current?.abort(); reader.current = null; };
  }, [id, visible]);
  const attach = (item: File) => {
    setImageError("");
    if (!picker.canAttach) return setImageError(t("请先选择支持图片的模型","Select a vision model first"));
    if (!["image/png","image/jpeg","image/webp"].includes(item.type) || !item.size || item.size > 1024 * 1024)
      return setImageError(t("请选择 1 MB 以内的 PNG、JPEG 或 WebP 图片。","Choose a PNG, JPEG or WebP up to 1 MB."));
    reader.current?.abort();
    const next = new FileReader();
    reader.current = next;
    setReading(true);
    next.onloadend = () => {
      if (reader.current !== next) return;
      setReading(false);
      const data = typeof next.result === "string" && next.result.split(",")[1];
      if (!data) return setImageError(t("无法读取图片，请重新选择。","Cannot read the image. Choose another."));
      chat.attach({ data, mimeType: item.type, name: item.name });
      input.current?.focus();
    };
    next.readAsDataURL(item);
  };
  const title = chat.sessions.find(s => s.id === id)?.title || t("新对话","New chat");
  const name = currentUser.displayName || currentUser.userId;
  const welcome = !lines.length && !restoring && !error;
  const fill = (text: string) => { chat.draft(text); requestAnimationFrame(() => input.current?.focus()); };
  const send = async (retryText?: string) => {
    if (!model) return configure();
    if (reading || runId || restoring || loading || readFailed) return;
    const attachment = retryText ? chat.thread.retryImage : image;
    if (attachment) {
      if (!picker.canAttach) return setImageError(t("请先切换至支持图片的模型。","Choose a vision model first."));
      if (!await approvals.approve("attachment", t(
        "将「" + attachment.name + "」发送给 " + model.name + "。图片仅用于本次提问，后续追问需重新附加。",
        "Send " + attachment.name + " to " + model.name + " for this turn only. Attach it again for follow-ups."))) return;
    }
    setImageError("");
    follow.current = true;
    void chat.send(model, retryText || draft.trim() || t("请描述这张图片。","Describe this image."), { ...picker.options, image: attachment });
  };
  const disabled = loading || restoring || reading || readFailed || (!draft.trim() && !image);
  const openLink = async (event: React.MouseEvent<HTMLDivElement>) => {
    const target = event.target instanceof Element && event.target.closest("a[href]");
    if (!(target instanceof HTMLAnchorElement)) return;
    const url = new URL(target.href);
    if (url.origin === location.origin) return;
    event.preventDefault();
    event.stopPropagation();
    if (["https:", "http:"].includes(url.protocol) && await approvals.approve("link",url.href))
      window.open(url.href, "_blank", "noopener,noreferrer");
  };
  useEffect(() => { follow.current = true; }, [id]);
  useEffect(() => {
    if (visible && follow.current && scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight;
  }, [lines, visible, id, error]);
  useEffect(() => {
    if (!visible || !input.current) return;
    input.current.style.height = "auto";
    input.current.style.height = Math.min(input.current.scrollHeight,160) + "px";
  }, [visible,draft]);
  const jump = (i: number) => document.getElementById("av-line-"+i)?.scrollIntoView({block:"center"});
  const sourceList = (role: "user" | "assistant") => lines.map((l,i) => l.role === role &&
    <button key={l.id} onClick={() => jump(i)}><span>{l.content}</span></button>);
  return <main className="av-home">
    <ChatHeader
      key={id}
      title={title}
      menu={close => <button onClick={() => {chat.start(); close();}}>{t("新对话","New chat")}</button>}
      share={{
        name: title,
        limited,
        confirmExport: () => approvals.approve("download", t(
          "将「" + title + "」导出为本机文本文件。","Save " + title + " as a local text file.")),
        transcript: lines.map(l => (l.role === "user" ? name : "AgentVerse") + "\n" + l.content).join("\n\n"),
      }}
      outputs={
        <Popover label={t("主要产物","Outputs")} icon={<ContentsIcon/>}>{close => <>
          <h4>{t("主要产物","Outputs")}</h4>
          {lines.some(l => l.role === "assistant") ? lines.map((line,i) => line.role === "assistant" &&
            <button key={line.id} onClick={() => {close();jump(i);}}><FilePenLine/><span>{line.content}</span></button>)
            : <p>{t("回复将在这里显示","Replies will appear here")}</p>}
        </>}</Popover>
      }
      sideLabel={t("对话目录","Outline")}
      sideOpen={side}
      onToggleSide={() => setSide(!side)}
    />
    <div className="av-central">
      <section className={"av-chat"+(welcome ? " av-blank" : "")}>
        {welcome ? <div className="av-welcome">
          <div><img src="/agentverse.svg" alt="" width={44} height={44}/><h1>AgentVerse</h1></div>
          <p>{t("今天想完成什么工作？","What would you like to work on?")}</p>
        </div> : <div className="av-scroll" ref={scroller} onScroll={e => {const el=e.currentTarget; follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 56;}}>
          <ChatMessageFeedbackProvider key={id} threadId={id} enabled={!!lines.length}>
            <div className="av-transcript" onClickCapture={openLink} onAuxClickCapture={openLink}>
              {restoring && <p role="status">{t("加载中…","Loading…")}</p>}
              {lines.map((line,i) => {
                const user = line.role === "user";
                return <article key={line.id} className={user ? "av-user" : "av-assistant"} id={"av-line-"+i}>
                  <div className="av-meta">{user ? <><strong>{name}</strong><ChatMessageAvatar role="user"/></> :
                    <><img src="/agentverse.svg" width={27} height={27} alt=""/><strong>AgentVerse</strong><span>{line.model}</span></>}</div>
                  {user ? <div className="av-bubble">{line.content}</div> : <RichMarkdown content={line.content} density="chat"/>}
                  {(!runId || i < lines.length-1 || user) && <footer>
                    <CopyContentButton content={line.content}/>
                    {!user && <><ChatReplyFeedback messageId={line.id}/><ChatMessageTime timeOnly dateTime={line.time}/></>}
                  </footer>}
                </article>;
              })}
              {runId && lines.at(-1)?.role !== "assistant" && <p role="status">{t("正在思考…","Thinking…")}</p>}
              {error && <p role="alert">{error} <button onClick={() => retry ? send(retry) : chat.open(id)}>{t("重试","Retry")}</button></p>}
            </div>
          </ChatMessageFeedbackProvider>
        </div>}
        <div className="av-compose" onDragOver={event => event.preventDefault()} onDrop={event => {
          event.preventDefault(); const first = event.dataTransfer.files[0];
          if (first) attach(first);
        }}>
          <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={event => {
            const first = event.target.files?.[0]; event.target.value = ""; if (first) attach(first);
          }}/>
          {image && <div className="av-image">
            <img alt={image.name} src={"data:" + image.mimeType + ";base64," + image.data}/>
            <span>{image.name}<small>{t("仅本次提问","This turn only")}</small></span>
            <button type="button" aria-label={t("移除图片","Remove image")} onClick={() => {chat.attach();setImageError("");}}><X size={15}/></button>
          </div>}
          {imageError && <p role="alert" className="av-image-error">{imageError}</p>}
          <textarea ref={input} rows={1} aria-label={t("向 AgentVerse 提问","Ask AgentVerse")} value={draft}
            placeholder={t("向 AgentVerse 提问…","Ask AgentVerse…")}
            onPaste={e => {
              const item = e.clipboardData.files[0];
              if (item?.type.startsWith("image/")) { e.preventDefault(); attach(item); }
            }}
            onChange={e=>chat.draft(e.target.value)} onKeyDown={e => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                e.preventDefault(); if (!runId && !disabled) void send();
              }
            }}/>
          <div className="av-compose-actions">
            <Popover label={t("快捷操作","Quick actions")} icon={<Plus/>} above={!welcome}>{close => <>
              <button onClick={() => {close();file.current?.click();}}><ImagePlus/>{t("添加图片","Add image")}</button>
              <button onClick={() => {close();setTemplatesOpen(true);}}><LayoutGrid/>{t("浏览模板","Browse templates")}</button>
              <button onClick={() => { close();openData(); }}><Database/>{t("在 DataLab 分析数据","Analyze data in DataLab")}</button>
            </>}</Popover>
            {approvals.control}
            <span style={{flex:1}}/>
            {picker.control}
            {runId ? <button className="av-send" aria-label={t("停止生成","Stop")} onClick={() => void chat.stop()}><Square fill="currentColor" size={13}/></button> :
              <button className="av-send" disabled={disabled} aria-label={t("发送","Send")} onClick={() => send()}><ArrowUp size={19}/></button>}
          </div>
        </div>
        {!model && !loading && <button className="av-missing" onClick={configure}>{t("还没有可用模型，前往设置","No available model. Open settings")}</button>}
        {welcome && <PromptTemplates onPick={fill}/>}
        {templatesOpen && <TemplatePicker onPick={fill} onClose={() => setTemplatesOpen(false)}/>}
      </section>
      {side && <aside className="av-outline">
        <header><b>{t("对话目录","Outline")}</b><button className="av-icon" onClick={() => setSide(false)} aria-label={t("关闭","Close")}><X/></button></header>
        {lines.length ? sourceList("user") : <p>{t("发送消息后可在这里快速定位问题。","Questions will appear here.")}</p>}
      </aside>}
    </div>
  </main>;
}
