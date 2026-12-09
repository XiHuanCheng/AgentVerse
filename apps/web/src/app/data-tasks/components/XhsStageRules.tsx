"use client";

import { useState } from "react";
import type { XhsStage } from "../../../lib/config-api";
import { xhsStages } from "./xhs-workflow";

export default function XhsStageRules({ stage, rules, notes, saving, onSave }: {
  stage: XhsStage;
  rules: string[];
  notes: string[];
  saving: boolean;
  onSave: (rules: string[]) => Promise<boolean>;
}) {
  const [entry, setEntry] = useState("");
  const meta = xhsStages.find(({ id }) => stage === id);
  if (!meta) return null;
  const customRule = entry.trim();
  return (
    <details className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      <summary className="cursor-pointer text-sm font-semibold text-slate-900">{meta.rulesTitle}</summary>
      <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-slate-700">
        {meta.presets.map((rule) => <li key={rule}>{rule}</li>)}
        {rules.map((rule) => <li key={rule} className="break-words">{rule}</li>)}
      </ul>
      {notes.length > 0 && (
        <div className="mt-3 border-t border-slate-200 pt-3 text-sm">
          <h3 className="font-medium">工作记录</h3>
          <ul className="mt-2 space-y-1 text-slate-700">{notes.slice(0, 10).map((note, index) => <li key={index} className="break-words">{note}</li>)}</ul>
        </div>
      )}
      <form className="mt-4 flex flex-wrap items-end gap-2" onSubmit={async (event) => {
        event.preventDefault();
        if (customRule && !rules.includes(customRule) && await onSave([...rules, customRule])) setEntry("");
      }}>
        <label className="min-w-0 flex-1 text-sm font-medium">新增规则
          <input className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2" value={entry} maxLength={500} onChange={(event) => setEntry(event.target.value)} />
        </label>
        <button type="submit" className="min-h-9 rounded-lg bg-slate-900 px-3 text-sm text-white disabled:opacity-50" disabled={saving || !customRule || rules.length >= 40 || rules.includes(customRule)}>添加规则</button>
      </form>
    </details>
  );
}
