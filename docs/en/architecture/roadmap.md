# Platform roadmap

**This branch implements the main P1 through P7 work.** See [server deployment and migration](platform.md) and [run lifecycle](runtime-lifecycle.md). Desktop keeps native startup. The six business modules share one workbench. Rendering runs independently with durable database jobs.

The baseline is `76572f2` (desktop 0.3.2). The original acceptance criteria follow. Isolated tests covered the RT-010 native Windows tray, P3 image builds and container recreation, and P4 asynchronous repository behavior during lock waits. Coverage includes PostgreSQL, Redis, Python rendering, the Web proxy, API restart, approval recovery and cross-instance cancellation.

## Eight milestones

Each phase builds on the preceding row's acceptance criteria. In P7, measured demand determines which modules to deploy independently.

| Phase | Deliverable | Acceptance criteria |
| --- | --- | --- |
| **P0 · Baseline** | Isolated checkout, bilingual roadmap and first-phase checklist | Link checks and the strict build pass. Both language versions are reachable from Architecture and link to each other. |
| **P1 · Runtime** | Centralize run transitions and event persistence. Separate the two backend database paths. | Reads leave runs untouched, terminal states hold, suspended runs resume after restart and closing to the tray preserves work. |
| **P2 · Business modules** | Six frontend directories, a shared shell and backend module interfaces | Existing links and history work. Modules have independent tests. Dependency checks reject imports of private code from other modules. |
| **P3 · Containers** | Compose runs Web, one API instance and persistent volumes, with Python optional | On a fresh host, `docker compose up -d` enables login. `/healthz` and `/ready` pass, SSE arrives incrementally and sessions and files survive container recreation. |
| **P4 · Server storage** | Asynchronous repositories, PostgreSQL migration tools and shared file storage | A migration rehearsal verifies record counts, relationships and artifact contents. Restore from backup works and local SQLite tests pass. |
| **P5 · Python worker** | Submit, render, review and retry a marketing poster | Progress survives refresh, duplicate requests produce one artifact and canceled work publishes no further results. |
| **P6 · Multiple instances** | Leases, heartbeats, cross-instance cancellation, Redis notifications and OpenTelemetry traces | Starting a second instance preserves live work. Expired owners cannot write. Jobs survive worker crashes and Redis outages. |
| **P7 · Independent services** | Select media, analytics or indexing based on scaling or fault isolation needs | Compare queue time, time to first byte and failure rate under the same load. Verify independent deployment, failure isolation and rollback. |

## From the current system to the target architecture

Web currently forwards requests to the Node API by default. Native mode stores metadata in SQLite and Compose uses PostgreSQL. Mastra uses local libSQL. The data gateway can query external PostgreSQL and Redis sources. The optional FastAPI service has its own authentication, SQL and pandas endpoints. Enabling it leaves the workbench routed to Node.

The diagram shows the P6 server deployment target. Desktop keeps its native startup path.

```text
Web / Desktop / TUI
  └─ Node API ── identity, workspace, permissions, audit
      ├─ Business modules ── versions, approvals, receipts
      ├─ Agent Runtime ── models, tools, retrieval
      ├─ Scheduler ── Python worker ── shared files
      ├─ PostgreSQL ── runs, interactions, events, ownership
      └─ Redis ── cache, wake-ups, notifications
```

## P1 · Run lifecycle

A conversation can span many runs. The session uses `threadId` and each execution has a `runId`. For example, a poster can finish rendering while it still awaits review. Suspend the run only if that execution needs input before it can proceed.

| Question | Source of truth |
| --- | --- |
| Has execution finished? | `runs.status` and the proposed run version |
| What can happen next? | Protocol `segmentId`, `phase` and `revision` |
| Can a person resume this interaction? | A pending entry in `interactions`, the original `runId` and the `toolCallId` |
| What should the UI restore? | Messages, ordered `run_events`, checkpoints and artifact references |
| Was this asset or quote approved? | Version and approval receipt in the owning business module |

