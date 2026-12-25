import { useEffect, useRef, useState } from "react";
import { LoaderCircle, Sparkles } from "lucide-react";
import { modelProducts, type ProductPlan } from "./productAgent";
import type { Context } from "./shared";
import css from "./creators.module.css";

export function ModelPicker({ ctx, onResult }: { ctx: Context; onResult: (plan: ProductPlan) => void }) {
  const { t } = ctx;
  const [status, setStatus] = useState<"ready" | "pending" | "failed" | "complete">("ready");
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  if (typeof window !== "undefined" && window.location.protocol === "file:") return null;
  async function generate() {
    const request = new AbortController();
    active.current = request;
    setStatus("pending");
    try {
      const plan = await modelProducts(ctx, request.signal);
      if (!request.signal.aborted) {
        setStatus("complete");
        onResult(plan);
      }
    } catch {
      if (!request.signal.aborted) setStatus("failed");
    }
  }
  return <div>
    <button type="button" className={css.ai} disabled={status === "pending"} onClick={generate}>
      {status === "pending" ? <LoaderCircle size={15} className={css.spin} /> : <Sparkles size={15} />}
      {status === "pending" ? t("正在选品…", "Matching…") : t("用工作区模型选品", "Match with workspace AI")}
    </button>
    {status === "failed" && <small role="status" className={css.warning}>
      {t("模型未返回有效方案，当前分配已保留。", "No valid plan returned. Your draft is unchanged.")}
    </small>}
  </div>;
}
