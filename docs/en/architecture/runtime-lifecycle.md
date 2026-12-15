# Run state and recovery

The workbench uses `threadId` for a conversation and `runId` for a single run. Use the current user's `runs.status` and `runs.version` to determine whether the run has ended. The protocol `phase` controls which actions are available, `interactions` records pending approvals, and `run_events` supplies the replay history in `seq` order.

For example, when the agent asks the user to choose a data source, the UI receives `RUN_FINISHED` to close the current stream. The run remains `suspended` in storage. Reopening the conversation should restore the question and wait for the original user's answer.

## Who changes the state (RT-001)

The Node API publishes state changes through `apps/api/src/run-lifecycle.ts`. The repository in `packages/metadata/src/index.ts` checks the user, run ID, previous state, version and lease. In the table, “status” means an AG-UI `STATE_DELTA` for `/runStatus`. Entry points are relative to `apps/api/src/`.

| Command and entry point | Transition | Committed events | Conflict or failure handling |
| --- | --- | --- | --- |
| Start · `run-identity-orchestrator.ts` | New → `running` | `RUN_STARTED`, status | Allow one active run per user and conversation. Replay a completed identical request and reject conflicting fingerprints. |
| Configuration failure · `server.ts` | New → `running` → `failed` | Start, running status, failed status, `RUN_ERROR` | Only a successful new claim may record failure. Reused IDs preserve existing history. |
| Wait for input · `server.ts`, `run-finalizer.ts` | `running` → `suspended` | Tool boundaries, `interaction.requested`, `on_interrupt`, status | Save the interaction in the same transaction. Omit the transport-only `RUN_FINISHED` from history. |
| Resume or decline · `interaction-runtime-adapter.ts` | `suspended` → `running` or `canceled` | `RUN_STARTED`, `interaction.resolved`, status. Declining adds `RUN_FINISHED`. | Validate the original session, run, tool call and interrupt payload. Consume the approval once. Declining cancels directly. |
| Complete or fail · `run-finalizer.ts` | `running` → `completed` or `failed` | Status, `RUN_FINISHED` or `RUN_ERROR` | Timeouts record `RUN_TIMEOUT` and the duration in milliseconds. Late callbacks cannot replace terminal states. |
| User cancellation · `config-api.ts` | `queued`, `running`, `suspended` → `canceled` | Pending interaction closure, status, `RUN_FINISHED` | Commit cancellation before notifying the executor. Repeated cancellation adds no events. |
| Early unsubscribe · `server.ts` | `running` → `canceled` | Status, `RUN_FINISHED` | Only the current owner can cancel, before finalization begins. |
| Startup and periodic recovery · `stale-active-runs.ts` | Unleased or expired `queued`, `running` → `canceled` | Status, `RUN_FINISHED`, with reason `STALE_ACTIVE_RUN_RECLAIMED` | Recheck expiry at write time. Preserve valid leases and suspended approvals. |

Regular chat starts in `running`. Storage also permits `queued` → `running`. Marketing jobs have separate scheduling and retry records. Re-executing a `completed`, `failed` or `canceled` run requires a new ID.

## Concurrency, disconnects and restarts

- **Reads.** Session lists, conversation details and active-run checks only read run records. A local cancellation handle speeds up interruption. Its absence reveals nothing about other instances.
- **Writes.** A new claim or resume receives a fresh execution token. Leases last 30 seconds, owners renew every 2 seconds and recovery runs every 15 seconds. Failed renewal stops execution. Old tokens cannot renew or append run events.
- **Delivery.** Each transition commits its state and events together. `run-event-pipeline.ts` delivers committed events. A failed append rolls back the transaction. If the stream disconnects after commit, the history remains available. Duplicate requests replay the latest attempt so that each stream has a single start.
- **Recovery.** A resumed approval retains its original `runId`, context package ID and revision. A conversation fork receives a fresh package ID. Unfinished ordinary runs are canceled after expiry to avoid repeating tools with side effects.

## Verification record

The following checks ran on Windows with Node.js 24, isolated SQLite files, a temporary PostgreSQL schema, local Mastra storage and a loopback model stub. Install dependencies and run `npm run build` first.

| Command | Result |
| --- | --- |
| `npm run test:packages -- --maxWorkers=4 --minWorkers=1` | Passed. Covers read-only queries, cancellation before registration, two connections, stale writes, transaction rollback and replay after a disconnect. |
| `node scripts/smoke-run-identity.mjs`, `node scripts/smoke-run-finalizer.mjs` | Passed. Checks fingerprints, replay, draft preservation on cancellation and terminal states. |
| `node scripts/smoke-protocol-recovery.mjs`, `npm run smoke:collaboration` | Passed. Checks protocol versions, event journaling, idempotent responses and declines. |
| `npm run smoke:copilotkit-run` | Passed on SQLite and PostgreSQL. Registers a user, signs in, starts a run and suspends it. Recreates the API with the original storage and resumes the approval using a different client run ID. Repeating the answer adds no history. |
| `node --test apps/desktop/window-controls.test.mjs` | Three checks passed for window commands, tray fallback and origin restrictions. |

**Choosing a database.** Tests default to SQLite. Set `AV_TEST_POSTGRES_URL` to a test database where the test role can create schemas. With this variable, `npm run smoke:copilotkit-run` stores metadata in PostgreSQL and keeps Mastra storage local. Run `npx vitest run apps/api/src/run-multi-instance.test.mjs` to exercise both backends. Each PostgreSQL test uses a unique schema with an `av_test_` prefix and drops that schema on completion.

**Multi-instance verification.** Both SQLite and PostgreSQL passed. The test starts two HTTP servers in one process with separate database connections and cancellation registries. The second server preserves the first server's run at startup and cancels it via REST. The first server closes its stream while the simulated model is still waiting. This test does not cover multiple hosts.

**Windows tray verification passed.** A native Tauri test build used an isolated application identifier, data directory and ports. Win32 window and tray messages exercised hiding, a second launch and tray restore. The window handle, run ID and Web/API processes stayed the same. Quitting from the tray with an approval pending stopped both children and released both ports. After restart the approval was consumed once. See the desktop README for `apps/desktop/verify-tray.ps1`.

See the [platform roadmap](roadmap.md) and [Agent Runtime protocol](../reference/agent-runtime.md).