### Allowed run transitions

| From | Allowed next state | Rule |
| --- | --- | --- |
| New request | `running` or `queued` | Interactive runs can start directly. Asynchronous jobs can queue. |
| `queued` | `running`, `canceled` | Only one competing claim or cancellation can win. |
| `running` | `suspended`, `completed`, `failed`, `canceled` | Store the interaction on suspension. Record a timeout as failure with a reason. |
| `suspended` | `running`, `canceled` | Resume the original run. Cancellation also closes the pending interaction. |
| `completed`, `failed`, `canceled` | None | Return the stored result for duplicate requests. Use a new run ID for a new execution. |

Preserve the [Agent Runtime protocol](../reference/agent-runtime.md) and [REST API](../reference/rest-api.md). When requesting human input, the server may send a transport-only `RUN_FINISHED` to close the stream. The run stays `suspended`. Replay must preserve that distinction.

### First-phase checklist

Use the same task IDs in both languages. Once a task passes, update both checklists in one change and include test evidence. API file names below are relative to `apps/api/src/`.

- [x] **RT-001 · Map state ownership.** Trace writes from `server.ts`, `run-identity-orchestrator.ts`, `run-finalizer.ts`, `config-api.ts` and `stale-active-runs.ts`. Record the command, valid prior states, emitted events and failure behavior for each entry point.
- [x] **RT-002 · Add regression cases.** Using RT-001, reproduce the three scenarios below in temporary SQLite databases. Control the order of calls explicitly so the tests need neither sleeps nor an external model.
- [x] **RT-003 · Centralize run transitions.** After RT-002, route claims, suspension, resumption and finalization through one service. On configuration failure, allow a request to write a failure only if that request claimed the run.
- [x] **RT-004 · Protect terminal states.** After RT-003, update `packages/metadata/src/index.ts` to condition writes on the user, run ID, prior state and version. Only one competing write succeeds. The losing writer emits no duplicate event.
- [x] **RT-005 · Separate reads from recovery.** After RT-004, make session lists, details and active-run checks read-only. Update the old assertions in `stale-active-runs.test.ts`. With exclusive single-instance access at startup, reclaim abandoned queued and running records and preserve suspended ones.
- [x] **RT-006 · Handle cancellation and timeouts consistently.** After RT-004, connect the cancellation endpoint, executor abort and timeout finalization. Cancel between claim and handle registration. Verify that no further tool executes and a late result cannot replace the terminal state.
- [x] **RT-007 · Resume human interactions.** After RT-005 and RT-006, exercise `interaction-runtime-adapter.ts`. An approval after restart resumes once. A mismatched interaction ID or a canceled interaction cannot resume the run.
- [x] **RT-008 · Commit events with state.** After RT-007, use the version checks in `protocol-state-store.ts` as a reference. Commit the transition and its events in one transaction, then deliver via `run-event-pipeline.ts`. Inject a failed write and a disconnect after commit to verify rollback and ordered replay respectively.
- [x] **RT-009 · Isolate Python metadata.** This can run alongside RT-002. Align `scripts/python-api-supervisor.mjs`, Python settings and the standalone launcher. Use `PY_METADATA_DB_PATH` with a default of `storage/metadata/py-workbench.sqlite` under the repository root. Reject matching resolved database paths before initialization. Point existing deployments explicitly at their original separate database and never overwrite it automatically.
- [ ] **RT-010 · Verify compatibility.** After RT-008 and RT-009, run the checks below. Record failure and recovery results, desktop test evidence and updates to the configuration and API guides.

### Three reproducible scenarios

| Sequence | Baseline behavior | Expected outcome |
| --- | --- | --- |
| Claim a run, then read the session list and details before registering the cancel handle | A read can set the run to `canceled`. | P1 retains `running` without writing state or events. |
| Cancel first, then receive a success callback | A late write can replace cancellation with `completed`. | P1 retains `canceled` and a single terminal event. |
| Use two connections to one temporary database. A registers its handle. B starts recovery with an empty registry. | B treats A's live run as abandoned. | P1 documents the single-instance limit. P6 verifies live leases and stale-writer rejection with two real instances. |

