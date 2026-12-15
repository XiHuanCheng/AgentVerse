import { useEffect, useRef, useState } from "react";
import { posterApi, posterPending, type PosterJob, type PosterList } from "./poster-jobs";

// Commands invalidate in-flight reads before writing. A late polling response
// must not put a canceled job back into the running state.
export function usePosterJobs() {
  const [list, setList] = useState<PosterList>();
  const [selected, select] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [syncFailed, setSyncFailed] = useState(false);
  const [actionFailed, setActionFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const read = useRef<AbortController | null>(null);
  const write = useRef<AbortController | null>(null);
  const jobs = list?.jobs ?? [];

  useEffect(() => () => write.current?.abort(), []);
  useEffect(() => {
    if (busy) return;
    const controller = new AbortController();
    read.current = controller;
    const { signal } = controller;
    let timer: ReturnType<typeof setTimeout>;
    async function sync(current?: PosterList) {
      if (signal.aborted) return;
      try {
        const active = current?.jobs.filter(posterPending);
        let next: PosterList;
        if (current && active?.length === 1) {
          const job = await posterApi.get(active[0].jobId, signal);
          next = { ...current, jobs: current.jobs.map(item => item.jobId === job.jobId ? job : item) };
        } else {
          next = await posterApi.list(signal);
        }
        if (signal.aborted) return;
        setList(next);
        setSyncFailed(false);
        if (next.enabled && next.jobs.some(posterPending)) timer = setTimeout(() => void sync(next), 2000);
      } catch {
        if (signal.aborted) return;
        setSyncFailed(true);
        if (current) timer = setTimeout(() => void sync(), 5000);
      }
    }
    void sync();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [revision, busy]);

  async function command(send: (signal: AbortSignal) => Promise<PosterJob>) {
    if (write.current) return;
    const controller = new AbortController();
    write.current = controller;
    read.current?.abort();
    setBusy(true);
    setActionFailed(false);
    try {
      const job = await send(controller.signal);
      if (controller.signal.aborted) return;
      setList(current => ({
        enabled: current?.enabled ?? true,
        jobs: [job, ...(current?.jobs ?? []).filter(item => item.jobId !== job.jobId)],
      }));
      select(job.jobId);
      return job;
    } catch {
      if (!controller.signal.aborted) setActionFailed(true);
    } finally {
      write.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return {
    enabled: list?.enabled,
    jobs, current: jobs.find(item => item.jobId === selected) ?? jobs[0], select,
    busy, syncFailed, actionFailed, command,
    refresh() { setSyncFailed(false); setRevision(value => value + 1); },
  };
}