Compose defaults to one API. Two independent HTTP servers passed the third scenario on both databases.

### Verification and rollback

Run the P1 regression checks in a test checkout with project dependencies and Node.js 22 or later. The CopilotKit smoke test uses a local mock model.

```bash
npm run build
npm run test:packages
npm run smoke:collaboration
npm run smoke:copilotkit-run
node --test apps/desktop/window-controls.test.mjs
```

- **Windows desktop.** Close to the tray during a run and launch the app again. Verify the session, run ID and Web/API processes are unchanged. With a separate suspended run, exit via the tray and verify the child processes stop. Restart and resume the same approval once. The window bridge unit tests cover only the window commands.
- **Storage isolation.** In a temporary directory, test Python disabled, started with the stack and started independently. Cover relative paths, absolute paths and aliases of the same path. On a conflict, both databases must remain unchanged.
- **P1 rollback.** Stop writes and back up metadata, Mastra storage, files and matching configuration before upgrading. If replay differs from stored state, stop the new version, restore the matching application and snapshot, then check history, approvals and artifacts.

## P2–P7 · Module and service boundaries

### P2 · Organize by business capability

Extract the shared shell from `data-tasks-app.tsx` and preserve `/`, `/data-tasks` and hash navigation. Place frontend modules under `apps/web/src/features/`. Add backend modules under `apps/api/src/modules/` as their APIs take shape. Use public interfaces or events across modules and share types through `packages/contracts`.

| Directory | Owns | Current implementation |
| --- | --- | --- |
| `chat` | General chat, templates and preferences | Main API |
| `plane` | AgentPlane gateway policies, evaluations and monitoring | Preview |
| `guide` | Shopping assistance and recommendations | Local samples |
| `marketing` | Content generation, asset versions and review | Python poster rendering and local preview |
| `bizpilot` | Customers, opportunities and quotes | Preview |
| `datalab` | Analytics, evidence and review reports | Main API with simulated store exercises |

### P3–P4 · Deployment and migration

Build Web and API separately. Route Web to the API over the container network. Persist metadata, Mastra storage, files and working directories separately. Keep native startup available for rollback.

Run the same repository contract tests against PostgreSQL and SQLite. Freeze writes, migrate, then compare sessions, runs, event ordering, audit records and file checksums. Verify Mastra storage separately. Validate in read-only mode before enabling writes. If validation fails, restore the original database and matching version. Reconcile any writes since cutover before reverting.

### P5 · Marketing poster pilot

Node owns identity, jobs and artifact versions. The Python worker returns an image and Node assigns an `artifactId` after checking the claim token.

| Operation | Expected behavior |
| --- | --- |
| `POST /api/v1/marketing/jobs` | Deduplicate by workspace and idempotency key. Return a `jobId`. |
| `GET /api/v1/marketing/jobs/:id` | Check workspace ownership and restore progress, attempts and artifacts. |
| `POST /api/v1/marketing/jobs/:id/cancel` | Cancel atomically and revoke the lease so late results cannot be published. |
| `POST /api/v1/marketing/jobs/:id/retry` | Add an attempt to a failed job and preserve the job and its history. |

Keep the demo available. Pass each generated asset version to the marketing module for review. To roll back the pilot, pause claims, reconcile in-flight jobs and receipts, then restore the demo entry point.

### P6–P7 · Scaling and service extraction

The database tracks ownership and cancellation requests. Workers renew leases and present the claim token on writes. On expiry, retry only safe steps automatically. Check receipts before repeating an action such as publishing a listing. Workers can rediscover jobs from the database during Redis outages.

Correlate traces by job and run ID. Record load and failure baselines before selecting the first independent service. If the split fails to improve the target metrics, stop the new consumers, reconcile outstanding jobs and route new requests back to the original execution path.
